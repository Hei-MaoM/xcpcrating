import { useEffect, useRef, useState } from 'react'
import { dataUrl, getSearchDirectory } from './data'
import type { Directory } from './search'
import { queryPlayers, type PlayerResult } from './playerSearch'

export function useSearchDirectory(enabled: boolean, retry = 0) {
  const [directory, setDirectory] = useState<Directory>()
  const [failure, setFailure] = useState<number>()
  useEffect(() => {
    if (!enabled || directory) return
    let live = true
    getSearchDirectory().then(data => {
      if (live) setDirectory(data)
    }).catch(() => {
      if (live) setFailure(retry)
    })
    return () => { live = false }
  }, [enabled, directory, retry])
  return { directory, failed: !directory && failure === retry }
}

export function usePlayerSearch(enabled: boolean, query: string, limit: number, retry: number) {
  const [result, setResult] = useState<PlayerResult>()
  const [workerFailed, setWorkerFailed] = useState(false)
  const worker = useRef<Worker | null>(null)
  useEffect(() => () => {
    worker.current?.terminate()
    worker.current = null
  }, [])
  useEffect(() => {
    if (!enabled) return
    if (!workerFailed && typeof Worker !== 'undefined') {
      try {
        worker.current ??= new Worker(new URL('./search.worker.ts', import.meta.url), { type: 'module' })
        const instance = worker.current
        instance.onmessage = (event: MessageEvent<PlayerResult>) => setResult(event.data)
        instance.onerror = () => {
          instance.terminate()
          setWorkerFailed(true)
        }
        instance.postMessage({ query, base: dataUrl(''), limit })
        return () => { instance.onmessage = null }
      } catch { /* Fall back to a local search when a worker is unavailable. */ }
    }
    let live = true
    void queryPlayers(query, limit, data => {
      if (live) setResult(data)
    })
    return () => { live = false }
  }, [enabled, query, limit, retry, workerFailed])
  return result?.query === query ? result : undefined
}
