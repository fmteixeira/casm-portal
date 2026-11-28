// Live content from the Worker (GET /api/site): events, home slideshow and gallery.
// Fetched once per visit, starting before React renders (index.html also preloads it).

import { useMemo, useSyncExternalStore } from 'react'
import type { PublicEvent, SiteData } from '../../shared/types'
import { albums as repoAlbums, pages, pageSlots, setPath, type Album, type EventItem, type GalleryItem, type PageName, type Pages } from '.'

type State = { data: SiteData | null; loading: boolean }

let state: State = { data: null, loading: true }
const listeners = new Set<() => void>()

fetch('/api/site')
  .then((r) => (r.ok ? (r.json() as Promise<SiteData>) : Promise.reject(new Error(`HTTP ${r.status}`))))
  .then((data) => (state = { data, loading: false }))
  .catch((err) => {
    console.warn('[content] /api/site failed', err)
    state = { data: null, loading: false }
  })
  .finally(() => listeners.forEach((l) => l()))

function useLive(): State {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
  )
}

function toEventItem(e: PublicEvent): EventItem {
  const [summary, ...body] = e.summary.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)
  return {
    slug: e.slug,
    title: e.title,
    date: e.date,
    time: `${e.start} – ${e.end}`,
    location: e.location,
    type: e.type,
    cover: e.image,
    summary,
    body,
  }
}

/** The next upcoming events (the Worker already limits them to 4). */
export function useEvents(): { events: EventItem[]; loading: boolean } {
  const { data, loading } = useLive()
  return { events: (data?.events ?? []).map(toEventItem), loading }
}

export type Slide = { image: string; imageWide?: string; alt: string }

/** Home slideshow images: the photos marked as hero, or `fallback` when there are none. */
export function useHeroSlides(fallback: Slide[]): { slides: Slide[]; loading: boolean } {
  const { data, loading } = useLive()
  if (loading) return { slides: [], loading }
  const live = data?.hero ?? []
  return { slides: live.length ? live.map((h) => ({ image: h.src, alt: h.alt })) : fallback, loading }
}

/** Gallery albums from the image library, or the repo's albums when the library has none yet. */
export function useAlbums(): { albums: Album[]; loading: boolean } {
  const { data, loading } = useLive()
  if (loading) return { albums: [], loading }
  const live = data?.albums ?? []
  if (!live.length) return { albums: repoAlbums, loading }
  return {
    albums: live.map((a) => ({
      slug: a.slug,
      title: a.title,
      items: a.items.map(
        (it): GalleryItem => ({ album: a.slug, id: it.id, src: it.src, thumb: it.thumb, poster: '', alt: it.alt, kind: 'foto' }),
      ),
    })),
    loading,
  }
}

/**
 * A page's copy with its swappable images applied. While the live data loads, those images are
 * empty (the striped placeholder shows), so a swapped photo never flashes the old one first.
 */
export function usePage<K extends PageName>(name: K): Pages[K] {
  const { data, loading } = useLive()
  return useMemo(() => {
    let page = pages[name]
    for (const slot of pageSlots) {
      if (slot.page !== name) continue
      const url = loading ? '' : data?.slots?.[slot.key]
      if (url !== undefined) page = setPath(page, slot.path, url)
    }
    return page
  }, [name, data, loading])
}

/**
 * The Sobre page: the version edited in the admin page if there is one, else content/ (with any
 * swapped images). `loading` is true until the live data arrives, so old text never flashes.
 */
export function useSobre(): { page: Pages['sobre']; loading: boolean } {
  const fallback = usePage('sobre')
  const { data, loading } = useLive()
  return { page: data?.pages?.sobre ?? fallback, loading }
}
