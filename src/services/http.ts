export type Limiter = <T>(job: () => Promise<T>, signal?: AbortSignal) => Promise<T>

/** Runs at most `max` jobs at once. Aborted jobs leave the queue without starting. */
export function createLimiter(max: number): Limiter {
  let active = 0
  const waiting: (() => void)[] = []
  return async (job, signal) => {
    signal?.throwIfAborted()
    if (active >= max) {
      await new Promise<void>((resolve, reject) => {
        const start = () => {
          signal?.removeEventListener('abort', cancel)
          resolve()
        }
        const cancel = () => {
          waiting.splice(waiting.indexOf(start), 1)
          reject(signal!.reason)
        }
        signal?.addEventListener('abort', cancel, { once: true })
        waiting.push(start)
      })
      // The finished job handed its slot over, so `active` already counts this one
    } else active++
    try {
      signal?.throwIfAborted()
      return await job()
    } finally {
      const next = waiting.shift()
      if (next) next()
      else active--
    }
  }
}

export class HttpError extends Error {
  constructor(public readonly status: number) {
    super(`HTTP ${status}`)
  }
}

/** Reads a response fully within `timeout`, with one retry for faults that may pass. */
export async function request<T>(
  url: string, read: (r: Response) => Promise<T>, options: { signal?: AbortSignal; timeout: number; retry?: boolean; init?: RequestInit },
): Promise<T> {
  const { signal, timeout, retry = true, init } = options
  for (let attempt = 0; ; attempt++) {
    signal?.throwIfAborted()
    const limit = AbortSignal.timeout(timeout)
    try {
      const response = await fetch(url, { ...init, signal: signal ? AbortSignal.any([signal, limit]) : limit })
      if (!response.ok) throw new HttpError(response.status)
      return await read(response)
    } catch (e) {
      signal?.throwIfAborted()
      const permanent = e instanceof HttpError && e.status < 500 && e.status !== 429
      if (attempt > 0 || !retry || permanent) throw e
      await new Promise((r) => setTimeout(r, 400))
    }
  }
}

/** Keeps the most recently used results in memory. */
export class Cache<T> {
  private readonly items = new Map<string, T>()
  constructor(private readonly max: number) {}

  get(key: string): T | undefined {
    const value = this.items.get(key)
    if (value !== undefined) {
      this.items.delete(key)
      this.items.set(key, value)
    }
    return value
  }

  set(key: string, value: T) {
    this.items.set(key, value)
    if (this.items.size > this.max) this.items.delete(this.items.keys().next().value!)
  }
}
