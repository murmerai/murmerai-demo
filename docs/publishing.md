# Releasing Murmur

[github.com/murmerai/murmerai-demo](https://github.com/murmerai/murmerai-demo) hosts the simulator and Studio. The application is named Murmur. Its private workspaces use the `@murmerai` scope.

## GitHub Pages

The classroom demo will be available at [murmerai.github.io/murmerai-demo](https://murmerai.github.io/murmerai-demo/) after its first verified `main` deployment. Pages publishes only the complete generated `dist/` directory; it does not publish the source tree or documentation.

### One-time setup

1. In **Settings → Pages**, set **Build and deployment → Source** to **GitHub Actions**.
2. Allow Actions to create the `github-pages` environment on its first deployment. Restrict deployments to `main`; optionally add required reviewers for production approval.
3. No extra repository Actions permissions are required. The deploy job receives only `pages: write` and `id-token: write`.

### Release

1. Make changes on a topic branch and open a pull request to `dev`. CI runs the repository checks.
2. Promote releases manually by opening and reviewing a pull request from `dev` to `main`.
3. After merge, **Deploy Murmur Studio** runs `npm run check` on Node 24.12.0, then verifies the portable file and hosted build on desktop and mobile, including worker startup, refresh, A-05 trace search and a completed Street Rescue mission. Only successful verification uploads `dist/` and enables the deployment job. Verify the run and the environment URL before sharing the update.
4. The deploy job alone has `pages: write` and `id-token: write`. Its `github-pages` concurrency group prevents overlapping deployments. A failed build or check cannot replace the currently published site.

### Rollback

Revert the problematic release on a `hotfix/*` branch and open a pull request to `main`, following the branch policy in the contribution guide. The revert is verified and published through the same workflow; the previous successful deployment remains available until that check passes and the rollback deploy succeeds. Then bring the revert back into `dev`.

## Local development

```sh
git clone https://github.com/murmerai/murmerai-demo.git
cd murmerai-demo
git switch dev
git switch -c feat/short-description
npm run dev
```

Open topic pull requests against `dev`. The [contribution guide](../CONTRIBUTING.md) lists supported branch prefixes and the hotfix procedure.

## Release checklist

1. Run `npm run check`, `npm run typecheck` and `npm run bench` from a clean checkout.
2. Verify both the portable HTML and the hosted build in the [verification workflow](../.github/workflows/ci.yml). Check the seed-111 demo and export an experiment CSV.
3. Open a release pull request from `dev` to `main` manually. Review benchmark differences and the proposed version.
4. After approval and merge, tag the verified release commit. Attach the compiled `Murmur-Studio.html` from its workflow artifact to the GitHub release.
5. For GitHub Pages, use the verified deployment workflow and manual `dev` → `main` promotion described above. For other static hosting, publish the complete generated `dist/` directory. Keep build outputs out of source control.

## Repository assets

The [README cover](assets/murmur-cover.jpg) and [social preview](assets/social-preview.jpg) use the murmerai identity. The [field view](assets/field.png) and [search trace](assets/search-trace.svg) show the seed-111 example at tick 24.
