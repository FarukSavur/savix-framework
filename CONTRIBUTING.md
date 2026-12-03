# Contributing to Savix

Thanks for helping build Savix.

## Setup

Requirements: Node.js 20+ and pnpm.

```bash
pnpm install
pnpm test        # run all tests once
pnpm test:watch  # watch mode
pnpm typecheck
pnpm build
```

## Repository layout

```
packages/
  core/        @savix/core — signals, ownership
  runtime/     @savix/runtime — DOM, components, control flow
  compiler/    @savix/compiler — .savix → JS
  vite-plugin/ @savix/vite-plugin — Vite integration
  router/      @savix/router — routing
  store/       @savix/store — shared state
  inertia/     @savix/inertia — Inertia.js adapter (Laravel)
  create-savix/ project starter; template/ is the default app (Vite + Tailwind)
examples/
  todo/        .savix example app (pnpm build first)
  counter/     hand-written runtime example
docs/          design documents
```

Each package lives in `packages/<name>` with its own `package.json`, `src/`, and tests next to the code (`*.test.ts`).

## Good first contributions

See "Not supported yet" in [packages/compiler/README.md](packages/compiler/README.md), and server-side rendering (roadmap phase 5).

## Workflow

1. Open an issue first for anything larger than a small fix, so we can agree on the direction.
2. Fork, then create a branch: `feat/<topic>` or `fix/<topic>`.
3. Write tests. Every behavior change needs a test.
4. Make sure `pnpm test` and `pnpm typecheck` pass.
5. If a published package changed, run `pnpm changeset` and commit the generated file.
6. Open a pull request with a clear description.

## Releases

Releases are automated with [Changesets](https://github.com/changesets/changesets). Merging changesets into `main` opens a "Version Packages" PR; merging that publishes to npm (needs the `NPM_TOKEN` repository secret).

## Commit messages

We use [Conventional Commits](https://www.conventionalcommits.org/):

```
feat(core): add untrack helper
fix(runtime): keep event listeners on re-render
docs: explain effect cleanup
```

## Principles

- **Small packages.** The core stays minimal; features go in their own package.
- **No hidden cost.** Reactivity must be visible in user code.
- **Public API is a promise.** Wrap third-party engines behind our own API (see `@savix/core`).
- **Readable over clever.** A new contributor should understand a package in an afternoon.

## Adding a new package

1. Copy the structure of `packages/core`.
2. Name it `@savix/<name>`.
3. Add it to the package table in the root `README.md`.

## License

By contributing, you agree that your contributions are licensed under the MIT License.
