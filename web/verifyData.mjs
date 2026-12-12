/** Verify the deployable snapshot, including files restored from a cached export. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { pageWindow, readPage } from './src/lib/paging.ts'
import { contestPagePath, unpackProblems, unpackTable } from './src/lib/tables.ts'
import { contestXCPCRatingReview } from './src/lib/review.ts'

const site = path.resolve(process.argv[2] ?? 'dist')
const root = path.join(site, 'data')
const read = name => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'))
const manifest = read('manifest.json')
const meta = read('meta.json')
const home = read('home.json')
assert.equal(manifest.schema, 2)
assert.match(manifest.version, /^[a-f0-9]{20}$/)
assert.equal(manifest.generatedAt, meta.generatedAt)
assert.equal(home.generatedAt, meta.generatedAt)
assert.equal(manifest.playerShardDigits, 3)
assert.equal(meta.playerShardDigits, manifest.playerShardDigits)
const js = fs.readdirSync(path.join(site, 'assets')).filter(file => file.endsWith('.js'))
for (const prefix of ['index-', 'search.worker-', 'skill.worker-']) {
  assert(js.some(file => file.startsWith(prefix) && fs.readFileSync(path.join(site, 'assets', file), 'utf8').includes(manifest.version)),
    `Missing snapshot version in ${prefix} bundle`)
}
assert.equal(manifest.schoolShardDigits, 2)
assert.equal(manifest.axes.length, 13)
assert.deepEqual(new Set(manifest.axes), new Set(meta.skillAxes.map(axis => axis.key)))
for (const stale of ['preview-data', 'data/search/players', 'data/period-index.json', 'data/skill-leaderboards/index.json',
  'data/search-index', 'data/search-source.json', 'data/trends-source.json', 'data/predictions', 'data/predictions-index.json']) {
  assert(!fs.existsSync(path.join(site, stale)), `Unpublished input leaked into site: ${stale}`)
}
const hash = key => createHash('md5').update(key).digest('hex')
const profiles = new Set()
for (const name of fs.readdirSync(path.join(root, 'players'))) {
  assert.match(name, /^[a-f0-9]{3}\.json$/)
  for (const [key, record] of Object.entries(read(`players/${name}`))) {
    assert.equal(`${hash(key).slice(0, manifest.playerShardDigits)}.json`, name, `Incorrect profile shard: ${key}`)
    assert.equal(record.key, key)
    profiles.add(key)
  }
}
assert.equal(profiles.size, meta.counts.players)

const board = read('leaderboards/official/meta.json')
assert.equal(home.counts.players, board.total)
assert.equal(home.counts.schools, board.schools.length)
assert.equal(board.pageCount, Math.ceil(board.total / board.pageSize))
const official = new Map()
let lastScore = Infinity, rank = 0
for (let page = 1; page <= board.pageCount; page++) {
  const rows = read(`leaderboards/official/pages/${page}.json`)
  const trends = read(`trends/page-${page}.json`)
  assert.equal(rows.length, Math.min(board.pageSize, board.total - official.size))
  for (const row of rows) {
    const [key, , , rating, , actual] = row
    assert(profiles.has(key) && !official.has(key), `Missing or repeated profile: ${key}`)
    const score = Math.round(rating)
    assert(score <= lastScore, `Out of order: ${key}`)
    if (score !== lastScore) rank = official.size + 1
    assert.equal(actual, rank, `Official rank: ${key}`)
    lastScore = score
    official.set(key, row)
    const series = trends[key]
    if (series) assert(series.length >= 2 && series.length <= 10 && series.every(Number.isFinite))
  }
}
assert.equal(official.size, board.total)
const schools = new Map(board.schools)
for (const file of fs.readdirSync(path.join(root, 'leaderboards/official/schools'))) {
  for (const [org, rows] of Object.entries(read(`leaderboards/official/schools/${file}`))) {
    assert.equal(`${hash(org).slice(0, 2)}.json`, file)
    assert.equal(rows.length, schools.get(org))
    schools.delete(org)
    for (const row of rows) assert.deepEqual(row, official.get(row[0]))
  }
}
assert.equal(schools.size, 0)

function verifySearch(name) {
  const { rows, orgs } = read(`search/${name}-v1.json`)
  const keys = new Set()
  for (const [display, orgId, contests, rating, , , custom] of rows) {
    const key = custom ?? `${display}@${orgs[orgId][0]}`
    assert(profiles.has(key) && !keys.has(key), `Broken search identity: ${key}`)
    keys.add(key)
    const entry = official.get(key)
    assert.equal(rating, entry ? Math.round(entry[3]) : null, `Search rating: ${key}`)
    if (entry) assert.equal(contests, entry[4], `Search participation count: ${key}`)
  }
  return [...keys]
}
const all = verifySearch('players')
assert.equal(all.length, profiles.size)
assert.deepEqual(verifySearch('popular'), all.slice(0, 1000))
console.log(`Verified ${profiles.size} profiles, ${official.size} ranked players and both search indexes`)

let displayPages = 0, crossings = 0, ties = 0, records = 0
for (const axis of manifest.axes) {
  const base = `skill-leaderboards/official/overall/${axis}`
  const info = read(`${base}/meta.json`)
  const { rowFields, rows } = read(`${base}.json`)
  const col = field => rowFields.indexOf(field)
  assert.deepEqual(info.rowFields, rowFields)
  assert.equal(info.axis, axis)
  assert.equal(info.totalPlayers, rows.length)
  assert.equal(info.totalPages, Math.ceil(rows.length / info.pageSize))
  const pages = []
  for (let n = 1; n <= info.totalPages; n++) {
    const part = read(`${base}/page-${n}.json`)
    assert.equal(part.page, n)
    assert.deepEqual(part.rows, rows.slice((n - 1) * info.pageSize, n * info.pageSize), `${axis} shard ${n}`)
    pages.push(part.rows)
  }
  const seen = new Set()
  let previous = Infinity, expected = 0
  for (let page = 1; page <= Math.ceil(rows.length / 30); page++) {
    const range = pageWindow(rows.length, page, 30, info.pageSize)
    const visible = await readPage(range, async n => pages[n - 1])
    displayPages++
    if (range.pages.length > 1) crossings++
    for (const row of visible) {
      const key = row[col('key')]
      const score = row[col('rankScore')] ?? row[col('score')]
      assert(profiles.has(key) && !seen.has(key), `Missing or duplicate ${axis} profile: ${key}`)
      assert.equal(key, rows[seen.size][col('key')], `${axis} display page ${page}`)
      assert(Number.isFinite(score) && score <= previous, `${axis} ordering: ${key}`)
      if (score !== previous) expected = seen.size + 1
      else if (seen.size % info.pageSize === 0) ties++
      assert.equal(row[col('rank')], expected, `${axis} global rank: ${key}`)
      previous = score
      seen.add(key)
    }
  }
  assert.equal(seen.size, rows.length)
  records += seen.size
}
console.log(`Verified ${records} skill rows on ${displayPages} display pages, ${crossings} spanning multiple shards, ${ties} cross-shard ties`)

const contests = read('contests-index.json')
assert.equal(contests.length, meta.counts.contests)
assert.equal(home.counts.contests, contests.length)
assert.equal(read('search/directory-v1.json').contests.length, contests.length)
assert.deepEqual(home.schools, read('schools.json').slice(0, 5).map(({ org, rating }) => ({ org, rating })))
assert.deepEqual(home.contests.map(c => c.slug), [...contests].sort((a,b) => Date.parse(b.startAt) - Date.parse(a.startAt)).slice(0, 5).map(c => c.slug))
for (const { slug } of contests) {
  const summary = read(`contests/${slug}/meta.json`)
  assert.equal(summary.slug, slug)
  assert.equal(summary.pageSize, manifest.contestPageSize)
  function load(ranked, count) {
    const teams = []
    for (let page = 1; page <= Math.ceil(count / summary.pageSize); page++) {
      const rows = unpackTable(read(contestPagePath(slug, ranked, page)))
      assert.equal(rows.length, Math.min(summary.pageSize, count - teams.length))
      teams.push(...rows)
    }
    return teams
  }
  const teams = load(false, summary.allCount)
  const ranked = teams.filter(t => t.official)
  assert.equal(ranked.length, summary.officialCount)
  if (ranked.length !== teams.length) assert.deepEqual(load(true, ranked.length), ranked, `Official team pages: ${slug}`)
  assert.deepEqual(summary.review, contestXCPCRatingReview(teams), `Full contest review: ${slug}`)
}
const problems = unpackProblems(read('problems-index.json'))
const slugs = new Set(contests.map(c => c.slug))
assert(problems.length && problems.every(row => slugs.has(row.contestSlug) && row.contestTitle && row.alias))
console.log(`Verified ${contests.length} contests and ${problems.length} problems in snapshot ${manifest.version}`)
