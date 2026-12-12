import { pageWindow, readPage } from '../../lib/paging'
import { decodeSkillLeaderboardRows } from '../../lib/skillLeaderboardCodec'
import type { SkillLeaderboardIndex, SkillLeaderboardIndexRow } from '../../lib/data'
import type { SkillBoardPage, SkillBoardQuery } from './skillWorkerProtocol'
import { buildSkillLeaderboardIndexRows, filterSkillLeaderboardRows } from './skillBoardPresentation'

/** Build exactly one viewport of the board; the page is clamped to the result. */
export function buildSkillBoardPage(
  rows: readonly SkillLeaderboardIndexRow[],
  query: string,
  page: number,
  pageSize: number,
): SkillBoardPage {
  let all = decoded.get(rows)
  if (!all) {
    all = buildSkillLeaderboardIndexRows(rows)
    decoded.set(rows, all)
  }
  const filtered = filterSkillLeaderboardRows(all, query)
  const size = Math.max(1, Math.floor(pageSize))
  const range = pageWindow(filtered.length, page, size, size)
  return { rows: filtered.slice(range.start, range.end), total: filtered.length, totalPages: range.totalPages, page: range.page }
}

// The request cache bounds the lifetime of the raw payload. Don't expand all
// compact rows again on every keystroke in a global search.
const decoded = new WeakMap<readonly SkillLeaderboardIndexRow[], ReturnType<typeof buildSkillLeaderboardIndexRows>>()
const expanded = new WeakMap<SkillLeaderboardIndex, SkillLeaderboardIndexRow[]>()

type AxisMeta = Omit<SkillLeaderboardIndex, 'rows'> & {
  rowFields: string[]
  totalPlayers: number
  pageSize: number
}

/** Only ranked shards are safe to display in isolation. Search always spans the axis. */
export async function loadSkillPage(
  request: SkillBoardQuery,
  read: <T>(path: string) => Promise<T>,
): Promise<SkillBoardPage> {
  const { mode, tier, axis, query, page, pageSize } = request
  const root = `skill-leaderboards/${mode}/${tier}/${axis}`
  if (!query.trim()) {
    const meta = await read<AxisMeta>(`${root}/meta.json`)
    if (meta.rowFields.includes('rank')) {
      const range = pageWindow(meta.totalPlayers, page, pageSize, meta.pageSize)
      const rows = await readPage(range, async n => {
        const part = await read<Pick<SkillLeaderboardIndex, 'rows'>>(`${root}/page-${n}.json`)
        return decodeSkillLeaderboardRows({ ...meta, rows: part.rows }).rows
      })
      return { rows: buildSkillLeaderboardIndexRows(rows), total: meta.totalPlayers, page: range.page, totalPages: range.totalPages }
    }
  }
  const raw = await read<SkillLeaderboardIndex>(`${root}.json`)
  let rows = expanded.get(raw)
  if (!rows) {
    rows = decodeSkillLeaderboardRows(raw).rows
    expanded.set(raw, rows)
  }
  return buildSkillBoardPage(rows, query, page, pageSize)
}
