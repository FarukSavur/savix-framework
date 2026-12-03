// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  signal,
  computed,
  effect,
  template,
  insert,
  setText,
  bind,
  on,
  normalizeClass,
  createComponent,
  mergeProps,
  splitProps,
  onMount,
  onUnmount,
  createContext,
  provide,
  inject,
  show,
  choose,
  list,
  render,
  ref,
  spread,
  hot,
  type Component,
} from './index'

let root: HTMLElement
beforeEach(() => {
  document.body.innerHTML = '<div id="root"></div>'
  root = document.getElementById('root')!
})

const flush = () => new Promise<void>((r) => queueMicrotask(r))

describe('template', () => {
  it('clones a single root element', () => {
    const tpl = template('<p class="a">hi</p>')
    const a = tpl()
    const b = tpl()
    expect(a).not.toBe(b)
    expect(a.outerHTML).toBe('<p class="a">hi</p>')
  })

  it('returns a fragment for multiple roots', () => {
    const tpl = template<DocumentFragment>('<i></i><b></b>')
    expect(tpl().childNodes.length).toBe(2)
  })
})

describe('insert', () => {
  it('inserts static values', () => {
    insert(root, ['a', 1, null, false, document.createElement('br')])
    expect(root.innerHTML).toBe('a1<br>')
  })

  it('updates text in place', () => {
    const s = signal('a')
    render(() => s, root)
    const node = root.firstChild
    s.set('b')
    expect(root.textContent).toBe('b')
    expect(root.firstChild).toBe(node)
  })

  it('keeps position when the value becomes empty', () => {
    const s = signal<string | null>('x')
    const before = document.createElement('i')
    const after = document.createElement('b')
    root.append(before, after)
    render(() => {
      insert(root, s, after)
      return null
    }, document.createElement('div'))
    expect(root.innerHTML).toBe('<i></i>x<b></b>')
    s.set(null)
    expect(root.innerHTML).toBe('<i></i><b></b>')
    s.set('y')
    expect(root.innerHTML).toBe('<i></i>y<b></b>')
  })

  it('removes inserted nodes on unmount', () => {
    const unmount = render(() => template('<p>hi</p>')(), root)
    expect(root.innerHTML).toBe('<p>hi</p>')
    unmount()
    expect(root.innerHTML).toBe('')
  })
})

describe('setText and bind', () => {
  it('binds text', () => {
    const s = signal(1)
    const node = document.createTextNode('')
    render(() => {
      setText(node, s)
      return node
    }, root)
    s.set(2)
    expect(root.textContent).toBe('2')
  })

  it('binds attributes, properties, class and style', () => {
    const disabled = signal(true)
    const value = signal('a')
    const active = signal(true)
    const color = signal('red')
    const input = document.createElement('input')
    render(() => {
      bind(input, 'disabled', disabled)
      bind(input, 'value', value)
      bind(input, 'class', () => ['base', { active: active() }])
      bind(input, 'style', () => ({ color: color(), fontSize: '12px' }))
      return input
    }, root)
    expect(input.hasAttribute('disabled')).toBe(true)
    expect(input.value).toBe('a')
    expect(input.className).toBe('base active')
    expect(input.style.color).toBe('red')
    expect(input.style.fontSize).toBe('12px')

    disabled.set(false)
    value.set('b')
    active.set(false)
    color.set('blue')
    expect(input.hasAttribute('disabled')).toBe(false)
    expect(input.value).toBe('b')
    expect(input.className).toBe('base')
    expect(input.style.color).toBe('blue')
  })

  it('normalizes Vue-style classes', () => {
    expect(normalizeClass(['a', { b: true, c: false }, ['d', null]])).toBe('a b d')
  })
})

describe('events', () => {
  it('handles events with modifiers and removes listeners on unmount', () => {
    const handler = vi.fn()
    const button = document.createElement('button')
    const unmount = render(() => {
      on(button, 'click', handler, ['prevent'])
      return button
    }, root)
    const event = new MouseEvent('click', { cancelable: true })
    button.dispatchEvent(event)
    expect(handler).toHaveBeenCalledTimes(1)
    expect(event.defaultPrevented).toBe(true)
    unmount()
    button.dispatchEvent(new MouseEvent('click'))
    expect(handler).toHaveBeenCalledTimes(1)
  })
})

