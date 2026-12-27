/**
 * Keeps the application itself, so that it starts without network. The build fills in
 * VERSION and FILES (see vite.config.ts). Maps and terrain are not handled here: they are
 * saved on request only, by src/services/saved.ts.
 *
 * A new version waits until every open page of the previous one is closed (the browser's
 * default): a page never loses the files it was built with.
 */
const VERSION = '__VERSION__'
const FILES = __FILES__
const PREFIX = 'app-'
const CACHE = PREFIX + VERSION

self.addEventListener('install', (event) => {
  // "no-cache" checks with the server, in case an older index.html is still in the HTTP cache
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'no-cache' })))))
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name)
    // From the first visit on, so that a later version waits for this page too
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  const path = url.pathname === '/index.html' ? '/' : url.pathname
  if (event.request.method !== 'GET' || url.origin !== location.origin || !FILES.includes(path)) return
  event.respondWith(caches.open(CACHE).then((cache) => cache.match(path)).then((saved) => saved ?? fetch(event.request)))
})
