![Murmur by murmerai — decentralized search and rescue in a multi-agent simulation](docs/assets/murmur-cover.jpg)

# Murmur

Murmur is a search and rescue simulator for studying how autonomous agents cooperate under partial observation. Dispatch responders, block a street and follow a survivor from detection to an evacuation clinic. Inspect the same decision with A* and BFS or replay an intervention on a second timeline.

[Quick start](#quick-start) · [Operator guide](docs/rescue-studio.md) · [Architecture](docs/architecture.md) · [AI project brief](docs/ai-project.md) · [دليل العرض](docs/demo-ar.md) · [Contributing](CONTRIBUTING.md)

**GitHub Pages demo:** [murmerai.github.io/murmerai-demo](https://murmerai.github.io/murmerai-demo/) (published by verified releases to `main`)

## Quick start

Use **Node.js 24.12 or newer**. A clean source checkout can build, run and test without installing packages.

```sh
npm run dev
```

Open [Murmur Studio](http://127.0.0.1:4173/) and refresh after editing a source file. The development server listens on loopback only.

For an offline presentation, run `npm run build`, then open **`dist/Murmur-Studio.html`** in a current desktop browser. That single file includes the runtime, styles, worker, fonts and icon. For static hosting use the **whole** `dist/` directory with `index.html` as its entry point.

## Run a rescue

The opening view shows Harbor District after 24 computed ticks. **Run simulation** continues without a time limit. Three waiting survivors, six riders and two people already at the clinic account for the eleven sightings. Five more people are hidden.

- Use **Worlds** to choose one of six environments or import a local KML, GeoJSON, OSM XML, image or JSON grid. [Example files](docs/examples) are included.
- Use **Block**, **Clear**, **Survivor**, **Agent**, **Clinic** or **Disable** directly on the map. Adjust the planner, sensors, radio and exploration weights in **Live controls**.
- Switch between 2D and 3D. Shift-drag to orbit, drag in Inspect to pan and use the zoom buttons to examine a route.
- Choose **Radio links** to see nearby peers. Compare actual transmissions with the field log. **Why this move?** shows the selected goal and how the robot evaluated its alternatives.
- Scrub **Replay** to revisit a decision. **Present** uses a separate simulation to explain the system without changing the current mission.
- **Experiments** compares the original deployment under two strategies with synchronized playback. The fixed comparison budget is separate from the live mission clock.

## Real-time field drill

Choose **Worlds → Street Rescue**. Press **C** to follow A-05, then run at 1×. **Live controls → Motion** offers smooth movement or exact steps. Handling sets the time spent at pickup and handoff. Use **Dispatch** to assign a confirmed pickup to an empty unit.

When importing GeoJSON, check the street count. For a boundary alone, use **Add a street layer** or choose a neighborhood and explicitly request **Get OSM streets**. This sends the bounding box to Overpass. Local layer imports work offline. **Streets only** confines travel to the road network. Large areas lose detail on a 160-cell grid.

## Follow one decision

![Simulation output for seed 111 at tick 24. Mint arrows represent agents and amber circles mark discovered survivors.](docs/assets/field.png)

Select **Course demo** below the field log to load the locate-only study. It opens paused after 24 simulated ticks. **Reset** returns to tick zero. The default map has 16 agents, 16 hidden survivors and 2,084 reachable open cells.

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
| [Core](packages/core/src/engine.ts) | Perception, private memory, collision resolution, radio, evacuation and metrics |
| [Behaviors](packages/behaviors/src/index.ts) | Cooperative and independent frontier selection |
| [Scenarios](packages/scenarios/src/index.ts) | Seeded terrain, connected deployment, imported blueprints and hidden targets |
| [Protocol](packages/protocol/src/index.ts) | Typed commands, frames and experiment results |
| [Studio](apps/studio/src/index.ts) | Web Worker, Canvas 2D, agent inspector, comparison plots and CSV |

## Reproduce the experiment

```sh
npm run check
npm run bench
```

The original locate-only reference runs use seeds 1–10, 16 agents, a three-cell sensor, A* and a 100-tick budget. A run ends early when the team locates everyone.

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

The [verification workflow](.github/workflows/ci.yml) includes type checking and browser tests. The [release guide](docs/publishing.md) covers the development branch and release checks.

## Scope

The renderer offers a plan view and an orthographic 3D view. Search uses a four-neighbor ground grid in both. Radio, rescue, obstacles and timings are simulated. Agent policies use explicit rules. The application is a teaching tool for search and coordination. It has no interface to physical rescue equipment.

Field sounds are original generated effects bundled for offline use. The field guide explains the controls. See [Rescue Studio](docs/rescue-studio.md) for assumptions, limits and reference runs.

DM Sans and DM Mono are bundled under their respective [font licenses](apps/studio/public/fonts). The repository has no project-wide license grant yet.
