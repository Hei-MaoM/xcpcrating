import { Avatar } from '../../components/ui/Avatar'
import { useEffect, useMemo, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import {
  getPlayer,
  DataError,
  type MedalTier,
  type PlayerDetail,
  type PlayerHistoryEntry,
} from '../../lib/data'
import { formatDate, formatScore } from '../../lib/format'
import { Caret, CountUp, Reveal, RuleDraw } from '../../components/ui'
import { RatingChart } from '../../components/charts/RatingChart'
import { PlayerSkillPanel } from './PlayerSkillPanel'
import { careerSpan, sortedByTime } from './stats'
import { contestHref } from './playerPresentation'

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; player: PlayerDetail }
  | { status: 'notFound' }
  | { status: 'error'; message: string }

const TIERS: { key: MedalTier; label: string }[] = [
  { key: 'final', label: '决赛' },
  { key: 'regional', label: '区域赛' },
  { key: 'invitational', label: '邀请赛' },
  { key: 'provincial', label: '省赛' },
]

const ZERO = { gold: 0, silver: 0, bronze: 0 }

/** The four-tier medal wall (always shows all tiers; zero counts dim out). */
function MedalWall({ player }: { player: PlayerDetail }) {
  const disc = (n: number, cls: string, label: string) => (
    <div className="mw-pip" style={{ opacity: n === 0 ? 0.34 : 1 }}>
      <i className={`metal metal--${cls}`} style={{ width: 18, height: 18 }} />
      <span className="mw-pip__label">{label}</span>
      <span className={`mw-pip__n ${n === 0 ? 'is-zero' : ''}`}>{n}</span>
    </div>
  )
  return (
    <div className="medal-wall">
      {TIERS.map(({ key, label }) => {
        const m = player.medals?.[key] ?? ZERO
        const total = m.gold + m.silver + m.bronze
        return (
          <Reveal as="div" className="mw-cell" key={key}>
            <div className="mw-cell__top">
              <span className="mw-cell__cat serif">{label}</span>
              <span className="mw-cell__total tnum">
                <CountUp value={total} />
              </span>
            </div>
            <div className="mw-cell__pips">
              {disc(m.gold, 'gold', '金')}
              {disc(m.silver, 'silver', '银')}
              {disc(m.bronze, 'bronze', '铜')}
            </div>
          </Reveal>
        )
      })}
    </div>
  )
}

