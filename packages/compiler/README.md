# @savix/compiler

Compiles `.savix` single-file components into fine-grained DOM code for [`@savix/runtime`](../runtime). No virtual DOM: each binding updates exactly the node that uses it.

Most apps use it through [`@savix/vite-plugin`](../vite-plugin).

```ts
import { compile } from '@savix/compiler'

const { code, lang, styles } = compile(source, { filename: 'Counter.savix' })
```

## Single-file components

```html
<script setup lang="ts">
import { signal, computed } from '@savix/runtime'
import Child from './Child.savix'

const props = defineProps<{ title: string }>()
const emit = defineEmits()
const count = signal(0)
const double = computed(() => count() * 2)
</script>

<template>
  <h1>{{ title }}</h1>
  <button @click="count++">{{ count }} / {{ double }}</button>
  <Child :value="count" @change="emit('change', $event)" />
</template>

<style>
h1 { color: rebeccapurple; }
</style>
```

### Signals read like plain values

Inside the template, names declared with `signal()` or `computed()` are called for you:

| You write | Compiled |
|---|---|
| `{{ count }}` | `count()` |
| `count.set(1)` | unchanged |
| `count = 5` | `count.set(5)` |
| `count++`, `count += 2` | `count.update(...)` |
| `{{ title }}` (a prop) | `__props.title` |
| other bindings | `unwrap(x)` at runtime |

### Directives

Both `s-` and `v-` prefixes work.

| Directive | Notes |
|---|---|
| `s-if` / `s-else-if` / `s-else` | Branch re-renders only when it changes |
| `s-for="(item, i) in items"` + `:key` | Keyed; nodes and state are reused by key |
| `s-model` (`.trim`, `.number`, `.lazy`) | `input`, `textarea`, `select`, checkbox, radio, components (`modelValue`) |
| `s-show`, `s-text`, `s-html` | |
| `:attr`, `:class`, `:style` | Vue-style class/style objects and arrays; static + dynamic `class` merge |
| `@event.prevent.stop.self.once.enter...` | Inline statements, function references or arrow functions |
| `ref="el"` | A signal receives the element; a function is called with it |
| `<slot>`, `<slot name="x">`, `<template #x>` | Default and named slots with fallback content |
| `<slot name="item" :item="x">` + `<template #item="{ item }">` | Scoped slots; slot props stay reactive |
| `v-bind="object"` / `s-bind` | Spread attributes/listeners on elements, props on components |

### Macros

- `defineProps<{ ... }>()`, `defineProps(['a'])`, `defineProps({ a: String })` → the props object. Prop names declared inline can be used bare in the template.
- `defineEmits()` → `emit('change', value)` calls the parent's `@change` handler.

### Scoped styles

`<style scoped>` adds a `data-s-<hash>` attribute to the component's elements and narrows every selector to it. Use `:deep(.child)` to reach into child components. Scoped styles with a preprocessor (`lang="scss"`) are not supported yet — they stay global, with a warning.

### Not supported yet

`ref` on components, scoped styles with preprocessors, slot props on the component's own root element. Contributions welcome — see [CONTRIBUTING.md](../../CONTRIBUTING.md).

## How it works

1. `@vue/compiler-dom` parses the SFC and template (MIT).
2. `@babel/parser` analyzes `<script setup>` and every template expression.
3. Each block becomes one static HTML string (`template()`, cloned per instance) plus targeted `setText` / `bind` / `on` / `insert` calls.
