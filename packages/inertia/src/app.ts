import { router, getInitialPageFromDOM, setupProgress, type Page } from '@inertiajs/core'
import {
  batch,
  computed,
  createComponent,
  createRoot,
  insert,
  mergeProps,
  signal,
  untrack,
  type Component,
  type Renderable,
} from '@savix/runtime'

/** A page component, optionally with a persistent layout. */
export type PageComponent = Component<any> & {
  /** Layout(s) wrapping the page. Kept mounted across visits while unchanged. */
  layout?: Component<any> | Component<any>[]
}

type Module = { default: PageComponent } | PageComponent

export interface CreateInertiaAppOptions {
  /** Id of the root element. Default `app`. */
  id?: string
  /** Map a page name from the server to a component (or a module promise). */
  // `any` so `import.meta.glob(...)[path]()` (typed as unknown) can be returned directly.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  resolve: (name: string, page: Page) => Module | Promise<Module> | Promise<any>
  /** Custom mounting. Default: render into `#<id>`. */
  setup?: (context: { el: HTMLElement; App: Component<{}> }) => void
  /** Format `<Head title>` values, e.g. `(t) => `${t} - My App``. */
  title?: (title: string) => string
  /** Progress bar options, or `false` to disable. */
  progress?: false | { delay?: number; color?: string; includeCSS?: boolean; showSpinner?: boolean }
  /** Layout used when a page sets none. */
  layout?: Component<any> | Component<any>[]
  /** Initial page object. Default: read from the DOM. */
  page?: Page
}

const currentPage = signal<Page | null>(null)
let titleCallback: (title: string) => string = (t) => t

/** The current Inertia page as a signal (null before the app starts). */
export const page = computed(() => currentPage())

/** Apply the configured title format. Used by `<Head>`. */
export function formatTitle(title: string): string {
  return titleCallback(title)
}

/**
 * Start an Inertia app.
 *
 * ```ts
 * createInertiaApp({
 *   resolve: (name) => {
 *     const pages = import.meta.glob('./Pages/**\/*.savix')
 *     return pages[`./Pages/${name}.savix`]()
 *   },
 * })
 * ```
 */
export async function createInertiaApp(options: CreateInertiaAppOptions): Promise<void> {
  const id = options.id ?? 'app'
  if (options.title) titleCallback = options.title
  const el = document.getElementById(id)
  if (!el) throw new Error(`[savix/inertia] no element with id "${id}"`)

  const initialPage = options.page ?? getInitialPageFromDOM<Page>(id) ?? readLegacyPage(el)
  if (!initialPage) throw new Error('[savix/inertia] no initial page found. Is the @inertia directive in your layout?')

  const resolveComponent = async (name: string, p?: Page): Promise<PageComponent> => {
    const mod = await options.resolve(name, (p ?? initialPage) as Page)
    return typeof mod === 'function' ? mod : mod.default
  }

  const component = signal<PageComponent>(await resolveComponent(initialPage.component, initialPage))
  // Bumped on every visit that does not preserve state, so the page re-mounts.
  const key = signal(0)
  currentPage.set(initialPage)

  router.init<PageComponent>({
    initialPage,
    resolveComponent: resolveComponent as never,
    swapComponent: async ({ component: next, page: nextPage, preserveState }) => {
      // One batch: the new component must render with the new page's props.
      batch(() => {
        currentPage.set(nextPage)
        component.set(next)
        if (!preserveState) key.update((k) => k + 1)
      })
    },
    onFlash: (flash) => {
      const p = currentPage.peek()
      if (p) currentPage.set({ ...p, flash })
    },
  })

  if (options.progress !== false) setupProgress(options.progress ?? {})

  const App: Component<{}> = () => renderApp(component, key, options.layout)

  if (options.setup) {
    options.setup({ el, App })
  } else {
    el.textContent = ''
    createRoot(() => insert(el, createComponent(App, {})))
  }
}

/** Props of the current page, as live getters (so prop updates from partial reloads show up). */
function pageProps(): Record<string, unknown> {
  return new Proxy({} as Record<string, unknown>, {
    get: (_, k) => (currentPage()?.props as Record<string | symbol, unknown> | undefined)?.[k],
    has: (_, k) => !!currentPage()?.props && k in currentPage()!.props,
    ownKeys: () => Reflect.ownKeys(currentPage()?.props ?? {}),
    getOwnPropertyDescriptor: (_, k) => ({
      enumerable: true,
      configurable: true,
      value: (currentPage()?.props as Record<string | symbol, unknown> | undefined)?.[k],
    }),
  })
}

function renderApp(
  component: () => PageComponent,
  key: () => number,
  defaultLayout: CreateInertiaAppOptions['layout'],
): Renderable {
  // Same layout list (by identity) → same array, so layouts stay mounted.
  const layouts = computed<Component<any>[]>((prev) => {
    const l = component().layout ?? defaultLayout
    const next = l ? (Array.isArray(l) ? l : [l]) : []
    return prev && prev.length === next.length && prev.every((x, i) => x === next[i]) ? prev : next
  })

  // The page re-mounts when its component changes or a visit does not preserve state.
  const pageGetter: Renderable = () => {
    const c = component()
    key()
    return untrack(() => createComponent(c, pageProps()))
  }

  return () => {
    const chain = layouts()
    // Each layout creates the next one inside its own <slot />, so inner
    // layouts and the page see context provided by outer layouts.
    const render = chain.reduceRight<() => Renderable>(
      (inner, Layout) => () => createComponent(Layout, mergeProps(pageProps(), { children: inner })),
      () => pageGetter,
    )
    return untrack(render)
  }
}

/** Inertia v2 put the page JSON in `data-page` on the root element. */
function readLegacyPage(el: HTMLElement): Page | null {
  const raw = el.dataset.page
  return raw ? (JSON.parse(raw) as Page) : null
}
