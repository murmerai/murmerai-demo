import type { Config, Sample, Trial } from '../../../../packages/protocol/src/index.ts';

export function element<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error('Missing control ' + id);
  return node as T;
}

export const select = (id: string) => element<HTMLSelectElement>(id);
export const input = (id: string) => element<HTMLInputElement>(id);
export const button = (id: string) => element<HTMLButtonElement>(id);
export const robotName = (id: number) => 'A-' + String(id + 1).padStart(2, '0');
export const plannerName = (planner: Config['planner']) => planner === 'astar' ? 'A*' : 'BFS';
export const strategyName = (strategy: Config['strategy']) => strategy === 'coordinated' ? 'Coordinated' : strategy === 'swarm' ? 'Swarm' : 'Independent';
export const percent = (value: number) => value.toFixed(1) + '%';
export const formatNumber = (value: number) => value.toLocaleString('en-US');

export function coordinate(cell: number, width: number): string {
  return `(${cell % width}, ${Math.floor(cell / width)})`;
}

export function action(from: number, to: number | undefined, width: number): string {
  if (to === undefined || to === from) return 'Wait';
  if (to % width !== from % width) return to > from ? 'Move east' : 'Move west';
  return to > from ? 'Move south' : 'Move north';
}

export function historyCsv(groups: Pick<Trial, 'strategy' | 'samples'>[]): string {
  const columns = ['seed', 'agents', 'map', 'objective', 'planner', 'radius', 'strategy', 'tick_budget',
    'radio', 'handling', 'decay', 'weight_gain', 'weight_travel', 'weight_trail', 'weight_crowd',
    'tick', 'covered', 'accessible', 'coverage_pct', 'found', 'total', 'active', 'moves', 'revisits',
    'conflicts', 'carried', 'safe', 'messages', 'traffic_waits', 'yield_moves', 'cycle_agent_ticks',
    'replanned_moves'];
  const lines = [columns.join(',')];
  const csv = (value: string | number) => '"' + String(value).replaceAll('"', '""') + '"';
  for (const { strategy, samples } of groups) {
    for (const p of samples) {
      const { settings } = p;
      lines.push([
        settings.seed, settings.agents, settings.map, settings.objective, settings.planner, settings.radius,
        settings.strategy ?? strategy, settings.limit, settings.radio, settings.handling, settings.decay,
        settings.weights.gain, settings.weights.travel, settings.weights.trail, settings.weights.crowd,
        p.tick, p.covered, p.accessible, p.coverage.toFixed(4), p.found, p.total, p.active, p.moves,
        p.revisits, p.conflicts, p.carried, p.safe, p.messages, p.waits, p.yields, p.cycles, p.reroutes,
      ].map(csv).join(','));
    }
  }
  return lines.join('\r\n') + '\r\n';
}

export function download(config: Config, groups: Pick<Trial, 'strategy' | 'samples'>[]): void {
  const file = new Blob([historyCsv(groups)], { type: 'text/csv;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = `murmur-${config.seed}-${groups.length === 1 ? 'mission' : 'comparison'}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1500);
}

export function historyPlot(samples: Sample[]): string {
  const end = samples[samples.length - 1];
  const stride = Math.ceil(samples.length / 300);
  const pts = samples.filter((p, i) => i % stride === 0 || p === end).map(p => {
    const start = samples[0].tick;
    const x = end.tick > start ? (p.tick - start) * 299 / (end.tick - start) : 0;
    return x.toFixed(1) + ',' + (60 - p.coverage * 0.58).toFixed(1);
  });
  const tail = pts[pts.length - 1].split(',');
  return `<svg viewBox="0 0 300 62" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="fill" x2="0%" y2="100%">
      <stop stop-color="#57ecc0" stop-opacity=".28"/><stop offset="1" stop-color="#57ecc0" stop-opacity="0"/>
    </linearGradient></defs>
    <path d="M0 3H300 M0 31H300 M0 60H300" stroke="#293742" stroke-dasharray="3 4"/>
    <polygon points="0,61 ${pts.join(' ')} ${tail[0]},61" fill="url(#fill)"/>
    <polyline points="${pts.join(' ')}" stroke="#71f0c1" stroke-width="2" vector-effect="non-scaling-stroke" fill="none"/>
    <circle cx="${tail[0]}" cy="${tail[1]}" r="3" fill="#71f0c1"/>
  </svg>`;
}
