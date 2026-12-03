# @savix/store

Shared state for [Savix](../../README.md), built on signals. Pinia-style setup stores.

```ts
// stores/cart.ts
import { signal, computed } from '@savix/runtime'
import { defineStore } from '@savix/store'

export const useCart = defineStore(
  'cart',
  () => {
    const items = signal<{ name: string; price: number }[]>([])
    const total = computed(() => items().reduce((sum, i) => sum + i.price, 0))
    function add(name: string, price: number) {
      items.update((list) => [...list, { name, price }])
    }
    return { items, total, add }
  },
  { persist: ['items'] }, // saved to localStorage
)
```

```html
<script setup>
import { useCart } from './stores/cart'
const cart = useCart()
</script>

<template>
  <button @click="cart.add('Tea', 3)">Add tea</button>
  <p>{{ cart.items.length }} items, total {{ cart.total }}</p>
</template>
```

Signals returned from the setup become plain properties: `cart.total` reads, `cart.items = []` writes. Reads are tracked, so templates and effects update automatically.

## API

| | |
|---|---|
| `defineStore(id, setup, { persist? })` | Returns `useStore()`; the store is created once, on first use |
| `store.x` / `store.x = v` | Read / write a signal returned by the setup |
| `store.$state` | The raw signals and functions |
| `store.$reset()` | Restore writable signals to their initial values |
| `store.$subscribe(fn)` | Call `fn` after any change; returns `stop()` |
| `store.$dispose()` | Stop the store's effects and forget the instance |
| `resetStores()` | Dispose every store (tests, logout, SSR) |

`persist`: `true` (all writable signals), an array of names, or `{ key, storage, pick }`.

Effects created inside a store's setup live as long as the store, not the component that first used it.
