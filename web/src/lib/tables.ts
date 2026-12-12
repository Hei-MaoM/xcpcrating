import type { ContestDetail, ContestTeam, ProblemIndexRow } from './data'
import type { ContestReviewScore } from './review'

export type ContestSummary = Omit<ContestDetail, 'teams'> & {
  review: ContestReviewScore
  officialCount: number
  allCount: number
  pageSize: number
}

/** Repeat field names once per table, not once per team or problem. */
export interface Table {
  fields: string[]
  rows: unknown[][]
}

export function packTable<T extends object>(items: T[]): Table {
  const fields = [...new Set(items.flatMap(item => Object.keys(item)))]
  return { fields, rows: items.map(item => fields.map(field => item[field as keyof T])) }
}

export function unpackTable<T>(table: Table): T[] {
  return table.rows.map(row => Object.fromEntries(table.fields.map((key, i) => [key, row[i]])) as T)
}

export function packProblems(items: ProblemIndexRow[]) {
  const contests = new Map<string, Pick<ProblemIndexRow, 'contestTitle' | 'startAt' | 'category' | 'tier'>>()
  const rows = items.map(({ contestSlug, contestTitle, startAt, category, tier, ...problem }) => {
    contests.set(contestSlug, { contestTitle, startAt, category, tier })
    return { contestSlug, ...problem }
  })
  return { contests: Object.fromEntries(contests), table: packTable(rows) }
}

export function unpackProblems(index: ReturnType<typeof packProblems>): ProblemIndexRow[] {
  return unpackTable<ProblemIndexRow>(index.table).map(row => ({ ...index.contests[row.contestSlug], ...row }))
}

export function contestPagePath(slug: string, official: boolean, page: number) {
  return `contests/${slug}/${official ? 'official' : 'all'}-${page}.json`
}

export function displayTeam(team: ContestTeam, official: boolean): ContestTeam {
  return {
    ...team,
    rank: official ? team.rankOfficial ?? team.rank : team.rank,
    perf: team.perfOfficial,
    preRating: team.preRatingOfficial,
    muDelta: team.muDeltaOfficial,
    predictedRank: team.predictedRankOfficial,
  }
}
