import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Caret } from '../../components/ui'
import { Avatar } from '../../components/ui/Avatar'
import { Icon } from '../../components/ui/Icon'
import { getTrendFile, type LeaderboardRow } from '../../lib/data'
import { formatScoreInt } from '../../lib/format'
import { Rank } from './Rank'
import { linePoints, trendGroup, type Trends } from './trends'

function Sparkline({ scores }: { scores?: number[] }) {
  if (!scores?.length) return <span className="dim">—</span>
  const points = linePoints(scores)
  const end = Number(points.slice(points.lastIndexOf(',') + 1))
  const label = `最近 ${scores.length} 场积分：${scores.map(Math.round).join(' → ')}`
  return <svg viewBox="0 0 102 32" className={`trend ${scores.at(-1)! < scores[scores.length - 2] ? 'fell' : ''}`} role="img" aria-label={label}>
    <title>{label}</title>
    <polygon points={`2,31 ${points} 98,31`} fill="currentColor" opacity=".08" />
    <polyline points={points} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" fill="none" />
    <circle cx="98" cy={end} r="2.8" fill="currentColor" />
  </svg>
}

interface Props {
  rows: LeaderboardRow[]
  onSchool: (org: string) => void
  board: 'official' | 'all'
  pages: number[] | null
  empty: string
}
export function Standings({ rows, onSchool, board, pages, empty }: Props) {
  const official = board === 'official'
  const [trends, setTrends] = useState<Trends>({})
  const files = pages ? pages.map(page => `page-${page}`) : [...new Set(rows.map(r => `group-${trendGroup(r.org)}`))]
  const request = official ? files.join(',') : ''
  useEffect(() => {
    if (!request) return
    let active = true
    Promise.all(request.split(',').map(file => getTrendFile(file).catch(() => ({})))).then(parts => {
      if (active) setTrends(Object.assign({}, ...parts))
    })
    return () => { active = false }
  }, [request])
  return <table className="tbl standings">
    <thead><tr>
      <th>排名</th><th>选手</th><th className="org-col">学校</th>
      <th className="right">参赛场次</th>
      <th className="right rating-col" aria-sort="descending">Rating <Icon name="down" size={14} /></th>
      {official && <th className="trend-col" title="最近 10 场正式比赛的赛后积分">近期走势</th>}
      <th aria-label="查看选手" />
    </tr></thead>
    <tbody>{rows.map(r => {
      const url = `/player/${encodeURIComponent(r.key)}${board === 'all' ? '?board=all' : ''}`
      return <tr key={r.key} className="row-link">
        <td><Rank value={r.rank} /></td>
        <td><Link className="identity" to={url}>
          <Avatar player={r.key} /><span><b>{r.name}</b><small>{r.org || '—'}</small></span>
        </Link></td>
        <td className="org-col">{r.org ? <button className="school-link" onClick={() => onSchool(r.org)} title={`筛选${r.org}`}>{r.org}</button> : '—'}</td>
        <td className="right muted">{r.contests}</td>
        <td className="right"><span className="score-strong">{formatScoreInt(r.rating)}</span></td>
        {official && <td className="trend-col"><Link className="trend-link" to={url} tabIndex={-1} aria-label={`查看${r.name}的积分历史`}>
          <Sparkline scores={trends[r.key]} />
        </Link></td>}
        <td><Caret dir="right" size={14} /></td>
      </tr>
    })}
    {!rows.length && <tr><td colSpan={official ? 7 : 6} className="center dim">{empty}</td></tr>}
    </tbody>
  </table>
}
