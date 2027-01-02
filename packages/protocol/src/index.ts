import type { Planner } from '../../search/src/index.ts';
import type { Blueprint, Edit, Metrics, Phase, Rules, Snapshot } from '../../core/src/index.ts';
import type { Strategy } from '../../behaviors/src/index.ts';

export interface Config {
  seed: number;
  count: number;
  radius: number;
  planner: Planner;
  strategy: Strategy;
  map?: Blueprint;
  total?: number;
  rules?: Partial<Rules>;
}

/** Stable baseline for the AIE111 study. */
export const initial: Config = { seed: 111, count: 16, radius: 3, planner: 'astar', strategy: 'swarm' };
export const rescue: Config = { ...initial, rules: { objective: 'rescue', radio: 12, limit: 0 } };

export const historyLimit = 1200;
export const tickPeriod = (speed: number) => 200 / speed;

export interface SampleSettings {
  seed: number;
  agents: number;
  map: string;
  objective: Rules['objective'];
  planner: Planner;
  radius: number;
  strategy: Strategy;
  limit: number;
  radio: number;
  handling: number;
  decay: number;
  weights: Rules['weights'];
}
export interface Sample extends Metrics {
  coverage: number;
  settings: SampleSettings;
}
export interface Track {
  positions: number[];
  waiting: number[];
  carrying: boolean[];
}
export interface Trial {
  strategy: Strategy;
  samples: Sample[];
  phase: Phase;
  tracks?: Track[];
}
export function sample(m: Metrics, config: Config, rules: Rules): Sample {
  return {
    ...m,
    coverage: 100 * m.covered / m.accessible,
    settings: {
      seed: config.seed, agents: config.map?.starts?.length ?? config.count,
      map: config.map?.name ?? 'Harbor District', objective: rules.objective, planner: rules.planner,
      radius: rules.radius, strategy: config.strategy, limit: rules.limit, radio: rules.radio,
      handling: rules.handling, decay: rules.decay, weights: { ...rules.weights },
    },
  };
}

export type Command =
  | { type: 'load'; config: Config; preview: number }
  | { type: 'step' }
  | { type: 'play'; speed: number }
  | { type: 'pause' }
  | { type: 'focus'; id: number }
  | { type: 'disable' }
  | { type: 'edit'; edit: Edit }
  | { type: 'seek'; tick: number }
  | { type: 'compare'; config: Config };

export type Response =
  | { type: 'frame'; snapshot: Snapshot; playing: boolean; history: Sample[]; delta?: true; end: number }
  | { type: 'comparison'; config: Config; trials: Trial[]; start: Snapshot }
  | { type: 'notice'; message: string }
  | { type: 'error'; message: string };
