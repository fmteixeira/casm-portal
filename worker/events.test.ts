import { describe, expect, it } from 'vitest'
import type { ImagesDoc } from '../shared/types'
import {
  adminEvents,
  azoresNow,
  defaultEventsDoc,
  defaultImagesDoc,
  lockIn,
  monthEndTitle,
  moveWeekday,
  prune,
  publicEvents,
  ruleDates,
  settle,
  slugify,
} from './events'

function images(ids: string[]): ImagesDoc {
  return {
    ...defaultImagesDoc(),
    items: ids.map((id) => ({ id, w: 1, h: 1, alt: '', album: '', hero: false, eventPool: true, createdAt: '' })),
  }
}

describe('azoresNow', () => {
  it('uses Azores winter time (UTC-1)', () => {
    expect(azoresNow(new Date('2026-01-11T10:00:00Z'))).toEqual({ date: '2026-01-11', time: '09:00' })
  })
  it('uses Azores summer time (UTC+0)', () => {
    expect(azoresNow(new Date('2026-07-12T09:00:00Z'))).toEqual({ date: '2026-07-12', time: '09:00' })
  })
  it('handles the date change around midnight', () => {
    expect(azoresNow(new Date('2026-01-12T00:30:00Z'))).toEqual({ date: '2026-01-11', time: '23:30' })
  })
})

describe('ruleDates', () => {
  const doc = defaultEventsDoc() // Sundays 09:00-12:30
  it('lists coming Sundays from a weekday', () => {
    expect(ruleDates(doc, { date: '2026-11-25', time: '10:00' }, 3)).toEqual(['2026-11-29', '2026-12-06', '2026-12-13'])
  })
  it('keeps today while the game is running', () => {
    expect(ruleDates(doc, { date: '2026-11-29', time: '12:00' }, 1)).toEqual(['2026-11-29'])
  })
  it('skips today once the game has ended', () => {
    expect(ruleDates(doc, { date: '2026-11-29', time: '12:30' }, 1)).toEqual(['2026-12-06'])
  })
})

describe('lockIn', () => {
  const now = { date: '2026-11-25', time: '10:00' }

  it('locks 12 games, drawing titles without repeats until the pool is used up', () => {
    const doc = defaultEventsDoc()
    doc.monthEndTitle = ''
    doc.titles = ['A', 'B', 'C', 'D']
    expect(lockIn(doc, images(['x', 'y']), now)).toBe(true)
    const titles = Object.values(doc.weeklyGames).map((g) => g.title)
    expect(titles).toHaveLength(12)
    expect(new Set(titles.slice(0, 4)).size).toBe(4)
    expect(new Set(titles.slice(4, 8)).size).toBe(4)
    for (let i = 1; i < titles.length; i++) expect(titles[i]).not.toBe(titles[i - 1])
  })

  it('never changes a locked game', () => {
    const doc = defaultEventsDoc()
    doc.titles = ['A', 'B']
    doc.weeklyGames['2026-11-29'] = { title: 'Mine', image: 'x', edited: true }
    lockIn(doc, images(['x', 'y']), now)
    expect(doc.weeklyGames['2026-11-29']).toEqual({ title: 'Mine', image: 'x', edited: true })
    expect(lockIn(doc, images(['x', 'y']), now)).toBe(false)
  })

  it('leaves title and image empty while the pools are empty, and fills them later', () => {
    const doc = defaultEventsDoc()
    doc.monthEndTitle = ''
    lockIn(doc, defaultImagesDoc(), now)
    expect(doc.weeklyGames['2026-11-29']).toEqual({ title: '', image: '' })
    expect(publicEvents(doc, defaultImagesDoc(), now, '/img')[0].title).toBe('Jogo de domingo')
    doc.titles = ['A']
    expect(lockIn(doc, images(['x']), now)).toBe(true)
    expect(doc.weeklyGames['2026-11-29']).toEqual({ title: 'A', image: 'x' })
  })
})

