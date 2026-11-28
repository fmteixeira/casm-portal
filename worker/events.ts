// Pure event logic: weekly occurrences, lock-in, pruning and the public/admin views.
// All dates and times are Azores wall-clock. "Now" is converted to Azores time once, with
// Intl, so daylight saving never needs handling anywhere else.

import type { AdminEvent, DateStr, EventsDoc, ImagesDoc, OneOffEvent, PublicEvent, Time, WeeklyGame } from '../shared/types'

export const TZ = 'Atlantic/Azores'
/** Weekly games are locked in this many occurrences ahead: everything the admin page lists. */
export const LOCK_AHEAD = 12
/** The site shows this many upcoming events. */
export const PUBLIC_LIMIT = 4
/** The admin page lists weekly games this many weeks ahead. */
export const ADMIN_WEEKS = 12

export type Now = { date: DateStr; time: Time }

export function azoresNow(at: Date = new Date()): Now {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00'
  return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}` }
}

export function addDays(date: DateStr, days: number): DateStr {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export function weekdayOf(date: DateStr): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay()
}

export function isOver(date: DateStr, end: Time, now: Now): boolean {
  return `${date} ${end}` <= `${now.date} ${now.time}`
}

/** The next `count` dates of the weekly rule that have not ended yet. */
export function ruleDates(doc: EventsDoc, now: Now, count: number): DateStr[] {
  const out: DateStr[] = []
  let d = addDays(now.date, (doc.weekly.weekday - weekdayOf(now.date) + 7) % 7)
  while (out.length < count) {
    if (!isOver(d, doc.weekly.end, now)) out.push(d)
    d = addDays(d, 7)
  }
  return out
}

export function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

export function eventSlug(date: DateStr, title: string): string {
  return [date, slugify(title)].filter(Boolean).join('-')
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/**
 * Draws from a shuffle bag: no repeats until the whole pool has been used. Items no longer in
 * the pool are dropped from the bag. A refill avoids starting with the item just drawn.
 */
function draw(bag: string[], pool: string[], last: string, random: () => number): { item: string; bag: string[] } {
  if (pool.length === 0) return { item: '', bag: [] }
  let next = bag.filter((x) => pool.includes(x))
  if (next.length === 0) {
    next = shuffle(pool, random)
    if (next.length > 1 && next[0] === last) next.push(next.shift()!)
  }
  const [item, ...rest] = next
  return { item, bag: rest }
}

export function eventPool(images: ImagesDoc): string[] {
  return images.items.filter((i) => i.eventPool).map((i) => i.id)
}

const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']

/** The month-end title for a weekly game on `date`, or "" if it is not the month's last game or no title is set. */
export function monthEndTitle(doc: EventsDoc, date: DateStr): string {
  const template = doc.monthEndTitle ?? ''
  if (!template.trim() || addDays(date, 7).slice(0, 7) === date.slice(0, 7)) return ''
  return template.replaceAll('{mês}', MONTHS[Number(date.slice(5, 7)) - 1])
}

/**
 * Locks in the next LOCK_AHEAD weekly games: draws a title and image for each one that has none.
 * An empty title or image means the pool was empty at the time; it is drawn once the pool has
 * items. Returns true if it changed `doc`.
 */
export function lockIn(doc: EventsDoc, images: ImagesDoc, now: Now, random: () => number = Math.random): boolean {
  const pool = eventPool(images)
  let changed = false
  let lastTitle = ''
  let lastImage = ''
  for (const date of ruleDates(doc, now, LOCK_AHEAD)) {
    const game = doc.weeklyGames[date] ?? { title: '', image: '' }
    if (!doc.weeklyGames[date]) {
      doc.weeklyGames[date] = game
      changed = true
    }
    // The month's last game takes the month-end title; a game that no longer is the last one
    // (after a weekday change, or with the title cleared) goes back to drawing from the list.
    const monthly = monthEndTitle(doc, date)
    if (!game.edited && monthly && game.title !== monthly) {
      game.title = monthly
      game.monthEnd = true
      changed = true
    } else if (!game.edited && !monthly && game.monthEnd) {
      game.title = ''
      delete game.monthEnd
      changed = true
    }
    if (!game.title && !game.edited && doc.titles.length) {
      const t = draw(doc.titleBag, doc.titles, lastTitle, random)
      doc.titleBag = t.bag
      game.title = t.item
      changed = true
    }
    if (!game.image && !game.edited && pool.length) {
      const i = draw(doc.imageBag, pool, lastImage, random)
      doc.imageBag = i.bag
      game.image = i.item
      changed = true
    }
    if (!game.monthEnd) lastTitle = game.title
    lastImage = game.image
  }
  return changed
}

/** Drops weekly games and one-off events that are over. */
export function prune(doc: EventsDoc, now: Now): boolean {
  let changed = false
  for (const [date, game] of Object.entries(doc.weeklyGames)) {
    if (isOver(date, game.end ?? doc.weekly.end, now)) {
      delete doc.weeklyGames[date]
      changed = true
    }
  }
  const events = doc.events.filter((e) => !isOver(e.date, e.end, now))
  if (events.length !== doc.events.length) changed = true
  doc.events = events
  return changed
}

/**
 * Applies a new weekly rule. If the weekday changed, the not-yet-edited future games move to the
 * new dates in order, keeping their titles and images. Edited games stay on their own dates.
 */
export function moveWeekday(doc: EventsDoc, oldWeekday: number, now: Now): void {
  if (doc.weekly.weekday === oldWeekday) return
  const moving = Object.entries(doc.weeklyGames)
    .filter(([, g]) => !g.edited)
    .sort(([a], [b]) => a.localeCompare(b))
  for (const [date] of moving) delete doc.weeklyGames[date]
  // Dates already taken by edited games are skipped, so no moving game is lost.
  const taken = Object.keys(doc.weeklyGames).length
  const free = ruleDates(doc, now, moving.length + taken).filter((d) => !doc.weeklyGames[d])
  moving.forEach(([, game], i) => {
    doc.weeklyGames[free[i]] = game
  })
}

/** Normalizes a saved doc: prune past events, then lock in upcoming weekly games. */
export function settle(doc: EventsDoc, images: ImagesDoc, now: Now): boolean {
  const pruned = prune(doc, now)
  const locked = lockIn(doc, images, now)
  return pruned || locked
}

function hash(text: string): number {
  let h = 0
  for (const c of text) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return h
}

type Resolved = Omit<AdminEvent, 'image'> & { imageId: string }

/** Every upcoming event (weekly games over `weeks` weeks, plus one-offs), cancelled ones included. */
function upcoming(doc: EventsDoc, images: ImagesDoc, now: Now, weeks: number): Resolved[] {
  const pool = eventPool(images)
  const known = new Set(images.items.map((i) => i.id))
  const fallbackImage = (seed: string) => (pool.length ? pool[hash(seed) % pool.length] : '')
  const out: Resolved[] = []

  const ruleSet = new Set(ruleDates(doc, now, weeks))
  const dates = new Set([...ruleSet, ...Object.keys(doc.weeklyGames).filter((d) => doc.weeklyGames[d].edited)])
  for (const date of dates) {
    const game: WeeklyGame | undefined = doc.weeklyGames[date]
    const end = game?.end ?? doc.weekly.end
    if (isOver(date, end, now)) continue
    const title =
      game?.title || monthEndTitle(doc, date) || (!game && doc.titles.length ? doc.titles[hash(date) % doc.titles.length] : doc.weekly.type)
    const imageId = game?.image && known.has(game.image) ? game.image : fallbackImage(date)
    out.push({
      key: date,
      kind: 'weekly',
      slug: eventSlug(date, title),
      date,
      start: game?.start ?? doc.weekly.start,
      end,
      title,
      imageId,
      location: game?.location ?? doc.weekly.location,
      type: doc.weekly.type,
      summary: game?.summary ?? doc.weekly.summary,
      status: !game ? 'pending' : game.cancelled ? 'cancelled' : game.edited ? 'edited' : 'auto',
    })
  }

  for (const e of doc.events) {
    if (isOver(e.date, e.end, now)) continue
    out.push(oneOff(e, known.has(e.image) ? e.image : fallbackImage(e.id)))
  }

  return out.sort((a, b) => `${a.date} ${a.start}`.localeCompare(`${b.date} ${b.start}`))
}

function oneOff(e: OneOffEvent, imageId: string): Resolved {
  return {
    key: e.id,
    kind: 'oneoff',
    slug: eventSlug(e.date, e.title),
    date: e.date,
    start: e.start,
    end: e.end,
    title: e.title,
    imageId,
    location: e.location,
    type: e.type,
    summary: e.summary,
    status: 'edited',
  }
}

export function imageUrl(imgBase: string, id: string, thumb = false): string {
  return id ? `${imgBase}/${id}${thumb ? '-t' : ''}` : ''
}

export function publicEvents(doc: EventsDoc, images: ImagesDoc, now: Now, imgBase: string): PublicEvent[] {
  return upcoming(doc, images, now, PUBLIC_LIMIT + 8)
    .filter((e) => e.status !== 'cancelled')
    .slice(0, PUBLIC_LIMIT)
    .map(({ key: _key, imageId, status: _status, ...e }) => ({ ...e, image: imageUrl(imgBase, imageId) }))
}

export function adminEvents(doc: EventsDoc, images: ImagesDoc, now: Now, imgBase: string): AdminEvent[] {
  return upcoming(doc, images, now, ADMIN_WEEKS).map((e) => ({ ...e, image: imageUrl(imgBase, e.imageId, true) }))
}

export function defaultEventsDoc(): EventsDoc {
  return {
    version: 0,
    weekly: {
      weekday: 0,
      start: '09:00',
      end: '12:30',
      location: 'Campo do CASM',
      type: 'Jogo de domingo',
      summary: '',
    },
    titles: [],
    monthEndTitle: 'Operação Final de {mês}',
    titleBag: [],
    imageBag: [],
    weeklyGames: {},
    events: [],
  }
}

export function defaultImagesDoc(): ImagesDoc {
  return { version: 0, items: [], albums: [] }
}
