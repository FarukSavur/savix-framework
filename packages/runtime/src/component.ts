/**
 * Components, props, lifecycle and context.
 *
 * A component is a plain function `(props) => Renderable` that runs ONCE.
 * Reactivity comes from signals, not from re-running the function.
 */
import { createOwner, disposeOwner, getOwner, onCleanup, runWithOwner, untrack, type Owner } from '@savix/core'
import type { Renderable } from './dom.js'
import { hotSignal } from './hmr.js'

export type Component<P = {}> = (props: P) => Renderable

/**
 * Create a component instance under the current owner. The body runs
 * untracked, so reading a prop or signal in the body does not make the
 * parent re-render. Everything the component creates is disposed with it.
 */
export function createComponent<P>(component: Component<P>, props: P): Renderable {
  const hotImpl = hotSignal(component)
  if (hotImpl) {
    // Dev HMR: re-render this instance whenever a new implementation arrives.
    return () => {
      const impl = hotImpl()
      return untrack(() => mount(impl, props))
    }
  }
  return mount(component, props)
}

function mount<P>(component: Component<P>, props: P): Renderable {
  const owner = createOwner()
  return runWithOwner(owner, () => untrack(() => component(props)))
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

/**
 * Merge prop objects left to right, keeping getters live. The compiler passes
 * reactive props as getters (`get count() { return count() }`), so a plain
 * spread would read them once and lose reactivity.
 */
export function mergeProps<A extends object, B extends object>(a: A, b: B): A & B
export function mergeProps(...sources: object[]): Record<string, unknown>
export function mergeProps(...sources: object[]): Record<string, unknown> {
  const target: Record<string, unknown> = {}
  const keys = new Set<string>()
  for (const source of sources) for (const key of Object.keys(source)) keys.add(key)
  for (const key of keys) {
    Object.defineProperty(target, key, {
      enumerable: true,
      get() {
        for (let i = sources.length - 1; i >= 0; i--) {
          const source = sources[i] as Record<string, unknown>
          if (key in source) {
            const value = source[key]
            if (value !== undefined) return value
          }
        }
        return undefined
      },
    })
  }
  return target
}

/**
 * Split props into groups by key, keeping getters live. Useful for passing
 * the rest of the props down to a child element or component.
 */
export function splitProps<T extends object, K extends keyof T>(props: T, keys: K[]): [Pick<T, K>, Omit<T, K>] {
  const picked = {} as Pick<T, K>
  const rest = {} as Omit<T, K>
  const set = new Set<PropertyKey>(keys)
  for (const key of Object.keys(props) as (keyof T)[]) {
    const target = (set.has(key) ? picked : rest) as Record<PropertyKey, unknown>
    Object.defineProperty(target, key, { enumerable: true, get: () => props[key] })
  }
  return [picked, rest]
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

/**
 * Run `fn` after the component's DOM has been created and inserted.
 * Return a function to run it when the component is removed.
 *
 * Runs in a microtask, so it sees the DOM attached by a synchronous `render`.
 */
export function onMount(fn: () => void | (() => void)): void {
  const owner = getOwner()
  queueMicrotask(() => {
    if (owner?.disposed) return
    const cleanup = runWithOwner(owner, () => untrack(fn))
    if (typeof cleanup === 'function') {
      if (owner && !owner.disposed) owner.cleanups.push(cleanup)
    }
  })
}

/** Run `fn` when the component is removed. Alias of `onCleanup`, named like Vue. */
export const onUnmount = onCleanup

// ---------------------------------------------------------------------------
// Context (provide / inject)
// ---------------------------------------------------------------------------

export interface Context<T> {
  readonly id: symbol
  readonly defaultValue: T
}

/** Create a context key with a default used when nothing is provided. */
export function createContext<T>(defaultValue: T, name = 'context'): Context<T> {
  return { id: Symbol(name), defaultValue }
}

/** Provide a value to every descendant of the current component. */
export function provide<T>(context: Context<T>, value: T): void {
  const owner = getOwner()
  if (!owner) throw new Error('[savix] provide() must be called inside a component or root')
  ;(owner.context ??= new Map()).set(context.id, value)
}

/** Read the closest provided value, or the context's default. */
export function inject<T>(context: Context<T>): T {
  let owner: Owner | null = getOwner()
  while (owner) {
    if (owner.context?.has(context.id)) return owner.context.get(context.id) as T
    owner = owner.parent
  }
  return context.defaultValue
}

/** Stop a component or subtree created with `createOwner`. Re-exported for advanced use. */
export { disposeOwner }
