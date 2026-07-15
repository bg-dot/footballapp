// Converts raw probabilities/counts into whole percentages that sum to
// exactly 100 (largest-remainder rounding), so a 3-way split never reads
// e.g. 33/33/33 = 99 or 34/34/34 = 102 on screen.
export function toPercents(h: number, d: number, a: number): [number, number, number] {
  const exact = [h * 100, d * 100, a * 100]
  const floors = exact.map(Math.floor)
  const remainder = 100 - floors.reduce((s, v) => s + v, 0)
  const order = [0, 1, 2].sort((i, j) => (exact[j] - floors[j]) - (exact[i] - floors[i]))
  for (let i = 0; i < remainder; i++) floors[order[i]]++
  return floors as [number, number, number]
}
