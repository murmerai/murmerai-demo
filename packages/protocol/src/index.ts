import type { Planner } from '../../search/src/index.ts';
import type { Metrics, Phase, Snapshot } from '../../core/src/index.ts';
import type { Strategy } from '../../behaviors/src/index.ts';

export interface Config {
  seed: number;
  count: number;
  radius: number;
  planner: Planner;
  strategy: Strategy;
}

export const initial: Config = { seed: 111, count: 16, radius: 3, planner: 'astar', strategy: 'swarm' };

export interface Sample extends Metrics {
  coverage: number;
}

export interface Trial {
  strategy: Strategy;
  samples: Sample[];
  phase: Phase;
}

export function sample(m: Metrics): Sample {
  return { ...m, coverage: 100 * m.covered / m.accessible };
}

export type Command =
  | { type: 'load'; config: Config; preview: number }
  | { type: 'step' }
  | { type: 'play'; speed: number }
  | { type: 'pause' }
  | { type: 'focus'; id: number }
  | { type: 'disable' }
  | { type: 'compare'; config: Config };

export type Response =
  | { type: 'frame'; snapshot: Snapshot; playing: boolean; history: Sample[] }
  | { type: 'comparison'; trials: Trial[]; config: Config }
  | { type: 'error'; message: string };
