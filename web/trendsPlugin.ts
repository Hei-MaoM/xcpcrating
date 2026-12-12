import { packTrends, trendGroup, type Trends } from './src/pages/leaderboard/trends'
import type { LeaderboardRowRaw } from './src/lib/data'

export type TrendRow = [key: string, org: string, scores: number[]]
export function writeTrends(
  rows: TrendRow[] | Parameters<typeof packTrends>[0],
  pages: LeaderboardRowRaw[][],
  write: (file: string, data: unknown) => void,
) {
  const groups = packTrends(rows)
  groups.forEach((group, i) => write(`trends/group-${i}.json`, group))
  pages.forEach((rows, i) => {
    const page: Trends = Object.create(null)
    for (const [key, , org] of rows) page[key] = groups[trendGroup(org)][key]
    write(`trends/page-${i + 1}.json`, page)
  })
}
