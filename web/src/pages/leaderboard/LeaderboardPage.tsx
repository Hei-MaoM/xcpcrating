import { useEffect, useState } from 'react'
import { getHome, type HomeSummary } from '../../lib/data'
import { formatDate } from '../../lib/format'
import { Icon } from '../../components/ui/Icon'
import { BoardAside } from './BoardAside'
import { Navigate, useSearchParams } from 'react-router-dom'
import { RatingsBoard } from './RatingsBoard'
import { SkillBoard } from './SkillBoard'
import './dashboard.css'

type BoardKind = 'official' | 'skill'

const views = [
  ['official', '正式参赛', '仅计入正式参赛成绩'],
  ['skill', '维度榜单', '比较十三个题型维度的长期能力'],
] as const

function Overview({ board, home }: { board: BoardKind; home?: HomeSummary }) {
  const counts = home?.counts
  return <header className="overview">
    <h1>选手排行榜</h1>
    {board === 'official' && <div className="overview-stats">
      <span><Icon name="users" size={16} />选手 <b>{counts?.players.toLocaleString('en-US') ?? '—'}</b></span>
      <span><Icon name="school" size={16} />学校 <b>{counts?.schools.toLocaleString('en-US') ?? '—'}</b></span>
      <span><Icon name="trophy" size={16} />比赛 <b>{counts?.contests ?? '—'}</b></span>
    </div>}
    {home && <span className="updated"><Icon name="clock" size={15} />数据更新于 {formatDate(home.generatedAt).replaceAll('/', '.')}</span>}
  </header>
}

export default function LeaderboardPage() {
  const [home, setHome] = useState<HomeSummary>()
  useEffect(() => {
    getHome().then(setHome).catch(() => {})
  }, [])
  const [searchParams, setSearchParams] = useSearchParams()
  if (searchParams.get('board') === 'period') return <Navigate to="/" replace />
  if (searchParams.get('board') === 'all') {
    const params = new URLSearchParams(searchParams)
    params.delete('board')
    return <Navigate to={{ search: params.toString() }} replace />
  }
  const board: BoardKind = searchParams.get('board') === 'skill' ? 'skill' : 'official'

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
      <Overview board={board} home={home} />
      <div className="dashboard-grid">
        <section className={`results results--${board}`} aria-label="选手积分">
          <div className="view-switch" role="tablist" aria-label="榜单类型">
            {views.map(([key, label, hint]) => <button key={key} type="button" role="tab"
              aria-selected={board === key} title={hint} onClick={() => selectBoard(key)}>
              {label}
            </button>)}
          </div>
          {board === 'skill' ? <SkillBoard /> : <RatingsBoard />}
        </section>
        <BoardAside home={home} />
      </div>
    </div>
  )
}
