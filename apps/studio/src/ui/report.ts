import type { Snapshot } from '../../../../packages/core/src/index.ts';
import type { Config, Trial } from '../../../../packages/protocol/src/index.ts';
import { button, input, element, formatNumber, percent, plannerName, strategyName } from './format.ts';

export function drawReport(config: Config, trials: Trial[]): void {
  element('third').hidden = trials.length < 3;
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
    const color = t.strategy === 'coordinated' ? '#ffc377' : t.strategy === 'swarm' ? '#71f0c1' : '#89b3ff';
    const points = t.samples.map(p => `${x(p.tick).toFixed(1)},${y(p.coverage).toFixed(1)}`).join(' ');
    const end = t.samples[t.samples.length - 1];
    const dash = t.strategy === 'coordinated' ? 'stroke-dasharray="2 3"' : t.strategy === 'swarm' ? '' : 'stroke-dasharray="6 4"';
    return `<polyline fill="none" stroke="${color}" stroke-width="2.5" ${dash} points="${points}"/>
      <circle cx="${x(end.tick)}" cy="${y(end.coverage)}" r="4" fill="${color}"/>`;
  });
  element('chart').innerHTML = `<svg role="img" aria-label="Percentage of reachable area covered from tick 0 to 100" viewBox="0 0 ${w} ${h}">${grid}${paths.join('')}</svg>`;
  element('rows').innerHTML = trials.map(t => {
    const p = t.samples[t.samples.length - 1];
    return `<tr><td>${strategyName(t.strategy)}</td><td>${p.tick}</td><td>${percent(p.coverage)}</td>
      <td>${p.found} / ${p.total}</td><td>${p.safe}</td><td>${formatNumber(p.moves)}</td>
      <td>${formatNumber(p.revisits)}</td><td>${p.conflicts}</td>
      <td>${t.strategy === 'coordinated' ? p.waits : '—'}</td><td>${t.strategy === 'coordinated' ? p.yields : '—'}</td>
      <td>${t.phase === 'evacuated' ? 'Evacuated' : t.phase === 'located' ? 'All found' : t.phase === 'blocked' ? 'Blocked' : 'Budget used'}</td></tr>`;
  }).join('');
}

/** Scrub deterministic trials with a common clock. Finished teams hold their last frame. */
export function playback(trials: Trial[], start: Snapshot): () => void {
  const range = input('compare-time');
  const play = button('sync');
  let timer = 0;
  function draw() {
    const t = range.valueAsNumber;
    element('paired').textContent = 'Tick ' + t;
    for (const trial of trials) {
      const id = trial.strategy;
      const canvas = element<HTMLCanvasElement>(id);
      const ctx = canvas.getContext('2d')!;
      const i = Math.min(t, trial.samples.length - 1);
      const m = trial.samples[i];
      const track = trial.tracks?.[i];
      if (!track) continue;
      const k = 10;
      canvas.width = start.width * k;
      canvas.height = start.height * k;
      function tile(cell: number, color: string, inset = 0) {
        ctx.fillStyle = color;
        ctx.fillRect(cell % start.width * k + inset, Math.floor(cell / start.width) * k + inset,
          k - inset * 2, k - inset * 2);
      }
      start.terrain.forEach((kind, c) => { if (kind === 2) tile(c, '#304659'); });
      if (start.base !== null) tile(start.base, '#5389ff', -3);
      for (const c of track.waiting) tile(c, '#ffbd68', -1);
      track.positions.forEach((c, j) => tile(c, track.carrying[j] ? '#ffd88d' :
        id === 'coordinated' ? '#ffc377' : id === 'swarm' ? '#71f0c1' : '#89b3ff', -2));
      element(id + '-stat').textContent = 'T' + m.tick + ' · ' + m.found + ' found · ' + m.safe +
        ' safe · ' + m.revisits + ' revisits';
    }
  }
  function stop() {
    clearInterval(timer);
    timer = 0;
    play.textContent = 'Play all';
  }
  range.value = '0';
  range.oninput = () => { stop(); draw(); };
  play.onclick = () => {
    if (timer) return stop();
    if (range.valueAsNumber === 100) range.valueAsNumber = 0;
    timer = window.setInterval(() => {
      range.valueAsNumber++;
      draw();
      if (range.valueAsNumber >= 100) stop();
    }, 95);
    play.textContent = 'Pause';
  };
  draw();
  return stop;
}
