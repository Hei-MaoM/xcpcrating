/** Search data is precomputed by searchPlugin. No pinyin dictionary is loaded in the browser. */
export type Spelling = [text: string, full: string, initials: string, ...aliases: string[]]
export type PlayerRow = [key: string, name: string, org: string, contests: number]
export interface PlayerIndex {
  orgs: [string, Spelling][]
  // The standard name@org profile key can be reconstructed, but some keys have suffixes.
  rows: [name: string, org: number, contests: number, rating: number | null, full: string, initials: string, key?: string][]
}
export interface Directory {
  spellings: Record<string, Spelling>
  schools: { org: string; rating: number; contests: number }[]
  contests: { title: string; slug: string; category: string; year: string; spelling: Spelling }[]
}
export interface SearchHit {
  kind: 'player' | 'school' | 'contest'
  id: string
  title: string
  meta: string
  score: number
}

export function normalize(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/ü/g, 'v').trim()
}

function terms(query: string) {
  return normalize(query).split(/[\s@,，]+/).filter(Boolean)
}

// Exact spellings and conventional abbreviations outrank incidental substrings.
function match([text, full, initials, ...aliases]: Spelling, q: string): number {
  if (text === q) return 100
  if (aliases.includes(q)) return 98
  if (full === q) return 96
  if (initials === q) return 90
  if (text.startsWith(q)) return 80
  if (text.includes(q)) return 64
  if (q.length >= 2 && full.startsWith(q)) return 60
  if (q.length >= 2 && initials.startsWith(q)) return 56
  if (q.length >= 3 && (full.includes(q) || initials.includes(q))) return 42
  return 0
}

function matchAll(spelling: Spelling, words: string[]) {
  if (!words.length) return 0
  if (words.length === 1) return match(spelling, words[0])
  return Math.max(match(spelling, words.join('')), Math.min(...words.map(q => match(spelling, q))))
}

export function filterSchools<T extends { org: string }>(rows: readonly T[], query: string, directory?: Directory) {
  const words = terms(query)
  if (!words.length) return [...rows]
  return rows.map(row => ({ row, score: matchAll(directory?.spellings[row.org] ?? [normalize(row.org), '', ''], words) }))
    .filter(item => item.score > 0).sort((a, b) => b.score - a.score).map(item => item.row)
}

export function searchDirectory(directory: Directory, query: string) {
  const words = terms(query)
  const schools: SearchHit[] = []
  const contests: SearchHit[] = []
  for (const { org, rating, contests: count } of directory.schools) {
    const score = matchAll(directory.spellings[org], words)
    if (score) schools.push({ kind: 'school', id: org, title: org, meta: `${Math.round(rating)} 分 · ${count} 场`, score })
  }
  for (const { title, slug, category, year, spelling } of directory.contests) {
    const bySeriesOrYear = words.length === 1 && (words[0] === category || words[0] === year)
    const score = bySeriesOrYear ? 95 : matchAll(spelling, words)
    if (score) contests.push({ kind: 'contest', id: slug, title, meta: `${year} · ${category.toUpperCase()}`, score })
  }
  const bestFirst = (a: SearchHit, b: SearchHit) => b.score - a.score
  return { schools: schools.sort(bestFirst), contests: contests.sort(bestFirst) }
}

function nameScore(name: string, full: string, initials: string, q: string) {
  if (name === q) return 100
  if (full === q) return 96
  if (initials === q) return 92
  if (name.startsWith(q)) return 82
  if (name.includes(q)) return 72
  if (q.length >= 2 && full.startsWith(q)) return 68
  if (q.length >= 2 && initials.startsWith(q)) return 62
  if (q.length >= 3 && full.includes(q)) return 48
  return 0
}

/** Rows arrive in rating/participation order. Keep that order inside each score bucket. */
export function searchPlayers(index: PlayerIndex, query: string, limit = 60): SearchHit[] {
  const words = terms(query)
  if (!words.length || limit <= 0) return []
  const joined = words.join('')
  const orgScores = index.orgs.map(([, spelling]) => words.map(word => match(spelling, word)))
  const buckets = new Map<number, SearchHit[]>()
  for (const [name, orgId, count, rating, full, initials, key] of index.rows) {
    const text = /[A-Z\s\uFF01-\uFF5E]/.test(name) ? normalize(name).replace(/\s/g, '') : name
    let score = nameScore(text, full, initials, joined)
    const school = orgScores[orgId]
    if (words.length === 1) {
      // Don't fill a name search with people from schools with weak pinyin matches.
      if (!score && school[0] >= 80 && joined.length > 1) score = 30
    } else if (!score) {
      let bestName = 0
      let minQuality = 100
      for (let i = 0; i < words.length; i++) {
        const field = nameScore(text, full, initials, words[i])
        bestName = Math.max(bestName, field)
        minQuality = Math.min(minQuality, Math.max(field, school[i]))
        if (!minQuality) break
      }
      if (minQuality && bestName) score = bestName + Math.floor(minQuality / 10)
    }
    if (!score) continue
    let bucket = buckets.get(score)
    if (!bucket) buckets.set(score, bucket = [])
    if (bucket.length >= limit) continue
    const org = index.orgs[orgId][0]
    const points = rating === null ? ' · 未上榜' : ` · ${rating} 分`
    bucket.push({ kind: 'player', id: key ?? `${name}@${org}`, title: name, meta: `${org}${points} · ${count} 场`, score })
  }
  return [...buckets.keys()].sort((a, b) => b - a).flatMap(score => buckets.get(score)!).slice(0, limit)
}
