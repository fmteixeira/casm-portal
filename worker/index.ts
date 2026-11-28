// The site's Worker. Static files are served by Cloudflare's asset handling; this Worker only
// runs for /api/* and /img/* (see run_worker_first in wrangler.jsonc), plus the daily cron.

import { createRemoteJWKSet, jwtVerify } from 'jose'
import type { AdminState, EventsDoc, ImagesDoc, PagesDoc, PublicImage, PublicSobre, SiteData, SobreContent } from '../shared/types'
import {
  adminEvents,
  azoresNow,
  defaultEventsDoc,
  defaultImagesDoc,
  imageUrl,
  moveWeekday,
  publicEvents,
  settle,
} from './events'
import { BadRequest, isImageId, parseEventsDoc, parseImagesDoc, parsePagesDoc } from './validate'

export interface Env {
  ASSETS: Fetcher
  DATA: KVNamespace
  IMAGES: R2Bucket
  /** Base URL images are served from: "/img" (through this Worker) or an R2 custom domain. */
  IMG_BASE: string
  ACCESS_TEAM_DOMAIN: string
  ACCESS_AUD: string
  /** Local development only (.dev.vars): skips the Access check on localhost. */
  DEV_NO_AUTH?: string
}

const EVENTS_KEY = 'events'
const IMAGES_KEY = 'images'
const PAGES_KEY = 'pages'
const BACKUP_TTL = 30 * 24 * 3600
const MAX_UPLOAD = 8 * 1024 * 1024
const UPLOAD_TYPES = ['image/webp', 'image/jpeg']

// ---------- storage ----------

async function loadEvents(env: Env): Promise<EventsDoc> {
  return (await env.DATA.get<EventsDoc>(EVENTS_KEY, 'json')) ?? defaultEventsDoc()
}

async function loadImages(env: Env): Promise<ImagesDoc> {
  return (await env.DATA.get<ImagesDoc>(IMAGES_KEY, 'json')) ?? defaultImagesDoc()
}

async function loadPages(env: Env): Promise<PagesDoc> {
  return (await env.DATA.get<PagesDoc>(PAGES_KEY, 'json')) ?? { version: 0 }
}

/** KV allows one write per second per key; retry briefly if a write is refused. */
async function put(env: Env, key: string, value: string, ttl?: number): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      await env.DATA.put(key, value, ttl ? { expirationTtl: ttl } : undefined)
      return
    } catch (err) {
      if (attempt >= 3) throw err
      await new Promise((r) => setTimeout(r, 1100 * (attempt + 1)))
    }
  }
}

/** Saves a document and keeps the version it replaced as a backup for 30 days. */
async function save(env: Env, key: string, doc: { version: number }, previous: unknown): Promise<void> {
  doc.version += 1
  await put(env, key, JSON.stringify(doc))
  await put(env, `${key}:backup:${new Date().toISOString()}`, JSON.stringify(previous), BACKUP_TTL)
}

// ---------- auth ----------

let jwks: ReturnType<typeof createRemoteJWKSet> | undefined

/** True when the request carries a valid Cloudflare Access login for this site. Fails closed. */
async function isAdmin(req: Request, env: Env): Promise<boolean> {
  if (env.DEV_NO_AUTH === '1') {
    const host = new URL(req.url).hostname
    return host === 'localhost' || host === '127.0.0.1'
  }
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return false
  const token = req.headers.get('Cf-Access-Jwt-Assertion')
  if (!token) return false
  jwks ??= createRemoteJWKSet(new URL(`https://${env.ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs`))
  try {
    await jwtVerify(token, jwks, { issuer: `https://${env.ACCESS_TEAM_DOMAIN}`, audience: env.ACCESS_AUD })
    return true
  } catch {
    return false
  }
}

// ---------- responses ----------

function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  })
}

const error = (status: number, message: string) => json({ error: message }, status)

