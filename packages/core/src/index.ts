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
  effectScope as alienEffectScope,
  startBatch,
  endBatch,
  setActiveSub,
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

/**
 * Run `fn` now and again whenever a signal it read changes.
 * Return a function from `fn` to clean up before the next run.
 */
export function effect(fn: () => void | Cleanup): Dispose {
  return alienEffect(fn)
}

/**
 * Group effects created inside `fn` so they can be stopped together.
 * Used by the runtime to tie effects to a component's lifetime.
 */
export function effectScope(fn: () => void): Dispose {
  return alienEffectScope(fn)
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
