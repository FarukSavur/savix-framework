/** Where the current URL lives: the browser path, the hash, or memory. */
export interface RouterHistory {
  /** Current location relative to the base: `/path?query#hash`. */
  location(): string
  push(url: string): void
  replace(url: string): void
  go(delta: number): void
  /** Called on back/forward. Returns an unsubscribe function. */
  listen(fn: (url: string) => void): () => void
  /** Turn a router path into an `href`. */
  href(url: string): string
}

/** HTML5 history (`/users/1`). Requires the server to serve index.html for all routes. */
export function createWebHistory(base = ''): RouterHistory {
  const cleanBase = base.replace(/\/$/, '')
  const current = () => {
    const { pathname, search, hash } = window.location
    const path = cleanBase && pathname.startsWith(cleanBase) ? pathname.slice(cleanBase.length) || '/' : pathname
    return path + search + hash
  }
  return {
    location: current,
    push: (url) => window.history.pushState(null, '', cleanBase + url),
    replace: (url) => window.history.replaceState(null, '', cleanBase + url),
    go: (delta) => window.history.go(delta),
    listen(fn) {
      const handler = () => fn(current())
      window.addEventListener('popstate', handler)
      return () => window.removeEventListener('popstate', handler)
    },
    href: (url) => cleanBase + url,
  }
}

/** Hash history (`/#/users/1`). Works on any static host. */
export function createHashHistory(): RouterHistory {
  const current = () => window.location.hash.slice(1) || '/'
  return {
    location: current,
    push: (url) => window.history.pushState(null, '', '#' + url),
    replace: (url) => window.history.replaceState(null, '', '#' + url),
    go: (delta) => window.history.go(delta),
    listen(fn) {
      const handler = () => fn(current())
      window.addEventListener('popstate', handler)
      window.addEventListener('hashchange', handler)
      return () => {
        window.removeEventListener('popstate', handler)
        window.removeEventListener('hashchange', handler)
      }
    },
    href: (url) => '#' + url,
  }
}

/** In-memory history for tests and server rendering. */
export function createMemoryHistory(initial = '/'): RouterHistory {
  const stack = [initial]
  let index = 0
  const listeners = new Set<(url: string) => void>()
  return {
    location: () => stack[index],
    push(url) {
      stack.splice(index + 1)
      stack.push(url)
      index++
    },
    replace(url) {
      stack[index] = url
    },
    go(delta) {
      const next = Math.min(Math.max(index + delta, 0), stack.length - 1)
      if (next === index) return
      index = next
      for (const fn of listeners) fn(stack[index])
    },
    listen(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    href: (url) => url,
  }
}
