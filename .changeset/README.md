# Changesets

Every pull request that changes a published package adds a changeset:

```bash
pnpm changeset
```

Pick the packages, the bump (patch / minor / major) and write a one-line summary. On `main`, the release workflow opens a "Version Packages" pull request; merging it publishes to npm.

All `@savix/*` packages and `create-savix` share one version number.
