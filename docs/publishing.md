# Releasing Murmur

[github.com/murmerai/murmerai-demo](https://github.com/murmerai/murmerai-demo) hosts the simulator and Studio. The application is named Murmur. Its private workspaces use the `@murmerai` scope.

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
5. For a static deployment, publish the complete generated `dist/` directory. Keep build outputs out of source control.

## Repository assets

The [README cover](assets/murmur-cover.jpg) and [social preview](assets/social-preview.jpg) use the murmerai identity. The [field view](assets/field.png) and [search trace](assets/search-trace.svg) show the seed-111 example at tick 24.
