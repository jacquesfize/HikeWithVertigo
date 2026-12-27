import { describe, expect, it, vi } from 'vitest'
import { createJobs } from './jobs'

const later = () => new Promise<void>((resolve) => setTimeout(resolve))

describe('jobs', () => {
  it('lets only the newest job of a slot finish, with one loading period and no error', async () => {
    const loading: boolean[] = []
    const jobs = createJobs((l) => loading.push(l))
    const onError = vi.fn()
    const done: number[] = []
    const work = (n: number) => async (signal: AbortSignal) => {
      await later()
      signal.throwIfAborted()
      done.push(n)
    }
    await Promise.all([1, 2, 3].map((n) => jobs.run('terrain', work(n), onError)))
    expect(done).toEqual([3])
    expect(loading).toEqual([true, false])
    expect(onError).not.toHaveBeenCalled()
  })

  it('reports a real failure once and always ends loading', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const loading: boolean[] = []
    const onError = vi.fn()
    await createJobs((l) => loading.push(l)).run('tiles', () => Promise.reject(new Error('offline')), onError)
    expect(onError).toHaveBeenCalledOnce()
    expect(loading).toEqual([true, false])
  })
})
