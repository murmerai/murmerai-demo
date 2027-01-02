import type { Grid, Planner, Route } from '../../search/src/index.ts';

export const UNKNOWN = 0;
export const OPEN = 1;
export const WALL = 2;

/** Per-cell styling for imported vector worlds. Navigation always uses terrain. */
export interface Geography {
  /** 0 regular cell, 1 street, 2 outside boundary, 3 off-network land. */
  surface: number[];
  lines: number;
  osm: boolean;
}

export interface Scenario extends Grid {
  readonly geography?: Geography;
  readonly name: string;
  readonly seed: number;
  readonly terrain: Uint8Array;
  readonly starts: readonly number[];
  readonly targets: readonly number[];
  readonly base?: number;
}

export interface Weights {
  gain: number;
  travel: number;
  trail: number;
  crowd: number;
}
export const weights: Weights = { gain: 2, travel: 0.8, trail: 3, crowd: 1.35 };

export interface Perception extends Grid {
  readonly id: number;
  readonly at: number;
  readonly known: ArrayLike<number>;
  readonly visible: readonly number[];
  readonly occupied: ReadonlySet<number>;
  readonly frontiers: ReadonlySet<number>;
  readonly scent: (cell: number) => number;
  readonly planner: Planner;
  readonly weights: Weights;
  readonly carrying: boolean;
  readonly contacts: readonly number[];
  readonly base: number | null;
}

export interface Candidate {
  cell: number;
  gain: number;
  travel: number;
  trail: number;
  crowd: number;
  utility: number;
  blocked?: boolean;
}

export interface Decision {
  readonly goal: number | null;
  readonly utility: number | null;
  readonly route: Route;
  readonly purpose?: 'explore' | 'collect' | 'return' | 'assigned' | 'boarding' | 'handoff' | 'yield' | 'wait';
  readonly candidates?: readonly Candidate[];
}

export interface Policy {
  readonly id: string;
  readonly decide: (view: Perception) => Decision;
}

export interface Metrics {
  tick: number;
  active: number;
  found: number;
  carried: number;
  safe: number;
  total: number;
  covered: number;
  accessible: number;
  moves: number;
  revisits: number;
  conflicts: number;
  waits: number;
  yields: number;
  cycles: number;
  reroutes: number;
  messages: number;
}

export type Phase = 'searching' | 'located' | 'evacuated' | 'blocked' | 'timeout' | 'offline';
export type Objective = 'survey' | 'rescue';
export interface Robot {
  id: number;
  at: number;
  last: number;
  active: boolean;
  trail: number[];
  moves: number;
  cargo: number | null;
  assignment: number | null;
  service: { kind: 'boarding' | 'handoff'; start: number; end: number } | null;
}

export type Edit =
  | { kind: 'wall' | 'clear' | 'person' | 'agent' | 'base'; cell: number }
  | { kind: 'paint'; tool: 'wall' | 'clear'; cells: number[] }
  | { kind: 'dispatch'; id: number; cell: number | null }
  | { kind: 'disable'; id: number }
  | { kind: 'half' }
  | { kind: 'tune'; rules: Partial<Rules> };

export interface MissionEvent {
  tick: number;
  kind: 'sight' | 'load' | 'safe' | 'radio' | 'edit' | 'loss' | 'dispatch' | 'traffic';
  agent: number | null;
  cell: number;
  peer?: number;
  detail: string;
}

export interface Snapshot extends Grid {
  geography?: Geography;
  name: string;
  seed: number;
  phase: Phase;
  metrics: Metrics;
  terrain: Uint8Array;
  surveyed: Uint8Array;
  signal: Float32Array;
  robots: Robot[];
  traffic: TrafficPlan[];
  located: number[];
  base: number | null;
  links: [number, number][];
  events: MissionEvent[];
  rules: Rules;
  focus: {
    id: number;
    known: Uint8Array;
    visible: number[];
    contacts: number[];
    frontiers: number[];
    decision: Decision | null;
    comparison: Record<Planner, Route> | null;
  };
}

export interface Rules {
  readonly planner: Planner;
  readonly radius: number;
  readonly decay: number;
  /** Zero means that only the mission conditions can stop the clock. */
  readonly limit: number;
  readonly objective: Objective;
  readonly radio: number;
  /** Ticks spent at each end of a physical passenger transfer. */
  readonly handling: number;
  readonly weights: Weights;
}

export const defaults: Rules = {
  planner: 'astar', radius: 3, decay: 0.12, limit: 500, objective: 'survey', radio: 0, handling: 0, weights,
};

export interface Blueprint {
  geography?: Geography;
  name: string;
  width: number;
  height: number;
  /** Row-major raster. One denotes a street, two denotes a barrier. */
  cells: number[];
  targets?: number[];
  base?: number;
  starts?: number[];
}

export interface TrafficPlan {
  id: number;
  priority: number;
  age: number;
  path: number[];
  peer?: number;
  conflict?: number;
  mode: 'clear' | 'wait' | 'yield' | 'hold' | 'detour' | 'blocked';
  cycle: boolean;
  looping: boolean;
}

export interface Intent {
  id: number;
  at: number;
  route: readonly number[];
  urgency: number;
  fixed: boolean;
  looping: boolean;
  open: (cell: number) => boolean;
}
