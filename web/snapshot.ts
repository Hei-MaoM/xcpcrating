import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { buildDirectory, buildPlayers, popularPlayers } from './searchPlugin'
import { writeTrends } from './trendsPlugin'
import { contestXCPCRatingReview } from './src/lib/review'
import { contestPagePath, packProblems, packTable, type ContestSummary } from './src/lib/tables'
import type { ContestDetail, ContestIndexEntry, HomeSummary, LeaderboardMeta, LeaderboardRowRaw, Meta, PlayerShard, SchoolRow } from './src/lib/data'
import type { PlayerRow } from './src/lib/search'

const official = 'leaderboards/official'
const skills = 'skill-leaderboards/official/overall'
const playerShardDigits = 3
const contestPageSize = 100

/** The only files served in dev or shipped to Pages are the outputs of this function. */
export function prepareSnapshot(root: string, output: string) {
  const hash = createHash('sha256')
  const files = new Map<string, string>()
  const input = (file: string) => path.join(root, file)
  const has = (file: string) => fs.existsSync(input(file))
  const list = (dir: string) => fs.readdirSync(input(dir)).filter(f => f.endsWith('.json')).sort()
  const read = (file: string) => JSON.parse(fs.readFileSync(input(file), 'utf8'))
  function register(file: string, target: string, content: Buffer | string) {
    if (file.includes('..') || path.isAbsolute(file)) throw new Error(`Invalid output file: ${file}`)
    files.set(file, target)
    if (file !== 'manifest.json') hash.update(file).update('\0').update(content).update('\0')
  }
  function write(file: string, value: unknown) {
    const target = path.join(output, file)
    const content = JSON.stringify(value)
    register(file, target, content)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, content)
  }
  // Pass existing assets through directly, staging only newly generated files.
  const copy = (file: string) => register(file, input(file), fs.readFileSync(input(file)))
  const meta: Meta = read('meta.json')
  const board: LeaderboardMeta = read(`${official}/meta.json`)
  const contests: ContestIndexEntry[] = read('contests-index.json')
  const schools: SchoolRow[] = read('schools.json')
  write('meta.json', { ...meta, playerShardDigits })
  for (const file of ['schools.json', 'contests-index.json', `${official}/meta.json`]) copy(file)
  for (const dir of [`${official}/schools`, 'school-history']) {
    for (const file of list(dir)) copy(`${dir}/${file}`)
  }
  write('home.json', {
    generatedAt: meta.generatedAt,
    counts: { players: board.total, schools: board.schools.length, contests: contests.length },
    contests: [...contests].sort((a, b) => Date.parse(b.startAt) - Date.parse(a.startAt)).slice(0, 5)
      .map(({ slug, title, category, startAt, teamCount }) => ({ slug, title, category, startAt, teamCount })),
    schools: schools.slice(0, 5).map(({ org, rating }) => ({ org, rating })),
  } satisfies HomeSummary)

  const pages: LeaderboardRowRaw[][] = []
  const ratings = new Map<string, number>()
  const counts = new Map<string, number>()
  for (let i = 1; i <= board.pageCount; i++) {
    const file = `${official}/pages/${i}.json`
    const page: LeaderboardRowRaw[] = read(file)
    pages.push(page)
    write(file, page)
    for (const [key, , , rating, count] of page) {
      ratings.set(key, Math.round(rating))
      counts.set(key, count)
    }
  }
  const rows: PlayerRow[] = has('search-source.json') ? read('search-source.json')
    : list('search/players').flatMap(file => read(`search/players/${file}`))
  const players = buildPlayers(rows, ratings, counts)
  write('search/directory-v1.json', buildDirectory(schools, contests, board.schools.map(([org]) => org)))
  write('search/popular-v1.json', popularPlayers(players))
  write('search/players-v1.json', players)
  writeTrends(read(has('trends-source.json') ? 'trends-source.json' : 'period-index.json'), pages, write)

  // Legacy exports used two digits for both profiles and schools. Only profiles change.
  const digits = meta.playerShardDigits ?? 2
  for (const file of list('players').filter(f => f.length === digits + 5)) {
    if (digits === playerShardDigits) { copy(`players/${file}`); continue }
    const buckets = new Map<string, PlayerShard>()
    const records: PlayerShard = read(`players/${file}`)
    for (const [key, record] of Object.entries(records)) {
      const id = createHash('md5').update(key).digest('hex').slice(0, playerShardDigits)
      if (!buckets.has(id)) buckets.set(id, Object.create(null))
      buckets.get(id)![key] = record
    }
    for (const [id, bucket] of buckets) write(`players/${id}.json`, bucket)
  }

  write('problems-index.json', packProblems(read('problems-index.json')))
  for (const { slug } of contests) {
    const { teams, ...detail }: ContestDetail = read(`contests/${slug}.json`)
    const ranked = teams.filter(t => t.official)
    write(`contests/${slug}/meta.json`, {
      ...detail, allCount: teams.length, officialCount: ranked.length,
      pageSize: contestPageSize, review: contestXCPCRatingReview(teams),
    } satisfies ContestSummary)
    for (const isOfficial of [false, true]) {
      if (isOfficial && ranked.length === teams.length) continue
      const subset = isOfficial ? ranked : teams
      for (let i = 0; i < subset.length; i += contestPageSize) {
        write(contestPagePath(slug, isOfficial, 1 + i / contestPageSize), packTable(subset.slice(i, i + contestPageSize)))
      }
    }
  }

  const axes = meta.skillAxes.map(axis => axis.key).sort()
  for (const axis of axes) {
    const base = `${skills}/${axis}`
    const metadata = has(`${base}/meta.json`) && read(`${base}/meta.json`)
    if (metadata && metadata.rowFields.includes('rank')) {
      copy(`${base}.json`)
      copy(`${base}/meta.json`)
      for (let i = 1; i <= metadata.totalPages; i++) copy(`${base}/page-${i}.json`)
      continue
    }
    // Upgrade a compact v4/v5 export without modifying the user's local snapshot.
    const { rows, rowFields, ...header } = read(`${base}.json`)
    const score = rowFields.indexOf('score')
    const rankScore = rowFields.indexOf('rankScore')
    let rank = 0, previous: number | undefined
    const packed = rows.map((row: number[], i: number) => {
      const value = row[rankScore] ?? row[score]
      if (value !== previous) rank = i + 1
      previous = value
      return [rank, ...row]
    })
    const info = { ...header, version: 'skill-panel-v6-ranked', rowFields: ['rank', ...rowFields] }
    write(`${base}.json`, { ...info, rows: packed })
    const pageSize = 100
    write(`${base}/meta.json`, { ...info, totalPlayers: packed.length, totalPages: Math.ceil(packed.length / pageSize), pageSize })
    for (let i = 0; i < packed.length; i += pageSize) {
      const page = 1 + i / pageSize
      write(`${base}/page-${page}.json`, { page, rows: packed.slice(i, i + pageSize) })
    }
  }
  const manifest = { schema: 2, version: hash.digest('hex').slice(0, 20), generatedAt: meta.generatedAt,
    playerShardDigits, schoolShardDigits: 2, contestPageSize, axes }
  write('manifest.json', manifest)
  return { manifest, files }
}
