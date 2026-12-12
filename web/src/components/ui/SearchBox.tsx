import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  getContestsIndex,
  getPlayerSearchPrefix,
  getSchools,
  type ContestIndexEntry,
  type SchoolRow,
} from '../../lib/data'
import {
  filterPlayerSearchEntries,
  type PlayerSearchEntry,
} from '../../lib/search'
import { useDebounce } from '../../lib/useDebounce'
import { pinyinInitials } from '../../lib/pinyin'
import { SearchIcon } from './primitives'
import { shouldLoadSearchIndexes } from './searchPresentation'
import { searchCache } from '../../lib/searchCache'

const DEBOUNCE_MS = 180
const MAX_PER_GROUP = 6

interface PlayerHit {
  kind: 'player'
  key: string
  title: string
  meta: string
}

interface SchoolHit {
  kind: 'school'
  org: string
  title: string
  meta: string
}

interface ContestHit {
  kind: 'contest'
  slug: string
  title: string
  meta: string
}

type Hit = SchoolHit | PlayerHit | ContestHit

interface SearchSchool {
  org: string
  rating: number
  contests: number
  hay: string
}
interface SearchContest {
  slug: string
  title: string
  category: string
  hay: string
}

function toSearchSchool(s: SchoolRow): SearchSchool {
  return { org: s.org, rating: s.rating, contests: s.contests, hay: `${s.org} ${pinyinInitials(s.org)}`.toLowerCase() }
}
function toSearchContest(c: ContestIndexEntry): SearchContest {
  return { slug: c.slug, title: c.title, category: c.category, hay: `${c.title}${c.category}${pinyinInitials(c.title)}${pinyinInitials(c.category)}`.toLowerCase() }
}

function matchSchools(schools: SearchSchool[], q: string): SchoolHit[] {
  const hits: SchoolHit[] = []
  for (const s of schools) {
    if (s.hay.includes(q)) {
      hits.push({
        kind: 'school',
        org: s.org,
        title: s.org,
        meta: `学校 · ${Math.round(s.rating)} 分 · ${s.contests} 场`,
      })
      if (hits.length >= MAX_PER_GROUP) break
    }
  }
  return hits
}

function matchContests(contests: SearchContest[], q: string): ContestHit[] {
  const hits: ContestHit[] = []
  for (const c of contests) {
    if (c.hay.includes(q)) {
      hits.push({ kind: 'contest', slug: c.slug, title: c.title, meta: c.category })
      if (hits.length >= MAX_PER_GROUP) break
    }
  }
  return hits
}

/**
 * Module-level singleton for preloading popular names.
 * Ensures we only load once across all SearchBox instances.
 */
let popularNamesPromise: Promise<PlayerSearchEntry[]> | null = null

function preloadPopularNames(): Promise<PlayerSearchEntry[]> {
  if (popularNamesPromise) return popularNamesPromise

  popularNamesPromise = fetch('/data/search-index/popular-names.json')
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return res.json()
    })
    .then((data: Array<{ key: string; name: string; org: string; contests: number; rating: number | null }>) => {
      return data.map((item) => ({
        key: item.key,
        name: item.name,
        org: item.org,
        contests: item.contests,
        hay: `${item.name}\u0001${item.org}\u0001${pinyinInitials(item.name)}\u0001${pinyinInitials(item.org)}`.toLowerCase(),
      }))
    })
    .catch((err) => {
      console.warn('Failed to preload popular names:', err)
      return []
    })

  return popularNamesPromise
}

/**
 * Global search styled per the Light Luxury topbar. Small school/contest indexes
 * load on focus; the player index loads one prefix shard per debounced query.
 */
