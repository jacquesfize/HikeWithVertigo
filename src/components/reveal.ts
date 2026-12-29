/**
 * Brings the 3D map into view after a section is picked elsewhere on the page. Only when panels
 * are stacked (same width as in App.vue): there the map would change unseen, off screen.
 */
export function revealMap() {
  if (!matchMedia('(width < 64rem)').matches) return
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  // "nearest" does not move a page that already shows it
  document.getElementById('map')?.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' })
}
