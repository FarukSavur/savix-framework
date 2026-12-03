import type { Component } from '@savix/runtime'

/** A lazily loaded component module (e.g. `() => import('./Page.savix')`). */
export type ComponentLoader = () => Promise<{ default: Component<any> } | Component<any>>

export interface RouteRecord {
  /** `/users/:id`, `:id?`, `*` / `:rest*`. Child paths are relative to the parent. */
  path: string
  name?: string
  component?: Component<any>
  /** Load the component on first visit. */
  load?: ComponentLoader
  /** Redirect target, or a function of the matched location. */
  redirect?: RouteTarget | ((to: RouteLocation) => RouteTarget)
  children?: RouteRecord[]
  meta?: Record<string, unknown>
}

export interface RouteLocation {
  path: string
  /** Path + query + hash. */
  fullPath: string
  params: Record<string, string>
  query: Record<string, string>
  hash: string
  name: string | undefined
  /** Matched records from outermost to innermost (one per `<RouterView>` level). */
  matched: RouteRecord[]
  /** Merged `meta` of all matched records. */
  meta: Record<string, unknown>
}

/** A path string, or an object with a path or a route name. */
export type RouteTarget =
  | string
  | {
      path?: string
      name?: string
      params?: Record<string, string | number>
      query?: Record<string, string | number | undefined>
      hash?: string
    }

/**
 * Return `false` to cancel, a target to redirect, or nothing to continue.
 * May be async.
 */
export type NavigationGuard = (
  to: RouteLocation,
  from: RouteLocation,
) => void | boolean | RouteTarget | Promise<void | boolean | RouteTarget>

export type NavigationHook = (to: RouteLocation, from: RouteLocation) => void
