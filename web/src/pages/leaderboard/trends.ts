// Shared by the build and browser for school-filtered results. Unfiltered
// results use dedicated files matching the exported leaderboard pages.
export function trendGroup(org: string) {
  let hash = 0
  for (const char of org) hash = (Math.imul(31, hash) + char.charCodeAt(0)) | 0
  return hash & 63
}

export type Trends = Record<string, number[]>
export function packTrends(rows: ([string, string, string, number[], number[]] | [string, string, number[]])[]) {
  const groups = Array.from({ length: 64 }, (): Trends => Object.create(null))
  for (const row of rows) {
    const [key, org, scores] = row.length === 3 ? row : [row[0], row[2], row[4]]
    if (scores.length > 1) groups[trendGroup(org)][key] = scores.slice(-10)
  }
  return groups
}

export function linePoints(scores: number[]) {
  if (scores.length < 2) return ''
  const min = Math.min(...scores)
  const range = Math.max(...scores) - min
  return scores.map((score, i) => {
    const x = 2 + 96 * i / (scores.length - 1)
    const y = range ? 27 - 24 * (score - min) / range : 15
    return `${Math.round(x)},${Math.round(y)}`
  }).join(' ')
}
