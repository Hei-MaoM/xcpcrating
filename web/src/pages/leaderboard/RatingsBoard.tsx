import { useEffect, useMemo, useState } from 'react'
import { pageWindow, readPage } from '../../lib/paging'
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

interface MetaLoadState {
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
export function RatingsBoard() {
  const { page, org, setPage, setOrg } = useLeaderboardParams()

  const [metaLoad, setMetaLoad] = useState<MetaLoadState | null>(null)
  const [rowsLoad, setRowsLoad] = useState<RowsLoadState | null>(null)
  const meta = metaLoad?.data ?? null
  const metaError = metaLoad?.error ?? null

  useEffect(() => {
    let active = true
    getLeaderboardMeta()
      .then((data) => {
        if (active) setMetaLoad({ data })
      })
      .catch((err: unknown) => {
        if (active)
          setMetaLoad({
            error: err instanceof Error ? err.message : '榜单数据加载失败',
          })
      })
    return () => {
      active = false
    }
  }, [])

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
  const range = useMemo(() => pageWindow(total, page, pageSize, sourcePageSize),
    [total, page, pageSize, sourcePageSize])
  const { totalPages, page: clampedPage, start, pages: sourcePages } = range
  const invalidSchool = Boolean(org && meta && schoolCount === 0)
  const loadKey = JSON.stringify([org, clampedPage, pageSize, sourcePageSize])
  const rows = invalidSchool
    ? []
    : rowsLoad?.key === loadKey
      ? (rowsLoad.data ?? null)
      : null
  const rowsError = rowsLoad?.key === loadKey ? (rowsLoad.error ?? null) : null
  const error = metaError ?? rowsError
  const pageRows = rows ?? []

  useEffect(() => {
    if (!meta || invalidSchool) return
    let active = true
    const load = org
      ? getLeaderboardSchool(org).then((schoolRows) =>
          schoolRows.slice(start, start + pageSize),
        )
      : readPage(range, getLeaderboardPage)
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
  }, [meta, org, invalidSchool, start, pageSize, range, loadKey])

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
          <Standings rows={pageRows} onSchool={setOrg}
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
