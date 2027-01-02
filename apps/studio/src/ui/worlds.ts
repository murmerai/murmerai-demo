import type { Blueprint, Snapshot } from '../../../../packages/core/src/index.ts';
import { connectedCells, deploy, district, landscape, passingLane, streetDrill, type Landscape } from '../../../../packages/scenarios/src/index.ts';
import type { Config } from '../../../../packages/protocol/src/index.ts';
import { openWorld } from '../world/import.ts';
import { streetLayers } from './layers.ts';
import { button, element, input, select } from './format.ts';

export function saveWorld(frame: Snapshot): void {
  const { name, terrain, base, width, height } = frame;
  const map: Blueprint = { name, width, height, geography: frame.geography, cells: [...terrain], base: base ?? undefined };
  const anchor = document.createElement('a');
  anchor.download = 'murmur-world-' + frame.seed + '.json';
  anchor.href = URL.createObjectURL(new Blob([JSON.stringify(map)], { type: 'application/json' }));
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 1500);
}

function preview(map: Blueprint): void {
  const canvas = element<HTMLCanvasElement>('preview');
  const ctx = canvas.getContext('2d')!;
  canvas.width = map.width * 4;
  canvas.height = map.height * 4;
  const connected = new Set(connectedCells(map));
  const pins = new Set(map.targets);
  map.cells.forEach((c, i) => {
    ctx.fillStyle = i === map.base ? '#89b3ff' : pins.has(i) ? '#ffb84d' :
      (map.geography?.surface[i] ?? 0) >= 2 ? '#14222e' : c === 2 ? '#42596c' :
      !connected.has(i) ? '#733c4b' : map.geography?.surface[i] === 1 ? '#6ee9ce' : '#0a2028';
    ctx.fillRect(i % map.width * 4, Math.floor(i / map.width) * 4, 4, 4);
  });
  element('map-note').textContent = map.name + ' · ' + map.width + ' × ' + map.height + ' · ' +
    connected.size + ' connected cells' + (pins.size ? ' · ' + pins.size + ' pins' : '');
}

export function configure(get: () => Config, apply: (config: Config, passing: boolean) => void, pause: () => void): void {
  const dialog = element<HTMLDialogElement>('config-dialog');
  const form = element<HTMLFormElement>('form');
  let reader: Awaited<ReturnType<typeof openWorld>> | undefined;
  let choice = 'district';
  let selection = 0;
  const layers = streetLayers(refresh);

  function reject(error: unknown): void {
    element('map-note').textContent = error instanceof Error ? error.message : 'Unable to load this map';
    button('apply').disabled = true;
  }

  function refresh(): Config | undefined {
    const kind = select('landscape').value;
    if (kind !== 'custom') layers.cancel();
    if (layers.busy()) return;
    element('importer').hidden = kind !== 'custom';
    const seed = input('seed').valueAsNumber;
    input('total').readOnly = input('count').readOnly = false;
    try {
      const vector = kind === 'custom' && reader?.kind === 'vector';
      element('vector-options').hidden = !vector;
      element('preview').classList.toggle('pick', vector);
      input('threshold').disabled = input('invert').disabled = vector;
      const raw = kind === 'passing' ? passingLane() : kind === 'drill' ? streetDrill() : kind === 'custom' ? reader && layers.read(reader)
        : kind === 'district' ? undefined : landscape(kind as Landscape, seed);
      if (kind === 'custom' && !raw) {
        element('preview').hidden = true;
        throw new Error('Choose a map file to preview it locally');
      }
      element('preview').hidden = false;
      if (raw?.targets?.length) {
        input('total').valueAsNumber = raw.targets.length;
        input('total').readOnly = true;
      }
      if (raw?.starts?.length) {
        input('count').valueAsNumber = raw.starts.length;
        input('count').readOnly = true;
      }
      const count = input('count').valueAsNumber;
      const total = input('total').valueAsNumber;
      if (raw) {
        preview(raw);
        if (kind === 'drill' && select('objective').value === 'rescue') {
          element('map-note').textContent += ' · 5 ticks per transfer';
        }
        deploy(raw, seed, count, total);
      } else {
        const { width, height, name, terrain } = district(seed, count);
        preview({ width, height, name, cells: Array.from(terrain) });
      }
      button('apply').disabled = false;
      return {
        seed, count, total, map: raw, radius: input('radius').valueAsNumber,
        planner: select('planner').value as Config['planner'], strategy: select('strategy').value as Config['strategy'],
        rules: { objective: select('objective').value === 'survey' ? 'survey' : 'rescue', limit: 0, radio: 12,
          handling: kind === 'drill' ? 5 : 0 },
      };
    } catch (error) { reject(error); return undefined; }
  }

  button('configure').onclick = () => {
    pause();
    const config = get();
    input('seed').valueAsNumber = config.seed;
    input('count').valueAsNumber = config.count;
    input('total').valueAsNumber = config.total ?? 16;
    input('radius').valueAsNumber = config.radius;
    select('strategy').value = config.strategy;
    select('planner').value = config.planner;
    select('objective').value = config.rules?.objective ?? 'survey';
    select('landscape').value = config.map ? choice : 'district';
    if (config.map && choice === 'custom' && !reader) reader = { kind: 'grid', read: () => config.map! };
    input('upload').value = '';
    refresh();
    dialog.showModal();
  };
  form.oninput = event => {
    const field = event.target;
    if (field === select('landscape') && select('landscape').value === 'passing') {
      select('objective').value = 'rescue';
      select('strategy').value = 'coordinated';
      input('radius').value = '3';
    }
    if (field instanceof HTMLElement && ['upload', 'road-file', 'latitude', 'longitude', 'km'].includes(field.id)) return;
    refresh();
  };
  input('upload').onchange = async () => {
    const file = input('upload').files?.[0];
    if (!file) return;
    layers.reset();
    const id = ++selection;
    reader = undefined;
    element('preview').hidden = true;
    element('vector-options').hidden = true;
    button('apply').disabled = true;
    try {
      const adapter = await openWorld(file);
      if (selection === id) { reader = adapter; refresh(); }
    } catch (error) { if (selection === id) reject(error); }
  };
  dialog.onclose = () => { selection++; layers.cancel(); };
  form.onsubmit = event => {
    event.preventDefault();
    const config = refresh();
    if (!config) return;
    choice = select('landscape').value;
    dialog.close();
    apply(config, choice === 'passing' && config.strategy === 'coordinated');
  };
}
