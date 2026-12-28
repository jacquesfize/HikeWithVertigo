import { describe, expect, it } from 'vitest'
import { equipmentMarks, equipmentStretches } from './equipment'
import { north, track, trekOn } from './testing'
import type { Equipment, TrackSample } from './types'

function stretches(samples: TrackSample[], at: Record<number, Equipment[]>) {
  const { metrics } = trekOn(samples, () => 0)
  for (const [i, equipment] of Object.entries(at)) metrics[Number(i)]!.equipment = equipment
  return equipmentStretches(samples, metrics)
}

describe('equipmentStretches', () => {
  it('groups samples by kind, in walking order, over one missing sample', () => {
    const found = stretches(north(), { 5: ['bridge'], 10: ['cable'], 11: ['cable', 'ladder'], 13: ['cable'], 20: ['cable'] })
    expect(found.map((s) => [s.kind, s.startDist, s.endDist])).toEqual([
      ['bridge', 50, 50], ['cable', 100, 130], ['ladder', 110, 110], ['cable', 200, 200],
    ])
  })
  it('never joins two segments', () => {
    const samples = [...north(5), ...track([{ x: 0, y: 50 }, { x: 0, y: 60 }], 1, 40)]
    expect(stretches(samples, { 4: ['cable'], 5: ['cable'] })).toHaveLength(2)
  })
})

describe('equipmentMarks', () => {
  it('marks a bridge crossed twice once, and stacks different kinds', () => {
    const out = Array.from({ length: 20 }, (_, i) => ({ x: 0, y: i * 10 }))
    const samples = track([...out, ...[...out].reverse().map((p) => ({ x: 2, y: p.y }))])
    const found = stretches(samples, { 5: ['bridge'], 34: ['bridge'], 10: ['ladder', 'cable'] })
    expect(equipmentMarks(found, samples)).toMatchObject([
      { kind: 'bridge', index: 5, stack: 0 }, { kind: 'ladder', index: 10, stack: 0 }, { kind: 'cable', index: 10, stack: 1 },
    ])
  })
})