describe('month-end title', () => {
  const now = { date: '2026-11-25', time: '10:00' }

  it('names the last weekly game of each month from the template', () => {
    const doc = defaultEventsDoc()
    doc.titles = ['A', 'B', 'C']
    lockIn(doc, images(['x']), now)
    expect(doc.weeklyGames['2026-11-29']).toMatchObject({ title: 'Operação Final de Novembro', monthEnd: true })
    expect(doc.weeklyGames['2026-12-27'].title).toBe('Operação Final de Dezembro')
    expect(['A', 'B', 'C']).toContain(doc.weeklyGames['2026-12-20'].title)
  })

  it('goes back to the list when the template is cleared, and leaves edited games alone', () => {
    const doc = defaultEventsDoc()
    doc.titles = ['A']
    lockIn(doc, images(['x']), now)
    doc.weeklyGames['2026-12-27'] = { title: 'Natal', image: 'x', edited: true }
    doc.monthEndTitle = ''
    lockIn(doc, images(['x']), now)
    expect(doc.weeklyGames['2026-11-29']).toEqual({ title: 'A', image: 'x' })
    expect(doc.weeklyGames['2026-12-27'].title).toBe('Natal')
  })

  it('is empty for games that are not the last of the month', () => {
    expect(monthEndTitle(defaultEventsDoc(), '2026-12-20')).toBe('')
  })
})

describe('prune', () => {
  it('drops ended games and one-off events', () => {
    const doc = defaultEventsDoc()
    doc.weeklyGames['2026-11-22'] = { title: 'old', image: '' }
    doc.weeklyGames['2026-11-29'] = { title: 'new', image: '' }
    doc.events = [
      { id: 'a', date: '2026-11-25', start: '09:00', end: '10:00', title: 'past', image: '', location: '', type: '', summary: '' },
      { id: 'b', date: '2026-11-25', start: '17:00', end: '18:00', title: 'later', image: '', location: '', type: '', summary: '' },
    ]
    prune(doc, { date: '2026-11-25', time: '12:00' })
    expect(Object.keys(doc.weeklyGames)).toEqual(['2026-11-29'])
    expect(doc.events.map((e) => e.id)).toEqual(['b'])
  })
})

describe('moveWeekday', () => {
  it('moves unedited games to the new weekday in order and keeps edited ones', () => {
    const now = { date: '2026-11-25', time: '10:00' }
    const doc = defaultEventsDoc()
    doc.weeklyGames = {
      '2026-11-29': { title: 'A', image: '' },
      '2026-12-06': { title: 'B', image: '', edited: true },
      '2026-12-13': { title: 'C', image: '' },
    }
    doc.weekly.weekday = 6 // Saturday
    moveWeekday(doc, 0, now)
    expect(doc.weeklyGames).toEqual({
      '2026-11-28': { title: 'A', image: '' },
      '2026-12-05': { title: 'C', image: '' },
      '2026-12-06': { title: 'B', image: '', edited: true },
    })
  })
})

describe('moveWeekday onto an edited game', () => {
  it('skips dates taken by edited games instead of dropping a game', () => {
    const now = { date: '2026-11-25', time: '10:00' }
    const doc = defaultEventsDoc()
    doc.weekly.weekday = 6
    doc.weeklyGames = {
      '2026-11-29': { title: 'Edited', image: '', edited: true },
      '2026-12-05': { title: 'A', image: '' },
      '2026-12-12': { title: 'B', image: '' },
    }
    doc.weekly.weekday = 0
    moveWeekday(doc, 6, now)
    expect(doc.weeklyGames).toEqual({
      '2026-11-29': { title: 'Edited', image: '', edited: true },
      '2026-12-06': { title: 'A', image: '' },
      '2026-12-13': { title: 'B', image: '' },
    })
  })
})

describe('publicEvents', () => {
  it('shows the next 4 events, merging one-offs and skipping cancelled games', () => {
    const now = { date: '2026-11-25', time: '10:00' }
    const doc = defaultEventsDoc()
    doc.monthEndTitle = ''
    doc.titles = ['Operação Teste']
    settle(doc, images(['x']), now)
    doc.weeklyGames['2026-12-06'].cancelled = true
    doc.events = [
      { id: 'limpeza', date: '2026-12-08', start: '10:00', end: '13:00', title: 'Limpeza do campo', image: '', location: 'Campo', type: 'Outros', summary: '' },
    ]
    const out = publicEvents(doc, images(['x']), now, '/img')
    expect(out.map((e) => e.date)).toEqual(['2026-11-29', '2026-12-08', '2026-12-13', '2026-12-20'])
    expect(out[0]).toMatchObject({ slug: '2026-11-29-operacao-teste', start: '09:00', end: '12:30', image: '/img/x' })
    expect(adminEvents(doc, images(['x']), now, '/img').find((e) => e.date === '2026-12-06')?.status).toBe('cancelled')
  })
})

describe('slugify', () => {
  it('strips accents and punctuation', () => {
    expect(slugify('Operação Pedreira: Noite!')).toBe('operacao-pedreira-noite')
  })
})