describe('components', () => {
  it('runs once and updates through signals', () => {
    const runs = vi.fn()
    const Counter: Component<{ start: number }> = (props) => {
      runs()
      const count = signal(props.start)
      const button = template<HTMLButtonElement>('<button> </button>')()
      setText(button.firstChild as Text, count)
      on(button, 'click', () => count.update((n) => n + 1))
      return button
    }
    render(() => createComponent(Counter, { start: 5 }), root)
    const button = root.querySelector('button')!
    button.click()
    button.click()
    expect(button.textContent).toBe('7')
    expect(runs).toHaveBeenCalledTimes(1)
  })

  it('keeps reactive props live through getters', () => {
    const name = signal('Ada')
    const Hello: Component<{ name: string }> = (props) => () => `Hello ${props.name}`
    render(
      () =>
        createComponent(Hello, {
          get name() {
            return name()
          },
        }),
      root,
    )
    name.set('Linus')
    expect(root.textContent).toBe('Hello Linus')
  })

  it('reading props in the body does not re-render the parent', () => {
    const name = signal('a')
    const parentRuns = vi.fn()
    const Child: Component<{ name: string }> = (props) => props.name
    render(() => {
      parentRuns()
      return createComponent(Child, {
        get name() {
          return name()
        },
      })
    }, root)
    name.set('b')
    expect(parentRuns).toHaveBeenCalledTimes(1)
  })

  it('mergeProps and splitProps keep getters live', () => {
    const s = signal(1)
    const merged = mergeProps({ a: 0, b: 'x' }, {
      get a() {
        return s()
      },
    })
    expect(merged.a).toBe(1)
    s.set(2)
    expect(merged.a).toBe(2)
    expect(merged.b).toBe('x')
    const [picked, rest] = splitProps(merged, ['a'])
    s.set(3)
    expect(picked.a).toBe(3)
    expect(rest).toEqual({ b: 'x' })
  })
})

describe('lifecycle', () => {
  it('onMount runs after insertion; cleanups run on unmount', async () => {
    const events: string[] = []
    const App: Component = () => {
      const el = template('<p></p>')()
      onMount(() => {
        events.push(`mount:${el.isConnected}`)
        return () => events.push('mount-cleanup')
      })
      onUnmount(() => events.push('unmount'))
      return el
    }
    const unmount = render(() => createComponent(App, {}), root)
    await flush()
    unmount()
    expect(events).toEqual(['mount:true', 'mount-cleanup', 'unmount'])
  })

  it('skips onMount if unmounted first', async () => {
    const fn = vi.fn()
    const unmount = render(() => createComponent(() => (onMount(fn), null), {}), root)
    unmount()
    await flush()
    expect(fn).not.toHaveBeenCalled()
  })
})

describe('context', () => {
  it('provides to descendants and falls back to default', () => {
    const Theme = createContext('light')
    const Leaf: Component = () => inject(Theme)
    const Parent: Component = () => {
      provide(Theme, 'dark')
      return createComponent(Leaf, {})
    }
    render(() => [createComponent(Parent, {}), ' ', createComponent(Leaf, {})], root)
    expect(root.textContent).toBe('dark light')
  })

  it('reaches list items', () => {
    const Ctx = createContext(0)
    const App: Component = () => {
      provide(Ctx, 42)
      return list(
        () => [1],
        () => String(inject(Ctx)),
      )
    }
    render(() => createComponent(App, {}), root)
    expect(root.textContent).toBe('42')
  })
})

describe('show and choose', () => {
  it('switches branches only when the condition flips', () => {
    const count = signal(1)
    const creates = vi.fn()
    render(
      () =>
        show(
          () => count() > 0,
          () => {
            creates()
            return template('<b>yes</b>')()
          },
          () => 'no',
        ),
      root,
    )
    expect(root.innerHTML).toBe('<b>yes</b>')
    count.set(2)
    expect(creates).toHaveBeenCalledTimes(1)
    count.set(0)
    expect(root.innerHTML).toBe('no')
    count.set(3)
    expect(creates).toHaveBeenCalledTimes(2)
  })

  it('disposes the old branch', () => {
    const on = signal(true)
    const tick = signal(0)
    const inner = vi.fn()
    render(
      () =>
        show(on, () => {
          effect(() => {
            tick()
            inner()
          })
          return null
        }),
      root,
    )
    on.set(false)
    tick.set(1)
    expect(inner).toHaveBeenCalledTimes(1)
  })

  it('choose picks the first truthy branch', () => {
    const n = signal(5)
    render(
      () =>
        choose(
          [
            [() => n() > 10, () => 'big'],
            [() => n() > 0, () => 'small'],
          ],
          () => 'zero',
        ),
      root,
    )
    expect(root.textContent).toBe('small')
    n.set(20)
    expect(root.textContent).toBe('big')
    n.set(0)
    expect(root.textContent).toBe('zero')
  })
})

