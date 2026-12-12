import type { Plugin } from 'vite'
import fs from 'node:fs'
import path from 'node:path'
import { packTrends, type Trends } from './src/pages/leaderboard/trends'

/** Derive small read-only assets from the same export as the standings. */
export function trendsPlugin(): Plugin {
  let root: string
  let files: Map<string, string> | undefined
  function assets() {
    if (files) return files
    const result = new Map<string, string>()
    const read = (file: string) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'))
    if (!fs.existsSync(path.join(root, 'period-index.json'))) return result
    const groups = packTrends(read('period-index.json'))
    groups.forEach((group, i) => result.set(`group-${i}`, JSON.stringify(group)))
    const board = 'leaderboards/official'
    if (fs.existsSync(path.join(root, board, 'meta.json'))) {
      const { pageCount } = read(`${board}/meta.json`)
      const lookup: Trends = Object.assign(Object.create(null), ...groups)
      for (let i = 1; i <= pageCount; i++) {
        const page: Trends = Object.create(null)
        for (const [key] of read(`${board}/pages/${i}.json`)) page[key] = lookup[key]
        result.set(`page-${i}`, JSON.stringify(page))
      }
    }
    files = result
    return result
  }
  return {
    name: 'rating-trends',
    configResolved(config) { root = path.join(config.publicDir, 'data') },
    generateBundle() {
      for (const [name, source] of assets()) {
        this.emitFile({ type: 'asset', fileName: `data/trends/${name}.json`, source })
      }
    },
    configureServer(server) {
      server.watcher.on('change', (file) => {
        if (file.endsWith('period-index.json') || file.includes('leaderboards/official/')) files = undefined
      })
      server.middlewares.use('/data/trends', (req, res, next) => {
        const name = req.url?.match(/^\/((?:page|group)-\d+)\.json$/)?.[1]
        const content = name && assets().get(name)
        if (!content) return next()
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.end(content)
      })
    },
  }
}
