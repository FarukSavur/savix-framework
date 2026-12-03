// @vitest-environment jsdom
/**
 * End-to-end compiler tests: compile .savix sources, load the output as real
 * modules, render them into a DOM and interact with them.
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest'
import { mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { compile } from './index'
import { render, createComponent, signal } from '@savix/runtime'

const outRoot = join(__dirname, '..', '.test-out')
let run = 0

/** Compile files into a fresh directory and import the entry component. */
async function load(files: Record<string, string>, entry = Object.keys(files)[0]) {
  const dir = join(outRoot, String(++run))
  mkdirSync(dir, { recursive: true })
  for (const [name, source] of Object.entries(files)) {
    const { code } = compile(source, { filename: name })
    // `./Child.savix` resolves to `Child.savix.ts`.
    writeFileSync(join(dir, `${name}.ts`), code)
  }
  const mod = await import(/* @vite-ignore */ join(dir, `${entry}.ts`))
  return mod.default
}

let root: HTMLElement
beforeEach(() => {
  document.body.innerHTML = '<div id="root"></div>'
  root = document.getElementById('root')!
})
afterAll(() => { if (!process.env.KEEP_OUT) rmSync(outRoot, { recursive: true, force: true }) })

const mount = (Comp: any, props: object = {}) => render(() => createComponent(Comp, props), root)
const click = (el: Element | null) => (el as HTMLElement).click()

