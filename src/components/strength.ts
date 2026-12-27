export type Strength = 'none' | 'little' | 'some' | 'much' | 'extreme'

/** A weight in words: nobody thinks of their fear as 0.65. */
export function strengthKey(weight: number): Strength {
  if (weight <= 0) return 'none'
  if (weight <= 0.25) return 'little'
  if (weight <= 0.5) return 'some'
  return weight <= 0.8 ? 'much' : 'extreme'
}
