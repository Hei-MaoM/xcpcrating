import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { searchDirectory, type SearchHit } from '../../lib/search'
import { usePlayerSearch, useSearchDirectory } from '../../lib/useSearch'
import { Icon } from './Icon'
import { SearchIcon } from './primitives'
import './search.css'

const labels = { all: '全部', player: '选手', school: '学校', contest: '比赛' }
const icons = { player: 'users', school: 'school', contest: 'trophy' } as const
type Scope = keyof typeof labels
const scopes = Object.keys(labels) as Scope[]
const examples = ['北大', 'jly', '清华 王', '杭州 ICPC']
const hitKey = (hit: SearchHit) => `${hit.kind}:${hit.id}`

function Highlight({ text, query }: { text: string; query: string }) {
  const words = query.split(/[\s@,，]+/).filter(Boolean).map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  if (!words.length) return text
  return text.split(new RegExp(`(${words.join('|')})`, 'ig')).map((part, i) => i % 2 ? <mark key={i}>{part}</mark> : part)
}

export function SearchBox({ placeholder = '搜索选手、学校、比赛' }: { placeholder?: string }) {
  const navigate = useNavigate()
  const container = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [composing, setComposing] = useState(false)
  const [query, setQuery] = useState('')
  const [scope, setScope] = useState<Scope>('all')
  const [selected, setSelected] = useState('')
  const pendingEnter = useRef(false)
  const [retry, setRetry] = useState(0)
  const term = composing ? '' : query.trim()
  const { directory, failed } = useSearchDirectory(open && Boolean(term) && scope !== 'player', retry)
  const needsPlayers = scope === 'player' || scope === 'all'
  const players = usePlayerSearch(open && needsPlayers, term, 60, retry)
  const directoryPending = scope !== 'player' && !directory && !failed
  const loading = directoryPending || (needsPlayers && (!players || players.partial))
  const error = (scope !== 'player' && failed) || (needsPlayers && players?.error)
  const hits = useMemo(() => {
    if (!term) return []
    const { schools, contests } = directory && scope !== 'player'
      ? searchDirectory(directory, term) : { schools: [], contests: [] }
    const people = players?.hits ?? []
    if (scope === 'school') return schools.slice(0, 60)
    if (scope === 'contest') return contests.slice(0, 60)
    if (scope === 'player') return people
    return [...schools.slice(0, 4), ...people.slice(0, 8), ...contests.slice(0, 4)]
      .sort((a, b) => b.score - a.score)
  }, [directory, players, term, scope])
  const active = Math.max(0, hits.findIndex(hit => hitKey(hit) === selected))
  const show = open && !composing

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return
      if (event.target instanceof HTMLElement && (event.target.matches('input,textarea,select') || event.target.isContentEditable)) return
      event.preventDefault()
      input.current?.focus()
      input.current?.select()
    }
    function outside(event: PointerEvent) {
      if (!container.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('keydown', shortcut)
    document.addEventListener('pointerdown', outside)
    return () => {
      document.removeEventListener('keydown', shortcut)
      document.removeEventListener('pointerdown', outside)
    }
  }, [])

  function change(value: string) {
    pendingEnter.current = false
    setQuery(value)
    setOpen(true)
    setSelected('')
    if (!value) setScope('all')
  }

  const go = useCallback((hit: SearchHit) => {
    pendingEnter.current = false
    setOpen(false)
    setSelected('')
    setQuery('')
    setScope('all')
    input.current?.blur()
    navigate(`/${hit.kind}/${encodeURIComponent(hit.id)}`)
  }, [navigate])

  // A quick Enter should use the current query, even when its worker reply is still in flight.
  useEffect(() => {
    if (!show) pendingEnter.current = false
    if (!pendingEnter.current || loading) return
    if (!hits.length || error) {
      pendingEnter.current = false
      return
    }
    const frame = requestAnimationFrame(() => {
      if (pendingEnter.current && document.activeElement === input.current) go(hits[active])
    })
    return () => cancelAnimationFrame(frame)
  }, [show, loading, hits, active, error, go])

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (composing || event.nativeEvent.isComposing || event.keyCode === 229) return
    if (event.key === 'Escape') {
      event.currentTarget.blur()
      setOpen(false)
    } else if (hits.length && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      event.preventDefault()
      pendingEnter.current = false
      const next = (active + (event.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length
      setSelected(hitKey(hits[next]))
      document.getElementById(`search-option-${next}`)?.scrollIntoView({ block: 'nearest' })
    } else if (event.key === 'Enter' && term && open) {
      event.preventDefault()
      if (hits.length && !loading) go(hits[active])
      else if (loading) pendingEnter.current = true
    }
  }

  return <div className="search" ref={container} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
  }}>
    <SearchIcon />
    <input ref={input} role="combobox" aria-keyshortcuts="/" aria-label="搜索选手、学校或比赛"
      placeholder={placeholder} autoComplete="off" spellCheck={false} maxLength={100}
      value={query} onChange={event => change(event.target.value)} onKeyDown={onKeyDown}
      onCompositionStart={() => setComposing(true)} onCompositionEnd={event => {
        setComposing(false)
        change(event.currentTarget.value)
      }}
      onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
      aria-expanded={show} aria-controls={show ? 'search-results' : undefined} aria-autocomplete="list"
      aria-activedescendant={show && hits.length ? `search-option-${active}` : undefined} />
    {query ? <button className="search__clear" type="button" aria-label="清空搜索"
      onMouseDown={event => event.preventDefault()} onClick={() => { change(''); input.current?.focus() }}>×</button>
      : <kbd aria-hidden="true">/</kbd>}
    {show && <div className="search__menu" onMouseDown={event => event.preventDefault()}>
      {term ? <div className="search__scopes" role="group" aria-label="搜索范围">
        {scopes.map(key => <button type="button" key={key} aria-pressed={scope === key}
          onClick={() => { pendingEnter.current = false; setScope(key); setSelected(''); input.current?.focus() }}>{labels[key]}</button>)}
      </div> : <div className="search__hints">
        <p>支持姓名、全拼、首字母和学校简称</p>
        <div>{examples.map(word => <button type="button" key={word}
          onClick={() => { change(word); input.current?.focus() }}>{word}</button>)}</div>
      </div>}
      <div className="search__list" id="search-results" role="listbox" aria-label="搜索结果" key={`${term}:${scope}`}>
        {hits.map((hit, i) => <button type="button" role="option" tabIndex={-1} id={`search-option-${i}`}
          key={hitKey(hit)} aria-selected={active === i} className={`search__item ${active === i ? 'is-active' : ''}`}
          onMouseMove={() => setSelected(hitKey(hit))} onClick={() => go(hit)}>
          <span className="search__symbol"><Icon name={icons[hit.kind]} size={17} /></span>
          <span className="search__copy"><b><Highlight text={hit.title} query={term} /></b>
            <span className="meta"><Highlight text={hit.meta} query={term} /></span>
          </span>
          <span className="search__kind">{labels[hit.kind]}</span>
        </button>)}
      </div>
      {term && <div role="status">
        {loading && <p className="search__empty">正在搜索{directoryPending ? '' : '选手'}…</p>}
        {error && <div className="search__empty">{failed && scope !== 'player' ? '学校和比赛' : '选手'}索引加载失败
          <button type="button" onClick={() => setRetry(n => n + 1)}>重试</button></div>}
        {!loading && !error && !hits.length && <p className="search__empty">未找到匹配结果，试试缩短关键词或切换搜索范围</p>}
      </div>}
    </div>}
  </div>
}
