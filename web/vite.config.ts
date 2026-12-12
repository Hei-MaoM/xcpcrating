import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import path from 'node:path'
import { prepareSnapshot } from './snapshot'

/** Isolate the source export, preview files and generated intermediates from public URLs. */
function snapshotPlugin(): Plugin {
  const local = fs.existsSync('.snapshot/meta.json') ? '.snapshot' : 'public/data'
  const root = path.resolve(process.env.XCPC_DATA_DIR || local)
  const icons = ['apple-touch-icon.png', 'favicon-32.png', 'favicon.png', 'xcpc.svg']
  const assets = new Map<string, string>()
  return {
    name: 'xcpc-snapshot',
    config(_, env) {
      if (env.mode === 'test' || env.isPreview) return
      if (!fs.existsSync(path.join(root, 'meta.json'))) {
        throw new Error(`缺少完整快照 ${root}，请先运行 Python 导出或设置 XCPC_DATA_DIR。`)
      }
      const stage = path.resolve('node_modules/.xcpc', env.command)
      const { manifest, files } = prepareSnapshot(root, stage)
      for (const [file, source] of files) assets.set(`data/${file}`, source)
      for (const icon of icons) assets.set(icon, path.resolve('public', icon))
      return { define: { 'import.meta.env.XCPC_SNAPSHOT': JSON.stringify(manifest) } }
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = req.url?.split('?')[0].slice(1) ?? ''
        const file = assets.get(name)
        if (!file) return next()
        const mime = name.endsWith('.json') ? 'application/json; charset=utf-8'
          : name.endsWith('.svg') ? 'image/svg+xml' : 'image/png'
        res.setHeader('Content-Type', mime)
        res.setHeader('Cache-Control', 'no-cache')
        fs.createReadStream(file).on('error', next).pipe(res)
      })
    },
    writeBundle(options) {
      for (const [name, source] of assets) {
        const dest = path.join(options.dir!, name)
        fs.mkdirSync(path.dirname(dest), { recursive: true })
        fs.copyFileSync(source, dest)
      }
    },
  }
}

export default defineConfig({
  base: './',
  publicDir: false,
  plugins: [react(), snapshotPlugin()],
  build: { target: 'es2020', reportCompressedSize: true },
})
