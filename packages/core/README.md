# @savix/core

Fine-grained reactive signals for [Savix](../../README.md).

```ts
import { signal, computed, effect, batch, untrack } from '@savix/core'

const count = signal(0)
const double = computed(() => count() * 2)

const stop = effect(() => {
  console.log(count(), double())
  return () => {/* cleanup before next run and on stop */}
})

count.set(1)
count.update((n) => n + 1)
count.peek()          // read without tracking

batch(() => { /* many writes, one update */ })
untrack(() => count()) // read without tracking

stop()
```

## API

| Function | Description |
|---|---|
| `signal(value)` | Writable value. `s()` read, `s.set(v)`, `s.update(fn)`, `s.peek()` |
| `computed(fn)` | Lazy, cached derived value |
| `effect(fn)` | Runs now and on change; return a cleanup; returns `stop()` |
| `effectScope(fn)` | Groups effects; returns `dispose()` |
| `batch(fn)` | Several writes, one notification |
| `untrack(fn)` | Read without tracking |
| `createRoot(fn)` | Detached owner for app entry points; `fn` receives `dispose` |
| `onCleanup(fn)` | Run when the current owner is disposed or its effect re-runs |
| `getOwner()` / `runWithOwner(owner, fn)` / `createOwner()` / `disposeOwner()` | Ownership tree (advanced; used by the runtime) |
| `isSignal(x)` / `unwrap(x)` | Helpers |

Powered by [alien-signals](https://github.com/stackblitz/alien-signals).
