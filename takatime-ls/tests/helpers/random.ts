/**
 * a seeded random number generator, so failures reproduce
 *
 * @param seed seed
 *
 * @returns {() => number} next number in [0, 1)
 */
export function random(seed: number): () => number {
  let state = seed >>> 0 || 1

  return () => {
    // mulberry32
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)

    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}
