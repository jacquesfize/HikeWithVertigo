import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

/** Writes the service worker once the build is complete, with the list of every file to keep. */
function serviceWorker(): Plugin {
  let out = ''
  return {
    name: 'service-worker',
    apply: 'build',
    configResolved(config) { out = config.build.outDir },
    closeBundle() {
      const hash = createHash('sha256')
      const files = readdirSync(out, { recursive: true, withFileTypes: true })
        .filter((f) => f.isFile() && f.name !== 'sw.js')
        .map((f) => join(f.parentPath, f.name))
        .sort()
        .map((path) => {
          const url = path.slice(join(out).length).replaceAll('\\', '/')
          hash.update(url).update(readFileSync(path))
          return url === '/index.html' ? '/' : url
        })
      const source = readFileSync(new URL('./src/offline/sw.js', import.meta.url), 'utf8')
      hash.update(source)
      writeFileSync(join(out, 'sw.js'), source.replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(files)))
    },
  }
}

export default defineConfig({
  plugins: [vue(), tailwindcss(), serviceWorker()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  worker: { format: 'es' },
  build: { chunkSizeWarningLimit: 900 },
  test: { environment: 'happy-dom', include: ['src/**/*.test.ts'] },
})
