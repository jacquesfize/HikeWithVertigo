import { ANALYSIS, LEVEL_MIN, PRESETS, SCORING, SECTIONS, type Ramp } from './config'
import { segmentRanges } from './track'
import type { Equipment, FactorKey, Level, PointMetrics, PresetKey, Reason, ScoredTrek, Section, Side, TrekAnalysis, VertigoSettings } from './types'

const KEYS: FactorKey[] = ['drop', 'slope', 'ridge', 'descent', 'equipment']

const ramp = (value: number, r: Ramp) => (value > r.from ? Math.min(1, (value - r.from) / (r.to - r.from)) : 0)

/** 1 when the edge may be right beside the path given GPS error, less further away. */
function proximity(edge: number): number {
  const t = Math.min(1, Math.max(0, (edge - ANALYSIS.gpsError) / (ANALYSIS.reach - ANALYSIS.gpsError)))
  return 1 - (1 - SCORING.farEdge) * t
}

const verticality = (slope: number) => SCORING.gentleDrop + (1 - SCORING.gentleDrop) * ramp(slope, SCORING.steep)

export const levelOf = (score: number): Level => LEVEL_MIN.filter((min) => score >= min).length as Level

/** How strongly each factor shows at one point, 0-1, before the person's weights. Sides are [left, right]. */
function effectsAt(m: PointMetrics, presetKey: PresetKey) {
  const preset = PRESETS[presetKey]
  const near = [proximity(m.edgeLeft), proximity(m.edgeRight)] as const
  const steep = [near[0] * verticality(m.slopeLeft), near[1] * verticality(m.slopeRight)] as const
  let equipment = SCORING.sac[m.sac ?? 0] ?? 0
  for (const e of m.equipment) equipment = Math.max(equipment, SCORING.equipment[e])
  return {
    drop: [ramp(m.dropLeft, preset.drop) * steep[0], ramp(m.dropRight, preset.drop) * steep[1]] as const,
    slope: [ramp(m.slopeLeft, preset.slope) * near[0], ramp(m.slopeRight, preset.slope) * near[1]] as const,
    ridge: ramp(Math.min(m.dropLeft, m.dropRight), preset.ridge) * Math.min(...steep),
    descent: ramp(-m.gradient, preset.descent),
    equipment,
  }
}

export interface FactorDetail {
  factor: FactorKey
  /** Metres for drop and ridge, degrees for slope and descent, 0 for equipment. */
  value: number
  /** For drop and slope, the side that counts; undefined when neither does. */
  side?: 'left' | 'right'
  /** Where the factor starts to count and where it counts in full. */
  ramp?: Ramp
  /** 0-1, what the measure alone would give before distance and steepness reduce it. */
  full: number
  /** 0-1, how strongly the factor shows here. */
  effect: number
  weight: number
  /** Whole points brought to the score. They add up to it exactly. */
  points: number
}

/** The score of one point, step by step, strongest factor first. Same formulas as scoreTrek. */
export function explainPoint(m: PointMetrics, settings: VertigoSettings): { factors: FactorDetail[]; score: number } {
  const preset = PRESETS[settings.preset]
  const effects = effectsAt(m, settings.preset)
  const sided = (key: 'drop' | 'slope', left: number, right: number) => {
    const [l, r] = effects[key]
    const onLeft = l === r ? left >= right : l > r
    const value = onLeft ? left : right
    return { value, ...(value > 0 && { side: onLeft ? 'left' as const : 'right' as const }), ramp: preset[key], full: ramp(value, preset[key]), effect: Math.max(l, r) }
  }
  const lower = Math.min(m.dropLeft, m.dropRight)
  const down = Math.max(0, -m.gradient)
  const details: Record<FactorKey, Omit<FactorDetail, 'factor' | 'weight' | 'points'>> = {
    drop: sided('drop', m.dropLeft, m.dropRight),
    slope: sided('slope', m.slopeLeft, m.slopeRight),
    ridge: { value: lower, ramp: preset.ridge, full: ramp(lower, preset.ridge), effect: effects.ridge },
    descent: { value: down, ramp: preset.descent, full: effects.descent, effect: effects.descent },
    equipment: { value: 0, full: effects.equipment, effect: effects.equipment },
  }
  const part = (k: FactorKey) => Math.min(1, Math.max(0, settings.weights[k] * details[k].effect))
  let calm = 1
  let score = 0
  const factors = [...KEYS].sort((a, b) => part(b) - part(a)).map((factor) => {
    calm *= 1 - part(factor)
    // Rounded down like the levels: 69.9 is not yet the level that starts at 70
    const next = Math.floor(100 * (1 - calm) + 1e-6)
    const points = next - score
    score = next
    return { factor, ...details[factor], weight: settings.weights[factor], points }
  })
  return { factors, score }
}