describe('compile', () => {
  it('renders text and auto-unwraps signals', async () => {
    const App = await load({
      'App.savix': `
<script setup>
import { signal, computed } from '@savix/runtime'
const count = signal(2)
const double = computed(() => count() * 2)
</script>
<template>
  <p>Count: {{ count }} / {{ double }}</p>
  <button @click="count++">+</button>
</template>`,
    })
    mount(App)
    expect(root.querySelector('p')!.textContent).toBe('Count: 2 / 4')
    click(root.querySelector('button'))
    expect(root.querySelector('p')!.textContent).toBe('Count: 3 / 6')
  })

  it('supports TypeScript, assignments and inline handlers', async () => {
    const App = await load({
      'App.savix': `
<script setup lang="ts">
import { signal } from '@savix/runtime'
const name = signal<string>('a')
function shout(value: string): string { return value.toUpperCase() }
</script>
<template>
  <span>{{ shout(name as string) }}</span>
  <button @click="name = name + 'b'">add</button>
  <i @click="name = 'x'; name += 'y'">reset</i>
</template>`,
    })
    mount(App)
    click(root.querySelector('button'))
    expect(root.querySelector('span')!.textContent).toBe('AB')
    click(root.querySelector('i'))
    expect(root.querySelector('span')!.textContent).toBe('XY')
  })

  it('binds attributes, merges class, and handles modifiers', async () => {
    const App = await load({
      'App.savix': `
<script setup>
import { signal } from '@savix/runtime'
const active = signal(false)
const color = signal('red')
const submitted = signal(0)
</script>
<template>
  <form class="base" :class="{ active }" :style="{ color }" @submit.prevent="submitted++">
    <button :disabled="active">go</button>
  </form>
  <b @click="active = !active">toggle</b>
  <output>{{ submitted }}</output>
</template>`,
    })
    mount(App)
    const form = root.querySelector('form')!
    expect(form.className).toBe('base')
    expect(form.style.color).toBe('red')
    click(root.querySelector('b'))
    expect(form.className).toBe('base active')
    expect(root.querySelector('button')!.disabled).toBe(true)
    const event = new Event('submit', { cancelable: true })
    form.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
    expect(root.querySelector('output')!.textContent).toBe('1')
  })

  it('renders s-if / s-else-if / s-else chains (and v- aliases)', async () => {
    const App = await load({
      'App.savix': `
<script setup>
import { signal } from '@savix/runtime'
const n = signal(0)
</script>
<template>
  <p s-if="n > 10">big</p>
  <p v-else-if="n > 0">small</p>
  <p s-else>zero</p>
  <button @click="n += 5">add</button>
</template>`,
    })
    mount(App)
    const text = () => root.querySelector('p')!.textContent
    expect(text()).toBe('zero')
    click(root.querySelector('button'))
    expect(text()).toBe('small')
    click(root.querySelector('button'))
    click(root.querySelector('button'))
    expect(text()).toBe('big')
    expect(root.querySelectorAll('p').length).toBe(1)
  })

  it('renders keyed s-for lists with index and nested template', async () => {
    const App = await load({
      'App.savix': `
<script setup>
import { signal } from '@savix/runtime'
const todos = signal([{ id: 1, text: 'a' }, { id: 2, text: 'b' }])
function reverse() { todos.set([...todos()].reverse()) }
</script>
<template>
  <ul>
    <li s-for="(todo, i) in todos" :key="todo.id">{{ i }}:{{ todo.text }}</li>
  </ul>
  <template s-for="todo in todos"><em>{{ todo.text }}</em></template>
  <button @click="reverse">reverse</button>
</template>`,
    })
    mount(App)
    const items = () => Array.from(root.querySelectorAll('li')).map((li) => li.textContent)
    expect(items()).toEqual(['0:a', '1:b'])
    const first = root.querySelector('li')
    click(root.querySelector('button'))
    expect(items()).toEqual(['0:b', '1:a'])
    expect(root.querySelectorAll('li')[1]).toBe(first)
    expect(root.querySelectorAll('em').length).toBe(2)
  })

  it('supports s-model on inputs, checkboxes and selects', async () => {
    const App = await load({
      'App.savix': `
<script setup>
import { signal } from '@savix/runtime'
const text = signal('hi')
const done = signal(false)
const pick = signal('b')
const age = signal(1)
</script>
<template>
  <input class="t" s-model.trim="text">
  <input type="checkbox" s-model="done">
  <select s-model="pick"><option value="a">A</option><option value="b">B</option></select>
  <input class="n" s-model.number="age">
  <p>{{ text }}|{{ done }}|{{ pick }}|{{ age + 1 }}</p>
</template>`,
    })
    mount(App)
    const p = () => root.querySelector('p')!.textContent
    const input = root.querySelector<HTMLInputElement>('input.t')!
    const box = root.querySelector<HTMLInputElement>('input[type=checkbox]')!
    const select = root.querySelector('select')!
    const num = root.querySelector<HTMLInputElement>('input.n')!
    expect(input.value).toBe('hi')
    expect(select.value).toBe('b')
    input.value = '  yo  '
    input.dispatchEvent(new Event('input'))
    box.checked = true
    box.dispatchEvent(new Event('change'))
    select.value = 'a'
    select.dispatchEvent(new Event('change'))
    num.value = '41'
    num.dispatchEvent(new Event('input'))
    expect(p()).toBe('yo|true|a|42')
  })

  it('supports s-show, s-text, s-html and ref', async () => {
    const App = await load({
      'App.savix': `
<script setup>
import { signal } from '@savix/runtime'
const visible = signal(true)
const el = signal(null)
</script>
<template>
  <p ref="el" s-show="visible" s-text="'text'"></p>
  <div s-html="'<b>bold</b>'"></div>
  <button @click="visible = false">hide</button>
  <output>{{ el && el.tagName }}</output>
</template>`,
    })
    mount(App)
    const p = root.querySelector('p')!
    expect(p.textContent).toBe('text')
    expect(root.querySelector('div')!.innerHTML).toBe('<b>bold</b>')
    expect(root.querySelector('output')!.textContent).toBe('P')
    click(root.querySelector('button'))
    expect(p.style.display).toBe('none')
  })

  it('passes props, events, s-model and slots to child components', async () => {
    const App = await load({
      'App.savix': `
<script setup>
import { signal } from '@savix/runtime'
import Card from './Card.savix'
import Field from './Field.savix'
const title = signal('Hello')
const clicks = signal(0)
const value = signal('x')
</script>
<template>
  <Card :title="title" @select="clicks++">
    <template #footer>footer {{ clicks }}</template>
    <b>body</b>
  </Card>
  <Field s-model="value" />
  <p>{{ value }}</p>
  <button @click="title = 'Bye'">rename</button>
</template>`,
      'Card.savix': `
<script setup lang="ts">
const props = defineProps<{ title: string }>()
const emit = defineEmits()
</script>
<template>
  <article>
    <h2 @click="emit('select')">{{ title }}</h2>
    <slot />
    <footer><slot name="footer">no footer</slot></footer>
    <aside><slot name="missing">fallback</slot></aside>
  </article>
</template>`,
      'Field.savix': `
<script setup>
const props = defineProps(['modelValue'])
const emit = defineEmits()
</script>
<template>
  <input :value="props.modelValue" @input="emit('update:modelValue', $event.target.value)">
</template>`,
    })
    mount(App)
    const h2 = root.querySelector('h2')!
    expect(h2.textContent).toBe('Hello')
    expect(root.querySelector('article b')!.textContent).toBe('body')
    expect(root.querySelector('aside')!.textContent).toBe('fallback')
    click(h2)
    expect(root.querySelector('footer')!.textContent).toBe('footer 1')
    click(root.querySelector('button'))
    expect(h2.textContent).toBe('Bye')

    const input = root.querySelector('input')!
    expect(input.value).toBe('x')
    input.value = 'typed'
    input.dispatchEvent(new Event('input'))
    expect(root.querySelector('p')!.textContent).toBe('typed')
  })

  it('supports scoped slots with reactive slot props', async () => {
    const App = await load({
      'App.savix': `
<script setup>
import { signal } from '@savix/runtime'
import List from './List.savix'
const items = signal(['a', 'b'])
</script>
<template>
  <List :items="items">
    <template #item="{ item, index: i }"><b>{{ i }}={{ item }}</b></template>
  </List>
  <List :items="items" #default="props"><i>{{ props.count }}</i></List>
  <button @click="items = [...items, 'c']">add</button>
</template>`,
      'List.savix': `
<script setup>
const props = defineProps(['items'])
</script>
<template>
  <ul><li s-for="(item, index) in items"><slot name="item" :item="item" :index="index">-</slot></li></ul>
  <slot :count="items.length" label="n"></slot>
</template>`,
    })
    mount(App)
    const bold = () => Array.from(root.querySelectorAll('b')).map((b) => b.textContent)
    expect(bold()).toEqual(['0=a', '1=b'])
    expect(root.querySelector('i')!.textContent).toBe('2')
    click(root.querySelector('button'))
    expect(bold()).toEqual(['0=a', '1=b', '2=c'])
    expect(root.querySelector('i')!.textContent).toBe('3')
  })

  it('supports v-bind with an object on elements and components', async () => {
    const App = await load({
      'App.savix': `
<script setup>
import { signal } from '@savix/runtime'
import Show from './Show.savix'
const attrs = signal({ id: 'x', 'data-n': 1 })
const props = { label: 'from object', extra: 'e' }
</script>
<template>
  <p v-bind="attrs">p</p>
  <Show s-bind="props" label="explicit" />
  <button @click="attrs = { id: 'y' }">change</button>
</template>`,
      'Show.savix': `
<script setup>
defineProps(['label', 'extra'])
</script>
<template><span>{{ label }}/{{ extra }}</span></template>`,
    })
    mount(App)
    const p = root.querySelector('p')!
    expect(p.id).toBe('x')
    expect(p.getAttribute('data-n')).toBe('1')
    expect(root.querySelector('span')!.textContent).toBe('explicit/e')
    click(root.querySelector('button'))
    expect(p.id).toBe('y')
    expect(p.hasAttribute('data-n')).toBe(false)
  })

  it('accepts props from outside and unwraps imported signals', async () => {
    const store = signal(1)
    ;(globalThis as any).__store = store
    const App = await load({
      'App.savix': `
<script setup>
const props = defineProps({ label: String })
const shared = globalThis.__store
</script>
<template><p>{{ label }}={{ shared }}</p></template>`,
    })
    mount(App, { label: 'n' })
    expect(root.querySelector('p')!.textContent).toBe('n=1')
    store.set(2)
    expect(root.querySelector('p')!.textContent).toBe('n=2')
  })

  it('returns styles and language', () => {
    const out = compile('<template><p>x</p></template><style scoped lang="scss">p{}</style><style>a{}</style>')
    expect(out.lang).toBe('js')
    expect(out.styles).toEqual([
      { content: 'p{}', lang: 'scss', scoped: true },
      { content: 'a{}', lang: undefined, scoped: false },
    ])
    expect(out.warnings[0]).toMatch(/not supported yet/)
  })

  it('scopes <style scoped> to the component', async () => {
    const source = `<template><div class="card"><p>x</p></div></template><style scoped>.card p { color: red }</style>`
    const out = compile(source, { filename: 'Card.savix' })
    const attr = `data-s-${out.scopeId}`
    expect(out.styles[0].content).toBe(`.card p[${attr}] { color: red }`)
    const Card = await load({ 'Card.savix': source })
    mount(Card)
    expect(root.querySelector('p')!.hasAttribute(attr)).toBe(true)
    expect(root.querySelector('.card')!.hasAttribute(attr)).toBe(true)
  })

  it('reports helpful errors', () => {
    expect(() => compile('<template><Missing /></template>', { filename: 'X.savix' })).toThrow(
      /X\.savix: unknown component <Missing>/,
    )
    expect(() => compile('<template><p s-else>x</p></template>')).toThrow(/s-else without a preceding s-if/)
    expect(() => compile('<template><p s-for="bad">x</p></template>')).toThrow(/invalid s-for/)
  })
})
