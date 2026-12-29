import { nextTick, shallowRef } from 'vue'
import { capture } from './captures'

export interface ReportImages { map: string | null }
/** Set only while printing; PrintReport.vue renders when it is present. */
export const reportImages = shallowRef<ReportImages | null>(null)

export async function printReport() {
  const map = await capture('map')
  const urls: ReportImages = {
    map: map && URL.createObjectURL(map),
  }
  reportImages.value = urls
  await nextTick()
  await Promise.all([...document.querySelectorAll<HTMLImageElement>('.print-report img')].map((i) => i.decode().catch(() => {})))
  addEventListener(
    'afterprint',
    () => {
      reportImages.value = null
      if (urls.map) URL.revokeObjectURL(urls.map)
    },
    { once: true },
  )
  window.print()
}
