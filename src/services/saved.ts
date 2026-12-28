import type { TrekAnalysis, VertigoSettings } from '@/core/types'

/**
 * One hike kept on the device for use without network. Everything lies in a single cache:
 * map and terrain answers under their own address, and the hike itself under HIKE_URL.
 * That entry is written last, so a cache without it is an unfinished download.
 */

/** Change it whenever the content of SavedHike or TrekAnalysis changes: older data is then ignored. */
const FORMAT = 2
const PREFIX = 'hike-'
const CURRENT = `${PREFIX}${FORMAT}-`
const HIKE_URL = '/saved-hike.json'
/** Held while saving, so that two tabs never clean up each other's download. */
const LOCK = 'save-hike'

export interface SavedHike {
  name: string
  fileName: string | null
  analysis: TrekAnalysis
  settings: VertigoSettings
  bytes: number
  /** Map or terrain answers that could not be downloaded; 0 when complete. */
  missing: number
}

/** Browsers hide the Cache API from pages served over plain HTTP. */
export const canSave = () => typeof caches !== 'undefined'

/** JSON has no Infinity or NaN and would silently write null. */
export const encode = (value: unknown) =>
  JSON.stringify(value, (_, v: unknown) => (typeof v === 'number' && !Number.isFinite(v) ? { $number: String(v) } : v))
export const decode = (text: string): unknown =>
  JSON.parse(text, (_, v: unknown) => (v && typeof v === 'object' && '$number' in v ? Number(v.$number) : v))

/** Saved answer for a map or terrain address, even from an unfinished download. */
export async function savedAnswer(url: string): Promise<Response | undefined> {
  if (!canSave()) return undefined
  // A broken storage must never prevent the download
  return caches.match(url, { ignoreVary: true }).catch(() => undefined)
}

/** Keeps every answer that passes through `request` in this thread. */
export class Recording {
  bytes = 0
  private readonly kept = new Set<string>()
  private readonly failed = new Set<string>()

  constructor(private readonly cache: Cache, private readonly onFull: (error: unknown) => void) {}

  get stored() { return this.kept.size }
  get missing() { return this.failed.size }

  async keep(url: string, answer: Response) {
    if (this.kept.has(url)) return
    this.kept.add(url)
    this.failed.delete(url)
    const body = await answer.blob()
    try {
      // A plain copy: some response headers, such as "Vary: *", are refused by the cache
      await this.cache.put(url, new Response(body, { status: answer.status, headers: { 'Content-Type': body.type } }))
      this.bytes += body.size
    } catch (e) {
      this.onFull(e)
      throw e
    }
  }
  fail(url: string) {
    if (!this.kept.has(url)) this.failed.add(url)
  }
}

let recording: Recording | null = null
export const currentRecording = () => recording
/** Only for a worker dedicated to saving: it affects every request of its thread. */
export const record = (next: Recording | null) => (recording = next)

async function read(name: string): Promise<SavedHike | null> {
  try {
    const answer = await (await caches.open(name)).match(HIKE_URL)
    const hike = answer && (decode(await answer.text()) as SavedHike)
    return hike && hike.analysis.samples.length === hike.analysis.metrics.length ? hike : null
  } catch {
    return null
  }
}

/** Names of our caches, newest first: a time ends each name. */
const names = async () => (await caches.keys()).filter((n) => n.startsWith(PREFIX)).sort().reverse()

async function find(): Promise<{ name: string; hike: SavedHike } | null> {
  if (!canSave()) return null
  for (const name of await names()) {
    const hike = name.startsWith(CURRENT) ? await read(name) : null
    if (hike) return { name, hike }
  }
  return null
}

async function keepOnly(name: string | undefined) {
  for (const n of await names()) if (n !== name) await caches.delete(n)
}

export const readSaved = async () => (await find())?.hike ?? null

export async function removeSaved() {
  const saved = await find()
  if (saved) await caches.delete(saved.name)
}

/** Frees what an interrupted download or an older version left behind, unless a tab is saving. */
export async function cleanUp() {
  if (!canSave()) return
  await navigator.locks.request(LOCK, { ifAvailable: true }, async (lock) => {
    if (lock) await keepOnly((await find())?.name)
  })
}

export type Download = (cacheName: string) => Promise<{ bytes: number; missing: number }>

/**
 * Downloads into a new cache, which replaces the saved hike only at the very end. An
 * incomplete download never replaces a complete one: null is returned instead.
 */
export async function replaceSaved(hike: Omit<SavedHike, 'bytes' | 'missing'>, download: Download): Promise<SavedHike | null> {
  return await navigator.locks.request(LOCK, async () => {
    const before = await find()
    await keepOnly(before?.name)
    const name = CURRENT + Date.now()
    try {
      const saved: SavedHike = { ...hike, ...(await download(name)) }
      if (saved.missing && before && !before.hike.missing) {
        await caches.delete(name)
        return null
      }
      await (await caches.open(name)).put(HIKE_URL, new Response(encode(saved), { headers: { 'Content-Type': 'application/json' } }))
      await keepOnly(name)
      return saved
    } catch (e) {
      await caches.delete(name)
      throw e
    }
  })
}
