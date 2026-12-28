import { describe, expect, it } from 'vitest'
import { EQUIPMENT } from '@/core/equipment'
import { buildModel } from './equipment'

describe('buildModel', () => {
  it.each(EQUIPMENT)('makes a finite, coloured %s that stands above the ground', (kind) => {
    const model = buildModel(kind)
    model.computeBoundingBox()
    const { min, max } = model.boundingBox!
    expect([...min.toArray(), ...max.toArray()].every(Number.isFinite)).toBe(true)
    expect(max.y).toBeGreaterThan(2)
    expect(max.x - min.x).toBeLessThanOrEqual(15)
    expect(model.getAttribute('color').count).toBe(model.getAttribute('position').count)
  })
})
