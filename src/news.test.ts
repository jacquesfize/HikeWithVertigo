import { beforeEach, describe, expect, it } from 'vitest'
import { en } from './i18n/en'
import { fr } from './i18n/fr'
import { markSeen, RELEASES, takeNews, unseenReleases } from './news'

const releases = [3, 2, 1].map((id) => ({ id, date: '2026-01-01', items: [] }))
const ids = (seen: string | null, returning: boolean) => unseenReleases(seen, returning, releases).map((r) => r.id)

describe('news', () => {
  beforeEach(() => localStorage.clear())

  it('shows every version missed since the last visit', () => {
    expect(ids('1', true)).toEqual([3, 2])
    expect(ids('3', true)).toEqual([])
  })

  it('shows nothing on a first visit, and the latest version to someone who came before', () => {
    expect(ids(null, false)).toEqual([])
    expect(ids(null, true)).toEqual([3])
  })

  it('comes back until it is closed, then stays away', () => {
    localStorage.setItem('news', '0')
    expect(takeNews()).toEqual(RELEASES)
    expect(takeNews()).toEqual(RELEASES)
    markSeen()
    expect(takeNews()).toEqual([])
  })

  it('remembers a first visit, so that only the next update is announced', () => {
    expect(takeNews()).toEqual([])
    expect(localStorage.getItem('news')).toBe(String(RELEASES[0]!.id))
  })

  it('lists versions newest first, each with its texts', () => {
    RELEASES.forEach((r, i) => {
      expect(r.id).toBe(RELEASES.length - i)
      expect(r.date <= (RELEASES[i - 1]?.date ?? r.date)).toBe(true)
      expect(new Date(r.date).toISOString().slice(0, 10)).toBe(r.date)
    })
    const used = RELEASES.flatMap((r) => r.items).sort()
    expect(Object.keys(fr.news.items).sort()).toEqual(used)
    expect(Object.keys(en.news.items).sort()).toEqual(used)
  })
})
