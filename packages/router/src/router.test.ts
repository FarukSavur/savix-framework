// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest'
import { render, createComponent, template, setText, type Component } from '@savix/runtime'
import { createRouter, createMemoryHistory, createWebHistory, RouterView, RouterLink, useRoute, useRouter, type Router } from './index'
import { createMatcher, fillPath } from './matcher'

const text = (s: string): Component => () => s
const tick = () => new Promise((r) => setTimeout(r, 0))

let root: HTMLElement
beforeEach(() => {
  document.body.innerHTML = '<div id="root"></div>'
  root = document.getElementById('root')!
})

describe('matcher', () => {
  const m = createMatcher([
    { path: '/', component: text('home') },
    { path: '/users/:id', name: 'user', component: text('user') },
    { path: '/users/new', component: text('new') },
    { path: '/docs/:page?', component: text('docs') },
    { path: '/files/:rest*', component: text('files') },
    { path: '/admin', component: text('admin'), children: [{ path: '', component: text('dash') }, { path: 'users', component: text('au') }] },
    { path: '*', component: text('404') },
  ])
  const hit = (p: string) => {
    const r = m.match(p)!
    return [r.entry.pattern, r.params]
  }

  it('matches static, params, optional and catch-all', () => {
    expect(hit('/')).toEqual(['/', {}])
    expect(hit('/users/42')).toEqual(['/users/:id', { id: '42' }])
    expect(hit('/users/new')).toEqual(['/users/new', {}])
    expect(hit('/docs')).toEqual(['/docs/:page?', {}])
    expect(hit('/docs/intro')).toEqual(['/docs/:page?', { page: 'intro' }])
    expect(hit('/files/a/b.txt')).toEqual(['/files/:rest*', { rest: 'a/b.txt' }])
    expect(hit('/nope/x')).toEqual(['/*', { pathMatch: 'nope/x' }])
  })

  it('matches nested routes and index children', () => {
    expect(m.match('/admin')!.entry.chain.length).toBe(2)
    expect(hit('/admin/users')).toEqual(['/admin/users', {}])
  })

  it('fills paths from params', () => {
    expect(fillPath('/users/:id', { id: 7 })).toBe('/users/7')
    expect(fillPath('/docs/:page?', {})).toBe('/docs')
    expect(() => fillPath('/users/:id', {})).toThrow(/missing param "id"/)
  })
})

describe('router', () => {
  let router: Router
  const setup = async (initial = '/') => {
    const User: Component = () => {
      const route = useRoute()
      const p = template<HTMLParagraphElement>('<p class="user"> </p>')()
      setText(p.firstChild as Text, () => `user ${route.params.id}`)
      return p
    }
    const Admin: Component = () => [ 'admin:', createComponent(RouterView, {}) ]
    router = createRouter({
      history: createMemoryHistory(initial),
      routes: [
        { path: '/', name: 'home', component: text('home') },
        { path: '/users/:id', name: 'user', component: User },
        { path: '/lazy', load: async () => ({ default: text('lazy loaded') }) },
        { path: '/old', redirect: '/' },
        { path: '/admin', component: Admin, children: [{ path: '', component: text('dash') }, { path: 'logs', component: text('logs') }] },
        { path: '*', component: text('not found') },
      ],
    })
    render(() => createComponent(RouterView, {}), root)
    await router.isReady()
  }

  it('renders the initial route and navigates', async () => {
    await setup()
    expect(root.textContent).toBe('home')
    await router.push('/users/1')
    expect(root.textContent).toBe('user 1')
    await router.push({ name: 'user', params: { id: 2 }, query: { tab: 'x' } })
    expect(root.textContent).toBe('user 2')
    expect(router.route().fullPath).toBe('/users/2?tab=x')
    expect(router.route().query).toEqual({ tab: 'x' })
  })

  it('keeps the component when only params change', async () => {
    await setup('/users/1')
    const p = root.querySelector('.user')
    await router.push('/users/9')
    expect(root.querySelector('.user')).toBe(p)
    expect(p!.textContent).toBe('user 9')
  })

  it('loads lazy routes, redirects and falls back to catch-all', async () => {
    await setup()
    await router.push('/lazy')
    expect(root.textContent).toBe('lazy loaded')
    await router.push('/old')
    expect(router.route().path).toBe('/')
    await router.push('/missing')
    expect(root.textContent).toBe('not found')
  })

  it('renders nested views', async () => {
    await setup('/admin')
    expect(root.textContent).toBe('admin:dash')
    await router.push('/admin/logs')
    expect(root.textContent).toBe('admin:logs')
  })

  it('runs guards: cancel, redirect, and afterEach', async () => {
    await setup()
    const seen: string[] = []
    router.afterEach((to) => seen.push(to.path))
    const remove = router.beforeEach((to) => {
      if (to.path === '/users/0') return false
      if (to.path === '/users/admin') return '/admin'
    })
    expect(await router.push('/users/0')).toBe(false)
    expect(router.route().path).toBe('/')
    await router.push('/users/admin')
    expect(router.route().path).toBe('/admin')
    remove()
    await router.push('/users/0')
    expect(router.route().path).toBe('/users/0')
    expect(seen).toEqual(['/admin', '/users/0'])
  })

  it('handles back and forward', async () => {
    await setup()
    await router.push('/users/1')
    await router.push('/users/2')
    router.back()
    await tick()
    expect(router.route().path).toBe('/users/1')
    router.forward()
    await tick()
    expect(router.route().path).toBe('/users/2')
  })

  it('RouterLink navigates and marks active links', async () => {
    await setup()
    const Nav: Component = () => [
      createComponent(RouterLink, { to: '/', children: () => 'Home' }),
      createComponent(RouterLink, { to: '/admin', class: 'nav', children: () => 'Admin' }),
    ]
    const nav = document.createElement('nav')
    document.body.append(nav)
    render(() => createComponent(Nav, {}), nav)
    const [home, admin] = Array.from(nav.querySelectorAll('a'))
    expect(home.getAttribute('href')).toBe('/')
    expect(home.className).toBe('active exact-active')
    expect(home.getAttribute('aria-current')).toBe('page')

    admin.click()
    await tick()
    expect(router.route().path).toBe('/admin')
    expect(admin.className).toBe('nav active exact-active')
    expect(home.className).toBe('')

    await router.push('/admin/logs')
    expect(admin.className).toBe('nav active')
  })

  it('useRouter returns the active router', async () => {
    await setup()
    let found: Router | undefined
    render(() => createComponent(() => ((found = useRouter()), null), {}), document.createElement('div'))
    expect(found).toBe(router)
  })
})

describe('web history', () => {
  it('reads and writes the browser URL', async () => {
    window.history.replaceState(null, '', '/app/users/5')
    const router = createRouter({
      history: createWebHistory('/app'),
      routes: [{ path: '/users/:id', component: text('u') }, { path: '/', component: text('h') }],
    })
    await router.isReady()
    expect(router.route().params).toEqual({ id: '5' })
    await router.push('/')
    expect(window.location.pathname).toBe('/app/')
    expect(router.href('/users/1')).toBe('/app/users/1')
    router.destroy()
  })
})
