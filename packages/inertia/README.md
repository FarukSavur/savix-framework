# @savix/inertia

Build server-driven apps — Laravel, Rails, Django, Adonis — with [Savix](../../README.md) pages via [Inertia.js](https://inertiajs.com). Routing and controllers stay on the server; pages are `.savix` components.

## Laravel setup

```bash
composer require inertiajs/inertia-laravel
php artisan inertia:middleware   # then register HandleInertiaRequests
npm install @savix/inertia @savix/runtime
npm install -D @savix/vite-plugin @tailwindcss/vite tailwindcss
```

```js
// vite.config.js
import { defineConfig } from 'vite'
import laravel from 'laravel-vite-plugin'
import savix from '@savix/vite-plugin'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [
    laravel({ input: ['resources/css/app.css', 'resources/js/app.ts'], refresh: true }),
    savix(),
    tailwindcss(),
  ],
})
```

```blade
{{-- resources/views/app.blade.php --}}
<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    @vite(['resources/css/app.css', 'resources/js/app.ts'])
    @inertiaHead
  </head>
  <body>
    @inertia
  </body>
</html>
```

```ts
// resources/js/app.ts
import { createInertiaApp } from '@savix/inertia'
import Layout from './Layouts/AppLayout.savix'

createInertiaApp({
  title: (title) => `${title} - My App`,
  layout: Layout, // optional default layout
  resolve: (name) => {
    const pages = import.meta.glob('./Pages/**/*.savix')
    return pages[`./Pages/${name}.savix`]()
  },
})
```

```php
// routes/web.php
Route::get('/users', fn () => Inertia::render('Users/Index', [
    'users' => User::all(['id', 'name']),
]));
```

## Pages

Page props arrive as component props, so they work bare in the template:

```html
<!-- resources/js/Pages/Users/Index.savix -->
<script setup lang="ts">
import { Head, Link } from '@savix/inertia'
defineProps<{ users: { id: number; name: string }[] }>()
</script>

<template>
  <Head title="Users" />
  <ul>
    <li s-for="user in users" :key="user.id">
      <Link :href="`/users/${user.id}`">{{ user.name }}</Link>
    </li>
  </ul>
</template>
```

## Forms

```html
<script setup lang="ts">
import { useForm } from '@savix/inertia'
const form = useForm({ email: '', password: '', remember: false })
function submit() {
  form.post('/login', { onFinish: () => form.reset('password') })
}
</script>

<template>
  <form @submit.prevent="submit">
    <input s-model="form.email" type="email" />
    <p s-if="form.errors.email" class="text-red-600">{{ form.errors.email }}</p>
    <input s-model="form.password" type="password" />
    <label><input type="checkbox" s-model="form.remember" /> Remember me</label>
    <button :disabled="form.processing">Log in</button>
  </form>
</template>
```

`useForm` fields are plain properties (`form.email`), with `errors`, `hasErrors`, `processing`, `progress`, `isDirty`, `wasSuccessful`, `recentlySuccessful`, and `submit/get/post/put/patch/delete`, `reset`, `defaults`, `transform`, `setError`, `clearErrors`, `cancel`. Non-GET submits preserve component state by default, like Inertia's `router.post`.

## Persistent layouts

```ts
import Layout from '../Layouts/AppLayout.savix'
import Page from './Dashboard.savix'
Page.layout = Layout // or [Outer, Inner]
```

Layouts stay mounted between visits while the layout list is the same; the page goes in the layout's `<slot />`. The default can be set with `createInertiaApp({ layout })`.

## API

| | |
|---|---|
| `createInertiaApp({ resolve, title?, layout?, progress?, setup?, id?, page? })` | Start the app |
| `usePage()` | Reactive page: `usePage().props.auth.user` |
| `page` | The current page as a signal |
| `<Link href method data as replace preserveState preserveScroll only except>` | Inertia navigation; `as="button"` for non-GET |
| `<Head title>` | Sets `document.title` via the `title` callback |
| `useForm(data)` | Form helper (above) |
| `router` | Re-exported from `@inertiajs/core` (`router.visit`, `router.reload`, …) |

Server-side rendering is not supported yet.
