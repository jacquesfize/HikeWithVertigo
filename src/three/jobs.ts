/** Only the newest job of a slot survives: starting one aborts the previous. */
export function createJobs(onLoading: (loading: boolean) => void) {
  const slots = new Map<string, AbortController>()
  let running = 0

  function cancel(slot: string) {
    slots.get(slot)?.abort()
    slots.delete(slot)
  }

  return {
    cancel,
    active: (slot: string) => slots.has(slot),
    cancelAll() {
      for (const slot of [...slots.keys()]) cancel(slot)
    },
    /** Resolves when done, failed or cancelled. onError is skipped for cancelled jobs. */
    async run(slot: string, work: (signal: AbortSignal) => Promise<void>, onError: () => void): Promise<void> {
      const controller = new AbortController()
      if (running++ === 0) onLoading(true)
      cancel(slot)
      slots.set(slot, controller)
      try {
        await work(controller.signal)
      } catch (error) {
        if (!controller.signal.aborted) {
          console.warn(`3D ${slot} failed`, error)
          onError()
        }
      } finally {
        if (slots.get(slot) === controller) slots.delete(slot)
        if (--running === 0) onLoading(false)
      }
    },
  }
}
