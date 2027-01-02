import assert from 'node:assert/strict';
import { createMission } from '../apps/studio/src/mission.ts';
import { rescue } from '../packages/protocol/src/index.ts';
import { passingLane } from '../packages/scenarios/src/index.ts';

const runs = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 111].map(seed => ({ ...rescue, seed }));
const lane = passingLane();
const closed = structuredClone(lane);
closed.name = 'No passing bay';
closed.cells[37] = 2;
for (const map of [lane, closed]) runs.push({ ...rescue, count: 3, total: 1, map });

console.log('world,seed,strategy,ticks,safe,moves,rejected,cycles,waits,yields,mean_step_ms');
for (const config of runs) {
  for (const strategy of ['independent', 'swarm', 'coordinated']) {
    const sim = createMission({ ...config, strategy });
    const budget = config.map ? 100 : 500;
    let elapsed = 0;
    while (sim.phase === 'searching' && sim.metrics.tick < budget) {
      const start = performance.now();
      sim.step();
      elapsed += performance.now() - start;
    }
    const { name, robots, metrics: m } = sim.snapshot();
    assert.equal(new Set(robots.map(r => r.at)).size, config.count);
    console.log([name, config.seed, strategy, m.tick, m.safe, m.moves, m.conflicts,
      m.cycles, m.waits, m.yields, (elapsed / m.tick).toFixed(3)].join(','));
  }
}
