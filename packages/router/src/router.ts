import { signal, batch, type ReadonlySignal } from '@savix/runtime'
import { createMatcher, fillPath } from './matcher.js'
import { createWebHistory, type RouterHistory } from './history.js'
import type { NavigationGuard, NavigationHook, RouteLocation, RouteRecord, RouteTarget } from './types.js'

export interface RouterOptions {
  routes: RouteRecord[]
  /** Defaults to `createWebHistory()`. */
  history?: RouterHistory
  /** Scroll to top (or to `#hash`) after navigation. Default true. */
  scroll?: boolean
}

export interface Router {
  /** The current location, as a signal. */
  readonly route: ReadonlySignal<RouteLocation>
  push(to: RouteTarget): Promise<boolean>
  replace(to: RouteTarget): Promise<boolean>
  back(): void
  forward(): void
  go(delta: number): void
  /** Resolve a target without navigating. */
  resolve(to: RouteTarget): RouteLocation
  /** The `href` for a target (includes base / hash prefix). */
  href(to: RouteTarget): string
  beforeEach(guard: NavigationGuard): () => void
  afterEach(hook: NavigationHook): () => void
  /** Resolves once the initial navigation (including lazy loads) is done. */
  isReady(): Promise<void>
  /** Stop listening to the browser history. */
  destroy(): void
}

let activeRouter: Router | null = null

/** The most recently created router. Used when no router is provided via context. */
export function getActiveRouter(): Router | null {
  return activeRouter
}

const START: RouteLocation = {
  path: '/',
  fullPath: '/',
  params: {},
  query: {},
  hash: '',
  name: undefined,
  matched: [],
  meta: {},
}

export function createRouter(options: RouterOptions): Router {
  const history = options.history ?? createWebHistory()
  const matcher = createMatcher(options.routes)
  const route = signal<RouteLocation>(START)
  const guards = new Set<NavigationGuard>()
  const hooks = new Set<NavigationHook>()
  let navigationId = 0

  const resolve = (to: RouteTarget): RouteLocation => {
    let path: string
    let query: Record<string, string> = {}
    let hash = ''
    if (typeof to === 'string') {
      const parsed = parseUrl(to)
      path = parsed.path
      query = parsed.query
      hash = parsed.hash
    } else {
      if (to.name) {
        const entry = matcher.byName(to.name)
        if (!entry) throw new Error(`[savix/router] no route named "${to.name}"`)
        path = fillPath(entry.pattern, to.params)
      } else {
        path = to.path ?? route.peek().path
      }
      for (const [k, v] of Object.entries(to.query ?? {})) if (v !== undefined) query[k] = String(v)
      hash = to.hash ? (to.hash.startsWith('#') ? to.hash : '#' + to.hash) : ''
    }
    const search = new URLSearchParams(query).toString()
    const fullPath = path + (search ? '?' + search : '') + hash
    const found = matcher.match(path)
    if (!found) return { path, fullPath, params: {}, query, hash, name: undefined, matched: [], meta: {} }
    const { entry, params } = found
    const meta = Object.assign({}, ...entry.chain.map((r) => r.meta ?? {}))
    return { path, fullPath, params, query, hash, name: entry.record.name, matched: entry.chain, meta }
  }

  const navigate = async (target: RouteTarget, mode: 'push' | 'replace' | 'pop', redirects = 0): Promise<boolean> => {
    const id = ++navigationId
    const from = route.peek()
    const to = resolve(target)

    const last = to.matched[to.matched.length - 1]
    if (last?.redirect) {
      if (redirects > 10) throw new Error('[savix/router] too many redirects')
      const next = typeof last.redirect === 'function' ? last.redirect(to) : last.redirect
      return navigate(next, mode === 'pop' ? 'replace' : mode, redirects + 1)
    }

    for (const guard of guards) {
      const result = await guard(to, from)
      if (id !== navigationId) return false
      if (result === false) {
        if (mode === 'pop') history.replace(from.fullPath)
        return false
      }
      if (result !== undefined && result !== true) return navigate(result, mode === 'pop' ? 'replace' : mode, redirects + 1)
    }

    // Load lazy components before committing so <RouterView> renders synchronously.
    await Promise.all(
      to.matched.map(async (record) => {
        if (!record.component && record.load) {
          const mod = await record.load()
          record.component = typeof mod === 'function' ? mod : mod.default
        }
      }),
    )
    if (id !== navigationId) return false

    if (mode === 'push' && to.fullPath !== history.location()) history.push(to.fullPath)
    else if (mode === 'replace') history.replace(to.fullPath)

    batch(() => route.set(to))
    for (const hook of hooks) hook(to, from)
    if (options.scroll !== false && mode !== 'pop' && typeof window !== 'undefined') scrollAfter(to)
    return true
  }

  const unlisten = history.listen((url) => {
    void navigate(url, 'pop')
  })
  // Start on the next microtask so guards registered right after createRouter() apply.
  const ready = Promise.resolve()
    .then(() => navigate(history.location(), 'replace'))
    .then(() => undefined)

  const router: Router = {
    route,
    push: (to) => navigate(to, 'push'),
    replace: (to) => navigate(to, 'replace'),
    back: () => history.go(-1),
    forward: () => history.go(1),
    go: (delta) => history.go(delta),
    resolve,
    href: (to) => history.href(resolve(to).fullPath),
    beforeEach(guard) {
      guards.add(guard)
      return () => guards.delete(guard)
    },
    afterEach(hook) {
      hooks.add(hook)
      return () => hooks.delete(hook)
    },
    isReady: () => ready,
    destroy() {
      unlisten()
      if (activeRouter === router) activeRouter = null
    },
  }
  activeRouter = router
  return router
}

function parseUrl(url: string): { path: string; query: Record<string, string>; hash: string } {
  const hashIndex = url.indexOf('#')
  const hash = hashIndex >= 0 ? url.slice(hashIndex) : ''
  const rest = hashIndex >= 0 ? url.slice(0, hashIndex) : url
  const queryIndex = rest.indexOf('?')
  const path = (queryIndex >= 0 ? rest.slice(0, queryIndex) : rest) || '/'
  const query = Object.fromEntries(new URLSearchParams(queryIndex >= 0 ? rest.slice(queryIndex + 1) : ''))
  return { path, query, hash }
}

function scrollAfter(to: RouteLocation): void {
  if (typeof window.scrollTo !== 'function') return
  queueMicrotask(() => {
    const target = to.hash ? document.getElementById(decodeURIComponent(to.hash.slice(1))) : null
    try {
      if (target) target.scrollIntoView()
      else window.scrollTo(0, 0)
    } catch {
      // Not implemented in some environments (e.g. jsdom).
    }
  })
}
