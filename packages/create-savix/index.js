#!/usr/bin/env node
/**
 * npm create savix@latest my-app
 *
 * Copies the template (Vite + Tailwind CSS + @savix/router + @savix/store)
 * into a new directory.
 */
import { cpSync, existsSync, readdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('.', import.meta.url))
const { version } = JSON.parse(readFileSync(join(here, 'package.json'), 'utf8'))

export function create(targetDir, { savixVersion = `^${version}` } = {}) {
  const target = resolve(targetDir)
  if (existsSync(target) && readdirSync(target).length > 0) {
    throw new Error(`Directory "${targetDir}" is not empty.`)
  }

  cpSync(join(here, 'template'), target, {
    recursive: true,
    filter: (src) => !/[\\/](node_modules|dist)([\\/]|$)/.test(src),
  })
  // npm drops .gitignore from published packages, so the template ships `_gitignore`.
  if (existsSync(join(target, '_gitignore'))) renameSync(join(target, '_gitignore'), join(target, '.gitignore'))

  const pkgPath = join(target, 'package.json')
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
  pkg.name = basename(target).toLowerCase().replace(/[^a-z0-9-~._]/g, '-')
  for (const field of ['dependencies', 'devDependencies']) {
    for (const [name, range] of Object.entries(pkg[field] ?? {})) {
      if (range === 'workspace:*') pkg[field][name] = savixVersion
    }
  }
  writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n')
  return target
}

// npx runs the bin through a symlink (node_modules/.bin/create-savix): compare real paths.
const isMain = !!process.argv[1] && realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url))
if (isMain) {
  const dir = process.argv[2] ?? 'savix-app'
  try {
    create(dir)
  } catch (e) {
    console.error(`\n  ${e.message}\n`)
    process.exit(1)
  }
  const pm = process.env.npm_config_user_agent?.split('/')[0] ?? 'npm'
  console.log(`
  Savix app created in ./${dir}

  Next steps:
    cd ${dir}
    ${pm} install
    ${pm === 'npm' ? 'npm run dev' : `${pm} dev`}
`)
}
