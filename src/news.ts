/**
 * What changed for the people who use the app, newest version first. The texts are in
 * `news.items` of src/i18n. Add a version for each update that brings something visible.
 */
export interface Release {
  /** Goes up by one each time. Browsers remember the last one shown: never reuse or change it. */
  id: number
  /** Day it came out, YYYY-MM-DD. */
  date: string
  items: string[]
}

export const RELEASES: Release[] = [
  { id: 4, date: '2026-12-30', items: ['walker', 'walkOn', 'contours', 'fullscreen'] },
  { id: 3, date: '2026-12-29', items: ['bigMap', 'criteria', 'groups', 'menu', 'figures', 'sliders', 'pins', 'info', 'actions'] },
  { id: 2, date: '2026-12-28', items: ['equipment', 'bridgeVoid', 'saveAgain', 'settingsKept', 'phone'] },
  { id: 1, date: '2026-12-27', items: ['offline', 'calculation', 'zoom'] },
]

const KEY = 'news'

/**
 * Versions to present on opening. Nothing on a first visit, where everything is new. Someone
 * who came before versions were remembered only gets the latest one.
 */
export function unseenReleases(seen: string | null, returning: boolean, releases = RELEASES): Release[] {
  if (seen === null) return returning ? releases.slice(0, 1) : []
  return releases.filter((r) => r.id > Number(seen))
}

export const markSeen = () => localStorage.setItem(KEY, String(RELEASES[0]!.id))

/** Call it once, on opening: later, the service worker also controls the page of a first visit. */
export function takeNews(): Release[] {
  const returning = localStorage.getItem('locale') !== null || !!navigator.serviceWorker?.controller
  const news = unseenReleases(localStorage.getItem(KEY), returning)
  // A first visit is remembered at once; news only when the person closes them
  if (!news.length) markSeen()
  return news
}
