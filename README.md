![Murmur by mermerai — decentralized search and rescue in a multi-agent simulation](docs/assets/murmur-cover.jpg)

# Murmur

How much can a team of robots discover when each robot sees only a few cells ahead? Murmur lets you watch an agent build a private map, choose an exploration goal and plan its next move. You can replay the same mission with cooperation switched off.

[Quick start](#quick-start) · [Architecture](docs/architecture.md) · [AI project brief](docs/ai-project.md) · [دليل العرض](docs/demo-ar.md) · [Contributing](CONTRIBUTING.md)

## Quick start

Use **Node.js 24.12 or newer**. A clean source checkout can build, run and test without installing packages.

```sh
npm run dev
```

Open [Murmur Studio](http://127.0.0.1:4173/) and refresh after editing a source file. The development server listens on loopback only.

For an offline presentation, run `npm run build`, then open **`dist/Murmur-Studio.html`** in a current desktop browser. That single file includes the runtime, styles, worker, fonts and icon. For static hosting use the **whole** `dist/` directory with `index.html` as its entry point.

## Follow one decision

![Simulation output for seed 111 at tick 24. Mint arrows represent agents and amber circles mark discovered survivors.](docs/assets/field.png)

The example opens paused after 24 simulated ticks. **Reset** returns to tick zero. The default map has 16 agents, 16 hidden survivors and 2,084 reachable open cells.

1. Switch **Team view** to **Agent memory**. The selected robot, A-13, has seen only a fraction of the district.
2. Open **Trace search** and drag the expansion slider to inspect the route from `(36, 20)` to `(36, 23)`. Both planners find a cost of three. A* expands three cells and BFS expands seventeen.
3. Click **Step** to move once. Select another agent or change to **Pheromones** to see the traces that influence exploration.
4. Open **Experiments** for a fresh paired run. Export the per-tick measurements as CSV. Return to **Simulation** to resume the original mission.

![The same route solved by A* in three expansions and BFS in seventeen](docs/assets/search-trace.svg)

The cover is concept art. The grid above comes from the shipped renderer and the actual seed-111 simulation.

## What runs where

| Module | Responsibility |
| --- | --- |
| [Search](packages/search/src/index.ts) | Unit-cost grid navigation, A* with Manhattan distance and a FIFO BFS baseline |
| [Core](packages/core/src/engine.ts) | Perception, agent memory, collision resolution, signals and metrics |
| [Behaviors](packages/behaviors/src/index.ts) | Cooperative and independent frontier selection |
| [Scenarios](packages/scenarios/src/index.ts) | Seeded terrain, deployment positions and hidden targets |
| [Protocol](packages/protocol/src/index.ts) | Typed commands, frames and experiment results |
| [Studio](apps/studio/src/index.ts) | Web Worker, Canvas 2D, agent inspector, comparison plots and CSV |

## Reproduce the experiment

```sh
npm run check
npm run bench
```

Reference runs use seeds 1–10, 16 agents, a three-cell sensor, A* and a 100-tick budget. A run ends early when the team locates everyone.

| Strategy | All found | Mean found / 16 | Mean moves | Mean repeat visits |
| --- | ---: | ---: | ---: | ---: |
| Swarm | 8/10 | 15.6 | 1,039.0 | 231.9 |
| Independent | 6/10 | 15.3 | 1,284.4 | 438.9 |

These are [observations from ten maps](benchmarks/reference.csv). Teams stop at different times. Seed 1, for example, favors the independent team on completion time. See the [evaluation notes](docs/ai-project.md#evaluation) for interpretation.

## Development

| Command | Result |
| --- | --- |
| `npm run check` | Validate import boundaries, run tests, build both outputs and exercise the portable module graph |
| `npm run typecheck` | Run the pinned TypeScript compiler in strict mode. Requires npm access on first use |
| `npm run bench` | Execute the paired study without changing tracked files |
| `npm run smoke` | Run the optional Chromium suite after building, with Playwright on the module path |
| `pnpm install --offline --frozen-lockfile` | Optionally link the six local workspaces using the pinned pnpm version |

The [verification workflow](.github/workflows/ci.yml) includes type checking and browser tests. The [first-push guide](docs/publishing.md) covers a new GitHub repository and the release branch policy.

## Scope

This first release candidate models detection on a static two-dimensional grid. Agents use a rule-based utility function and local sensing. Rescue transport, continuous physics, learned policies and physical robots are outside its scope.

DM Sans and DM Mono are bundled under their respective [font licenses](apps/studio/public/fonts). The repository has no project-wide license grant yet.
