/**
 * Shared contracts. Everything spatial uses one local frame:
 * Web Mercator metres minus the trek origin, multiplied by cos(origin latitude).
 * x = east, y = north, in (very nearly) true metres. Track, terrain and map tiles
 * all share it, so they line up exactly.
 */
export interface LonLat { lon: number; lat: number }
export interface Bounds { minX: number; minY: number; maxX: number; maxY: number }

export interface GpxPoint extends LonLat { ele: number | null }
export interface ParsedGpx { name: string | null; segments: GpxPoint[][] }
export type GpxErrorCode = 'invalid' | 'empty' | 'too-short' | 'too-long'

/** One point every ~10 m along the trail. */
export interface TrackSample extends LonLat {
  x: number
  y: number
  /** Terrain height in metres (GPX height if the terrain is unknown there). */
  ele: number
  /** Metres walked since the start; gaps between segments are not counted. */
  dist: number
  /** Index of the GPX segment. Never draw or measure across two segments. */
  segment: number
}

export type TerrainSource = 'ign' | 'terrarium'

/** Heights at cell centres. Row 0 is the NORTH edge. NaN = unknown. */
export interface HeightGrid {
  bounds: Bounds
  width: number
  height: number
  data: Float32Array
  source: TerrainSource
}

export interface ElevationProvider {
  /** Loads terrain for any area; IGN first, world terrain as fallback. */
  grid(bounds: Bounds, origin: LonLat, cellSize: number, signal?: AbortSignal): Promise<HeightGrid>
}

export type Equipment = 'cable' | 'ladder' | 'via-ferrata' | 'assisted' | 'bridge'
/** All that is shown on the trail. Road bridges are wide and have parapets: they never count in the score. */
export type ShownEquipment = Equipment | 'road-bridge'
export type Side = 'left' | 'right' | 'both'

/** Raw facts at one sample, independent from the person's settings. */
export interface PointMetrics {
  /** Largest drop below the path within reach on each side, metres, >= 0. */
  dropLeft: number
  dropRight: number
  /** Steepest downward slope on each side, degrees 0-90. */
  slopeLeft: number
  slopeRight: number
  /** Distance from the path to where that steep ground begins, metres. */
  edgeLeft: number
  edgeRight: number
  /** Along the track, degrees; negative = walking down. */
  gradient: number
  equipment: Equipment[]
  /** Shown only, never scored. */
  roadBridge: boolean
  /** SAC grade 1-6 from OpenStreetMap, null if unknown. */
  sac: number | null
}

export interface TrekStats {
  length: number
  ascent: number
  descent: number
  minEle: number
  maxEle: number
}

export interface TrekAnalysis {
  name: string | null
  origin: LonLat
  bounds: Bounds
  samples: TrackSample[]
  /** Same length and order as samples. */
  metrics: PointMetrics[]
  stats: TrekStats
  /** 'mixed' when only part of the trail has IGN terrain. */
  terrain: TerrainSource | 'mixed'
  /** False when OpenStreetMap could not be reached: terrain-only analysis. */
  osmAvailable: boolean
}

export type AnalysisStep = 'terrain' | 'osm' | 'metrics'
export interface AnalysisProgress { step: AnalysisStep; ratio: number }

export type FactorKey = 'drop' | 'slope' | 'ridge' | 'descent' | 'equipment'
export type PresetKey = 'uneasy' | 'sensitive' | 'very'
export interface VertigoSettings {
  preset: PresetKey
  /** How much each factor bothers the person, 0-1. */
  weights: Record<FactorKey, number>
}

/** 0 nothing detected, 1 noticeable, 2 difficult, 3 very difficult, 4 extreme. */
export type Level = 0 | 1 | 2 | 3 | 4

export interface Reason {
  factor: FactorKey
  /** Metres for drop and ridge, degrees for slope and descent, 0 for equipment. */
  value: number
  side?: Side
  equipment?: Equipment[]
}

export interface Section {
  /** Stable for a given start and end, e.g. "120-164". */
  id: string
  /** Inclusive sample indexes. */
  start: number
  end: number
  startDist: number
  endDist: number
  length: number
  level: Exclude<Level, 0>
  peakScore: number
  peak: number
  maxDrop: number
  side: Side
  /** Most important first. */
  reasons: Reason[]
}

export interface ScoredTrek {
  /** 0-100 per sample. */
  scores: Float32Array
  /** Per sample; equals 0 outside sections. */
  levels: Uint8Array
  sections: Section[]
}

export type MapLayer = 'ign' | 'photo' | 'osm'

export interface OverviewScene {
  setTrek(trek: TrekAnalysis | null): Promise<void>
  setLevels(scored: ScoredTrek): void
  setLayer(layer: MapLayer): Promise<void>
  /** Draws lines of equal altitude on the terrain. */
  setContours(shown: boolean): void
  /** Highlights the section and moves the camera to it; null shows the whole trail. */
  select(section: Section | null): void
  /** Moves the camera close to one point of the trail, or to a stretch of it. */
  visit(from: number, to: number): void
  /** Marks a point while the profile is hovered. */
  hover(sampleIndex: number | null): void
  /** Section near a point of the page, given as for a mouse event, and its closest sample. */
  aim(clientX: number, clientY: number): { id: string; sample: number } | null
  /** Height covered by panels at the top and the bottom, CSS pixels. */
  setInsets(top: number, bottom: number): void
  /** Empty blob (size 0) when WebGL is unavailable. */
  capture(): Promise<Blob>
  dispose(): void
}

/** Eye-level walk along one section. */
export interface WalkScene {
  /**
   * Starts at `from`, metres along the trail; the start of the section by default. Same trek object (compared by
   * identity) and section: only recolours the path, and tries again what could not be loaded.
   */
  show(trek: TrekAnalysis, scored: ScoredTrek, section: Section, from?: number): Promise<void>
  setLayer(layer: MapLayer): Promise<void>
  /** Walks alone to the end of the section, or of the next one when outside. */
  play(): void
  pause(): void
  /**
   * Walks by hand until called with 0, as far as the trail goes: 1 towards where the person looks, -1 backwards.
   * Loads the terrain ahead on the way. The arrows drawn in the view do the same.
   */
  move(direction: -1 | 0 | 1): void
  /** Jumps to a place of the section, metres along the trail. */
  seek(dist: number): void
  dispose(): void
}

/** Hardest point of a section on the overview, CSS pixels. Not visible when off screen or behind a mountain. */
export interface Spot { id: string; x: number; y: number; visible: boolean }

/** Icon under the pointer; x and y are its middle in a 3D view of this width, CSS pixels. */
export interface EquipmentTip { kind: ShownEquipment; x: number; y: number; width: number }

export interface SceneCallbacks {
  /** Null once the pointer leaves the icon. */
  onEquipment?(tip: EquipmentTip | null): void
  onSelect?(sectionId: string): void
  /** After each move of the overview: one spot per section, and points along the trail, CSS pixels. */
  onSpots?(spots: Spot[], trail: { x: number; y: number }[]): void
  /** Can fire again later, e.g. when the walk loads its distant landscape. */
  onLoading?(loading: boolean): void
  onError?(kind: 'terrain' | 'tiles' | 'webgl'): void
  /** Position in metres along the trail; `end` when the trail stops there. */
  onWalk?(dist: number, playing: boolean, end: boolean): void
}
