/**
 * Hot module replacement for components (dev only).
 *
 * The Vite plugin wraps each compiled component: `hot(id, Component)` returns
 * a stable wrapper. When the module is edited and re-evaluated, `hot` is
 * called again with the new implementation, and every mounted instance
 * re-renders with it. Local component state is reset; stores keep theirs.
 */
import { signal, type Signal } from '@savix/core'
import type { Component } from './component.js'

const HOT = Symbol('savix.hot')

interface HotRecord {
  current: Signal<Component<any>>
  wrapper: Component<any>
}

const registry = new Map<string, HotRecord>()

export function hot<P>(id: string, implementation: Component<P>): Component<P> {
  const existing = registry.get(id)
  if (existing) {
    existing.current.set(implementation as Component<any>)
    return existing.wrapper
  }
  const current = signal<Component<any>>(implementation as Component<any>)
  const wrapper = ((props: P) => current.peek()(props)) as Component<P>
  ;(wrapper as any)[HOT] = current
  registry.set(id, { current, wrapper: wrapper as Component<any> })
  return wrapper
}

/** The live implementation signal of a hot wrapper, if `component` is one. */
export function hotSignal(component: unknown): Signal<Component<any>> | undefined {
  return typeof component === 'function' ? (component as any)[HOT] : undefined
}
