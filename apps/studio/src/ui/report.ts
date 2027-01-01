import type { Config, Trial } from '../../../../packages/protocol/src/index.ts';
import { element, formatNumber, percent, plannerName, strategyName } from './format.ts';

export function drawReport(config: Config, trials: Trial[]): void {
  element('conditions').textContent = [
    `Seed ${config.seed}`, `${config.count} agents`, `Radius ${config.radius}`,
    plannerName(config.planner), '100-tick budget',
  ].join('   /   ');
  element('series').innerHTML = trials.map(t => `<span><i></i>${strategyName(t.strategy)}</span>`).join('');
  const w = Math.max(320, Math.round(element('chart').clientWidth));
  const h = Math.round(Math.min(345, Math.max(220, w / 3.5)));
  const x = (tick: number) => 44 + (w - 66) * tick / 100;
  const y = (pct: number) => h - 33 - (h - 52) * pct / 100;
  const grid = [0, 25, 50, 75, 100].map(value => `
    <path d="M44 ${y(value)}H${x(100)}" stroke="#2e414e" stroke-dasharray="3 4"/>
    <text x="36" y="${y(value) + 4}" text-anchor="end">${value}%</text>
    <text x="${x(value)}" y="${h - 8}" text-anchor="middle">${value}</text>`).join('');
  const paths = trials.map(t => {
    const color = t.strategy === 'swarm' ? '#71f0c1' : '#89b3ff';
    const points = t.samples.map(p => `${x(p.tick).toFixed(1)},${y(p.coverage).toFixed(1)}`).join(' ');
    const end = t.samples[t.samples.length - 1];
    const dash = t.strategy === 'swarm' ? '' : 'stroke-dasharray="6 4"';
    return `<polyline fill="none" stroke="${color}" stroke-width="2.5" ${dash} points="${points}"/>
      <circle cx="${x(end.tick)}" cy="${y(end.coverage)}" r="4" fill="${color}"/>`;
  });
  element('chart').innerHTML = `<svg role="img" aria-label="Percentage of reachable area covered from tick 0 to 100" viewBox="0 0 ${w} ${h}">${grid}${paths.join('')}</svg>`;
  element('rows').innerHTML = trials.map(t => {
    const p = t.samples[t.samples.length - 1];
    return `<tr><td>${strategyName(t.strategy)}</td><td>${p.tick}</td><td>${percent(p.coverage)}</td>
      <td>${p.found} / ${p.total}</td><td>${formatNumber(p.moves)}</td>
      <td>${formatNumber(p.revisits)}</td><td>${t.phase === 'located' ? 'All found' : 'Budget used'}</td></tr>`;
  }).join('');
}
