import { Simulation, defaults, type Blueprint, type Scenario } from '../../../packages/core/src/index.ts';
import { policies, type Strategy } from '../../../packages/behaviors/src/index.ts';
import { deploy, district } from '../../../packages/scenarios/src/index.ts';
import { sample, type Config, type Trial } from '../../../packages/protocol/src/index.ts';

function scenario(config: Config): Scenario {
  const { count, seed, total = 16, map } = config;
  if (map) return deploy(map, seed, count, total);
  const city = district(seed, count);
  if (total === 16) return city;
  const plan: Blueprint = { ...city, cells: Array.from(city.terrain), targets: [], starts: [] };
  return deploy(plan, seed, count, total);
}

export function createMission(config: Config): Simulation {
  const { planner, strategy, radius, rules } = config;
  return new Simulation(scenario(config), policies[strategy], { ...defaults, ...rules, planner, radius });
}

/** Keep experiment budgets separate from the interactive mission clock. */
export function compare(config: Config, ticks = 100, record = false): Trial[] {
  const strategies: Strategy[] = ['swarm', 'independent'];
  if (config.rules?.objective === 'rescue' || config.strategy === 'coordinated') strategies.push('coordinated');
  return strategies.map(strategy => {
    const trialConfig = { ...config, rules: { ...config.rules, limit: 0 }, strategy };
    const simulation = createMission(trialConfig);
    const samples = [];
    const tracks = [];
    for (;;) {
      samples.push(sample(simulation.metrics, trialConfig, simulation.rules));
      if (record) {
        const { robots, located } = simulation.snapshot();
        tracks.push({
          positions: robots.map(r => r.at), waiting: located, carrying: robots.map(r => r.cargo !== null),
        });
      }
      if (simulation.phase !== 'searching' || simulation.metrics.tick >= ticks) break;
      simulation.step();
    }
    return { strategy, samples, phase: simulation.phase, tracks: record ? tracks : undefined };
  });
}
