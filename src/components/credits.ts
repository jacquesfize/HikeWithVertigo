import type { MapLayer, TrekAnalysis } from '@/core/types'

export interface Credit { key: string; href: string }

/** Who must be named on a 3D view, map first, then terrain when it comes from elsewhere. */
export function credits(layer: MapLayer, terrain: TrekAnalysis['terrain'] | undefined): Credit[] {
  const ign = 'https://geoservices.ign.fr/'
  if (layer !== 'osm') return [{ key: 'map.ign', href: ign }]
  const list = [{ key: 'map.osm', href: 'https://www.openstreetmap.org/copyright' }]
  if (terrain && terrain !== 'terrarium') list.push({ key: 'map.reliefIgn', href: ign })
  return list
}

export const creditText = (t: (key: string) => string, layer: MapLayer, terrain: TrekAnalysis['terrain'] | undefined) =>
  credits(layer, terrain).map((c) => t(c.key)).join(', ')
