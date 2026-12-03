# @savix/router

Client-side routing for [Savix](../../README.md): nested routes, params, lazy loading, guards and active links.

```ts
// router.ts
import { createRouter } from '@savix/router'
import Home from './pages/Home.savix'

export const router = createRouter({
  routes: [
    { path: '/', name: 'home', component: Home },
    { path: '/users/:id', name: 'user', load: () => import('./pages/User.savix') },
    {
      path: '/admin',
      component: AdminLayout,
      meta: { auth: true },
      children: [
        { path: '', component: Dashboard },
        { path: 'logs', component: Logs },
      ],
    },
    { path: '/old', redirect: '/' },
    { path: '*', component: NotFound },
  ],
})

router.beforeEach((to) => {
  if (to.meta.auth && !loggedIn()) return '/login'
})
```

```html
<!-- App.savix -->
<script setup>
import { RouterView, RouterLink } from '@savix/router'
</script>

<template>
  <nav>
    <RouterLink to="/">Home</RouterLink>
    <RouterLink :to="{ name: 'user', params: { id: 1 } }">Ada</RouterLink>
  </nav>
  <RouterView />
</template>
```

```html
<!-- User.savix -->
<script setup>
import { useRoute } from '@savix/router'
const route = useRoute()
</script>

<template>
  <h1>User {{ route.params.id }}</h1>
</template>
```

## Paths

| Pattern | Matches | Params |
|---|---|---|
| `/users` | `/users` | |
| `/users/:id` | `/users/42` | `{ id: '42' }` |
| `/docs/:page?` | `/docs`, `/docs/intro` | `{ page? }` |
| `/files/:rest*` | `/files/a/b.txt` | `{ rest: 'a/b.txt' }` |
| `*` | anything | `{ pathMatch }` |

More specific routes win regardless of order (`/users/new` beats `/users/:id`).

## API

| | |
|---|---|
| `createRouter({ routes, history?, scroll? })` | Create and activate a router |
| `createWebHistory(base?)` / `createHashHistory()` / `createMemoryHistory(url?)` | History modes (web is default) |
| `router.push(to)` / `replace(to)` / `back()` / `forward()` / `go(n)` | Navigate; `to` is a path or `{ path \| name, params, query, hash }` |
| `router.beforeEach(guard)` | Return `false` to cancel or a target to redirect; may be async |
| `router.afterEach(hook)` | After each successful navigation |
| `router.route` | Current location (signal) |
| `router.resolve(to)` / `router.href(to)` / `router.isReady()` | |
| `useRouter()` / `useRoute()` | In components; `useRoute()` is reactive (`route.params.id` updates) |
| `<RouterView />` | Renders the matched component for its nesting level |
| `<RouterLink to replace activeClass exactActiveClass>` | Adds `active` / `exact-active` classes and `aria-current` |

Components stay mounted when only params or query change; read them from `useRoute()`.
