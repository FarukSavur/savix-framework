# Savix

> Vue's syntax. A signal engine. No virtual DOM.

Savix is an open-source UI framework that takes the best ideas from today's frameworks:

- **Vue** — single-file components and readable templates
- **Solid / Svelte 5** — fine-grained signals, templates compiled to direct DOM updates
- **React** — function components, one-way data flow, a layered ecosystem
- **Vite** — a plugin API so anyone can extend it

> **Status:** early development. Signals, runtime, compiler and Vite plugin work; the API may still change. See the [roadmap](#roadmap).

## Packages

| Package | Description | Status |
|---|---|---|
| [`@savix/core`](packages/core) | Reactive signals | ✅ phase 1 |
| [`@savix/runtime`](packages/runtime) | DOM runtime, components, control flow | ✅ phase 2 |
| [`@savix/compiler`](packages/compiler) | `.savix` single-file component compiler | ✅ phase 3 |
| [`@savix/vite-plugin`](packages/vite-plugin) | Vite integration | ✅ phase 3 |
| [`@savix/router`](packages/router) | Router: nested routes, lazy loading, guards | ✅ phase 4 |
| [`@savix/store`](packages/store) | Shared state stores with persistence | ✅ phase 4 |
| [`@savix/inertia`](packages/inertia) | Inertia.js adapter for Laravel & co. | ✅ phase 4 |
| [`create-savix`](packages/create-savix) | Project starter with Vite + Tailwind CSS | ✅ |

## Getting started

```bash
npm create savix@latest my-app
cd my-app && npm install && npm run dev
```

New projects come with Vite, **Tailwind CSS**, the router and a store preconfigured ([create-savix](packages/create-savix)).

> The packages are not on npm yet. Until the first release, run the template from this repo: `pnpm install && pnpm build && pnpm dev:template`.

## Quick look

```html
<!-- Counter.savix -->
<script setup lang="ts">
import { signal, computed } from '@savix/runtime'

const count = signal(0)
const double = computed(() => count() * 2)
</script>

<template>
  <button @click="count++">{{ count }} × 2 = {{ double }}</button>
  <p s-if="count > 5">That's a lot of clicks.</p>
</template>
```

Write templates like Vue; Savix compiles them to direct DOM updates. Only the text node showing `count` changes on click — no virtual DOM, no re-render.

## Examples

- [examples/todo](examples/todo) — a todo app written in `.savix` files (`pnpm build && pnpm --filter savix-example-todo dev`)
- [examples/counter](examples/counter/main.ts) — the same ideas hand-written against the runtime, showing what the compiler generates

## Roadmap

1. **Core** — signals ✅
2. **Runtime** — DOM helpers, components, context, lifecycle ✅
3. **Compiler + Vite plugin** — `.savix` files ✅
4. **Ecosystem** — router, store, Inertia adapter, `create-savix` with Tailwind ✅
5. **Polish & release** — scoped styles, scoped slots, `v-bind` objects, HMR ✅, npm release pipeline ✅, SSR and hydration (next)

Full design: [docs/superpowers/specs/2026-12-03-savix-design.md](docs/superpowers/specs/2026-12-03-savix-design.md)

## Development

```bash
pnpm install
pnpm test
pnpm build
```

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first.

## License

[MIT](LICENSE)
