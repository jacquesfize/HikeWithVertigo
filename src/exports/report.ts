import { nextTick, shallowRef } from 'vue'
import { capture } from './captures'

export interface ReportImages { map: string | null; preview: string | null }
/** Set only while printing; PrintReport.vue renders when it is present. */
export const reportImages = shallowRef<ReportImages | null>(null)

export async function printReport() {
  const [map, preview] = [await capture('map'), await capture('preview')]
  const urls: ReportImages = {
    map: map && URL.createObjectURL(map),
    preview: preview && URL.createObjectURL(preview),
  }
  reportImages.value = urls
  await nextTick()
  await Promise.all([...document.querySelectorAll<HTMLImageElement>('.print-report img')].map((i) => i.decode().catch(() => {})))
  addEventListener(
    'afterprint',
    () => {
      reportImages.value = null
      for (const url of [urls.map, urls.preview]) if (url) URL.revokeObjectURL(url)
    },
    { once: true },
  )
  window.print()
}