export function SearchBox({ placeholder = '搜索选手、学校、比赛' }: { placeholder?: string }) {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const [playerResult, setPlayerResult] = useState<{
    query: string
    rows: PlayerSearchEntry[]
  } | null>(null)
  const [schools, setSchools] = useState<SearchSchool[] | null>(null)
  const [contests, setContests] = useState<SearchContest[] | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const [popularNames, setPopularNames] = useState<PlayerSearchEntry[] | null>(null)

  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return
      if (event.target instanceof HTMLElement && (event.target.matches('input, textarea, select') || event.target.isContentEditable)) return
      event.preventDefault()
      inputRef.current?.focus()
    }
    document.addEventListener('keydown', shortcut)
    return () => document.removeEventListener('keydown', shortcut)
  }, [])

  const debounced = useDebounce(query.trim(), DEBOUNCE_MS)

  // Preload popular names on idle
  useEffect(() => {
    if (typeof requestIdleCallback !== 'undefined') {
      const idleId = requestIdleCallback(() => {
        preloadPopularNames().then((names) => {
          setPopularNames(names)
          // Pre-cache popular names for instant lookup
          if (names.length > 0) {
            searchCache.set('__popular__', names)
          }
        })
      })
      return () => cancelIdleCallback(idleId)
    } else {
      // Fallback for browsers without requestIdleCallback
      const timeoutId = setTimeout(() => {
        preloadPopularNames().then((names) => {
          setPopularNames(names)
          if (names.length > 0) {
            searchCache.set('__popular__', names)
          }
        })
      }, 100)
      return () => clearTimeout(timeoutId)
    }
  }, [])

  useEffect(() => {
    if (!shouldLoadSearchIndexes(open, query)) return
    if (schools === null)
      getSchools().then((r) => setSchools(r.map(toSearchSchool))).catch(() => setSchools([]))
    if (contests === null)
      getContestsIndex().then((r) => setContests(r.map(toSearchContest))).catch(() => setContests([]))
  }, [open, query, schools, contests])

   
  useEffect(() => {
    if (!open || debounced.length === 0) return
    // Check cache first
    const cacheKey = debounced.toLowerCase()
    const cached = searchCache.get(cacheKey) as PlayerSearchEntry[] | undefined
    if (cached) {
      setPlayerResult({ query: debounced, rows: cached }) // eslint-disable-line react-hooks/set-state-in-effect
      return
    }

    let active = true
    getPlayerSearchPrefix(debounced)
      .then((rows) => {
        if (active) {
          setPlayerResult({ query: debounced, rows })  
          // Cache the result
          searchCache.set(cacheKey, rows)
        }
      })
      .catch(() => {
        if (active) setPlayerResult({ query: debounced, rows: [] })  
      })
    return () => {
      active = false
    }
  }, [open, debounced])

  const players =
    playerResult?.query === debounced ? playerResult.rows : null

  useEffect(() => {
    if (!open) return
    function onClick(event: MouseEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [open])

  const { hits } = useMemo(() => {
    if (debounced.length === 0) return { hits: [] as Hit[] }
    // Lowercase the query once; rows carry a precomputed lowercased haystack.
    const q = debounced.toLowerCase()
    // Schools first so typing a school name surfaces its page above the (often
    // many) players that share its org; player-name queries match no school.
    const sh = schools ? matchSchools(schools, q) : []
    const ph = players
      ? filterPlayerSearchEntries(players, q, MAX_PER_GROUP).map<PlayerHit>((p) => ({
          kind: 'player',
          key: p.key,
          title: p.name,
          meta: `${p.org} · ${p.contests} 场`,
        }))
      : []
    const ch = contests ? matchContests(contests, q) : []
    return { hits: [...sh, ...ph, ...ch] as Hit[] }
  }, [debounced, schools, players, contests])

  const safeActive = hits.length === 0 ? 0 : Math.min(activeIndex, hits.length - 1)

  function go(hit: Hit) {
    setOpen(false)
    setQuery('')
    if (hit.kind === 'player') navigate(`/player/${encodeURIComponent(hit.key)}`)
    else if (hit.kind === 'school') navigate(`/school/${encodeURIComponent(hit.org)}`)
    else navigate(`/contest/${hit.slug}`)
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      event.currentTarget.blur()
      setOpen(false)
      return
    }
    if (hits.length === 0) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((safeActive + 1) % hits.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((safeActive - 1 + hits.length) % hits.length)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const hit = hits[safeActive]
      if (hit) go(hit)
    }
  }

  // Trigger preload on mouse hover
  const handleMouseEnter = () => {
    if (!popularNames) {
      preloadPopularNames().then((names) => {
        setPopularNames(names)
        if (names.length > 0) {
          searchCache.set('__popular__', names)
        }
      })
    }
  }

  const showPanel = open && debounced.length > 0

  return (
    <div className="search" ref={containerRef} onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
    }}>
      <SearchIcon />
      <input
        ref={inputRef}
        aria-keyshortcuts="/"
        placeholder={placeholder}
        aria-label="搜索选手、学校或比赛"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setActiveIndex(0)
        }}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onMouseEnter={handleMouseEnter}
        onKeyDown={onKeyDown}
        role="combobox"
        aria-expanded={showPanel}
        aria-controls="search-results"
        aria-autocomplete="list"
      />
      {!query && <kbd aria-hidden="true">/</kbd>}
      {showPanel ? (
        <div className="search__menu" id="search-results" role="listbox">
          {hits.length === 0 ? (
            <p className="search__empty">
              {players === null ? '搜索索引加载中…' : '未找到匹配结果'}
            </p>
          ) : (
            hits.map((hit, idx) => (
              <button
                key={
                  hit.kind === 'player'
                    ? `p-${hit.key}`
                    : hit.kind === 'school'
                      ? `s-${hit.org}`
                      : `c-${hit.slug}`
                }
                type="button"
                role="option"
                aria-selected={idx === safeActive}
                className={`search__item ${idx === safeActive ? 'is-active' : ''}`}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => go(hit)}
              >
                <b>{hit.title}</b>
                <span className="meta">
                  {hit.kind === 'contest' ? `比赛 · ${hit.meta}` : hit.meta}
                </span>
              </button>
            ))
          )}
        </div>
      ) : null}
    </div>
  )
}
