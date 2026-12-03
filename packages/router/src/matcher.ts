/**
 * Route path matching.
 *
 * Patterns: static segments (`/users`), params (`/:id`), optional params
 * (`/:id?`) and catch-alls (`/:rest*` or `*`). Nested routes join their paths.
 * More specific routes win regardless of definition order.
 */
import type { RouteRecord } from './types.js'

export interface MatchEntry {
  record: RouteRecord
  /** Records from the outermost parent to this one. */
  chain: RouteRecord[]
  pattern: string
  regex: RegExp
  keys: string[]
  score: number
  order: number
}

export function createMatcher(routes: RouteRecord[]) {
  const entries: MatchEntry[] = []
  const byName = new Map<string, MatchEntry>()

  const add = (records: RouteRecord[], parentPath: string, parentChain: RouteRecord[]) => {
    for (const record of records) {
      const pattern = joinPaths(parentPath, record.path)
      const chain = [...parentChain, record]
      const hasIndexChild = record.children?.some((c) => c.path === '' || c.path === '/')
      if (!record.children?.length || !hasIndexChild) {
        const { regex, keys, score } = compile(pattern)
        const entry: MatchEntry = { record, chain, pattern, regex, keys, score, order: entries.length }
        entries.push(entry)
      }
      if (record.name) {
        const { regex, keys, score } = compile(pattern)
        byName.set(record.name, { record, chain, pattern, regex, keys, score, order: -1 })
      }
      if (record.children) add(record.children, pattern, chain)
    }
  }
  add(routes, '', [])
  entries.sort((a, b) => b.score - a.score || a.order - b.order)

  return {
    match(path: string): { entry: MatchEntry; params: Record<string, string> } | null {
      for (const entry of entries) {
        const m = entry.regex.exec(path)
        if (!m) continue
        const params: Record<string, string> = {}
        entry.keys.forEach((key, i) => {
          if (m[i + 1] !== undefined) params[key] = decodeURIComponent(m[i + 1])
        })
        return { entry, params }
      }
      return null
    },
    byName(name: string): MatchEntry | undefined {
      return byName.get(name)
    },
  }
}

export function joinPaths(parent: string, child: string): string {
  if (child.startsWith('/')) return normalize(child)
  return normalize(`${parent}/${child}`)
}

function normalize(path: string): string {
  const out = ('/' + path).replace(/\/+/g, '/')
  return out.length > 1 && out.endsWith('/') ? out.slice(0, -1) : out
}

function compile(pattern: string): { regex: RegExp; keys: string[]; score: number } {
  const keys: string[] = []
  let score = 0
  let source = '^'
  const segments = pattern.split('/').filter(Boolean)
  for (const segment of segments) {
    if (segment === '*' || /^:\w+\*$/.test(segment)) {
      keys.push(segment === '*' ? 'pathMatch' : segment.slice(1, -1))
      source += '(?:/(.*))?'
      continue
    }
    const optional = /^:\w+\?$/.test(segment)
    if (segment.startsWith(':')) {
      keys.push(segment.slice(1).replace(/\?$/, ''))
      source += optional ? '(?:/([^/]+))?' : '/([^/]+)'
      score += optional ? 1 : 2
    } else {
      source += '/' + escapeRegex(segment)
      score += 3
    }
  }
  // Longer static paths should beat shorter ones; catch-alls lose to everything.
  if (!segments.some((s) => s === '*' || s.endsWith('*'))) score += 0.5
  source += '/?$'
  return { regex: new RegExp(source === '^/?$' ? '^/?$' : source), keys, score }
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Build a path from a pattern and params: `/users/:id` + `{ id: 1 }` → `/users/1`. */
export function fillPath(pattern: string, params: Record<string, string | number> = {}): string {
  const path = pattern
    .split('/')
    .map((segment) => {
      if (segment === '*') return String(params.pathMatch ?? '')
      const m = segment.match(/^:(\w+)([?*])?$/)
      if (!m) return segment
      const value = params[m[1]]
      if (value === undefined || value === '') {
        if (m[2]) return ''
        throw new Error(`[savix/router] missing param "${m[1]}" for "${pattern}"`)
      }
      return m[2] === '*' ? String(value) : encodeURIComponent(String(value))
    })
    .join('/')
  return normalize(path)
}
