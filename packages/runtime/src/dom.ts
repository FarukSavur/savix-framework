/**
 * Low-level DOM helpers. These are what the compiler emits calls to, but they
 * are plain functions and work fine in hand-written code too.
 */
import { effect, onCleanup } from '@savix/core'

/**
 * Anything that can be rendered: nodes, text, nothing, lists of those, or a
 * function returning any of them (a signal, a computed, a getter). Functions
 * are re-evaluated reactively.
 */
export type Renderable =
  | Node
  | string
  | number
  | bigint
  | boolean
  | null
  | undefined
  | Renderable[]
  | (() => Renderable)

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

/**
 * Parse `html` once and return a factory that clones it. Cloning a parsed
 * template is much faster than building nodes one by one.
 *
 * If the HTML has a single root, the factory returns that element; otherwise
 * it returns a DocumentFragment. Pass `svg: true` for SVG children that are
 * not inside an `<svg>` element in the same template.
 */
export function template<T extends Node = Element>(html: string, svg = false): () => T {
  let content: DocumentFragment | undefined
  return () => {
    if (!content) {
      const tpl = document.createElement('template')
      tpl.innerHTML = svg ? `<svg>${html}</svg>` : html
      content = tpl.content
      if (svg) {
        const wrapper = content.firstChild!
        content = document.createDocumentFragment()
        while (wrapper.firstChild) content.appendChild(wrapper.firstChild)
      }
    }
    const node = content.childNodes.length === 1 ? content.firstChild! : content
    return node.cloneNode(true) as T
  }
}

// ---------------------------------------------------------------------------
// Inserting dynamic content
// ---------------------------------------------------------------------------

/**
 * Insert `value` into `parent` before `marker` (or at the end). If `value` is
 * a function, it is tracked: when the signals it reads change, the inserted
 * nodes are replaced. Static text is updated in place instead of replaced.
 */
export function insert(parent: Node, value: Renderable, marker: Node | null = null): void {
  let current: Node[] = []
  if (isDynamic(value)) {
    effect(() => {
      current = reconcile(parent, resolve(value), current, marker)
    })
  } else {
    current = reconcile(parent, value, [], marker)
  }
  // Leaving the owner removes what we inserted.
  onCleanup(() => {
    for (const node of current) node.parentNode?.removeChild(node)
    current = []
  })
}

/** A function, or an array containing one (at any depth), must be tracked. */
function isDynamic(value: Renderable): boolean {
  return typeof value === 'function' || (Array.isArray(value) && value.some(isDynamic))
}

/** Call functions until a non-function value is reached (tracked). */
function resolve(value: Renderable): Renderable {
  while (typeof value === 'function') value = value()
  return value
}

/** Flatten a value into DOM nodes, reusing a single text node when possible. */
function normalize(value: Renderable, out: Node[], reuseText: Text | null): Node[] {
  if (value == null || typeof value === 'boolean') return out
  if (Array.isArray(value)) {
    for (const item of value) normalize(resolve(item), out, null)
    return out
  }
  if (value instanceof Node) {
    if (value.nodeType === 11 /* DocumentFragment */) {
      out.push(...Array.from(value.childNodes))
    } else {
      out.push(value)
    }
    return out
  }
  const text = String(value)
  if (reuseText) {
    if (reuseText.data !== text) reuseText.data = text
    out.push(reuseText)
  } else {
    out.push(document.createTextNode(text))
  }
  return out
}

function reconcile(initialParent: Node, value: Renderable, current: Node[], marker: Node | null): Node[] {
  // Nodes inserted into a fragment move when the fragment is inserted, so
  // find where the content lives now.
  const parent = marker?.parentNode ?? current[0]?.parentNode ?? initialParent
  const reuse = current.length === 1 && current[0].nodeType === 3 ? (current[0] as Text) : null
  let next = normalize(value, [], reuse)

  // Keep a placeholder so an empty value still holds its position.
  if (next.length === 0) next = [current.length === 1 && isPlaceholder(current[0]) ? current[0] : placeholder()]

  const keep = new Set(next)
  for (const node of current) {
    if (!keep.has(node) && node.parentNode === parent) parent.removeChild(node)
  }

  // Insert from the end so each node goes right before its successor.
  let anchor: Node | null = marker
  for (let i = next.length - 1; i >= 0; i--) {
    const node = next[i]
    if (node.parentNode !== parent || node.nextSibling !== anchor) parent.insertBefore(node, anchor)
    anchor = node
  }
  return next
}

