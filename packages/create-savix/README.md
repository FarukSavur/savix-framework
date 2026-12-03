# create-savix

Create a new [Savix](../../README.md) app with Vite, **Tailwind CSS v4**, `@savix/router` and `@savix/store` preconfigured.

```bash
npm create savix@latest my-app
cd my-app
npm install
npm run dev
```

The template lives in [`template/`](template). It is also a workspace package in this repo, so CI builds it on every change (`pnpm dev:template` runs it locally).

What you get:

- `vite.config.ts` with `@savix/vite-plugin` and `@tailwindcss/vite`
- `src/style.css` importing Tailwind; customize the theme with `@theme`
- `src/router.ts` with a lazy-loaded page and a 404 route
- `src/stores/counter.ts`, a persisted store
- TypeScript support for `.savix` imports
