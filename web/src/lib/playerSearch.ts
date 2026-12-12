import { dataUrl, fetchJson, snapshot } from './requests'
import { searchPlayers, type PlayerIndex, type SearchHit } from './search'

export interface PlayerResult { query: string; hits?: SearchHit[]; error?: boolean; partial?: boolean }
const fullPath = 'search/players-v1.json'
let full: Promise<PlayerIndex> | undefined
let ready = false
let latest = 0

// One slot per data root, replaced on version changes. A blocked or disabled
// IndexedDB must never prevent a search from reaching the network.
async function persistent(value?: PlayerIndex): Promise<PlayerIndex | undefined> {
  const version = snapshot?.version
  if (!version || typeof indexedDB === 'undefined') return
  return new Promise(resolve => {
    const timer = setTimeout(() => resolve(undefined), 250)
    const done = (data?: PlayerIndex) => { clearTimeout(timer); resolve(data) }
    const open = indexedDB.open('xcpc-search', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('indexes')
    open.onerror = open.onblocked = () => done()
    open.onsuccess = () => {
      const db = open.result
      try {
        const store = db.transaction('indexes', value ? 'readwrite' : 'readonly').objectStore('indexes')
        const key = dataUrl('') + fullPath
        const request = value ? store.put({ version, value }, key) : store.get(key)
        request.onsuccess = () => {
          const entry = request.result
          done(entry?.version === version && Array.isArray(entry.value?.rows) && Array.isArray(entry.value?.orgs) ? entry.value : undefined)
        }
        request.onerror = () => done()
      } catch { done() } finally { db.close() }
    }
  })
}

async function loadFull() {
  const cached = await persistent().catch(() => undefined)
  if (cached) return cached
  const index = await fetchJson<PlayerIndex>(fullPath)
  void persistent(index).catch(() => {})
  return index
}

/** On focus, warm just the first 1000 players. Never auto-navigate from provisional hits. */
export async function queryPlayers(query: string, limit: number, send: (result: PlayerResult) => void) {
  const id = ++latest
  let finished = false
  if (!ready) {
    void fetchJson<PlayerIndex>('search/popular-v1.json').then(index => {
      if (query && !finished && id === latest) send({ query, partial: true, hits: searchPlayers(index, query, limit) })
    }).catch(() => {})
  }
  if (!query) return
  try {
    full ??= loadFull().catch(error => { full = undefined; throw error })
    const index = await full
    ready = true
    finished = true
    if (id === latest) send({ query, hits: searchPlayers(index, query, limit) })
  } catch {
    finished = true
    if (id === latest) send({ query, error: true })
  }
}
