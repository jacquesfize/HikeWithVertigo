import { computed, ref } from 'vue'
import { creditText } from '@/components/credits'
import { useFormat } from '@/i18n/format'
import { useSettings } from '@/stores/settings'
import { useTrek } from '@/stores/trek'
import { download, slug } from './download'
import { buildGpx } from './gpx'
import { buildImage } from './image'
import { printReport } from './report'

/** Shared: the image and the report both take a picture of the map, one at a time. */
const busy = ref(false)

/** The exports, for the buttons that sit next to what each one produces. */
export function useExports() {
  const store = useTrek()
  const settings = useSettings()
  const { t, level, reason } = useFormat()
  const failed = ref(false)
  const name = computed(() => store.analysis?.name ?? store.fileName ?? 'HikeWithVertigo')

  function saveGpx() {
    if (!store.analysis) return
    const xml = buildGpx(store.analysis, store.sections, name.value, {
      name: (s, i) => t('exports.wptName', { n: i + 1, level: level(s.level) }),
      description: (s) => s.reasons.map((r) => reason(r, s)).join('. '),
    })
    download(new Blob([xml], { type: 'application/gpx+xml' }), `${slug(name.value)}-vertigo.gpx`)
  }

  async function run(task: () => Promise<void>) {
    busy.value = true
    failed.value = false
    try {
      await task()
    } catch {
      failed.value = true
    }
    busy.value = false
  }
  const saveReport = () => run(printReport)
  const saveImage = () =>
    run(async () => {
      const image = await buildImage(name.value, creditText(t, settings.layer, store.analysis?.terrain))
      download(image, `${slug(name.value)}-vertigo.png`)
    })

  return { busy, failed, saveGpx, saveReport, saveImage }
}