const PLACEHOLDER = Symbol('savix.placeholder')

function placeholder(): Text {
  const node = document.createTextNode('')
  ;(node as any)[PLACEHOLDER] = true
  return node
}

function isPlaceholder(node: Node): boolean {
  return (node as any)[PLACEHOLDER] === true
}

/**
 * Format a value for `{{ }}` interpolation, like Vue: `null`/`undefined`
 * become empty, objects and arrays become JSON, everything else `String()`.
 */
export function toDisplayString(value: unknown): string {
  if (value == null) return ''
  if (typeof value === 'object') return JSON.stringify(value, null, 2)
  return String(value)
}

/** Bind a text node's content to a value. Cheaper than `insert` for text. */
export function setText(node: Text, value: () => unknown): void {
  effect(() => {
    const text = toDisplayString(value())
    if (node.data !== text) node.data = text
  })
}

// ---------------------------------------------------------------------------
// Attributes, properties, class and style
// ---------------------------------------------------------------------------

/** Set or remove an attribute. `null`, `undefined` and `false` remove it. */
export function setAttribute(el: Element, name: string, value: unknown): void {
  if (value == null || value === false) el.removeAttribute(name)
  else el.setAttribute(name, value === true ? '' : String(value))
}

/** Set a DOM property, such as `value` or `checked`. */
export function setProperty(el: Element, name: string, value: unknown): void {
  ;(el as any)[name] = value
}

/** Vue-style class value: a string, an object of `{ name: boolean }`, or an array of those. */
export type ClassValue = string | null | undefined | false | Record<string, unknown> | ClassValue[]

/** Turn a Vue-style class value into a class string. */
export function normalizeClass(value: ClassValue): string {
  if (!value) return ''
  if (typeof value === 'string') return value.trim()
  if (Array.isArray(value)) return value.map(normalizeClass).filter(Boolean).join(' ')
  return Object.keys(value)
    .filter((key) => value[key])
    .join(' ')
}

/** Set `class` from a Vue-style class value. */
export function setClass(el: Element, value: ClassValue): void {
  const cls = normalizeClass(value)
  if (cls) el.setAttribute('class', cls)
  else el.removeAttribute('class')
}

/** Vue-style style value: a CSS string or an object of properties. */
export type StyleValue = string | null | undefined | Record<string, string | number | null | undefined>

/** Set inline styles from a CSS string or an object. Object keys may be camelCase or kebab-case. */
export function setStyle(el: HTMLElement, value: StyleValue, prev?: StyleValue): void {
  const style = el.style
  if (value == null || typeof value === 'string') {
    style.cssText = value ?? ''
    return
  }
  if (prev && typeof prev === 'object') {
    for (const key in prev) if (!(key in value)) setStyleProperty(style, key, null)
  } else if (typeof prev === 'string') {
    style.cssText = ''
  }
  for (const key in value) setStyleProperty(style, key, value[key])
}

function setStyleProperty(style: CSSStyleDeclaration, key: string, value: string | number | null | undefined): void {
  const name = key.startsWith('--') ? key : key.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())
  if (value == null || value === '') style.removeProperty(name)
  else style.setProperty(name, String(value))
}

/**
 * Bind a reactive attribute, property, class or style. The compiler emits
 * this for `:name="expr"` bindings.
 */
export function bind(el: Element, name: string, value: () => unknown): void {
  if (name === 'class') {
    effect(() => setClass(el, value() as ClassValue))
  } else if (name === 'style') {
    let prev: StyleValue
    effect(() => {
      const next = value() as StyleValue
      setStyle(el as HTMLElement, next, prev)
      prev = next && typeof next === 'object' ? { ...next } : next
    })
  } else if (name.startsWith('.')) {
    const prop = name.slice(1)
    effect(() => setProperty(el, prop, value()))
  } else if (name in el && !name.includes('-') && isPropertyName(name)) {
    effect(() => setProperty(el, name, value()))
  } else {
    effect(() => setAttribute(el, name, value()))
  }
}

/** Properties that must be set as properties, not attributes, to reflect live state. */
function isPropertyName(name: string): boolean {
  return name === 'value' || name === 'checked' || name === 'selected' || name === 'muted' || name === 'indeterminate'
}