function toPublicImage(env: Env, it: ImagesDoc['items'][number]): PublicImage {
  return { id: it.id, src: imageUrl(env.IMG_BASE, it.id), thumb: imageUrl(env.IMG_BASE, it.id, true), alt: it.alt }
}

function publicSobre(env: Env, s: SobreContent, images: ImagesDoc): PublicSobre {
  const known = new Set(images.items.map((i) => i.id))
  const url = (id: string) => (known.has(id) ? imageUrl(env.IMG_BASE, id) : '')
  return {
    hero: { kicker: s.hero.kicker, title: s.hero.title, image: url(s.hero.image.id), alt: s.hero.image.alt },
    intro: s.intro,
    sections: s.sections.map((x) => ({
      kicker: x.kicker,
      title: x.title,
      text: x.text,
      images: x.images.filter((i) => known.has(i.id)).map((i) => ({ src: url(i.id), alt: i.alt })),
      stats: x.stats.length ? x.stats : undefined,
      tags: x.tags.length ? x.tags : undefined,
      checklist: x.checklist.length ? x.checklist : undefined,
      cta: x.cta ?? undefined,
    })),
    strip: s.strip.filter((id) => known.has(id)).map(url),
  }
}

function siteData(env: Env, events: EventsDoc, images: ImagesDoc, pages: PagesDoc): SiteData {
  const newest = [...images.items].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  return {
    events: publicEvents(events, images, azoresNow(), env.IMG_BASE),
    hero: newest.filter((i) => i.hero).map((i) => toPublicImage(env, i)),
    albums: images.albums
      .map((a) => ({ ...a, items: newest.filter((i) => i.album === a.slug).map((i) => toPublicImage(env, i)) }))
      .filter((a) => a.items.length > 0),
    slots: Object.fromEntries(
      Object.entries(images.slots ?? {})
        .filter(([, id]) => images.items.some((i) => i.id === id))
        .map(([key, id]) => [key, imageUrl(env.IMG_BASE, id)]),
    ),
    pages: { sobre: pages.sobre ? publicSobre(env, pages.sobre, images) : undefined },
  }
}

function adminState(env: Env, events: EventsDoc, images: ImagesDoc, pages: PagesDoc): AdminState {
  return { events, images, pages, upcoming: adminEvents(events, images, azoresNow(), env.IMG_BASE), imgBase: env.IMG_BASE }
}

// ---------- admin API ----------

async function readJson(req: Request): Promise<unknown> {
  if (!req.headers.get('content-type')?.includes('application/json')) throw new BadRequest('expected JSON')
  try {
    return await req.json()
  } catch {
    throw new BadRequest('invalid JSON')
  }
}