function Dossier({ player }: { player: PlayerDetail }) {
  // Older player shards can also contain starred appearances.
  const officialRows = useMemo(
    () => player.history.filter((h) => h.official),
    [player.history],
  )
  const span = careerSpan(officialRows)
  const best = useMemo(() => {
    const ranks = officialRows
      .map((h) => h.rankOfficial)
      .filter((r): r is number => r !== null)
    return ranks.length ? Math.min(...ranks) : null
  }, [officialRows])
  const boardRating = player.officialRating
  const boardRank = player.officialRank
  const hasBoardRating = boardRating !== null

  const chartHistory = useMemo<PlayerHistoryEntry[]>(() => {
    return officialRows
      .filter((h) => h.ratedOfficial && h.perfOfficial !== null)
      .map((h) => ({
        ...h,
        perf: h.perfOfficial as number,
        rating_after: h.ratingAfterOfficial,
        mu_after: h.muAfterOfficial,
      }))
  }, [officialRows])

  const tableRows = useMemo(
    () => sortedByTime(officialRows).reverse(),
    [officialRows],
  )

  return (
    <div className="page-enter">
      <section className="wrap dossier-topbar">
        <Link to="/" className="crumb">
          <Caret dir="left" size={12} /> 选手榜单
        </Link>
      </section>

      {/* hero */}
      <section className="wrap dossier-hero">
        <div className="dossier-id">
          <span className="eyebrow eyebrow--oxford">选手档案</span>
          <h1 className="display dossier-name"><Avatar player={player.key} />{player.name}</h1>
          <div className="dossier-school">{player.org ? <Link to={`/school/${encodeURIComponent(player.org)}`}>{player.org}</Link> : '—'}</div>
          <div className="stat-row">
            <div className="stat">
              <span className="stat__k">正式场次</span>
              <span className="stat__v tnum">
                <CountUp value={officialRows.length} />
              </span>
            </div>
            <div className="stat">
              <span className="stat__k">最佳名次</span>
              <span className="stat__v">
                {best === null ? '—' : <>第 <CountUp value={best} className="tnum" /></>}
              </span>
            </div>
            <div className="stat">
              <span className="stat__k">生涯跨度</span>
              <span className="stat__v stat__v--sm tnum">
                {formatDate(span.firstAt)} <span className="dim">至</span> {formatDate(span.lastAt)}
              </span>
            </div>
          </div>
        </div>

        <aside className="honor-card">
          <div className="honor-card__rail" />
          <span className="eyebrow">预测分 · 仅正式参赛</span>
          <div className="honor-card__num serif tnum">
            {hasBoardRating ? (
              <CountUp value={boardRating ?? 0} decimals={1} duration={1300} />
            ) : (
              '—'
            )}
          </div>
          <div className="honor-card__rank">
            <i className="metal metal--gold" style={{ width: 15, height: 15 }} />
            {hasBoardRating && boardRank !== null ? (
              <>
                积分榜第 <span className="tnum">{boardRank}</span> 位
              </>
            ) : (
              '无正式参赛记录'
            )}
          </div>
        </aside>
      </section>

      {/* medal wall */}
      <section className="wrap" style={{ paddingTop: 8, paddingBottom: 48 }}>
        <div className="section-label">
          <span className="eyebrow">奖牌墙</span>
          <RuleDraw className="section-label__rule" />
        </div>
        <MedalWall player={player} />
      </section>

      <PlayerSkillPanel player={player} />

      {/* trajectory chart */}
      <section className="band--2">
        <div className="wrap" style={{ paddingTop: 56, paddingBottom: 56 }}>
          <div className="chart-head">
            <span
              className="eyebrow eyebrow--oxford"
              style={{ fontSize: 14, letterSpacing: '0.22em' }}
            >
              表现分轨迹
            </span>
            <p className="chart-caption">
              散点为每场正式参赛的表现分，折线为各场赛后的预测分。当前分按最近收录比赛的次日零点重新计算，可能与最后一次参赛的赛后分不同。
              <br />
              悬停任意一场查看卷宗。
            </p>
          </div>
          <div className="card chart-card">
            <RatingChart history={chartHistory} rating={boardRating} />
          </div>
        </div>
      </section>

      {/* per-contest history */}
      <section className="wrap" style={{ paddingTop: 56, paddingBottom: 72 }}>
        <div className="section-label">
          <span className="eyebrow">逐场历史</span>
          <RuleDraw className="section-label__rule" />
        </div>
        <div className="board-card" style={{ marginTop: 20 }}>
          <div className="table-scroll">
          <table className="tbl history-tbl">
            <colgroup>
              <col style={{ width: '120px' }} />
              <col />
              <col style={{ width: '160px' }} />
              <col style={{ width: '120px' }} />
              <col style={{ width: '108px' }} />
              <col style={{ width: '110px' }} />
            </colgroup>
            <thead>
              <tr>
                <th>日期</th>
                <th>比赛</th>
                <th>队名</th>
                <th className="right">名次</th>
                <th className="right">表现分</th>
                <th className="right">赛后分</th>
              </tr>
            </thead>
            <tbody>
              {tableRows.map((h, i) => {
                const perfVal = h.ratedOfficial ? h.perfOfficial : null
                const ratingVal = h.ratedOfficial ? h.ratingAfterOfficial : null
                return (
                  <tr key={`${h.contestId}-${i}`}>
                    <td className="dim tnum">{formatDate(h.startAt)}</td>
                    <td style={{ fontWeight: 500 }}>
                      <Link className="link-contest" to={contestHref(h.contestId)}>
                        {h.title}
                      </Link>
                    </td>
                    <td className="muted">
                      <span className="team-name" style={{ fontSize: 15 }}>
                        {h.teamName}
                      </span>
                    </td>
                    <td className="right tnum">
                      {h.rankOfficial ?? '—'} <span className="dim">/ {h.teamCountOfficial ?? '—'}</span>
                    </td>
                    <td className="right">
                      {perfVal === null ? (
                        <span className="dim">—</span>
                      ) : (
                        <span className="score-strong" style={{ fontSize: 16 }}>
                          {formatScore(perfVal)}
                        </span>
                      )}
                    </td>
                    <td className="right tnum muted">
                      {ratingVal === null ? <span className="dim">—</span> : formatScore(ratingVal)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          </div>
          <div className="history-foot">共 {officialRows.length} 场正式参赛</div>
        </div>
      </section>
    </div>
  )
}

/**
 * Player detail page (route: #/player/:key). Loads the player's shard, then
 * renders the Light Luxury dossier: hero + honor card, medal wall, trajectory
 * chart, and per-contest history. A 404 path handles unknown keys.
 */
export default function PlayerPage() {
  const { key } = useParams<{ key: string }>()
  const [state, setState] = useState<LoadState>({ status: 'loading' })

  useEffect(() => {
    if (!key) return
    let cancelled = false
    getPlayer(key)
      .then((player) => !cancelled && setState({ status: 'ready', player }))
      .catch((error: unknown) => {
        if (cancelled) return
        if (error instanceof DataError && (error.status === undefined || error.status === 404)) {
          setState({ status: 'notFound' })
          return
        }
        setState({
          status: 'error',
          message: error instanceof Error ? error.message : '未知错误，请稍后重试。',
        })
      })
    return () => {
      cancelled = true
    }
  }, [key])

  // Effects run after paint; avoid showing the previous player's dossier for
  // one frame while a route transition starts loading the new shard.
  if (state.status === 'ready' && state.player.key !== key) {
    return (
      <div className="page-enter">
        <div className="state" role="status" aria-live="polite">
          <p className="state__title">加载中…</p>
          <p>正在读取选手档案。</p>
        </div>
      </div>
    )
  }

  if (!key) {
    return (
      <div className="page-enter">
        <div className="state" role="status">
          <p className="state__title">未找到该选手</p>
          <p>缺少选手键值，无法读取档案。</p>
          <p style={{ marginTop: 16 }}>
            <Link className="btn" to="/">
              去榜单查找
            </Link>
          </p>
        </div>
      </div>
    )
  }

  if (state.status === 'loading') {
    return (
      <div className="page-enter">
        <div className="state" role="status" aria-live="polite">
          <p className="state__title">加载中…</p>
          <p>正在读取选手档案。</p>
        </div>
      </div>
    )
  }

  if (state.status === 'error') {
    return (
      <div className="page-enter">
        <div className="state" role="alert">
          <p className="state__title">加载失败</p>
          <p>{state.message}</p>
          <p style={{ marginTop: 16 }}>
            <Link className="btn" to="/">
              返回榜单
            </Link>
          </p>
        </div>
      </div>
    )
  }

  if (state.status === 'notFound') {
    return (
      <div className="page-enter">
        <div className="state" role="status">
          <p className="state__title">未找到该选手</p>
          <p>
            键值 <code>{key}</code> 在数据集中不存在，可能拼写有误或参赛场次过少未被收录。
          </p>
          <p style={{ marginTop: 16 }}>
            <Link className="btn" to="/">
              去榜单查找
            </Link>
          </p>
        </div>
      </div>
    )
  }

  return <Dossier player={state.player} />
}
