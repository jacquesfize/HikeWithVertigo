/**
 * Brings the 3D preview into view after a section is picked elsewhere on the page. Only when panels
 * are stacked (same width as in App.vue): there the preview would change unseen, off screen.
 */
export function revealPreview() {
  if (!matchMedia('(width < 64rem)').matches) return
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  // "nearest" does not move a page that already shows it
  document.getElementById('preview')?.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' })
}
