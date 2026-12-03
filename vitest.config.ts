import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const src = (pkg: string) => fileURLToPath(new URL(`./packages/${pkg}/src/index.ts`, import.meta.url))

export default defineConfig({
  resolve: {
    // Test against source, not dist, so no build is needed first.
    alias: {
      '@savix/core': src('core'),
      '@savix/runtime': src('runtime'),
      '@savix/compiler': src('compiler'),
      '@savix/vite-plugin': src('vite-plugin'),
      '@savix/router': src('router'),
      '@savix/store': src('store'),
      '@savix/inertia': src('inertia'),
    },
  },
  test: {
    include: ['packages/*/src/**/*.test.ts', 'packages/*/test/**/*.test.ts'],
  },
})
