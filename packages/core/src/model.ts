import type { Grid, Planner, Route } from '../../search/src/index.ts';

export const UNKNOWN = 0;
export const OPEN = 1;
export const WALL = 2;

export interface Scenario extends Grid {
  readonly name: string;
  readonly seed: number;
  readonly terrain: Uint8Array;
  readonly starts: readonly number[];
  readonly targets: readonly number[];
}

/** The policy receives only the robot's own observations and memory. */
export interface Perception extends Grid {
  readonly id: number;
  readonly at: number;
  readonly known: ArrayLike<number>;
  readonly visible: readonly number[];
  readonly occupied: ReadonlySet<number>;
  readonly frontiers: ReadonlySet<number>;
  readonly scent: (cell: number) => number;
  readonly planner: Planner;
}

export interface Decision {
  readonly goal: number | null;
  readonly utility: number | null;
  readonly route: Route;
}

export interface Policy {
  readonly id: string;
  readonly decide: (view: Perception) => Decision;
}

export interface Metrics {
  tick: number;
  active: number;
  found: number;
  total: number;
  covered: number;
  accessible: number;
  moves: number;
  revisits: number;
  conflicts: number;
}

export type Phase = 'searching' | 'located' | 'timeout' | 'offline';

export interface Robot {
  id: number;
  at: number;
  last: number;
  active: boolean;
  trail: number[];
  moves: number;
}

export interface Snapshot extends Grid {
  name: string;
  seed: number;
  phase: Phase;
  metrics: Metrics;
  terrain: Uint8Array;
  surveyed: Uint8Array;
  signal: Float32Array;
  robots: Robot[];
  located: number[];
  focus: {
    id: number;
    known: Uint8Array;
    visible: number[];
    frontiers: number[];
    decision: Decision | null;
    comparison: Record<Planner, Route> | null;
  };
}

export interface Rules {
  readonly planner: Planner;
  readonly radius: number;
  readonly decay: number;
  readonly limit: number;
}

export const defaults: Rules = { planner: 'astar', radius: 3, decay: 0.12, limit: 500 };
