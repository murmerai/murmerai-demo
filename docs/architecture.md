# Architecture

The engine owns the physical world. The [operator guide](rescue-studio.md) describes live rescue and the original survey mode. A policy has a narrower view, and an observer has a separate, read-only snapshot. These are three different data contracts.

```mermaid
flowchart TD
    UI["Studio controls"] -->|Commands| S["Session"]
    S -->|Load seed| G["Scenario generator"]
    G -->|Terrain and deployment| E["Simulation"]
    S -->|Step or disable| E
    E -->|Local perception| P["Agent policy"]
    P -->|Known grid and goal| Q["A* or BFS"]
    Q -->|Route| P
    P -->|Intent| E
    E -->|Copied state| S
    S -->|Frame| R["Map and inspector"]
    S -->|Samples| X["Experiments and CSV"]
```

The worker normally hosts a session. A host that rejects worker startup can run the same session in the page. This fallback replays only commands queued before the first response. A failure after startup is reported to avoid silently restarting an experiment.

## One tick

At initialization the engine validates the terrain, checks target reachability, runs sensors and requests decisions for tick zero. The inspector therefore always shows the next proposed action.

```mermaid
sequenceDiagram
    participant S as Session
    participant E as Engine
    participant P as Agent policies
    participant N as Navigator
    S->>E: Step
    E->>E: Resolve prior intents and commit
    E->>E: Decay traces and deposit new signals
    E->>E: Sense, update memories and count discoveries
    alt Mission continues
        loop Each active robot
            E->>P: Local perception
            P->>N: Ranked frontier on private map
            N-->>P: Path or no route
            P-->>E: Next intent or wait
        end
    else Mission finished
        E->>E: Clear pending decisions
    end
    E-->>S: Snapshot and measures
```

- **Conflicts.** The occupied set is frozen before commit. A robot cannot enter a cell occupied at the start of a step, even if its occupant intends to leave. This prevents direct swaps. The first valid proposal for an empty cell wins. Priority begins at `tick % robotCount` and rotates. A rejected move costs one tick and zero moves.
- **Visibility.** A flood limited by graph distance sees wall faces and stops there. A survivor is located once, even when multiple robots see it. The team observer sees the terrain for explanation. The policy never receives it. The observer also omits undiscovered survivor positions.
- **Signals.** The engine owns one physical trace field. Each memory holds only the most recent sensed samples and their timestamps. A policy can estimate decay since an observation but cannot read remote deposits.
- **Failures.** The command disables half of the remaining agents, rounding up. The seeded selection depends on the scenario, current tick and active count. Inactive robots no longer move, sense, deposit signals or block cells. Their last positions remain as historical markers.
- **Timing.** One tick admits at most one move per active agent. At 1× the driver requests five ticks per second. Playback speed changes scheduling. Animation interpolates between committed positions. The engine never reads elapsed wall time.

## Package dependencies

The public entry point of each package is `src/index.ts`. Imports use relative paths so a fresh checkout can run under Node without a workspace install. Manifests document package boundaries. The check script rejects private cross-package imports, undeclared edges, cycles, host APIs in packages and unseeded randomness.

| Package | Direct dependencies inside the workspace |
| --- | --- |
| `@murmerai/search` | None |
| `@murmerai/core` | Search |
| `@murmerai/scenarios` | Core, search |
| `@murmerai/behaviors` | Core, search |
| `@murmerai/protocol` | Core, search and behaviors, through type imports |
| `@murmerai/studio` | Core, scenarios, behaviors and protocol |

## Adding a policy

Implement the [Policy contract](../packages/core/src/model.ts) in the behaviors workspace. This example is a stationary baseline.

```ts
import type { Policy } from '../../core/src/index.ts';

export const stationary: Policy = {
  id: 'stationary',
  decide: () => ({
    goal: null,
    utility: null,
    route: { path: [], cost: null, expanded: [] },
  }),
};
```

Pass it to `new Simulation(scenario, stationary)` for a headless test. For an interactive policy, extend the strategy union, registry, picker and display names. Add it deliberately to any comparison protocol. Keep hidden-target invariance and collision tests in place.

## Adding a scenario

Return a `Scenario` containing a positive rectangular grid of `OPEN` and `WALL` cell codes, a name, a seed, distinct starts and reachable targets. The engine supports arbitrary rectangular dimensions. For Studio, return a Blueprint from a new adapter. The shared deployment function validates the grid, finds the largest connected street network and places responders and targets. Geographic and image parsers stay in the browser adapter. They supply plain cells to the simulation.

## Scaling boundaries

Let A be the number of agents and V the number of grid cells. Private dense maps require O(AV) storage. Terrain, aggregate coverage and trace decay require O(V). A hash set supports direct occupancy lookup. Each sensor explores a bounded neighborhood. Only newly observed cells and their neighbors require frontier updates.

Scoring and sorting F candidate frontiers takes O(F log F) plus local crowd checks. The planner retries candidates if visible occupants disconnect a route. BFS takes O(V + E) for one request, while heap-based A* can visit much of the grid. The inspector solves both planners for one selected agent. Each frame copies the map, recent trails, a bounded event feed and up to 1,200 metric samples. Radio checks pairs of active agents and exchanges time-stamped contacts within range. Seeking rebuilds the mission and can take longer on dense maps or very long timelines. Profile search and serialization before increasing the grid or mission budget.

The engine uses trusted in-process TypeScript policies. Its API separates knowledge by design. It does not sandbox adversarial plugins.

## Decisions and next steps

See [ADR 0001](adr/0001-runtime.md) for the deployment choice.

### Rescue and intervention flow

The engine separates passenger transitions and peer reports in [Incident](../packages/core/src/incident.ts). The [world utilities](../packages/core/src/world.ts) validate reachability and brief escape lanes. [Studio sessions](../apps/studio/src/session.ts) own the clock and record successful commands by tick. Every command received at a given tick is applied in order after movement. Seeking replays the same commands. A new edit truncates the future.

At a closure the engine checks that all active responders and remaining cases can still reach the clinic. A rejected closure restores the prior street. A successful edit refreshes already-known cells, signs fresh evacuation lanes and recalculates reachable coverage. The numerator counts surveyed streets currently in that connected area. Lane knowledge does not count as sensing. A reopened cell must be sensed again. In locate-only mode the denominator is the union of areas reachable from active units when the edit occurs.

The original survey keeps its deterministic seed-111 teaching case and benchmark. The 3D projection affects drawing and picking only. Experiments record compact agent tracks alongside samples for synchronized playback, independently of the operator timeline.
