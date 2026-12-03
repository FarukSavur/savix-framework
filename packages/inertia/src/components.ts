import { router, shouldIntercept, type Method, type VisitOptions } from '@inertiajs/core'
import { bind, effect, insert, on, onCleanup, untrack, type Renderable } from '@savix/runtime'
import { formatTitle, page } from './app.js'

/**
 * The current page as a reactive object: `usePage().props.user` inside a
 * template or effect updates after visits.
 */
export function usePage<P extends Record<string, unknown> = Record<string, unknown>>(): {
  component: string
  props: P & { errors: Record<string, string> }
  url: string
  version: string | null
  flash: Record<string, unknown>
} {
  return new Proxy({} as never, {
    get: (_, key) => (page() as Record<string | symbol, unknown> | null)?.[key],
    has: (_, key) => !!page() && key in page()!,
    ownKeys: () => Reflect.ownKeys(page() ?? {}),
    getOwnPropertyDescriptor: (_, key) => ({
      enumerable: true,
      configurable: true,
      value: (page() as Record<string | symbol, unknown> | null)?.[key],
    }),
  })
}

export interface LinkProps {
  href: string
  method?: Method
  data?: Record<string, unknown>
  /** Render as another element, e.g. `button` for POST links. Default `a`. */
  as?: string
  replace?: boolean
  preserveState?: boolean
  preserveScroll?: boolean
  only?: string[]
  except?: string[]
  headers?: Record<string, string>
  class?: string
  children?: () => Renderable
}

/** A link that makes an Inertia visit instead of a full page load. */
export function Link(props: LinkProps): Renderable {
  const tag = props.as ?? 'a'
  const el = document.createElement(tag)
  const method = (props.method ?? 'get').toLowerCase() as Method

  if (tag === 'a') bind(el, 'href', () => props.href)
  if (tag === 'button') el.setAttribute('type', 'button')
  bind(el, 'class', () => props.class)

  on<MouseEvent>(el, 'click', (event) => {
    if (tag === 'a' && !shouldIntercept(event)) return
    event.preventDefault()
    const options: VisitOptions = {
      method,
      data: props.data as VisitOptions['data'],
      replace: props.replace,
      preserveState: props.preserveState,
      preserveScroll: props.preserveScroll,
      only: props.only,
      except: props.except,
      headers: props.headers,
    }
    router.visit(props.href, options)
  })

  if (props.children) insert(el, untrack(props.children))
  return el
}

export interface HeadProps {
  title?: string
}

/** Set the document title (formatted by the app's `title` option). */
export function Head(props: HeadProps): Renderable {
  const previous = document.title
  effect(() => {
    if (props.title !== undefined) document.title = formatTitle(props.title)
  })
  onCleanup(() => {
    document.title = previous
  })
  return null
}