/**
 * Apply an object of attributes to an element, reactively: `onX` functions
 * become listeners, `class` / `style` accept Vue-style values, known DOM
 * properties are set as properties, everything else as attributes. Keys that
 * disappear are removed. The compiler emits this for `v-bind="object"`.
 */
export function spread(el: Element, value: () => Record<string, unknown> | null | undefined): void {
  let prev: Record<string, unknown> = {}
  const listeners = new Map<string, EventListener>()
  effect(() => {
    const next = value() ?? {}
    for (const key in prev) if (!(key in next)) applyProp(el, key, undefined, prev[key], listeners)
    for (const key in next) if (next[key] !== prev[key]) applyProp(el, key, next[key], prev[key], listeners)
    prev = { ...next }
  })
  onCleanup(() => {
    for (const [name, fn] of listeners) el.removeEventListener(name, fn)
    listeners.clear()
  })
}

function applyProp(el: Element, key: string, value: unknown, prev: unknown, listeners: Map<string, EventListener>): void {
  if (/^on[A-Z]/.test(key)) {
    const name = key.slice(2).toLowerCase()
    const old = listeners.get(name)
    if (old) el.removeEventListener(name, old)
    listeners.delete(name)
    if (typeof value === 'function') {
      el.addEventListener(name, value as EventListener)
      listeners.set(name, value as EventListener)
    }
  } else if (key === 'class') {
    setClass(el, value as ClassValue)
  } else if (key === 'style') {
    setStyle(el as HTMLElement, value as StyleValue, prev as StyleValue)
  } else if (isPropertyName(key) || key === 'innerHTML' || key === 'textContent') {
    setProperty(el, key, value)
  } else {
    setAttribute(el, key, value)
  }
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

/** Event modifiers, same names as Vue's. Key modifiers filter keyboard events. */
export type Modifier =
  | 'prevent'
  | 'stop'
  | 'self'
  | 'once'
  | 'capture'
  | 'passive'
  | 'enter'
  | 'esc'
  | 'space'
  | 'tab'
  | 'delete'
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | (string & {})

const KEYS: Record<string, string[]> = {
  enter: ['Enter'],
  esc: ['Escape', 'Esc'],
  space: [' ', 'Spacebar'],
  tab: ['Tab'],
  delete: ['Delete', 'Backspace'],
  up: ['ArrowUp'],
  down: ['ArrowDown'],
  left: ['ArrowLeft'],
  right: ['ArrowRight'],
}

/**
 * Add an event listener that is removed when the current owner is disposed.
 * The compiler emits this for `@event="handler"`.
 */
export function on<E extends Event = Event>(
  el: EventTarget,
  name: string,
  handler: (event: E) => void,
  modifiers: Modifier[] = [],
): void {
  const options: AddEventListenerOptions = {
    capture: modifiers.includes('capture'),
    once: modifiers.includes('once'),
    passive: modifiers.includes('passive'),
  }
  const listener = withModifiers(handler, modifiers) as EventListener
  el.addEventListener(name, listener, options)
  onCleanup(() => el.removeEventListener(name, listener, options))
}

/** Wrap a handler with `prevent`, `stop`, `self` and key-filter behavior. */
export function withModifiers<E extends Event>(handler: (event: E) => void, modifiers: Modifier[]): (event: E) => void {
  const prevent = modifiers.includes('prevent')
  const stop = modifiers.includes('stop')
  const self = modifiers.includes('self')
  const keys = modifiers.flatMap((m) => KEYS[m] ?? [])
  if (!prevent && !stop && !self && keys.length === 0) return handler
  return (event) => {
    if (self && event.target !== event.currentTarget) return
    if (keys.length && !keys.includes((event as unknown as KeyboardEvent).key)) return
    if (prevent) event.preventDefault()
    if (stop) event.stopPropagation()
    handler(event)
  }
}

// ---------------------------------------------------------------------------
// Refs
// ---------------------------------------------------------------------------

/**
 * Hand an element to `target`: a writable signal receives it via `set`, a
 * function is called with it. The compiler emits this for `ref="name"`.
 */
export function ref<T extends Element>(el: T, target: ((el: T) => void) | { set(el: T): void } | null | undefined): void {
  if (!target) return
  if (typeof (target as any).set === 'function') (target as { set(el: T): void }).set(el)
  else if (typeof target === 'function') target(el)
}
