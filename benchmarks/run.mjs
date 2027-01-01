import { writeFileSync } from 'node:fs';
import { initial } from '../packages/protocol/src/index.ts';
import { compare } from '../apps/studio/src/mission.ts';

const budget = 100;
const seeds = Array.from({ length: 10 }, (_, i) => i + 1);
const rows = [];
for (const seed of seeds) {
  for (const trial of compare({ ...initial, seed }, budget)) {
    const m = trial.samples.at(-1);
    rows.push({
      seed, strategy: trial.strategy, planner: initial.planner, agents: initial.count,
      radius: initial.radius, budget, tick: m.tick, found: m.found,
      covered: m.covered, accessible: m.accessible, coverage_pct: m.coverage.toFixed(3),
      moves: m.moves, revisits: m.revisits, conflicts: m.conflicts,
      outcome: trial.phase === 'located' ? 'located' : 'budget',
    });
  }
}

const csv = [Object.keys(rows[0]).join(','), ...rows.map(row => Object.values(row).join(','))].join('\n') + '\n';
if (process.argv.includes('--save')) {
  writeFileSync(new URL('./reference.csv', import.meta.url), csv);
}
console.log('Mean endpoint values across ' + seeds.length + ' paired seeds, up to ' + budget + ' ticks');
const means = ['swarm', 'independent'].map(strategy => {
  const group = rows.filter(row => row.strategy === strategy);
  const mean = field => (group.reduce((sum, row) => sum + Number(row[field]), 0) / group.length).toFixed(2);
  return {
    strategy, found: mean('found'), coverage_pct: mean('coverage_pct'),
    moves: mean('moves'), revisits: mean('revisits'), all_found: group.filter(r => r.outcome === 'located').length,
  };
});
console.table(means);
