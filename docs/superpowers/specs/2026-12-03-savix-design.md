# Savix — Design

Date: 2026-12-03
Status: approved (approach A), phases 1–4 done

## Intent

An open-source JavaScript UI framework that combines:

- **Vue's syntax** — single-file components (`<script>` / `<template>` / `<style>`), readable directives.
- **Solid / Svelte 5 / Vue Vapor's engine** — fine-grained signals, templates compiled to direct DOM operations, no virtual DOM.
- **React's ecosystem discipline** — components are functions, one-way data flow, context, first-class TypeScript, a layered package ecosystem.
- **Vite / Rollup's extensibility** — a plugin API as the main door for community contributions.

Primary user: the author, building Laravel + Inertia apps. Secondary: the open-source community.

## Goals

- Fast by construction: only the DOM nodes that depend on a changed signal update.
- Familiar to Vue developers within minutes.
- Small, readable packages that contributors can understand in an afternoon.
- Extensible: compiler plugins, runtime plugins, first-party adapters.

## Non-goals (for now)

- Virtual DOM compatibility with React or Vue component libraries.
- Server components, resumability (Qwik-style), full meta-framework.
- Supporting browsers without ES2020.

## Anti-goals

- A "kitchen sink" core. Router, store, forms live in separate packages.
- Magic that hides cost. Reactivity must be explicit in `<script>`.

## Approaches considered

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| A | Vue-style SFC + own compiler + signals | Best syntax and speed; compiler is the hard part | **Chosen** |
| B | JSX + signals (Solid-style) | Fastest to build (reuse `babel-preset-solid`); loses Vue syntax | Rejected |
| C | Runtime template strings (lit-html style) | No build step; slower, weak typing at scale | Rejected |

Risk reduction for A: reuse `@vue/compiler-dom` (MIT) for template parsing, write our own codegen. Use `alien-signals` (MIT) as the reactive core.

## Architecture

pnpm monorepo, each package published under `@savix/*`:

| Package | Role | Phase |
|---|---|---|
| `@savix/core` | Signals: `signal`, `computed`, `effect`, `batch`, `untrack`, `effectScope` | 1 |
| `@savix/runtime` | DOM helpers the compiler targets; components, props, slots, context, lifecycle | 2 |
| `@savix/compiler` | `.savix` SFC → JS (fine-grained DOM code) | 3 |
| `@savix/vite-plugin` | Vite integration, HMR | 3 |
| `@savix/router` | Client router | 4 |
| `@savix/store` | Shared state on top of signals | 4 |
| `@savix/inertia` | Inertia.js adapter for Laravel | 4 |
| SSR | `renderToString` + hydration | 5 |

## Core API (decided by builder)

```ts
const count = signal(0)
count()            // read (tracked)
count.set(1)       // write
count.update(n => n + 1)
count.peek()       // read without tracking

const double = computed(() => count() * 2)

const stop = effect(() => {
  console.log(count())
  return () => {/* cleanup before re-run and on stop */}
})

batch(() => { a.set(1); b.set(2) })   // one flush
untrack(() => count())                // read without tracking
const dispose = effectScope(() => { /* effects created here */ })
```

Callable getters (Solid-style) over `.value` (Vue-style): no proxy cost, no accidental unwrapping. The compiler will auto-call signals inside templates so templates read like Vue: `{{ count }}`.

## Ownership (decided in phase 2)

alien-signals links a nested effect only to the active effect. Component bodies run untracked, so effects created there would have no parent and leak. `@savix/core` therefore keeps its own owner tree (Solid's model): every effect, component, list item and root runs under an `Owner`; disposing an owner stops everything below it and runs its `onCleanup` callbacks. Owners also hold context for `provide` / `inject`.

## Runtime (phase 2)

Compiler targets in `@savix/runtime`: `template`, `insert`, `setText`, `bind`, `on` (Vue modifiers), `createComponent`, `mergeProps`, `splitProps`, `onMount`, `onUnmount`, `createContext` / `provide` / `inject`, `show`, `choose`, `list` (keyed), `render`. Components run once; `render(app)` also runs `app` once.

## Compiler (phase 3, decided)

- Parsing: `@vue/compiler-dom` for SFC blocks and templates; `@babel/parser` for scripts and expressions; `magic-string` for rewrites.
- Directive prefix: `s-` and `v-` both accepted. File extension: `.savix`.
- Auto-unwrap: `const x = signal()/computed()` bindings are called in templates; assignments become `set`/`update`; unknown bindings go through `unwrap()`.
- Codegen: one hoisted `template()` per block; every dynamic piece is an `<!>` marker used by `insert`; a lone `{{ }}` child uses `setText`.
- Interpolation formats like Vue (`toDisplayString`).
- Vite plugin: TS via esbuild, `<style>` as virtual CSS modules, full reload on change.
- Deferred: scoped slots, `<style scoped>`, component HMR, `v-bind="obj"`, refs on components.

## Ecosystem (phase 4, decided)

- Order chosen by the builder: router → store → `create-savix` (Tailwind CSS v4 by default, requested by the author) → Inertia adapter.
- `@savix/router`: specificity-ranked matching, nested `RouterView` via depth context, lazy `load`, async guards, web/hash/memory history. `RouterView` inserts its own content so route components are owned by the view.
- `@savix/store`: Pinia-style setup stores; a Proxy exposes signals as plain properties; stores live in detached roots; optional localStorage persistence.
- `create-savix`: the template is a workspace package (built in CI); the scaffolder rewrites `workspace:*` versions.
- `@savix/inertia`: wraps `@inertiajs/core` `router.init`; page props via live Proxy; persistent layouts by identity; `useForm` with Proxy fields so `s-model="form.email"` works.
- Effect ordering fix: owners carry the engine node of the nearest enclosing effect, and new effects link to it. Component bodies stay untracked, but the engine still runs parents before children.

## Phase 5 (in progress)

- `<style scoped>`: `data-s-<hash of file path>` on every native element; selectors scoped with postcss-selector-parser on the last compound (`:deep()` supported); preprocessors not yet.
- Scoped slots: slot props passed as an object of getters; destructured params compile to lazy property reads, so they stay reactive.
- `v-bind="obj"`: `spread()` on elements (listeners for `onX`), `mergeProps` on components.
- HMR: the Vite plugin wraps the default export with `hot(id, impl)`; `createComponent` re-mounts instances when the implementation signal changes.
- Releases: Changesets, one fixed version for all `@savix/*` + `create-savix`; npm provenance.

## SFC syntax

```html
<script setup lang="ts">
import { signal, computed } from '@savix/core'
const count = signal(0)
const double = computed(() => count() * 2)
</script>

<template>
  <button @click="count.update(n => n + 1)">{{ count }} / {{ double }}</button>
  <ul>
    <li s-for="item in items" :key="item.id">{{ item.name }}</li>
  </ul>
</template>
```

## Community

- `CONTRIBUTING.md`, Conventional Commits, changesets for versioning, CI on every PR.
- Plugin API documented before 1.0.
- MIT license.

## Left to the builder

Directive prefix (`s-` vs `v-`), file extension (`.savix`), exact plugin hook names, SSR strategy.
