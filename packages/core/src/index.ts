/**
 * @savix/core — fine-grained reactive signals.
 *
 * Built on top of `alien-signals` (MIT). Savix wraps it with a stable public
 * API so the underlying engine can be swapped without breaking users.
 */
import {
  signal as alienSignal,
  computed as alienComputed,
  effect as alienEffect,
  startBatch,
  endBatch,
  setActiveSub,
  getActiveSub,
} from 'alien-signals'

const SIGNAL = Symbol('savix.signal')

/** Read-only reactive value. Calling it reads the value and tracks it. */
export interface ReadonlySignal<T> {
  (): T
  /** Read the current value without tracking it as a dependency. */
  peek(): T
}

/** Writable reactive value. */
export interface Signal<T> extends ReadonlySignal<T> {
  /** Replace the value. Dependents update only if the value changed (`Object.is`). */
  set(value: T): void
  /** Derive the next value from the current one. */
  update(fn: (current: T) => T): void
}

/** Cleanup returned from an effect body. Runs before each re-run and on stop. */
export type Cleanup = () => void

/** Stops an effect or scope. */
export type Dispose = () => void

/** Create a writable signal. */
export function signal<T>(initialValue: T): Signal<T>
export function signal<T>(): Signal<T | undefined>
export function signal<T>(initialValue?: T): Signal<T | undefined> {
  const inner = alienSignal<T | undefined>(initialValue)
  const read = (() => inner()) as Signal<T | undefined>
  read.peek = () => untrack(() => inner())
  read.set = (value) => inner(value)
  read.update = (fn) => inner(fn(untrack(() => inner())))
  ;(read as any)[SIGNAL] = true
  return read
}

/** Create a lazily evaluated, cached value derived from other signals. */
export function computed<T>(getter: (previous?: T) => T): ReadonlySignal<T> {
  const inner = alienComputed(getter)
  const read = (() => inner()) as ReadonlySignal<T>
  read.peek = () => untrack(() => inner())
  ;(read as any)[SIGNAL] = true
  return read
}

// ---------------------------------------------------------------------------
// Ownership
//
// Every effect, component and root runs under an Owner. When an owner is
// disposed, everything created under it is disposed too, and its cleanups
// run. Owners also carry context values (provide / inject).
//
// We track ownership ourselves instead of relying on alien-signals' implicit
// parent/child effect links, because components run untracked: an effect
// created inside `untrack` would otherwise have no parent and never stop.
// ---------------------------------------------------------------------------

/** A node in the ownership tree. */
export interface Owner {
  readonly parent: Owner | null
  /** Context values provided at this level. Lookups walk up `parent`. */
  context: Map<symbol, unknown> | null
  /** Runs in reverse order on dispose. */
  cleanups: Cleanup[]
  disposed: boolean
  /**
   * The engine node of the closest enclosing effect. New effects link to it
   * so the engine runs parents before children (a parent re-run disposes
   * stale children before they can run with inconsistent data).
   * @internal
   */
  node?: unknown
}

let currentOwner: Owner | null = null

/** The owner code is currently running under, if any. */
export function getOwner(): Owner | null {
  return currentOwner
}

/**
 * Create an owner. With `attach` (default), it is disposed together with
 * `parent`. A detached owner keeps the parent only for context lookups.
 */
export function createOwner(parent: Owner | null = currentOwner, attach = true): Owner {
  const owner: Owner = { parent, context: null, cleanups: [], disposed: false, node: parent?.node }
  if (parent && attach) parent.cleanups.push(() => disposeOwner(owner))
  return owner
}

/** Run every cleanup registered on `owner`, newest first. Safe to call twice. */
export function disposeOwner(owner: Owner): void {
  if (owner.disposed) return
  owner.disposed = true
  const cleanups = owner.cleanups
  owner.cleanups = []
  for (let i = cleanups.length - 1; i >= 0; i--) cleanups[i]()
}

/** Run `fn` with `owner` as the current owner. */
export function runWithOwner<T>(owner: Owner | null, fn: () => T): T {
  const prev = currentOwner
  currentOwner = owner
  try {
    return fn()
  } finally {
    currentOwner = prev
  }
}

/** Register `fn` to run when the current owner is disposed or re-runs. */
export function onCleanup(fn: Cleanup): void {
  if (currentOwner) currentOwner.cleanups.push(fn)
}

/**
 * Run `fn` in a new, detached owner. Nothing created inside stops until the
 * `dispose` passed to `fn` is called. Use it for app entry points.
 */
export function createRoot<T>(fn: (dispose: Dispose) => T): T {
  const owner = createOwner(currentOwner, false)
  owner.node = undefined // a root outlives any enclosing effect
  return runWithOwner(owner, () => untrack(() => fn(() => disposeOwner(owner))))
}

/**
 * Run `fn` now and again whenever a signal it read changes.
 * Return a function from `fn` to clean up before the next run.
 *
 * The effect is owned by the current owner and stops with it. Effects,
 * cleanups and components created inside `fn` are disposed before each re-run.
 */
export function effect(fn: () => void | Cleanup): Dispose {
  const parent = currentOwner
  let run: Owner | null = null
  let stopped = false

  // Link to the closest enclosing effect (not to whatever happens to be
  // tracking right now): component bodies run untracked, but their effects
  // must still run after, and be disposed by, the effect that created them.
  const prevSub = setActiveSub(parent?.node as never)
  let stopInner: Dispose
  try {
    stopInner = alienEffect(() => {
      if (run) disposeOwner(run)
      run = createOwner(parent, false)
      run.node = getActiveSub()
      const owner = run
      runWithOwner(owner, () => {
        const cleanup = fn()
        if (typeof cleanup === 'function') owner.cleanups.push(cleanup)
      })
    })
  } finally {
    setActiveSub(prevSub)
  }

  const dispose = () => {
    if (stopped) return
    stopped = true
    stopInner()
    if (run) disposeOwner(run)
  }
  if (parent) parent.cleanups.push(dispose)
  return dispose
}

/**
 * Group effects created inside `fn` so they can be stopped together.
 * The scope is also stopped when the current owner is disposed.
 */
export function effectScope(fn: () => void): Dispose {
  const owner = createOwner()
  runWithOwner(owner, fn)
  return () => disposeOwner(owner)
}

/** Apply several writes and notify dependents once, at the end. */
export function batch<T>(fn: () => T): T {
  startBatch()
  try {
    return fn()
  } finally {
    endBatch()
  }
}

/** Run `fn` without tracking the signals it reads. */
export function untrack<T>(fn: () => T): T {
  const prev = setActiveSub(undefined)
  try {
    return fn()
  } finally {
    setActiveSub(prev)
  }
}

/** True if `value` is a Savix signal or computed. */
export function isSignal(value: unknown): value is ReadonlySignal<unknown> {
  return typeof value === 'function' && (value as any)[SIGNAL] === true
}

/** Read a value that may or may not be a signal. */
export function unwrap<T>(value: T | ReadonlySignal<T>): T {
  return isSignal(value) ? (value as ReadonlySignal<T>)() : (value as T)
}
