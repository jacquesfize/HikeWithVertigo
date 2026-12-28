import { describe, expect, it } from 'vitest'
import { computeMetrics, gridSampler, type HeightAt } from './metrics'
import { explainPoint, scoreTrek } from './score'
import { north, preset, track, trekOn } from './testing'
import type { FactorKey, HeightGrid, PresetKey } from './types'

const flat: HeightAt = () => 1000
/** 40 m cliff, 5 m east of a path walking north. */
const cliff: HeightAt = (x) => (x > 5 ? 960 : 1000)
const wall: HeightAt = (x) => (x > 5 ? 1040 : 1000)
const ridge: HeightAt = (x) => (Math.abs(x) > 4 ? 970 : 1000)
const mid = 25

describe('metrics', () => {
  it('finds nothing on flat ground', () => {
    const t = trekOn(north(), flat)
    expect(t.metrics[mid]).toMatchObject({ dropLeft: 0, dropRight: 0, slopeLeft: 0, gradient: 0, edgeLeft: 30 })
    expect(scoreTrek(t, preset('very')).sections).toEqual([])
  })
  it('measures a cliff on the right side only', () => {
    const t = trekOn(north(), cliff)
    const m = t.metrics[mid]!
    expect(m.dropRight).toBeGreaterThan(36)
    expect(m.dropRight).toBeLessThan(44)
    expect(m.dropLeft).toBe(0)
    expect(m.edgeRight).toBeLessThanOrEqual(6)
    expect(m.edgeLeft).toBe(30)
    const { sections } = scoreTrek(t, preset())
    expect(sections).toHaveLength(1)
    expect(sections[0]).toMatchObject({ side: 'right', level: 4 })
    expect(sections[0]!.reasons[0]).toMatchObject({ factor: 'drop', side: 'right' })
  })
  it('swaps sides when walked the other way', () => {
    const t = trekOn(track(north().map(({ x, y }) => ({ x, y })).reverse()), cliff)
    expect(t.metrics[mid]!.dropLeft).toBeGreaterThan(36)
    expect(t.metrics[mid]!.dropRight).toBe(0)
  })
  it('does not turn a wall above the path into a void', () => {
    for (const offset of [0, 3, -5]) {
      const t = trekOn(north(50, offset), wall)
      expect(t.metrics[mid]!.dropLeft).toBe(0)
      expect(t.metrics[mid]!.dropRight).toBe(0)
    }
  })
  it('survives a GPS track that crosses the foot of a wall', () => {
    const wobble = track(Array.from({ length: 60 }, (_, i) => ({ x: Math.sin(i / 4) * 7, y: i * 10 })))
    const t = trekOn(wobble, wall)
    expect(Math.max(...t.metrics.map((m) => Math.max(m.dropLeft, m.dropRight)))).toBeLessThan(3)
  })
  it('does not see a void beyond higher ground', () => {
    const t = trekOn(north(), (x) => (x > 20 ? 900 : x > 8 ? 1010 : 1000))
    expect(t.metrics[mid]!.dropRight).toBe(0)
  })
  it('detects a ridge', () => {
    const t = trekOn(north(), ridge)
    expect(Math.min(t.metrics[mid]!.dropLeft, t.metrics[mid]!.dropRight)).toBeGreaterThan(27)
    const s = scoreTrek(t, preset()).sections[0]!
    expect(s.side).toBe('both')
    expect(s.reasons.map((r) => r.factor)).toContain('ridge')
  })
  it('measures a uniform 45 degree slope', () => {
    const m = trekOn(north(), (x) => 1000 - x).metrics[mid]!
    expect(Math.abs(m.slopeRight - 45)).toBeLessThan(1.5)
    expect(m.dropRight).toBeGreaterThan(27)
    expect(m.dropRight).toBeLessThanOrEqual(31)
    expect(m).toMatchObject({ dropLeft: 0, edgeRight: 0 })
  })
  it('does not call a steep walk downhill a ridge', () => {
    const m = trekOn(north(), (_, y) => 1000 - 0.6 * y).metrics[mid]!
    expect(m.gradient).toBeCloseTo(-31, 0)
    expect(Math.max(m.dropLeft, m.dropRight)).toBeLessThan(1)
  })
  it('measures the void under a footbridge from its deck', () => {
    // A gorge 40 m deep across the trail, between y = 195 and 305
    const gorge: HeightAt = (_, y) => (y > 195 && y < 305 ? 460 : 500)
    const onBridge = (i: number) => i >= 20 && i <= 30
    const before = computeMetrics(north(), () => gorge)
    const { metrics, heights } = computeMetrics(north(), () => gorge, undefined, onBridge)
    expect(before.metrics[25]!.dropLeft).toBeLessThan(1)
    expect(heights.every((h) => Math.abs(h - 500) < 0.01)).toBe(true)
    for (const side of [metrics[25]!.dropLeft, metrics[25]!.dropRight]) expect(side).toBeCloseTo(40)
    expect(metrics[25]!.edgeLeft).toBe(0)
    expect(metrics[10]!.dropLeft).toBeLessThan(1)
  })
  it('finds no void under a footbridge lying on flat ground', () => {
    const { metrics } = computeMetrics(north(), () => () => 500, undefined, (i) => i === 25)
    expect(metrics[25]).toMatchObject({ dropLeft: 0, dropRight: 0, slopeLeft: 0, slopeRight: 0 })
  })
  it('ignores the mountain above a tunnel', () => {
    const hill: HeightAt = (x, y) => (y > 200 && y < 300 ? 1080 - 2 * Math.abs(x) : 1000)
    const { metrics, heights } = computeMetrics(north(), () => hill, (i) => i >= 19 && i <= 31)
    expect(metrics[mid]).toMatchObject({ dropLeft: 0, dropRight: 0, gradient: 0 })
    expect(heights[mid]).toBe(1000)
  })
  it('handles unknown terrain', () => {
    const t = trekOn(north(), () => NaN)
    expect(t.metrics.every((m) => Object.values(m).every((v) => !Number.isNaN(v)))).toBe(true)
    expect(scoreTrek(t, preset('very')).sections).toEqual([])
    const half = trekOn(north(), (x, y) => (y > 250 ? NaN : cliff(x, y)))
    expect(half.metrics[10]!.dropRight).toBeGreaterThan(36)
  })
  it('samples grids with north at the top', () => {
    const grid: HeightGrid = { bounds: { minX: 0, minY: 0, maxX: 4, maxY: 4 }, width: 2, height: 2, data: Float32Array.from([10, 20, 30, NaN]), source: 'ign' }
    const at = gridSampler(grid)
    expect(at(1, 3)).toBe(10)
    expect(at(1, 1)).toBe(30)
    expect(at(2, 3)).toBe(15)
    expect(at(3, 1)).toBeNaN()
    expect(at(9, 1)).toBeNaN()
  })
})

