/**
 * @savix/store — shared state built on signals.
 *
 * ```ts
 * export const useCart = defineStore('cart', () => {
 *   const items = signal<Item[]>([])
 *   const total = computed(() => items().reduce((sum, i) => sum + i.price, 0))
 *   function add(item: Item) { items.update((list) => [...list, item]) }
 *   return { items, total, add }
 * }, { persist: ['items'] })
 * ```
 *
 * ```ts
 * const cart = useCart()
 * cart.items        // reads the signal (tracked)
 * cart.items = []   // writes the signal
 * cart.add(item)
 * ```
 *
 * Signals returned from the setup are exposed as plain properties, like
 * Pinia, so `{{ cart.total }}` works in templates without calling.
 */
import { createRoot, effect, isSignal, untrack, type ReadonlySignal, type Signal, type Dispose } from '@savix/runtime'

/** Turn signals into plain values in the store's public type. */
export type Unwrapped<T> = {
  [K in keyof T]: T[K] extends Signal<infer V> ? V : T[K] extends ReadonlySignal<infer V> ? Readonly<V> : T[K]
}

export interface StoreExtras<T> {
  /** Store id. */
  readonly $id: string
  /** The raw signals and functions returned by the setup. */
  readonly $state: T
  /** Restore every writable signal to its initial value. */
  $reset(): void
  /** Run `fn` whenever any signal in the store changes. Returns a stop function. */
  $subscribe(fn: (store: Store<T>) => void): Dispose
  /** Stop all effects created by the store and forget it. */
  $dispose(): void
}

export type Store<T> = Unwrapped<T> & StoreExtras<T>

export interface PersistOptions {
  /** Storage key. Default `savix:<id>`. */
  key?: string
  /** Default `localStorage`. */
  storage?: Pick<Storage, 'getItem' | 'setItem'>
  /** Signal names to persist. Default: all writable signals. */
  pick?: string[]
}

export interface StoreOptions {
  /** Save writable signals to storage and restore them on creation. */
  persist?: boolean | string[] | PersistOptions
}

const registry = new Map<string, Store<any>>()

/**
 * Define a store. Returns a `useStore()` function that creates the store on
 * first call and returns the same instance afterwards.
 */
export function defineStore<T extends Record<string, unknown>>(
  id: string,
  setup: () => T,
  options: StoreOptions = {},
): () => Store<T> {
  return () => {
    const existing = registry.get(id)
    if (existing) return existing as Store<T>

    // Detached root: store effects live as long as the store, not a component.
    let dispose!: Dispose
    const state = createRoot((d) => {
      dispose = d
      return setup()
    })

    const writable = Object.keys(state).filter((key) => isWritable(state[key]))
    const initial = new Map(writable.map((key) => [key, clone(untrack(state[key] as Signal<unknown>))]))

    const store: Store<T> = new Proxy({} as Store<T>, {
      get(_, key) {
        switch (key) {
          case '$id':
            return id
          case '$state':
            return state
          case '$reset':
            return () => {
              for (const k of writable) (state[k] as Signal<unknown>).set(clone(initial.get(k)))
            }
          case '$subscribe':
            return (fn: (s: Store<T>) => void) =>
              createRoot((stop) => {
                let first = true
                effect(() => {
                  for (const k of Object.keys(state)) if (isSignal(state[k])) (state[k] as ReadonlySignal<unknown>)()
                  if (first) first = false
                  else untrack(() => fn(store))
                })
                return stop
              })
          case '$dispose':
            return () => {
              dispose()
              registry.delete(id)
            }
        }
        const value = state[key as string]
        return isSignal(value) ? value() : value
      },
      set(_, key, value) {
        const target = state[key as string]
        if (!isWritable(target)) throw new Error(`[savix/store] "${String(key)}" in store "${id}" is not a writable signal`)
        ;(target as Signal<unknown>).set(value)
        return true
      },
      has: (_, key) => key in state,
      ownKeys: () => Reflect.ownKeys(state),
      getOwnPropertyDescriptor: (_, key): PropertyDescriptor => ({ enumerable: true, configurable: true, value: (store as any)[key] }),
    })

    if (options.persist) persist(id, state, writable, options.persist)
    registry.set(id, store)
    return store
  }
}

/** Forget every store instance (tests, logout, SSR requests). */
export function resetStores(): void {
  for (const store of registry.values()) store.$dispose()
  registry.clear()
}

function isWritable(value: unknown): value is Signal<unknown> {
  return isSignal(value) && typeof (value as Partial<Signal<unknown>>).set === 'function'
}

function clone<T>(value: T): T {
  try {
    return structuredClone(value)
  } catch {
    return value
  }
}

function persist(id: string, state: Record<string, unknown>, writable: string[], option: true | string[] | PersistOptions) {
  const opts: PersistOptions = option === true ? {} : Array.isArray(option) ? { pick: option } : option
  const storage = opts.storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined)
  if (!storage) return
  const key = opts.key ?? `savix:${id}`
  const keys = writable.filter((k) => !opts.pick || opts.pick.includes(k))

  try {
    const saved = storage.getItem(key)
    if (saved) {
      const data = JSON.parse(saved) as Record<string, unknown>
      for (const k of keys) if (k in data) (state[k] as Signal<unknown>).set(data[k])
    }
  } catch {
    // Ignore corrupt or unavailable storage.
  }

  createRoot(() =>
    effect(() => {
      const data: Record<string, unknown> = {}
      for (const k of keys) data[k] = (state[k] as Signal<unknown>)()
      try {
        storage.setItem(key, JSON.stringify(data))
      } catch {
        // Quota exceeded or storage disabled.
      }
    }),
  )
}
