/**
 * @savix/inertia — build Laravel (or Rails, Django…) apps with Savix pages
 * using Inertia.js. Server-side routing and controllers, Savix on the client.
 */
export { createInertiaApp, page, type CreateInertiaAppOptions, type PageComponent } from './app.js'
export { usePage, Link, Head, type LinkProps, type HeadProps } from './components.js'
export { useForm, type Form, type FormState, type FormVisitOptions } from './form.js'
export { router } from '@inertiajs/core'
export type { Page, Method, VisitOptions } from '@inertiajs/core'
