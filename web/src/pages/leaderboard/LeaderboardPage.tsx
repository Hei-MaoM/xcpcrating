import { useEffect, useState } from 'react'
import { getLeaderboardMeta, getMeta, type Meta } from '../../lib/data'
import { formatDate } from '../../lib/format'
import { Icon } from '../../components/ui/Icon'
import { BoardAside } from './BoardAside'
import { Navigate, useSearchParams } from 'react-router-dom'
import { RatingsBoard } from './RatingsBoard'
import { SkillBoard } from './SkillBoard'
import './dashboard.css'

type BoardKind = 'all' | 'official' | 'skill'

function readBoard(raw: string | null): BoardKind {
  if (raw === 'all') return 'all'
  if (raw === 'skill') return 'skill'
  return 'official'
}

const views = [
  ['official', '正式参赛', '仅计入正式参赛成绩'],
  ['all', '全部参赛', '含打星（非正式）场次'],
  ['skill', '维度榜单', '比较十三个题型维度的长期能力'],
] as const

function Overview({ board }: { board: BoardKind }) {
  const all = board === 'all'
  const [meta, setMeta] = useState<Meta>()
  const [counts, setCounts] = useState<{ players: number; schools: number }>()
  useEffect(() => {
    getMeta().then(setMeta).catch(() => {})
  }, [])
  useEffect(() => {
    let active = true
    getLeaderboardMeta(!all).then(data => {
      if (active) setCounts({ players: data.total, schools: data.schools.length })
    }).catch(() => {})
    return () => { active = false }
  }, [all])
  return <header className="overview">
    <h1>选手排行榜</h1>
    {(board === 'all' || board === 'official') && <div className="overview-stats">
      <span><Icon name="users" size={16} />选手 <b>{counts?.players.toLocaleString('en-US') ?? '—'}</b></span>
      <span><Icon name="school" size={16} />学校 <b>{counts?.schools.toLocaleString('en-US') ?? '—'}</b></span>
      <span><Icon name="trophy" size={16} />比赛 <b>{meta?.counts.contests ?? '—'}</b></span>
    </div>}
    {meta && <span className="updated"><Icon name="clock" size={15} />数据更新于 {formatDate(meta.generatedAt).replaceAll('/', '.')}</span>}
  </header>
}

export default function LeaderboardPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  if (searchParams.get('board') === 'period') return <Navigate to="/" replace />
  const board = readBoard(searchParams.get('board'))

  function selectBoard(next: BoardKind) {
    setSearchParams(
      (prev) => {
        const merged = new URLSearchParams(prev)
        if (next === 'official') merged.delete('board')
        else merged.set('board', next)
        merged.delete('page')
        merged.delete('from') // legacy param from the earlier range-based view
        merged.delete('to')
        // The thirteen-dimension board owns these; drop them when it is closed so
        // the other boards never inherit a stale axis or search term.
        if (next !== 'skill') {
          merged.delete('axis')
          merged.delete('caliber')
          merged.delete('q')
        }
        return merged
      },
      { replace: false },
    )
  }

  return (
    <div className="wrap page-enter dashboard">
      <Overview board={board} />
      <div className="dashboard-grid">
        <section className={`results results--${board}`} aria-label="选手积分">
          <div className="view-switch" role="tablist" aria-label="榜单类型">
            {views.map(([key, label, hint]) => <button key={key} type="button" role="tab"
              aria-selected={board === key} title={hint} onClick={() => selectBoard(key)}>
              {label}
            </button>)}
          </div>
          {board === 'skill' ? <SkillBoard /> : <RatingsBoard official={board === 'official'} />}
        </section>
        <BoardAside />
      </div>
    </div>
  )
}
