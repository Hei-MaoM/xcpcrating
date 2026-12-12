import { useEffect, useMemo, useState } from 'react'
import { Standings } from './Standings'
import { Caret } from '../../components/ui'
import {
  getLeaderboardMeta,
  getLeaderboardPage,
  getLeaderboardSchool,
  type LeaderboardMeta,
  type LeaderboardRow,
} from '../../lib/data'
import { SchoolFilter } from './SchoolFilter'
import type { SchoolOption } from './schools'
import { useLeaderboardParams } from './useLeaderboardParams'
import { PageJump } from './PageJump'

const PAGE_SIZE = 30

interface RatingsBoardProps {
  /** Official-only caliber (打星/非正式 excluded) vs the all-participation board. */
  official: boolean
}

interface MetaLoadState {
  official: boolean
  data?: LeaderboardMeta
  error?: string
}

interface RowsLoadState {
  key: string
  data?: LeaderboardRow[]
  error?: string
}

/**
 * The current-rating leaderboard. Metadata carries total/school counts; the
 * browser fetches only the current 100-row page or one small school hash bucket.
 * Every row already carries its global rank from the exporter.
 */
export function RatingsBoard({ official }: RatingsBoardProps) {
  const { page, org, setPage, setOrg } = useLeaderboardParams()

  const [metaLoad, setMetaLoad] = useState<MetaLoadState | null>(null)
  const [rowsLoad, setRowsLoad] = useState<RowsLoadState | null>(null)
  const meta = metaLoad?.official === official ? (metaLoad.data ?? null) : null
  const metaError =
    metaLoad?.official === official ? (metaLoad.error ?? null) : null

  useEffect(() => {
    let active = true
    getLeaderboardMeta(official)
      .then((data) => {
        if (active) setMetaLoad({ official, data })
      })
      .catch((err: unknown) => {
        if (active)
          setMetaLoad({
            official,
            error: err instanceof Error ? err.message : '榜单数据加载失败',
          })
      })
    return () => {
      active = false
    }
  }, [official])

  const schoolOptions = useMemo<SchoolOption[]>(
    () =>
      (meta?.schools ?? [])
        .map(([school, count]) => ({ org: school, count }))
        .sort(
          (a, b) =>
            b.count - a.count || a.org.localeCompare(b.org, 'zh-CN'),
        ),
    [meta],
  )
  const schoolCount = org
    ? (meta?.schools.find(([school]) => school === org)?.[1] ?? 0)
    : null
  const total = org ? schoolCount ?? 0 : (meta?.total ?? 0)
  const sourcePageSize = meta?.pageSize ?? 100
  const pageSize = PAGE_SIZE
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const clampedPage = Math.min(Math.max(1, page), totalPages)
  const start = (clampedPage - 1) * pageSize
  const sourcePage = Math.floor(start / sourcePageSize) + 1
  const sourceOffset = start % sourcePageSize
  const invalidSchool = Boolean(org && meta && schoolCount === 0)
  const loadKey = JSON.stringify([official, org, clampedPage, pageSize, sourcePage])
  const rows = invalidSchool
    ? []
    : rowsLoad?.key === loadKey
      ? (rowsLoad.data ?? null)
      : null
  const rowsError = rowsLoad?.key === loadKey ? (rowsLoad.error ?? null) : null
  const error = metaError ?? rowsError
  const pageRows = rows ?? []
  const crossesPage = sourceOffset + pageRows.length > sourcePageSize
  const sourcePages = crossesPage ? [sourcePage, sourcePage + 1] : [sourcePage]

  useEffect(() => {
    if (!meta || invalidSchool) return
    let active = true
    const load = org
      ? getLeaderboardSchool(official, org).then((schoolRows) =>
          schoolRows.slice(start, start + pageSize),
        )
      : (sourceOffset + pageSize <= sourcePageSize || sourcePage * sourcePageSize >= total
          ? getLeaderboardPage(official, sourcePage)
          : Promise.all([
              getLeaderboardPage(official, sourcePage),
              getLeaderboardPage(official, sourcePage + 1),
            ]).then(([current, next]) => [...current, ...next])
        ).then((sourceRows) => sourceRows.slice(sourceOffset, sourceOffset + pageSize))
    load
      .then((data) => {
        if (active) setRowsLoad({ key: loadKey, data })
      })
      .catch((err: unknown) => {
        if (active)
          setRowsLoad({
            key: loadKey,
            error: err instanceof Error ? err.message : '榜单数据加载失败',
          })
      })
    return () => {
      active = false
    }
  }, [meta, official, org, invalidSchool, start, pageSize, sourcePage, sourceOffset, sourcePageSize, total, clampedPage, loadKey])

  return (
    <>
      <div className="toolbar">
        <SchoolFilter
          value={org}
          options={schoolOptions}
          onChange={(next) => {
            setOrg(next)
          }}
          disabled={meta === null}
        />
        {org ? <button className="reset-org" onClick={() => setOrg(null)}>清除筛选</button> :
          <span className="mobile-count">{meta && `共 ${total.toLocaleString('en-US')} 人上榜`}</span>}
      </div>

      {error ? (
        <div className="state" role="alert">
          <p className="state__title">无法加载榜单</p>
          <p>{error}</p>
        </div>
      ) : meta === null || rows === null ? (
        <div className="state" role="status">
          榜单加载中…
        </div>
      ) : (
        <>
          <Standings rows={pageRows} board={official ? 'official' : 'all'} onSchool={setOrg}
            pages={org ? null : sourcePages}
            empty={org ? `${org} 暂无上榜选手。` : '暂无上榜选手。'} />

          {total > 0 ? (
            <div className="pager">
              <span>
                第 <span className="tnum">{start + 1}–{start + pageRows.length}</span> 项，共{' '}
                <span className="tnum">{total.toLocaleString('en-US')}</span> 项
              </span>
              <div className="pager__ctrl">
                <button
                  className="pager__btn"
                  title="上一页"
                  disabled={clampedPage <= 1}
                  aria-label="上一页"
                  onClick={() => setPage(clampedPage - 1)}
                >
                  <Caret dir="left" />
                </button>
                <span className="pager__page tnum">第 {clampedPage} / {totalPages} 页</span>
                <PageJump page={clampedPage} totalPages={totalPages} onChange={setPage} />
                <button
                  className="pager__btn"
                  title="下一页"
                  disabled={clampedPage >= totalPages}
                  aria-label="下一页"
                  onClick={() => setPage(clampedPage + 1)}
                >
                  <Caret dir="right" />
                </button>
              </div>
            </div>
          ) : null}
        </>
      )}
    </>
  )
}
