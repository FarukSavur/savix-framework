/**
 * Hand-written example of what the Savix compiler will generate.
 * Run with any bundler that handles TypeScript (e.g. `npx vite examples/counter`
 * after `pnpm build`).
 */
import { signal, computed, template, insert, setText, bind, on, createComponent, list, show, render } from '@savix/runtime'

type Todo = { id: number; text: string; done: boolean }

const appTpl = template(
  '<main><h1>Savix</h1><button> </button><p> </p><form><input placeholder="New todo"><button>Add</button></form><ul></ul><p></p></main>',
)
const itemTpl = template<HTMLLIElement>('<li><label><input type="checkbox"> </label></li>')

function App() {
  const count = signal(0)
  const double = computed(() => count() * 2)
  const todos = signal<Todo[]>([])
  const draft = signal('')
  let nextId = 1

  const root = appTpl()
  const [, button, doubled, form, ul, empty] = Array.from(root.children) as HTMLElement[]
  const input = form.firstChild as HTMLInputElement

  setText(button.firstChild as Text, () => `Clicked ${count()} times`)
  on(button, 'click', () => count.update((n) => n + 1))
  setText(doubled.firstChild as Text, () => `Double: ${double()}`)

  bind(input, 'value', draft)
  on<InputEvent>(input, 'input', (e) => draft.set((e.target as HTMLInputElement).value))
  on(form, 'submit', () => {
    if (!draft().trim()) return
    todos.update((list) => [...list, { id: nextId++, text: draft().trim(), done: false }])
    draft.set('')
  }, ['prevent'])

  insert(
    ul,
    list(
      todos,
      (todo) => {
        const li = itemTpl()
        const label = li.firstChild as HTMLLabelElement
        const box = label.firstChild as HTMLInputElement
        bind(box, 'checked', () => todo().done)
        bind(label, 'style', () => ({ textDecoration: todo().done ? 'line-through' : null }))
        setText(label.lastChild as Text, () => ' ' + todo().text)
        on(box, 'change', () =>
          todos.update((list) => list.map((t) => (t.id === todo().id ? { ...t, done: !t.done } : t))),
        )
        return li
      },
      (todo) => todo.id,
    ),
  )

  insert(empty, show(() => todos().length === 0, () => 'Nothing to do.'))

  return root
}

render(() => createComponent(App, {}), document.getElementById('app')!)
