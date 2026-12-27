import type { Equipment, FactorKey, Level, PresetKey } from './types'

/**
 * Every threshold of the detection lives here.
 *
 * Published basis: body sway grows with height up to about 20 m, and anxiety up to
 * about 40 m (70 m with acrophobia): Huppert et al. 2020, PMC7718183.
 * Everything marked "own calibration" is an assumption, not a medical fact.
 */
export const ANALYSIS = {
  /** Distance between two samples, metres. */
  step: 10,
  /** Distance between two heights read beside the path, metres. */
  cell: 2,
  /**
   * Terrain loaded for the analysis, metres. At 2 m cliffs are blunted and sections get
   * missed; 1.4 m finds the same sections as 1 m for half the download. IGN goes down to 0.5.
   */
  terrainCell: 1.4,
  /** How far to look for a drop on each side, metres. */
  reach: 30,
  /** GPS tracks can be off by this much, so edges this close count as adjacent. */
  gpsError: 8,
  /** Slope from which the ground counts as an edge, degrees (own calibration). */
  edgeSlope: 35,
  /** Horizontal window used to measure side slope, metres. */
  slopeWindow: 6,
  /** Match OpenStreetMap paths up to this far from the track, metres. */
  osmMatch: 15,
  maxLengthKm: 80,
  /** Widest area a file may span, gaps between segments included. */
  maxExtentKm: 150,
} as const

export interface Ramp { from: number; to: number }
export interface PresetThresholds {
  drop: Ramp
  slope: Ramp
  ridge: Ramp
  descent: Ramp
  weights: Record<FactorKey, number>
}

/** Ramps go from "not bothered" to "fully bothered". Slopes: own calibration. */
export const PRESETS: Record<PresetKey, PresetThresholds> = {
  uneasy: {
    drop: { from: 12, to: 70 },
    slope: { from: 38, to: 65 },
    ridge: { from: 12, to: 40 },
    descent: { from: 25, to: 45 },
    weights: { drop: 0.7, slope: 0.6, ridge: 0.6, descent: 0.3, equipment: 0.4 },
  },
  sensitive: {
    drop: { from: 6, to: 40 },
    slope: { from: 30, to: 60 },
    ridge: { from: 8, to: 30 },
    descent: { from: 20, to: 40 },
    weights: { drop: 0.8, slope: 0.7, ridge: 0.7, descent: 0.4, equipment: 0.6 },
  },
  very: {
    drop: { from: 3, to: 20 },
    slope: { from: 25, to: 50 },
    ridge: { from: 5, to: 20 },
    descent: { from: 15, to: 35 },
    weights: { drop: 0.95, slope: 0.85, ridge: 0.85, descent: 0.6, equipment: 0.8 },
  },
}

/** How the raw facts are turned into a score. All own calibration. */
export const SCORING = {
  /** Share of the effect left when the steep ground is at the limit of `reach`. */
  farEdge: 0.3,
  /**
   * A 20 m drop down a wooded slope is not a 20 m void. Published height effects concern
   * vertical drops, so a drop counts in full from 60 degrees and only `gentleDrop` at 35.
   */
  steep: { from: 35, to: 60 } as Ramp,
  gentleDrop: 0.35,
  /** How impressive each kind is, 0-1. A plain footbridge alone stays minor. */
  equipment: { 'via-ferrata': 1, ladder: 0.9, cable: 0.8, assisted: 0.6, bridge: 0.4 } as Record<Equipment, number>,
  /** SAC grades that imply exposed ground. */
  sac: { 4: 0.35, 5: 0.6, 6: 0.85 } as Record<number, number>,
  /** Reasons weaker than this, or than this share of the main one, are left out. */
  reasonMin: 0.1,
  reasonShare: 0.25,
}

/** Minimum score for levels 1-4 (own calibration). */
export const LEVEL_MIN = [30, 50, 70, 85] as const

export const SECTIONS = { joinGap: 40, minLength: 20, keepAnywayScore: 70 } as const

/** Same yellow-orange-red-violet order as IGN slope maps. */
export const LEVEL_COLORS: Record<Level, string> = {
  0: '#1B7A8C',
  1: '#F2D13C',
  2: '#F08A24',
  3: '#D7263D',
  4: '#7A2E9E',
}
/** Line width multiplier, so colour is never the only cue. */
export const LEVEL_WIDTH: Record<Level, number> = { 0: 1, 1: 1.4, 2: 1.8, 3: 2.2, 4: 2.6 }
