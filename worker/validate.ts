// Checks documents sent by the admin page before they are saved. Throws BadRequest on bad input.

import type { Album, EventsDoc, ImageItem, ImagesDoc, OneOffEvent, PageImage, PagesDoc, SobreContent, SobreSectionContent, Weekly, WeeklyGame } from '../shared/types'

export class BadRequest extends Error {}

const DATE = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const ID = /^[a-z0-9-]{1,64}$/
const SLOT = /^[a-zA-Z]{1,40}:[a-zA-Z0-9.]{1,120}$/

type Obj = Record<string, unknown>

function obj(v: unknown, what: string): Obj {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new BadRequest(`${what}: expected an object`)
  return v as Obj
}

function str(v: unknown, what: string, max = 2000): string {
  if (typeof v !== 'string') throw new BadRequest(`${what}: expected text`)
  if (v.length > max) throw new BadRequest(`${what}: too long`)
  return v.trim()
}

function optStr(v: unknown, what: string, max?: number): string | undefined {
  return v === undefined ? undefined : str(v, what, max)
}

function match(v: unknown, re: RegExp, what: string): string {
  const s = str(v, what, 64)
  if (!re.test(s)) throw new BadRequest(`${what}: invalid value "${s}"`)
  return s
}

function optMatch(v: unknown, re: RegExp, what: string): string | undefined {
  return v === undefined ? undefined : match(v, re, what)
}

function bool(v: unknown): boolean {
  return v === true
}

function arr(v: unknown, what: string, max = 1000): unknown[] {
  if (!Array.isArray(v)) throw new BadRequest(`${what}: expected a list`)
  if (v.length > max) throw new BadRequest(`${what}: too many items`)
  return v
}

function ids(v: unknown, what: string): string[] {
  return arr(v, what).map((x, i) => match(x, ID, `${what}[${i}]`))
}

function imageRef(v: unknown, what: string): string {
  const s = str(v, what, 64)
  if (s && !ID.test(s)) throw new BadRequest(`${what}: invalid image id`)
  return s
}

function checkRange(start: string, end: string, what: string) {
  if (end <= start) throw new BadRequest(`${what}: end time must be after start time`)
}

function weekly(v: unknown): Weekly {
  const o = obj(v, 'weekly')
  const w: Weekly = {
    weekday: Number(o.weekday),
    start: match(o.start, TIME, 'weekly.start'),
    end: match(o.end, TIME, 'weekly.end'),
    location: str(o.location, 'weekly.location', 200),
    type: str(o.type, 'weekly.type', 80),
    summary: str(o.summary, 'weekly.summary'),
  }
  if (!Number.isInteger(w.weekday) || w.weekday < 0 || w.weekday > 6) throw new BadRequest('weekly.weekday: 0-6')
  checkRange(w.start, w.end, 'weekly')
  return w
}

function weeklyGame(v: unknown, date: string): WeeklyGame {
  const o = obj(v, `weeklyGames.${date}`)
  const g: WeeklyGame = { title: str(o.title, `${date}.title`, 120), image: imageRef(o.image, `${date}.image`) }
  if (bool(o.edited)) g.edited = true
  if (bool(o.cancelled)) g.cancelled = true
  if (bool(o.monthEnd)) g.monthEnd = true
  const start = optMatch(o.start, TIME, `${date}.start`)
  const end = optMatch(o.end, TIME, `${date}.end`)
  const location = optStr(o.location, `${date}.location`, 200)
  const summary = optStr(o.summary, `${date}.summary`)
  if (start !== undefined) g.start = start
  if (end !== undefined) g.end = end
  if (location !== undefined) g.location = location
  if (summary !== undefined) g.summary = summary
  if (start && end) checkRange(start, end, date)
  return g
}

function oneOff(v: unknown, i: number): OneOffEvent {
  const o = obj(v, `events[${i}]`)
  const e: OneOffEvent = {
    id: match(o.id, ID, `events[${i}].id`),
    date: match(o.date, DATE, `events[${i}].date`),
    start: match(o.start, TIME, `events[${i}].start`),
    end: match(o.end, TIME, `events[${i}].end`),
    title: str(o.title, `events[${i}].title`, 120),
    image: imageRef(o.image, `events[${i}].image`),
    location: str(o.location, `events[${i}].location`, 200),
    type: str(o.type, `events[${i}].type`, 80),
    summary: str(o.summary, `events[${i}].summary`),
  }
  if (!e.title) throw new BadRequest(`events[${i}]: title is required`)
  checkRange(e.start, e.end, `events[${i}]`)
  return e
}

export function parseEventsDoc(v: unknown): EventsDoc {
  const o = obj(v, 'events doc')
  const games = obj(o.weeklyGames, 'weeklyGames')
  const weeklyGames: Record<string, WeeklyGame> = {}
  for (const [date, g] of Object.entries(games)) {
    if (!DATE.test(date)) throw new BadRequest(`weeklyGames: invalid date "${date}"`)
    weeklyGames[date] = weeklyGame(g, date)
  }
  const events = arr(o.events, 'events', 500).map(oneOff)
  if (new Set(events.map((e) => e.id)).size !== events.length) throw new BadRequest('events: duplicate id')
  return {
    version: Number(o.version) || 0,
    weekly: weekly(o.weekly),
    titles: [...new Set(arr(o.titles, 'titles').map((t, i) => str(t, `titles[${i}]`, 120)).filter(Boolean))],
    monthEndTitle: o.monthEndTitle === undefined ? '' : str(o.monthEndTitle, 'monthEndTitle', 120),
    titleBag: arr(o.titleBag, 'titleBag').map((t, i) => str(t, `titleBag[${i}]`, 120)),
    imageBag: ids(o.imageBag, 'imageBag'),
    weeklyGames,
    events,
  }
}

