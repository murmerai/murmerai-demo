import { Simulation, defaults } from '../../../packages/core/src/index.ts';
import { policies, type Strategy } from '../../../packages/behaviors/src/index.ts';
import { district } from '../../../packages/scenarios/src/index.ts';
import { sample, type Config, type Trial } from '../../../packages/protocol/src/index.ts';

export function createMission(config: Config): Simulation {
  const { count, seed, planner, strategy, radius } = config;
  return new Simulation(district(seed, count), policies[strategy], { ...defaults, planner, radius });
}

/** Paired runs always start fresh, isolated from edits and failures in the Studio. */
export function compare(config: Config, ticks = 100): Trial[] {
  const strategies: Strategy[] = ['swarm', 'independent'];
  return strategies.map(strategy => {
    const simulation = createMission({ ...config, strategy });
    const samples = [sample(simulation.metrics)];
    for (let i = 0; i < ticks && simulation.phase === 'searching'; i++) {
      simulation.step();
      samples.push(sample(simulation.metrics));
    }
    return { strategy, samples, phase: simulation.phase };
  });
}
