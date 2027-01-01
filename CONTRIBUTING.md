# Contributing to Murmur

## Start a change

Use Node 24.12 or newer. The default build has no registry dependencies. The pnpm workspace manifest records internal relationships, and all modules are imported through relative paths for direct execution in Node.

```sh
git switch dev
git pull --ff-only
git switch -c feat/short-description
npm run dev
```

Open a pull request when your change is ready. Use small commits with a prefix such as `feat(search):`, `fix(core):` or `docs:`.

| Source | Target | Purpose |
| --- | --- | --- |
| `feat/*`, `fix/*`, `test/*`, `perf/*`, `refactor/*`, `docs/*`, `ci/*`, `chore/*` | `dev` | Ordinary development |
| `dev` in the same repository | `main` | Maintainer opens a release PR manually |
| `hotfix/*` from `main` | `main` | Urgent release correction |
| `hotfix/*` | `dev` | Bring a released fix back to development |

Reserve `main` for releases. Avoid direct pushes to it. Keep `main` as the default branch once it exists. The route workflow checks pull requests. Enforcing required reviews, checks and push restrictions requires repository rules.

## Before review

```sh
npm run check
npm run typecheck
npm run bench
```

- Keep package dependencies explicit. Import other packages through their `src/index.ts` files. Add the matching workspace dependency when introducing an edge.
- Keep randomness seeded. Reproduce bugs from a fixed configuration and the exact intervention ticks.
- Keep ground truth out of policies. Add a test for unseen information whenever you add a sensor.
- Match the documented transition and cost model. When a change intentionally alters reference results, run `node benchmarks/run.mjs --save` and explain the differences in the PR.
- Check narrow screens, keyboard controls and reduced motion for UI changes. The browser job runs the portable file and the hosted build.
- Prefer explicit types at package boundaries, two spaces, LF and named static imports. Production TypeScript must be erasable by Node. Avoid bundler-only aliases, side-effect imports and dynamic imports in application modules.

## Releases

Update workspace versions together. Verify the artifact from a clean checkout, tag the merged release commit with a semantic version such as `v0.1.0`, and attach the generated HTML to the release. Keep generated builds out of Git.
