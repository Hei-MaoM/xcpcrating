import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getContestsIndex, getSchools, type ContestIndexEntry, type SchoolRow } from '../../lib/data'
import { Icon } from '../../components/ui/Icon'
import { formatDate, formatScoreInt } from '../../lib/format'
import { categoryLabel } from '../contests/categories'
import { tiedRanks } from '../../lib/rank'
import { Rank } from './Rank'

export function BoardAside() {
  const [contests, setContests] = useState<ContestIndexEntry[]>([])
  const [schools, setSchools] = useState<SchoolRow[]>([])
  useEffect(() => {
    let active = true
    getContestsIndex().then(items => {
      if (active) setContests([...items].sort((a, b) => Date.parse(b.startAt) - Date.parse(a.startAt)).slice(0, 5))
    }).catch(() => {})
    getSchools().then(items => {
      if (active) setSchools(items.slice(0, 5))
    }).catch(() => {})
    return () => { active = false }
  }, [])
  const ranks = tiedRanks(schools.map(s => s.rating))
  return <aside className="board-aside">
    <Link className="guide" to="/rules">
      <h2>积分规则</h2>
      <p>了解 Rating 如何计算</p>
      <span>查看规则 <Icon name="arrow" size={15} /></span>
    </Link>
    {contests.length > 0 && <section className="rail-card">
      <div className="rail-head">
        <h2><Icon name="calendar" size={19} />近期比赛</h2>
        <Link to="/contests">全部比赛 <Icon name="arrow" size={14} /></Link>
      </div>
      {contests.map(c => <Link className="recent" key={c.slug} to={`/contest/${c.slug}`}>
        <strong title={c.title}>{c.title}</strong>
        <span><b className={`series series--${c.category}`}>{categoryLabel(c.category)}</b>
          <time dateTime={c.startAt}>{formatDate(c.startAt).replaceAll('/', '.')}</time>
          <span>{c.teamCount.toLocaleString('en-US')} 支队伍</span></span>
      </Link>)}
    </section>}
    {schools.length > 0 && <section className="rail-card top-schools">
      <div className="rail-head"><h2><Icon name="school" size={19} />学校榜</h2>
        <Link to="/schools">完整榜单 <Icon name="arrow" size={14} /></Link>
      </div>
      {schools.map((school, i) => <Link key={school.org} to={`/school/${encodeURIComponent(school.org)}`}>
        <Rank value={ranks[i]} />
        {school.org}<b>{formatScoreInt(school.rating)}</b>
      </Link>)}
    </section>}
  </aside>
}
