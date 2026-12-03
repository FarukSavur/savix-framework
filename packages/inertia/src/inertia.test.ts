// @vitest-environment jsdom
import { describe, it, expect, beforeAll, vi } from 'vitest'
import { http, router } from '@inertiajs/core'
import { template, setText, insert, createComponent, signal, type Component } from '@savix/runtime'
import { createInertiaApp, usePage, useForm, Link, Head, type PageComponent } from './index'

type Page = { component: string; props: Record<string, unknown>; url: string; version: string | null }

const make = (component: string, url: string, props: Record<string, unknown> = {}): Page => ({
  component,
  url,
  version: null,
  props: { errors: {}, appName: 'Demo', ...props },
})

/** A fake Laravel backend answering Inertia requests. */
const requests: { method: string; url: string; data: unknown }[] = []
function server(method: string, url: string, data: any): Page {
  const path = new URL(url, 'http://localhost').pathname
  if (path === '/users') return make('Users', '/users', { users: ['Ada', 'Linus'] })
  if (path === '/login' && method === 'post') {
    if (!data?.email) return make('Login', '/login', { errors: { email: 'The email field is required.' } })
    return make('Dashboard', '/dashboard', { user: data.email })
  }
  return make('Home', '/', {})
}

const mounts = { Layout: 0 }
const Layout: Component<{ appName: string; children: () => any }> = (props) => {
  mounts.Layout++
  const el = template('<div class="layout"><header> </header><main></main></div>')()
  setText(el.firstChild!.firstChild as Text, () => props.appName)
  insert(el.lastChild!, props.children())
  return el
}

const pageLabel = (name: string) => {
  const C: PageComponent = () => {
    const p = template('<h1> </h1>')()
    setText(p.firstChild as Text, () => `${name} ${usePage().url}`)
    return p
  }
  C.layout = Layout
  return C
}

const Home = pageLabel('Home')
const Users: PageComponent = (props: { users: string[] }) => {
  const ul = template('<ul> </ul>')()
  setText(ul.firstChild as Text, () => props.users.join(','))
  return [
    createComponent(Head, { title: 'Users' }),
    ul,
    createComponent(Link, { href: '/', class: 'home-link', children: () => 'Home' }),
  ]
}
Users.layout = Layout
const Dashboard = pageLabel('Dashboard')

let form: ReturnType<typeof useForm<{ email: string; remember: boolean }>>
const Login: PageComponent = () => {
  form = useForm({ email: '', remember: false })
  const p = template('<p class="error"> </p>')()
  setText(p.firstChild as Text, () => form.errors.email ?? '')
  return p
}

beforeAll(async () => {
  http.setClient({
    async request(config) {
      requests.push({ method: config.method, url: config.url, data: config.data })
      const data = typeof config.data === 'string' ? JSON.parse(config.data) : config.data
      return {
        status: 200,
        data: JSON.stringify(server(config.method, config.url, data)),
        headers: { 'x-inertia': 'true', 'content-type': 'application/json' },
      }
    },
  })
  window.history.replaceState(null, '', '/')
  document.body.innerHTML =
    `<script data-page="app" type="application/json">${JSON.stringify(make('Home', '/'))}</script><div id="app"></div>`
  await createInertiaApp({
    resolve: (name) => ({ Home, Users, Dashboard, Login })[name]!,
    title: (t) => `${t} - Demo`,
    progress: false,
  })
})

const app = () => document.getElementById('app')!
const settle = () => new Promise((r) => setTimeout(r, 20))

describe('@savix/inertia', () => {
  it('renders the initial page inside its layout', () => {
    expect(app().querySelector('header')!.textContent).toBe('Demo')
    expect(app().querySelector('h1')!.textContent).toBe('Home /')
  })

  it('visits pages, keeps the layout, passes props and sets the title', async () => {
    router.visit('/users')
    await settle()
    expect(app().querySelector('ul')!.textContent).toBe('Ada,Linus')
    expect(window.location.pathname).toBe('/users')
    expect(document.title).toBe('Users - Demo')
    expect(mounts.Layout).toBe(1)
  })

  it('Link makes an Inertia visit', async () => {
    ;(app().querySelector('.home-link') as HTMLElement).click()
    await settle()
    expect(app().querySelector('h1')!.textContent).toBe('Home /')
    expect(requests.at(-1)).toMatchObject({ method: 'get' })
    expect(mounts.Layout).toBe(1)
  })

  it('useForm posts, shows validation errors, then succeeds', async () => {
    await router.push({ component: 'Login', url: '/login', props: { errors: {} } })
    await settle()
    expect(form.isDirty).toBe(false)

    form.post('/login')
    await settle()
    expect(form.errors.email).toBe('The email field is required.')
    expect(form.hasErrors).toBe(true)
    expect(app().querySelector('.error')!.textContent).toBe('The email field is required.')

    form.email = 'ada@example.com'
    expect(form.isDirty).toBe(true)
    const onSuccess = vi.fn()
    form.post('/login', { onSuccess })
    await settle()
    expect(requests.at(-1)!.data).toMatchObject({ email: 'ada@example.com', remember: false })
    expect(onSuccess).toHaveBeenCalled()
    expect(app().querySelector('h1')!.textContent).toBe('Dashboard /dashboard')
  })

  it('useForm reset, defaults and errors helpers', () => {
    const f = useForm({ name: 'a', tags: ['x'] })
    f.name = 'b'
    f.tags = ['y']
    f.reset('name')
    expect(f.name).toBe('a')
    expect(f.tags).toEqual(['y'])
    f.defaults()
    expect(f.isDirty).toBe(false)
    f.setError('name', 'bad')
    expect(f.errors).toEqual({ name: 'bad' })
    f.clearErrors()
    expect(f.hasErrors).toBe(false)
    expect(() => {
      ;(f as any).missing = 1
    }).toThrow(/not a form field/)
    expect(f.data()).toEqual({ name: 'a', tags: ['y'] })
  })

  it('usePage is reactive', async () => {
    const seen = signal('')
    const { effect } = await import('@savix/runtime')
    const page = usePage()
    effect(() => seen.set(page.url))
    router.visit('/users')
    await settle()
    expect(seen()).toBe('/users')
  })
})
