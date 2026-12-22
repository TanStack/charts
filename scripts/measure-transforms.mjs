import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const root = resolve(import.meta.dirname, '..')
const outfile = resolve(root, '.bundle-output/transforms.mjs')
await build({
  entryPoints: [resolve(root, 'benchmarks/transforms/ordered.ts')],
  outfile,
  platform: 'node',
  format: 'esm',
  bundle: true,
  external: ['react', 'react-dom'],
})
await import(pathToFileURL(outfile).href)
