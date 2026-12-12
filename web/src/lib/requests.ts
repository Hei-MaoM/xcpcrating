/** One versioned request policy for the UI and both Workers. The embedded manifest
 * saves a blocking round trip on the first page. Workers receive the resolved root. */
export const snapshot = import.meta.env.XCPC_SNAPSHOT as { version: string; playerShardDigits: number } | undefined
let baseUrl: string | undefined
export function setDataBase(base: string) {
  if (base !== baseUrl) clearDataCache()
  baseUrl = base
}
export function dataUrl(path: string): string {
  const base = baseUrl ?? new URL(`${import.meta.env.BASE_URL || './'}data/`, document.baseURI).href
  const url = new URL(path, base)
  if (path && snapshot) url.searchParams.set('v', snapshot.version)
  return url.href
}

export class DataError extends Error {
  readonly path: string
  readonly status?: number
  constructor(message: string, path: string, status?: number) {
    super(message)
    this.name = 'DataError'
    this.path = path
    this.status = status
  }
}

const limits = { players: 8, axes: 2, skills: 14, contests: 12, trends: 12, boards: 14, schools: 8, search: 3, other: 12 }
type Kind = keyof typeof limits
function category(path: string): Kind {
  if (path.startsWith('skill-leaderboards/')) return /\/(?:meta|page-\d+)\.json$/.test(path) ? 'skills' : 'axes'
  if (path.startsWith('leaderboards/')) return 'boards'
  if (path.startsWith('school-history/')) return 'schools'
  const [prefix] = path.split('/')
  return Object.hasOwn(limits, prefix) ? prefix as Kind : 'other'
}

// Keep pending requests separate: eviction must never duplicate an in-flight fetch.
const pending = new Map<string, Promise<unknown>>()
const results = new Map<Kind, Map<string, unknown>>()
export function clearDataCache() {
  pending.clear()
  results.clear()
}

async function download(path: string, url: string) {
  let response: Response
  try {
    response = await fetch(url)
  } catch (error) {
    throw new DataError(`数据加载失败：${error instanceof Error ? error.message : '网络请求失败'}`, path)
  }
  if (!response.ok) throw new DataError(`数据加载失败（HTTP ${response.status}）`, path, response.status)
  try {
    return await response.json()
  } catch {
    throw new DataError('数据解析失败：响应不是合法 JSON', path)
  }
}

export function fetchJson<T>(path: string): Promise<T> {
  const url = dataUrl(path)
  const kind = category(path)
  const bucket = results.get(kind) ?? new Map<string, unknown>()
  results.set(kind, bucket)
  if (bucket.has(url)) {
    const hit = bucket.get(url) as T
    bucket.delete(url)
    bucket.set(url, hit)
    return Promise.resolve(hit)
  }
  const existing = pending.get(url)
  if (existing) return existing as Promise<T>
  const request = download(path, url).then(data => {
    bucket.set(url, data)
    if (bucket.size > limits[kind]) bucket.delete(bucket.keys().next().value!)
    return data as T
  }).finally(() => {
    if (pending.get(url) === request) pending.delete(url)
  })
  pending.set(url, request)
  return request
}
