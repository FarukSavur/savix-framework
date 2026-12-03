# @savix/runtime

The DOM runtime for [Savix](../../README.md). The Savix compiler turns `.savix` files into calls to these functions, but they work in hand-written code too.

Components run **once**. Signals update only the DOM nodes that read them. There is no virtual DOM.

```ts
import { signal, template, setText, on, createComponent, render, list, show, insert } from '@savix/runtime'

const Counter = (props: { start: number }) => {
  const count = signal(props.start)
  const button = template<HTMLButtonElement>('<button> </button>')()
  setText(button.firstChild as Text, count)
  on(button, 'click', () => count.update((n) => n + 1))
  return button
}

render(() => createComponent(Counter, { start: 0 }), document.getElementById('app')!)
```

## API

### DOM

| Function | Description |
|---|---|
| `template(html)` | Parse once, return a fast cloning factory |
| `insert(parent, value, marker?)` | Insert nodes/text/arrays; functions are reactive |
| `setText(textNode, getter)` | Reactive text |
| `bind(el, name, getter)` | Reactive attribute, property, `class` or `style` (Vue-style values) |
| `setAttribute` / `setProperty` / `setClass` / `setStyle` | Static setters |
| `on(el, event, handler, modifiers?)` | Listener removed on unmount; modifiers: `prevent`, `stop`, `self`, `once`, `capture`, `passive` |

### Components

| Function | Description |
|---|---|
| `createComponent(Comp, props)` | Run a component under its own owner, untracked |
| `mergeProps(...)` / `splitProps(props, keys)` | Combine or split props without losing reactivity |
| `onMount(fn)` | After the DOM is inserted; may return a cleanup |
| `onUnmount(fn)` / `onCleanup(fn)` | When the component is removed |
| `createContext(default)` / `provide(ctx, value)` / `inject(ctx)` | Vue-style dependency injection |

### Control flow

| Function | Compiler target for | Description |
|---|---|---|
| `show(when, then, otherwise?)` | `s-if` / `s-else` | Re-renders only when the condition flips |
| `choose([[when, render], ...], otherwise?)` | `s-if` / `s-else-if` / `s-else` | First truthy branch |
| `list(each, render, key?)` | `s-for` | Keyed list; reuses nodes and state by key |

### Mounting

`render(app, container)` mounts `app` and returns `unmount()`.

## Reactive props

Pass reactive props as getters so children stay in sync:

```ts
createComponent(Hello, { get name() { return name() } })
```

The compiler generates these getters for `:name="name"`.

`@savix/runtime` re-exports everything from `@savix/core`.