/** Pure and fast: runs on every slider move. */
export function scoreTrek(trek: TrekAnalysis, settings: VertigoSettings): ScoredTrek {
  const { samples, metrics } = trek
  const n = samples.length
  const weights = settings.weights
  const parts = Object.fromEntries(KEYS.map((k) => [k, new Float32Array(n)])) as Record<FactorKey, Float32Array>
  /** Drop and slope effect on each side, to tell which side matters. */
  const left = new Float32Array(n)
  const right = new Float32Array(n)
  const raw = new Float32Array(n)

  for (let i = 0; i < n; i++) {
    const m = metrics[i]!
    const { drop, slope, ridge, descent, equipment } = effectsAt(m, settings.preset)
    left[i] = weights.drop * drop[0] + weights.slope * slope[0]
    right[i] = weights.drop * drop[1] + weights.slope * slope[1]
    parts.drop[i] = weights.drop * Math.max(...drop)
    parts.slope[i] = weights.slope * Math.max(...slope)
    parts.ridge[i] = weights.ridge * ridge
    parts.descent[i] = weights.descent * descent
    parts.equipment[i] = weights.equipment * equipment
    let calm = 1
    for (const k of KEYS) calm *= 1 - Math.min(1, Math.max(0, parts[k][i]!))
    raw[i] = 100 * (1 - calm)
  }

  const scores = new Float32Array(n)
  const levels = new Uint8Array(n)
  const sections: Section[] = []
  for (const [first, last] of segmentRanges(samples)) {
    // Fills short dips; a narrow peak keeps its full height
    for (let i = first; i <= last; i++) {
      const mean = (raw[Math.max(first, i - 1)]! + 2 * raw[i]! + raw[Math.min(last, i + 1)]!) / 4
      scores[i] = Math.max(raw[i]!, mean)
    }
    const spans: [number, number][] = []
    for (let i = first; i <= last; i++) {
      if (scores[i]! < LEVEL_MIN[0]) continue
      const open = spans[spans.length - 1]
      if (open && samples[i]!.dist - samples[open[1]]!.dist < SECTIONS.joinGap) open[1] = i
      else spans.push([i, i])
    }
    for (const [a, b] of spans) {
      let peak = a
      let equipped = false
      for (let i = a; i <= b; i++) {
        if (scores[i]! > scores[peak]!) peak = i
        if (metrics[i]!.equipment.length && parts.equipment[i]! > 0) equipped = true
      }
      const length = samples[b]!.dist - samples[a]!.dist
      if (length < SECTIONS.minLength && scores[peak]! < SECTIONS.keepAnywayScore && !equipped) continue
      // A lone point still needs some length to be drawn and walked
      const start = a === b ? Math.max(first, a - 1) : a
      const end = a === b ? Math.min(last, b + 1) : b
      sections.push(describe(start, end, peak))
      for (let i = start; i <= end; i++) levels[i] = Math.max(1, levelOf(scores[i]!))
    }
  }
  return { scores, levels, sections }

  function describe(start: number, end: number, peak: number): Section {
    const best = Object.fromEntries(KEYS.map((k) => [k, start])) as Record<FactorKey, number>
    const equipment = new Set<Equipment>()
    let sumLeft = 0, sumRight = 0, together = 0, dropLeft = 0, dropRight = 0, slopeLeft = 0, slopeRight = 0, ridge = 0, descent = 0
    for (let i = start; i <= end; i++) {
      const m = metrics[i]!
      for (const k of KEYS) if (parts[k][i]! > parts[k][best[k]]!) best[k] = i
      for (const e of m.equipment) equipment.add(e)
      sumLeft += left[i]!
      sumRight += right[i]!
      together += Math.min(left[i]!, right[i]!)
      dropLeft = Math.max(dropLeft, m.dropLeft)
      dropRight = Math.max(dropRight, m.dropRight)
      slopeLeft = Math.max(slopeLeft, m.slopeLeft)
      slopeRight = Math.max(slopeRight, m.slopeRight)
      ridge = Math.max(ridge, Math.min(m.dropLeft, m.dropRight))
      descent = Math.max(descent, -m.gradient)
    }
    if (sumLeft + sumRight === 0) {
      sumLeft = dropLeft
      sumRight = dropRight
    }
    const side: Side = Math.min(sumLeft, sumRight) >= 0.4 * Math.max(sumLeft, sumRight) ? 'both' : sumLeft > sumRight ? 'left' : 'right'
    // On switchbacks the void changes sides: claiming "both sides" for one drop would be false
    const at = side !== 'both' || together >= 0.25 * Math.min(sumLeft, sumRight) ? { side } : {}
    const pick = (l: number, r: number) => (side === 'left' ? l : side === 'right' ? r : Math.max(l, r))
    const make: Record<FactorKey, () => Reason> = {
      drop: () => ({ factor: 'drop', value: pick(dropLeft, dropRight), ...at }),
      slope: () => ({ factor: 'slope', value: pick(slopeLeft, slopeRight), ...at }),
      ridge: () => ({ factor: 'ridge', value: ridge, side: 'both' }),
      descent: () => ({ factor: 'descent', value: descent }),
      // Without a list, the reason is the SAC grade alone
      equipment: () => (equipment.size ? { factor: 'equipment', value: 0, equipment: [...equipment] } : { factor: 'equipment', value: 0 }),
    }
    const strength = (k: FactorKey) => parts[k][best[k]]!
    const ranked = [...KEYS].sort((a, b) => strength(b) - strength(a))
    const top = strength(ranked[0]!)
    const reasons = ranked
      .filter((k) => strength(k) > 0 && (k === ranked[0] || (strength(k) >= SCORING.reasonMin && strength(k) >= SCORING.reasonShare * top)))
      .map((k) => make[k]())
    const peakScore = scores[peak]!
    return {
      id: `${start}-${end}`, start, end,
      startDist: samples[start]!.dist, endDist: samples[end]!.dist,
      length: samples[end]!.dist - samples[start]!.dist,
      level: Math.max(1, levelOf(peakScore)) as Section['level'],
      peakScore, peak, maxDrop: Math.max(dropLeft, dropRight), side, reasons,
    }
  }
}