describe('scoreTrek', () => {
  const keys: FactorKey[] = ['drop', 'slope', 'ridge', 'descent', 'equipment']
  it('returns nothing without weights', () => {
    const s = scoreTrek(trekOn(north(), ridge), { preset: 'very', weights: { drop: 0, slope: 0, ridge: 0, descent: 0, equipment: 0 } })
    expect(s.sections).toEqual([])
    expect(Math.max(...s.scores)).toBe(0)
  })
  it('never lowers a score when a weight or the sensitivity rises', () => {
    const t = trekOn(north(), (x) => (x > 14 ? 985 : x < -6 ? 988 : 1000))
    for (const k of keys) {
      let last = -1
      for (const w of [0, 0.25, 0.5, 0.75, 1]) {
        const s = scoreTrek(t, { preset: 'sensitive', weights: { ...preset().weights, [k]: w } }).scores[mid]!
        expect(s).toBeGreaterThanOrEqual(last)
        last = s
      }
    }
    const by = (['uneasy', 'sensitive', 'very'] as PresetKey[]).map((p) => scoreTrek(t, preset(p)).scores[mid]!)
    expect(by[0]).toBeLessThan(by[1]!)
    expect(by[1]).toBeLessThan(by[2]!)
  })
  it('counts descent only when walking down', () => {
    const only = { preset: 'sensitive' as const, weights: { drop: 0, slope: 0, ridge: 0, descent: 1, equipment: 0 } }
    expect(scoreTrek(trekOn(north(), (_, y) => 1000 - 0.6 * y), only).sections[0]!.reasons).toEqual([{ factor: 'descent', value: expect.closeTo(31, 0) }])
    expect(scoreTrek(trekOn(north(), (_, y) => 1000 + 0.6 * y), only).sections).toEqual([])
  })
  it('joins close stretches, keeps distant ones apart, drops short mild ones', () => {
    const t = trekOn(north(60), flat)
    const drop = (from: number, to: number, value: number, slope = 45) => {
      for (let i = from; i <= to; i++) Object.assign(t.metrics[i]!, { dropLeft: value, slopeLeft: slope, edgeLeft: 4 })
    }
    drop(5, 10, 30)
    drop(13, 16, 30)
    drop(25, 30, 30)
    drop(40, 40, 24)
    drop(50, 50, 60, 70)
    const s = scoreTrek(t, preset())
    expect(s.sections.map((x) => x.id)).toEqual(['5-16', '25-30', '49-51'])
    s.sections.forEach((x) => expect(s.levels.slice(x.start, x.end + 1).every((l) => l > 0)).toBe(true))
    expect(s.levels[20]).toBe(0)
  })
  it('never spans two segments', () => {
    const a = north(20)
    const b = track(Array.from({ length: 20 }, (_, i) => ({ x: 0, y: 195 + i * 10 })), 1, a[19]!.dist)
    const s = scoreTrek(trekOn([...a, ...b], cliff), preset())
    expect(s.sections.map((x) => x.id)).toEqual(['0-19', '20-39'])
  })
  it('does not present switchback drops as a drop on both sides', () => {
    const t = trekOn(north(), flat)
    for (let i = 10; i < 30; i++) {
      Object.assign(t.metrics[i]!, i % 10 < 5 ? { dropLeft: 45, slopeLeft: 60, edgeLeft: 2 } : { dropRight: 45, slopeRight: 60, edgeRight: 2 })
    }
    const s = scoreTrek(t, preset()).sections[0]!
    expect(s.side).toBe('both')
    expect(s.reasons[0]).toEqual({ factor: 'drop', value: 45 })
  })
  it('uses equipment and high SAC grades', () => {
    const t = trekOn(north(), flat)
    t.metrics[20]!.equipment = ['cable']
    t.metrics[40]!.equipment = ['bridge']
    const { sections } = scoreTrek(t, preset())
    expect(sections).toHaveLength(1)
    expect(sections[0]!.reasons).toEqual([{ factor: 'equipment', value: 0, equipment: ['cable'] }])
    t.metrics.forEach((m) => Object.assign(m, { equipment: [], sac: 5 }))
    expect(scoreTrek(t, preset()).sections[0]).toMatchObject({ level: 1, reasons: [{ factor: 'equipment', value: 0 }] })
  })
  it('explains a point with whole points adding up to its score', () => {
    const t = trekOn(north(), ridge)
    t.metrics[20]!.equipment = ['cable']
    for (const key of ['uneasy', 'sensitive', 'very'] as PresetKey[]) {
      const { scores } = scoreTrek(t, preset(key))
      for (const i of [10, 20, 30]) {
        const { factors, score } = explainPoint(t.metrics[i]!, preset(key))
        // Smoothing only ever raises a score next to a higher one
        expect(score).toBeLessThanOrEqual(scores[i]! + 0.001)
        expect(factors.reduce((sum, f) => sum + f.points, 0)).toBe(score)
      }
      expect(explainPoint(t.metrics[20]!, preset(key)).score).toBe(Math.floor(scores[20]! + 0.001))
    }
    const mild = explainPoint(trekOn(north(), flat).metrics[20]!, preset())
    expect(mild.score).toBe(0)
  })
  it('is fast', () => {
    const t = trekOn(north(3000), ridge)
    scoreTrek(t, preset())
    const from = performance.now()
    for (let i = 0; i < 10; i++) scoreTrek(t, preset())
    expect((performance.now() - from) / 10).toBeLessThan(20)
  })
})
