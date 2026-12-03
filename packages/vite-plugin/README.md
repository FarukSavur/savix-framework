# @savix/vite-plugin

Use `.savix` single-file components in [Vite](https://vitejs.dev).

```bash
pnpm add @savix/runtime
pnpm add -D @savix/vite-plugin vite
```

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import savix from '@savix/vite-plugin'

export default defineConfig({ plugins: [savix()] })
```

```ts
// src/main.ts
import { render, createComponent } from '@savix/runtime'
import App from './App.savix'

render(() => createComponent(App, {}), document.getElementById('app')!)
```

For TypeScript, add `/// <reference types="@savix/vite-plugin/client" />` to a `.d.ts` file in your project.

## Options

| Option | Default | Description |
|---|---|---|
| `include` | `/\.savix$/` | Files to compile |
| `runtimeModule` | `'@savix/runtime'` | Module generated code imports from |
| `hmr` | `true` | Hot-replace components in dev (set `false` for full reloads) |

## Features

- `<script setup lang="ts">` is compiled with esbuild.
- `<style>` blocks become CSS modules handled by Vite (`lang="scss"` etc. work if the preprocessor is installed).
- `<style scoped>` is compiled to component-scoped CSS.
- Hot module replacement: editing a `.savix` file re-renders its mounted instances without a page reload. Component-local state resets; stores keep theirs.

See the full example in [`examples/todo`](../../examples/todo).
