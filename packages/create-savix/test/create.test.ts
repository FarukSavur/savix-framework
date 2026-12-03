import { describe, it, expect, afterAll } from 'vitest'
import { existsSync, readFileSync, mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
// @ts-expect-error plain JS module without types
import { create } from '../index.js'

const base = mkdtempSync(join(tmpdir(), 'create-savix-'))
afterAll(() => rmSync(base, { recursive: true, force: true }))

describe('create-savix', () => {
  it('copies the template and rewrites package.json', () => {
    const target = create(join(base, 'My App'), { savixVersion: '^1.2.3' })
    expect(existsSync(join(target, '.gitignore'))).toBe(true)
    expect(existsSync(join(target, '_gitignore'))).toBe(false)
    expect(existsSync(join(target, 'node_modules'))).toBe(false)
    expect(existsSync(join(target, 'src/App.savix'))).toBe(true)

    const pkg = JSON.parse(readFileSync(join(target, 'package.json'), 'utf8'))
    expect(pkg.name).toBe('my-app')
    expect(pkg.dependencies['@savix/runtime']).toBe('^1.2.3')
    expect(pkg.devDependencies['@savix/vite-plugin']).toBe('^1.2.3')
    expect(pkg.devDependencies.tailwindcss).toMatch(/^\^4/)
    expect(readFileSync(join(target, 'src/style.css'), 'utf8')).toContain('@import "tailwindcss"')
    expect(readFileSync(join(target, 'vite.config.ts'), 'utf8')).toContain('tailwindcss()')
  })

  it('refuses a non-empty directory', () => {
    const dir = join(base, 'taken')
    mkdirSync(dir)
    writeFileSync(join(dir, 'file.txt'), 'x')
    expect(() => create(dir)).toThrow(/not empty/)
  })
})

describe('create-savix CLI', () => {
  it('runs when invoked through a symlink, like npx does', async () => {
    const { symlinkSync } = await import('node:fs')
    const { execFileSync } = await import('node:child_process')
    const bin = join(base, 'bin-create-savix')
    symlinkSync(join(__dirname, '..', 'index.js'), bin)
    execFileSync(process.execPath, [bin, 'via-link'], { cwd: base, stdio: 'pipe' })
    expect(existsSync(join(base, 'via-link', 'src', 'App.savix'))).toBe(true)
  })
})