function image(v: unknown, i: number): ImageItem {
  const o = obj(v, `items[${i}]`)
  return {
    id: match(o.id, ID, `items[${i}].id`),
    w: Math.max(0, Math.round(Number(o.w) || 0)),
    h: Math.max(0, Math.round(Number(o.h) || 0)),
    alt: str(o.alt, `items[${i}].alt`, 300),
    album: o.album ? match(o.album, ID, `items[${i}].album`) : '',
    hero: bool(o.hero),
    eventPool: bool(o.eventPool),
    createdAt: str(o.createdAt, `items[${i}].createdAt`, 40),
  }
}

function album(v: unknown, i: number): Album {
  const o = obj(v, `albums[${i}]`)
  const a = { slug: match(o.slug, ID, `albums[${i}].slug`), title: str(o.title, `albums[${i}].title`, 120) }
  if (!a.title) throw new BadRequest(`albums[${i}]: title is required`)
  return a
}

export function parseImagesDoc(v: unknown): ImagesDoc {
  const o = obj(v, 'images doc')
  const items = arr(o.items, 'items', 5000).map(image)
  const albums = arr(o.albums, 'albums', 200).map(album)
  if (new Set(items.map((x) => x.id)).size !== items.length) throw new BadRequest('items: duplicate id')
  if (new Set(albums.map((x) => x.slug)).size !== albums.length) throw new BadRequest('albums: duplicate slug')
  const slugs = new Set(albums.map((a) => a.slug))
  for (const it of items) if (it.album && !slugs.has(it.album)) it.album = ''
  const ids = new Set(items.map((i) => i.id))
  const slots: Record<string, string> = {}
  const rawSlots = o.slots === undefined ? {} : obj(o.slots, 'slots')
  if (Object.keys(rawSlots).length > 300) throw new BadRequest('slots: too many')
  for (const [key, id] of Object.entries(rawSlots)) {
    if (!SLOT.test(key)) throw new BadRequest(`slots: invalid key "${key}"`)
    const value = str(id, `slots.${key}`, 64)
    if (ids.has(value)) slots[key] = value
  }
  return { version: Number(o.version) || 0, items, albums, slots }
}

export const isImageId = (s: string) => ID.test(s)

function pageImage(v: unknown, what: string): PageImage {
  const o = obj(v, what)
  return { id: imageRef(o.id, `${what}.id`), alt: str(o.alt, `${what}.alt`, 300) }
}

function strings(v: unknown, what: string, max: number): string[] {
  return arr(v, what, 50).map((x, i) => str(x, `${what}[${i}]`, max)).filter(Boolean)
}

/** Internal path ("/sobre") or http(s)/mailto/tel link. */
function link(v: unknown, what: string): string {
  const s = str(v, what, 300)
  if (!/^(\/[^\s]*|https?:\/\/\S+|mailto:\S+|tel:\S+)$/.test(s)) throw new BadRequest(`${what}: invalid link "${s}"`)
  return s
}

function sobreSection(v: unknown, i: number): SobreSectionContent {
  const w = `sections[${i}]`
  const o = obj(v, w)
  const cta = o.cta === null || o.cta === undefined ? null : obj(o.cta, `${w}.cta`)
  return {
    kicker: str(o.kicker, `${w}.kicker`, 80),
    title: str(o.title, `${w}.title`, 160),
    text: str(o.text, `${w}.text`, 4000),
    images: arr(o.images, `${w}.images`, 2).map((x, j) => pageImage(x, `${w}.images[${j}]`)).filter((x) => x.id),
    stats: arr(o.stats, `${w}.stats`, 6)
      .map((x, j) => obj(x, `${w}.stats[${j}]`))
      .map((x, j) => ({ value: str(x.value, `${w}.stats[${j}].value`, 40), label: str(x.label, `${w}.stats[${j}].label`, 80) }))
      .filter((x) => x.value || x.label),
    tags: strings(o.tags, `${w}.tags`, 60),
    checklist: strings(o.checklist, `${w}.checklist`, 300),
    cta: cta && str(cta.label, `${w}.cta.label`, 80) ? { label: str(cta.label, `${w}.cta.label`, 80), to: link(cta.to, `${w}.cta.to`) } : null,
  }
}

function sobre(v: unknown): SobreContent {
  const o = obj(v, 'sobre')
  const hero = obj(o.hero, 'sobre.hero')
  return {
    hero: { kicker: str(hero.kicker, 'hero.kicker', 80), title: str(hero.title, 'hero.title', 120), image: pageImage(hero.image, 'hero.image') },
    intro: str(o.intro, 'intro', 2000),
    sections: arr(o.sections, 'sections', 30).map(sobreSection),
    strip: arr(o.strip, 'strip', 12).map((x, i) => imageRef(x, `strip[${i}]`)).filter(Boolean),
  }
}

export function parsePagesDoc(v: unknown): PagesDoc {
  const o = obj(v, 'pages doc')
  const doc: PagesDoc = { version: Number(o.version) || 0 }
  if (o.sobre !== undefined && o.sobre !== null) doc.sobre = sobre(o.sobre)
  return doc
}
