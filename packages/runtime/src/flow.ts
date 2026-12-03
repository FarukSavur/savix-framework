/**
 * Control flow. The compiler emits `show` for `s-if` / `s-else` and `list`
 * for `s-for`. Both return a getter to pass to `insert`.
 */
import { computed, createOwner, disposeOwner, getOwner, onCleanup, runWithOwner, signal, untrack } from '@savix/core'
import type { Owner, ReadonlySignal, Signal } from '@savix/core'
import type { Renderable } from './dom.js'

/**
 * Render `then` while `when` is truthy, otherwise `otherwise`. A branch is
 * created only when the condition flips, not every time `when` changes.
 */
export function show(
  when: () => unknown,
  then: () => Renderable,
  otherwise?: () => Renderable,
): () => Renderable {
  const condition = computed(() => !!when())
  return () => (condition() ? untrack(then) : otherwise ? untrack(otherwise) : null)
}

/**
 * Pick the first branch whose condition is truthy (`s-if` / `s-else-if` /
 * `s-else` chains). Re-renders only when the chosen branch changes.
 */
export function choose(
  branches: [when: () => unknown, render: () => Renderable][],
  otherwise?: () => Renderable,
): () => Renderable {
  const index = computed(() => branches.findIndex(([when]) => !!when()))
  return () => {
    const i = index()
    if (i >= 0) return untrack(branches[i][1])
    return otherwise ? untrack(otherwise) : null
  }
}

interface Entry<T> {
  key: unknown
  item: Signal<T>
  index: Signal<number>
  owner: Owner
  nodes: Renderable
}

/**
 * Render a keyed list. Items with the same key keep their DOM nodes and
 * state across updates; only added items are created and removed items are
 * disposed.
 *
 * `render` receives the item and index as signals, so an item replaced by a
 * new object with the same key updates in place.
 *
 * @param key Returns a stable key per item. Defaults to the item itself.
 */
export function list<T>(
  each: () => readonly T[] | null | undefined,
  render: (item: ReadonlySignal<T>, index: ReadonlySignal<number>) => Renderable,
  key: (item: T, index: number) => unknown = (item) => item,
): () => Renderable {
  const parent = getOwner()
  let entries: Entry<T>[] = []

  onCleanup(() => {
    for (const entry of entries) disposeOwner(entry.owner)
    entries = []
  })

  return () => {
    const items = each() ?? []
    return untrack(() => {
      // Group current entries by key; duplicates are consumed in order.
      const byKey = new Map<unknown, Entry<T>[]>()
      for (const entry of entries) {
        const bucket = byKey.get(entry.key)
        if (bucket) bucket.push(entry)
        else byKey.set(entry.key, [entry])
      }

      const next: Entry<T>[] = new Array(items.length)
      for (let i = 0; i < items.length; i++) {
        const item = items[i]
        const k = key(item, i)
        const reused = byKey.get(k)?.shift()
        if (reused) {
          reused.item.set(item)
          reused.index.set(i)
          next[i] = reused
        } else {
          const owner = createOwner(parent, false)
          const itemSignal = signal(item)
          const indexSignal = signal(i)
          let nodes = runWithOwner(owner, () => render(itemSignal, indexSignal))
          // A fragment empties itself when inserted; keep its children instead.
          if (nodes instanceof Node && nodes.nodeType === 11) nodes = Array.from(nodes.childNodes)
          next[i] = { key: k, item: itemSignal, index: indexSignal, owner, nodes }
        }
      }

      for (const bucket of byKey.values()) for (const entry of bucket) disposeOwner(entry.owner)
      entries = next
      return next.map((entry) => entry.nodes)
    })
  }
}