async function admin(req: Request, env: Env, path: string): Promise<Response> {
  if (!(await isAdmin(req, env))) return error(401, 'not signed in')
  const pages = await loadPages(env)
  const state = (events: EventsDoc, images: ImagesDoc, p: PagesDoc = pages) => adminState(env, events, images, p)

  if (path === 'state' && req.method === 'GET') {
    const [events, images] = await Promise.all([loadEvents(env), loadImages(env)])
    const before = structuredClone(events)
    if (settle(events, images, azoresNow())) await save(env, EVENTS_KEY, events, before)
    return json(state(events, images))
  }

  if (path === 'events' && req.method === 'PUT') {
    const [stored, images] = await Promise.all([loadEvents(env), loadImages(env)])
    const doc = parseEventsDoc(await readJson(req))
    if (doc.version !== stored.version) return json({ error: 'changed elsewhere', state: state(stored, images) }, 409)
    const now = azoresNow()
    moveWeekday(doc, stored.weekly.weekday, now)
    settle(doc, images, now)
    await save(env, EVENTS_KEY, doc, stored)
    return json(state(doc, images))
  }

  if (path === 'images' && req.method === 'PUT') {
    const [events, stored] = await Promise.all([loadEvents(env), loadImages(env)])
    const doc = parseImagesDoc(await readJson(req))
    if (doc.version !== stored.version) return json({ error: 'changed elsewhere', state: state(events, stored) }, 409)
    await save(env, IMAGES_KEY, doc, stored)
    return json(state(events, doc))
  }

  if (path === 'pages' && req.method === 'PUT') {
    const [events, images] = await Promise.all([loadEvents(env), loadImages(env)])
    const doc = parsePagesDoc(await readJson(req))
    if (doc.version !== pages.version) return json({ error: 'changed elsewhere', state: state(events, images) }, 409)
    await save(env, PAGES_KEY, doc, pages)
    return json(state(events, images, doc))
  }

  // PUT /api/admin/upload/<id> or <id>-t (thumbnail): the file body, already resized in the browser.
  const upload = path.match(/^upload\/([a-z0-9]+)(-t)?$/)
  if (upload && req.method === 'PUT') {
    if (!isImageId(upload[1])) return error(400, 'invalid id')
    const type = req.headers.get('content-type') ?? ''
    if (!UPLOAD_TYPES.includes(type)) return error(415, 'expected a WebP or JPEG image')
    const body = await req.arrayBuffer()
    if (!body.byteLength || body.byteLength > MAX_UPLOAD) return error(413, 'file too large')
    await env.IMAGES.put(`${upload[1]}${upload[2] ?? ''}`, body, { httpMetadata: { contentType: type } })
    return json({ ok: true })
  }

  // DELETE /api/admin/images/<id>: removes the files and the library entry.
  const del = path.match(/^images\/([a-z0-9-]+)$/)
  if (del && req.method === 'DELETE') {
    const [events, stored] = await Promise.all([loadEvents(env), loadImages(env)])
    const doc: ImagesDoc = structuredClone(stored)
    doc.items = doc.items.filter((i) => i.id !== del[1])
    doc.slots = Object.fromEntries(Object.entries(doc.slots ?? {}).filter(([, id]) => id !== del[1]))
    await env.IMAGES.delete([del[1], `${del[1]}-t`])
    if (doc.items.length !== stored.items.length) await save(env, IMAGES_KEY, doc, stored)
    return json(state(events, doc))
  }

  return error(404, 'not found')
}

// ---------- entry ----------

export default {
  async fetch(req, env, ctx): Promise<Response> {
    const url = new URL(req.url)
    try {
      if (url.pathname === '/api/site' && req.method === 'GET') {
        const [events, images, pages] = await Promise.all([loadEvents(env), loadImages(env), loadPages(env)])
        return json(siteData(env, events, images, pages), 200, { 'cache-control': 'public, max-age=60' })
      }

      if (url.pathname.startsWith('/api/admin/')) return await admin(req, env, url.pathname.slice('/api/admin/'.length))

      const img = url.pathname.match(/^\/img\/([a-z0-9]+(?:-t)?)$/)
      if (img && req.method === 'GET') {
        const cache = caches.default
        const hit = await cache.match(req)
        if (hit) return hit
        const obj = await env.IMAGES.get(img[1])
        if (!obj) return new Response('Not found', { status: 404 })
        const res = new Response(obj.body, {
          headers: { 'content-type': obj.httpMetadata?.contentType ?? 'image/webp', 'cache-control': 'public, max-age=31536000, immutable', etag: obj.httpEtag },
        })
        ctx.waitUntil(cache.put(req, res.clone()))
        return res
      }

      if (url.pathname.startsWith('/api/')) return error(404, 'not found')
      return env.ASSETS.fetch(req)
    } catch (err) {
      if (err instanceof BadRequest) return error(400, err.message)
      console.error(err)
      return error(500, 'server error')
    }
  },

  /** Daily: drop past events and lock in the coming weekly games. */
  async scheduled(_event, env): Promise<void> {
    const [events, images] = await Promise.all([loadEvents(env), loadImages(env)])
    const before = structuredClone(events)
    if (settle(events, images, azoresNow())) await save(env, EVENTS_KEY, events, before)
  },
} satisfies ExportedHandler<Env>
