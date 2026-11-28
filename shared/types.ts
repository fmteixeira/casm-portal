// Data shapes shared by the Worker (worker/) and the site (src/).
// Stored in KV as two JSON documents: `events` (EventsDoc) and `images` (ImagesDoc).

/** HH:MM, 24h, Azores wall-clock time. */
export type Time = string
/** YYYY-MM-DD, Azores calendar date. */
export type DateStr = string

/** The recurring weekly game. Times are Azores wall-clock, so daylight saving never shifts them. */
export type Weekly = {
  /** 0 = Sunday ... 6 = Saturday */
  weekday: number
  start: Time
  end: Time
  location: string
  /** Label shown above the title, e.g. "Jogo de domingo". */
  type: string
  summary: string
}

/**
 * One weekly game, keyed by date in EventsDoc.weeklyGames. Created ("locked in") with a drawn
 * title and image once the date enters the lock-in horizon; never changes on its own after that.
 * Fields left undefined fall back to the weekly rule.
 */
export type WeeklyGame = {
  title: string
  /** ImageItem id, or "" for none. */
  image: string
  /** Changed by hand in the admin page. Edited games survive weekly-rule changes. */
  edited?: boolean
  /** The title came from EventsDoc.monthEndTitle (last game of the month). */
  monthEnd?: boolean
  cancelled?: boolean
  start?: Time
  end?: Time
  location?: string
  summary?: string
}

/** An event outside the weekly games: holidays, field cleaning, themed operations. */
export type OneOffEvent = {
  id: string
  date: DateStr
  start: Time
  end: Time
  title: string
  /** ImageItem id, or "" to draw one from the event pool. */
  image: string
  location: string
  type: string
  summary: string
}

export type EventsDoc = {
  version: number
  weekly: Weekly
  /** Title pool for weekly games. */
  titles: string[]
  /**
   * Title for the last weekly game of each month, with {mês} replaced by the month name
   * (e.g. "Operação Final de {mês}"). Empty: the last game draws from `titles` like the others.
   */
  monthEndTitle: string
  /** Shuffle bags: what is left to draw before the pool repeats. */
  titleBag: string[]
  imageBag: string[]
  weeklyGames: Record<DateStr, WeeklyGame>
  events: OneOffEvent[]
}

export type ImageItem = {
  id: string
  w: number
  h: number
  alt: string
  /** Album slug for the gallery, or "" when the photo is not in the gallery. */
  album: string
  /** Shown in the home page slideshow. */
  hero: boolean
  /** Can be drawn as an event's image. */
  eventPool: boolean
  createdAt: string
}

export type Album = { slug: string; title: string }

export type ImagesDoc = {
  version: number
  items: ImageItem[]
  albums: Album[]
  /**
   * Fixed page images swapped in the admin page: slot key -> ImageItem id. A slot key is
   * "<page>:<path>", e.g. "sobre:sections.1.images.0.src" (see pageSlots in src/content).
   * Slots not listed keep the image from content/.
   */
  slots?: Record<string, string>
}

// ---------- page content edited in the admin page (KV document `pages`) ----------

/** A photo from the library, by ImageItem id ("" for none). */
export type PageImage = { id: string; alt: string }

export type SobreSectionContent = {
  kicker: string
  title: string
  text: string
  images: PageImage[]
  stats: { value: string; label: string }[]
  tags: string[]
  checklist: string[]
  cta: { label: string; to: string } | null
}

export type SobreContent = {
  hero: { kicker: string; title: string; image: PageImage }
  intro: string
  sections: SobreSectionContent[]
  /** Library ids for the "Vê-nos em ação" photo strip. */
  strip: string[]
}

/** Pages edited in the admin page. A page not set here uses its copy from content/. */
export type PagesDoc = { version: number; sobre?: SobreContent }

/** The Sobre page as the site renders it (images resolved to URLs). Matches SobrePage in src/content. */
export type PublicSobre = {
  hero: { kicker: string; title: string; image: string; alt: string }
  intro: string
  sections: {
    kicker: string
    title: string
    text: string
    images?: { src: string; alt: string }[]
    stats?: { value: string; label: string }[]
    tags?: string[]
    checklist?: string[]
    cta?: { label: string; to: string }
  }[]
  strip: string[]
}

/** An event as the site shows it. */
export type PublicEvent = {
  slug: string
  kind: 'weekly' | 'oneoff'
  date: DateStr
  start: Time
  end: Time
  title: string
  /** Image URL, or "" for none. */
  image: string
  location: string
  type: string
  summary: string
}

export type PublicImage = { id: string; src: string; thumb: string; alt: string }

/** Everything the site loads from GET /api/site. */
export type SiteData = {
  events: PublicEvent[]
  hero: PublicImage[]
  albums: { slug: string; title: string; items: PublicImage[] }[]
  /** Page image slot key -> image URL, for slots swapped in the admin page. */
  slots: Record<string, string>
  /** Pages edited in the admin page; missing ones use content/. */
  pages: { sobre?: PublicSobre }
}

/** An upcoming event as the admin page lists it. */
export type AdminEvent = PublicEvent & {
  /** The weeklyGames date or the one-off id. */
  key: string
  imageId: string
  status: 'auto' | 'edited' | 'cancelled' | 'pending'
}

export type AdminState = {
  events: EventsDoc
  images: ImagesDoc
  pages: PagesDoc
  upcoming: AdminEvent[]
  imgBase: string
}
