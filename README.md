# Savix

> Vue's syntax. A signal engine. No virtual DOM.

Savix is an open-source UI framework that takes the best ideas from today's frameworks:

- **Vue** — single-file components and readable templates
- **Solid / Svelte 5** — fine-grained signals, templates compiled to direct DOM updates
- **React** — function components, one-way data flow, a layered ecosystem
- **Vite** — a plugin API so anyone can extend it

> **Status:** early development. Only `@savix/core` (signals) exists today. See the [roadmap](#roadmap).

## Packages

| Package | Description | Status |
|---|---|---|
| [`@savix/core`](packages/core) | Reactive signals | ✅ phase 1 |
| `@savix/runtime` | DOM runtime, components | planned |
| `@savix/compiler` | `.savix` single-file component compiler | planned |
| `@savix/vite-plugin` | Vite integration | planned |
| `@savix/router` | Router | planned |
| `@savix/store` | Shared state | planned |
| `@savix/inertia` | Inertia.js / Laravel adapter | planned |

## Quick look

```ts
import { signal, computed, effect } from '@savix/core'

const count = signal(0)
const double = computed(() => count() * 2)

effect(() => console.log(count(), double()))

count.set(1) // logs: 1 2
```

## Roadmap

1. **Core** — signals ✅
2. **Runtime** — DOM helpers, components, context, lifecycle
3. **Compiler + Vite plugin** — `.savix` files
4. **Ecosystem** — router, store, Inertia adapter
5. **SSR** — server rendering and hydration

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
