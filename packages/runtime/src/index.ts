/**
 * @savix/runtime — the DOM runtime the Savix compiler targets.
 *
 * Re-exports @savix/core so apps need a single import.
 */
import { createRoot, type Dispose } from '@savix/core'
import { insert, type Renderable } from './dom.js'

export * from '@savix/core'
export * from './dom.js'
export * from './component.js'
export * from './flow.js'
export { hot } from './hmr.js'

/**
 * Mount `app` into `container`. `app` runs once, like a component; if it
 * returns a function (a signal, a `show`, a `list`), that is what updates.
 * Returns a function that unmounts it and stops every effect it created.
 *
 * ```ts
 * const unmount = render(() => createComponent(App, {}), document.getElementById('app')!)
 * ```
 */
export function render(app: () => Renderable, container: Element): Dispose {
  return createRoot((dispose) => {
    insert(container, app())
    return dispose
  })
}
