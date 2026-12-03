/**
 * @savix/router — client-side routing for Savix.
 *
 * ```ts
 * const router = createRouter({
 *   routes: [
 *     { path: '/', component: Home },
 *     { path: '/users/:id', name: 'user', load: () => import('./User.savix') },
 *     { path: '*', component: NotFound },
 *   ],
 * })
 * ```
 *
 * ```html
 * <RouterLink to="/users/1">Ada</RouterLink>
 * <RouterView />
 * ```
 */
import {
  bind,
  computed,
  createComponent,
  createContext,
  inject,
  insert,
  on,
  provide,
  untrack,
  type Renderable,
} from '@savix/runtime'
import { getActiveRouter, type Router } from './router.js'
import type { RouteLocation, RouteTarget } from './types.js'

export { createRouter, type Router, type RouterOptions } from './router.js'
export { createWebHistory, createHashHistory, createMemoryHistory, type RouterHistory } from './history.js'
export type * from './types.js'

const RouterContext = createContext<Router | null>(null, 'savix.router')
const ViewDepth = createContext(0, 'savix.router.depth')

/** Make `router` available to descendants. Optional: the last created router is used by default. */
export function provideRouter(router: Router): void {
  provide(RouterContext, router)
}

export function useRouter(): Router {
  const router = inject(RouterContext) ?? getActiveRouter()
  if (!router) throw new Error('[savix/router] no router. Call createRouter() first.')
  return router
}

/**
 * The current route as a reactive object: reading `route.params.id` inside a
 * template or effect tracks it.
 */
export function useRoute(): RouteLocation {
  const router = useRouter()
  return new Proxy({} as RouteLocation, {
    get: (_, key) => router.route()[key as keyof RouteLocation],
    has: (_, key) => key in router.route(),
    ownKeys: () => Reflect.ownKeys(router.route()),
    getOwnPropertyDescriptor: (_, key) => ({ enumerable: true, configurable: true, value: router.route()[key as keyof RouteLocation] }),
  })
}

/** Renders the component matched at this nesting level. */
export function RouterView(): Renderable {
  const router = useRouter()
  const depth = inject(ViewDepth)
  provide(ViewDepth, depth + 1)

  const record = computed(() => router.route().matched[depth])

  // Insert here (not in the parent) so route components are owned by this
  // view and see its context (the nesting depth, provided values).
  const fragment = document.createDocumentFragment()
  const marker = document.createComment('router-view')
  fragment.append(marker)
  insert(
    fragment,
    () => {
      const component = record()?.component
      return component ? untrack(() => createComponent(component, {})) : null
    },
    marker,
  )
  return fragment
}

export interface RouterLinkProps {
  to: RouteTarget
  replace?: boolean
  /** Class added when the link's path is a prefix of the current path. Default `active`. */
  activeClass?: string
  /** Class added when the path matches exactly. Default `exact-active`. */
  exactActiveClass?: string
  class?: string
  children?: () => Renderable
}

/** An `<a>` that navigates without reloading the page. */
export function RouterLink(props: RouterLinkProps): Renderable {
  const router = useRouter()
  const a = document.createElement('a')
  const target = computed(() => router.resolve(props.to))
  const exact = computed(() => router.route().path === target().path)
  const active = computed(() => {
    const current = router.route().path
    const path = target().path
    return exact() || (path !== '/' && current.startsWith(path.endsWith('/') ? path : path + '/'))
  })

  bind(a, 'href', () => router.href(props.to))
  bind(a, 'class', () => [
    props.class,
    active() && (props.activeClass ?? 'active'),
    exact() && (props.exactActiveClass ?? 'exact-active'),
  ])
  bind(a, 'aria-current', () => (exact() ? 'page' : null))
  on<MouseEvent>(a, 'click', (event) => {
    if (event.defaultPrevented || event.button !== 0) return
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    if (a.target && a.target !== '_self') return
    event.preventDefault()
    void (props.replace ? router.replace(props.to) : router.push(props.to))
  })
  if (props.children) insert(a, untrack(props.children))
  return a
}
