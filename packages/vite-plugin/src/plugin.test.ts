// Runs in Node (esbuild breaks under a DOM environment); the bundle runs in a JSDOM window.
import { describe, it, expect, afterAll } from 'vitest'
import { build } from 'vite'
import { JSDOM } from 'jsdom'
import { readFileSync, rmSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import savix from './index'

const fixture = join(__dirname, '..', 'test', 'fixture')
const outDir = join(__dirname, '..', '.test-out')
const src = (pkg: string) => join(__dirname, '..', '..', pkg, 'src', 'index.ts')

afterAll(() => rmSync(outDir, { recursive: true, force: true }))

describe('@savix/vite-plugin', () => {
  it('builds .savix components into a working app with CSS', async () => {
    await build({
      root: fixture,
      logLevel: 'silent',
      plugins: [savix()],
      resolve: { alias: { '@savix/runtime': src('runtime'), '@savix/core': src('core') } },
      build: {
        outDir,
        emptyOutDir: true,
        minify: false,
        lib: { entry: join(fixture, 'main.ts'), formats: ['iife'], name: 'SavixApp', fileName: 'app' },
        rollupOptions: { output: { assetFileNames: '[name][extname]' } },
      },
    })

    const files = readdirSync(outDir)
    const js = files.find((f) => f.endsWith('.js'))!
    const css = files.find((f) => f.endsWith('.css'))
    expect(css && readFileSync(join(outDir, css), 'utf8')).toContain('rebeccapurple')

    const dom = new JSDOM('<div id="app"></div>', { runScripts: 'outside-only' })
    dom.window.eval(readFileSync(join(outDir, js), 'utf8'))

    const app = dom.window.document.getElementById('app')!
    expect(app.querySelector('h1')!.textContent).toBe('Total: 0')
    ;(app.querySelector('.counter-a') as HTMLElement).click()
    ;(app.querySelector('.counter-b') as HTMLElement).click()
    ;(app.querySelector('.counter-b') as HTMLElement).click()
    expect(app.querySelector('.counter-b')!.textContent).toBe('b: 2')
    expect(app.querySelector('h1')!.textContent).toBe('Total: 3')
  })
})