describe('list', () => {
  type Todo = { id: number; text: string }
  const renderItem = (item: () => Todo) => {
    const li = template<HTMLLIElement>('<li> </li>')()
    setText(li.firstChild as Text, () => item().text)
    return li
  }

  it('renders, reorders and keeps nodes by key', () => {
    const todos = signal<Todo[]>([
      { id: 1, text: 'a' },
      { id: 2, text: 'b' },
      { id: 3, text: 'c' },
    ])
    const ul = document.createElement('ul')
    root.append(ul)
    render(() => {
      insert(ul, list(todos, renderItem, (t) => t.id))
      return null
    }, document.createElement('div'))

    const [a, b, c] = Array.from(ul.children)
    expect(ul.textContent).toBe('abc')

    todos.set([todos()[2], todos()[0], todos()[1]])
    expect(ul.textContent).toBe('cab')
    expect(Array.from(ul.children)).toEqual([c, a, b])

    // Same key, new object: node is reused and text updates.
    todos.set([{ id: 3, text: 'C' }, todos()[1], todos()[2]])
    expect(ul.textContent).toBe('Cab')
    expect(ul.children[0]).toBe(c)

    todos.set([todos()[1]])
    expect(ul.textContent).toBe('a')
    expect(ul.children[0]).toBe(a)

    todos.set([])
    expect(ul.children.length).toBe(0)
  })

  it('disposes removed items', () => {
    const items = signal([1, 2])
    const cleanups: number[] = []
    render(
      () =>
        list(items, (item) => {
          onUnmount(() => cleanups.push(item()))
          return String(item())
        }),
      root,
    )
    items.set([2])
    expect(cleanups).toEqual([1])
    expect(root.textContent).toBe('2')
  })

  it('exposes a reactive index', () => {
    const items = signal(['x', 'y'])
    render(
      () =>
        list(items, (item, index) => {
          const span = template<HTMLSpanElement>('<span> </span>')()
          setText(span.firstChild as Text, () => `${index()}${item()}`)
          return span
        }),
      root,
    )
    expect(root.textContent).toBe('0x1y')
    items.set(['y', 'x'])
    expect(root.textContent).toBe('0y1x')
  })

  it('handles duplicate keys and fragments', () => {
    const items = signal(['a', 'a'])
    render(
      () =>
        list(items, (item) => {
          const frag = template<DocumentFragment>('<i></i><b></b>')()
          ;(frag.firstChild as Element).textContent = item()
          return frag
        }),
      root,
    )
    expect(root.innerHTML).toBe('<i>a</i><b></b><i>a</i><b></b>')
    items.set(['a', 'a', 'b'])
    expect(root.querySelectorAll('i').length).toBe(3)
  })
})

describe('computed in templates', () => {
  it('works as a renderable', () => {
    const n = signal(2)
    const doubled = computed(() => n() * 2)
    render(() => doubled, root)
    n.set(5)
    expect(root.textContent).toBe('10')
  })
})

describe('runtime helpers for the compiler', () => {
  it('template supports SVG children', () => {
    const node = template('<circle r="1"></circle>', true)()
    expect(node.namespaceURI).toBe('http://www.w3.org/2000/svg')
  })

  it('insert keeps working after a fragment moves into the document', () => {
    const s = signal('a')
    const frag = template<DocumentFragment>('<i></i><!>')()
    const marker = frag.lastChild!
    render(() => {
      insert(frag, s, marker)
      return frag
    }, root)
    expect(root.innerHTML).toBe('<i></i>a<!---->')
    s.set('b')
    expect(root.innerHTML).toBe('<i></i>b<!---->')
  })

  it('key modifiers filter events', () => {
    const handler = vi.fn()
    const input = document.createElement('input')
    render(() => {
      on(input, 'keydown', handler, ['enter'])
      return input
    }, root)
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }))
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('ref sets signals and calls functions', () => {
    const el = document.createElement('p')
    const target = signal<Element | undefined>(undefined)
    ref(el, target)
    expect(target()).toBe(el)
    const fn = vi.fn()
    ref(el, fn)
    expect(fn).toHaveBeenCalledWith(el)
  })
})

describe('spread', () => {
  it('applies, updates and removes attributes, classes and listeners', () => {
    const attrs = signal<Record<string, unknown>>({ id: 'a', class: ['x', { y: true }], title: 't', onClick: vi.fn() })
    const el = document.createElement('button')
    const unmount = render(() => {
      spread(el, attrs)
      return el
    }, root)
    expect(el.id).toBe('a')
    expect(el.className).toBe('x y')
    el.click()
    expect((attrs() as any).onClick).toHaveBeenCalledTimes(1)
    const second = vi.fn()
    attrs.set({ id: 'b', onClick: second })
    expect(el.id).toBe('b')
    expect(el.hasAttribute('title')).toBe(false)
    expect(el.hasAttribute('class')).toBe(false)
    el.click()
    expect(second).toHaveBeenCalledTimes(1)
    unmount()
    el.click()
    expect(second).toHaveBeenCalledTimes(1)
  })
})

describe('hot', () => {
  it('re-renders mounted instances with a new implementation', () => {
    const cleanup = vi.fn()
    const V1: Component<{ name: string }> = (props) => {
      onUnmount(cleanup)
      return `v1 ${props.name}`
    }
    const Wrapped = hot('test:Hello', V1)
    render(() => [createComponent(Wrapped, { name: 'a' }), '|', createComponent(Wrapped, { name: 'b' })], root)
    expect(root.textContent).toBe('v1 a|v1 b')

    const again = hot('test:Hello', (props: { name: string }) => `v2 ${props.name}`)
    expect(again).toBe(Wrapped)
    expect(root.textContent).toBe('v2 a|v2 b')
    expect(cleanup).toHaveBeenCalledTimes(2)
  })
})
