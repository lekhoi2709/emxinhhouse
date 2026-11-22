# emxinhhouse

## Angular frontend

Use pnpm 12.18.0 (declared in `apps/web/package.json`). Run from `apps/web`:

```sh
pnpm install --frozen-lockfile
pnpm start
pnpm build
pnpm test --watch=false
```

Commit `pnpm-lock.yaml` and `pnpm-workspace.yaml`; use pnpm for dependency changes.
Tailwind CSS is configured through `@tailwindcss/postcss` and `src/styles.css`.
