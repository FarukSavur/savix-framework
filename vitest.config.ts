import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const src = (pkg: string) => fileURLToPath(new URL(`./packages/${pkg}/src/index.ts`, import.meta.url))

export default defineConfig({
  resolve: {
    // Test against source, not dist, so no build is needed first.
    alias: {
      '@savix/core': src('core'),
      '@savix/runtime': src('runtime'),
    },
  },
  test: {
    include: ['packages/*/src/**/*.test.ts'],
  },
})
