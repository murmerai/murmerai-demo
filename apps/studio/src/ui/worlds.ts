import type { Blueprint, Snapshot } from '../../../../packages/core/src/index.ts';
import { connectedCells, deploy, district, landscape, passingLane, streetDrill, type Landscape } from '../../../../packages/scenarios/src/index.ts';
import type { Config } from '../../../../packages/protocol/src/index.ts';
import { openWorld } from '../world/import.ts';
import { streetLayers } from './layers.ts';
import { stroke } from './gestures.ts';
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
  const starts = new Set(map.starts);
  map.cells.forEach((c, i) => {
    ctx.fillStyle = i === map.base ? '#89b3ff' : pins.has(i) ? '#ffb84d' : starts.has(i) ? '#6ee9ce' :
      (map.geography?.surface[i] ?? 0) >= 2 ? '#14222e' : c === 2 ? '#42596c' :
      !connected.has(i) ? '#733c4b' : map.geography?.surface[i] === 1 ? '#6ee9ce' : '#0a2028';
    ctx.fillRect(i % map.width * 4, Math.floor(i / map.width) * 4, 4, 4);
  });
  element('map-note').textContent = map.name + ' · ' + map.width + ' × ' + map.height + ' · ' +
    connected.size + ' connected cells' + (starts.size ? ' · ' + starts.size + ' agents' : '') +
    (pins.size ? ' · ' + pins.size + ' pins' : '');
}

export function configure(get: () => Config, apply: (config: Config) => void, pause: () => void): void {
  const dialog = element<HTMLDialogElement>('config-dialog');
  const form = element<HTMLFormElement>('form');
  let reader: Awaited<ReturnType<typeof openWorld>> | undefined;
  let choice = 'district';
  let appliedConfig = get();
  let selectedLandscape = 'district';
  let selection = 0;
  let placementKey = '';
  let draftStarts: number[] = [];
  let draftTargets: number[] = [];
  let placementMap: Blueprint | undefined;
  let paintable = new Set<number>();
  const previewCanvas = element<HTMLCanvasElement>('preview');
  const placement = select('setup-placement');
  const pending = new Set<number>();
  let placing = false;
  let lastCell = -1;
  const layers = streetLayers(refresh);
  const placementNote = element('placement-note');

  function key(map: Blueprint): string {
    return JSON.stringify([
      map.name, map.width, map.height, map.cells, map.geography?.surface ?? null,
      map.starts ?? null, map.targets ?? null, map.base ?? null,
    ]);
  }

  function editableMap(map: Blueprint): Blueprint {
    const signature = key(map);
    if (signature !== placementKey) {
      placementKey = signature;
      draftStarts = [...(map.starts ?? [])];
      draftTargets = [...(map.targets ?? [])];
    }
    placementMap = {
      ...map,
      starts: draftStarts.length ? [...draftStarts] : undefined,
      targets: draftTargets.length ? [...draftTargets] : undefined,
    };
    paintable = new Set(connectedCells(map));
    return placementMap;
  }

  function restoreAppliedMap(): void {
    layers.reset();
    reader = choice === 'custom' && appliedConfig.map ?
      { kind: 'grid', read: () => appliedConfig.map! } : undefined;
  }

  function reject(error: unknown): void {
    element('map-note').textContent = error instanceof Error ? error.message : 'Unable to load this map';
    button('apply').disabled = true;
  }

  function cellAt(event: PointerEvent): number | undefined {
    if (!placementMap) return;
    const rect = previewCanvas.getBoundingClientRect();
    const scale = Math.min(rect.width / previewCanvas.width, rect.height / previewCanvas.height);
    if (!scale) return;
    const width = previewCanvas.width * scale, height = previewCanvas.height * scale;
    const x = Math.floor((event.clientX - rect.left - (rect.width - width) / 2) * placementMap.width / width);
    const y = Math.floor((event.clientY - rect.top - (rect.height - height) / 2) * placementMap.height / height);
    if (x < 0 || y < 0 || x >= placementMap.width || y >= placementMap.height) return;
    return x + y * placementMap.width;
  }

  function paintAt(event: PointerEvent): void {
    const cell = cellAt(event);
    if (cell === undefined || !placementMap) { lastCell = -1; return; }
    const cells = lastCell < 0 ? [cell] : stroke(lastCell, cell, placementMap.width);
    cells.forEach(value => pending.add(value));
    lastCell = cell;
  }

  function commitPlacement(): void {
    placing = false;
    const map = placementMap;
    const tool = placement.value;
    if (!map || !pending.size || (tool !== 'agent' && tool !== 'person')) {
      pending.clear();
      return;
    }
    const current = tool === 'agent' ? draftStarts : draftTargets;
    const occupied = new Set([...draftStarts, ...draftTargets, ...(map.base === undefined ? [] : [map.base])]);
    const maximum = tool === 'agent' ? 200 : 128;
    let added = 0;
    let full = false;
    for (const cell of pending) {
      if (!paintable.has(cell) || occupied.has(cell)) continue;
      if (current.length >= maximum) { full = true; break; }
      current.push(cell);
      occupied.add(cell);
      added++;
    }
    pending.clear();
    if (!added) {
      placementNote.textContent = 'Drag over distinct, connected open streets to place markers.';
      return;
    }
    placementNote.textContent = `Added ${added} ${tool === 'agent' ? 'agent' : 'survivor'}${added === 1 ? '' : 's'}.` +
      (full ? ` Maximum ${maximum} reached.` : '');
    refresh();
  }

  function syncPlacement(): void {
    const active = placement.value !== 'none';
    previewCanvas.dataset.placementTool = placement.value;
    previewCanvas.classList.toggle('paint', active);
    previewCanvas.style.touchAction = active ? 'none' : '';
    placementNote.textContent = active ?
      `Drag across connected open streets. Each cell places one ${placement.value === 'agent' ? 'agent' : 'survivor'}.` :
      'Choose Agents or Survivors, then drag across connected open streets. Each cell places one.';
  }

  placement.onchange = syncPlacement;
  syncPlacement();
  previewCanvas.onpointerdown = event => {
    if (!event.isPrimary || placement.value === 'none') return;
    event.preventDefault();
    placing = true;
    lastCell = -1;
    previewCanvas.setPointerCapture(event.pointerId);
    paintAt(event);
  };
  previewCanvas.onpointermove = event => {
    if (placing && event.isPrimary) paintAt(event);
  };
  previewCanvas.onpointerup = event => {
    if (!placing || !event.isPrimary) return;
    paintAt(event);
    commitPlacement();
  };
  previewCanvas.onpointercancel = commitPlacement;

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
      const source = kind === 'passing' ? passingLane() : kind === 'drill' ? streetDrill() : kind === 'custom' ? reader && layers.read(reader)
        : kind === 'district' ? undefined : landscape(kind as Landscape, seed);
      if (kind === 'custom' && !source) {
        element('preview').hidden = true;
        throw new Error('Choose a map file to preview it locally');
      }
      element('preview').hidden = false;
      const generated = source ? undefined : district(seed, input('count').valueAsNumber);
      const base = source ?? {
        name: generated!.name, width: generated!.width, height: generated!.height,
        cells: Array.from(generated!.terrain),
      };
      const raw = editableMap(base);
      if (raw.targets?.length) {
        input('total').valueAsNumber = raw.targets.length;
        input('total').readOnly = true;
      }
      if (raw.starts?.length) {
        input('count').valueAsNumber = raw.starts.length;
        input('count').readOnly = true;
      }
      const count = input('count').valueAsNumber;
      const total = input('total').valueAsNumber;
      const previousRules = appliedConfig.rules ?? {};
      preview(raw);
      if (kind === 'drill' && select('objective').value === 'rescue') {
        element('map-note').textContent += ' · 5 ticks per transfer';
      }
      deploy(raw, seed, count, total);
      button('apply').disabled = false;
      return {
        seed, count, total,
        map: kind === 'district' && !raw.starts?.length && !raw.targets?.length ? undefined : raw,
        radius: input('radius').valueAsNumber,
        planner: select('planner').value as Config['planner'], strategy: select('strategy').value as Config['strategy'],
        rules: {
          ...previousRules,
          objective: select('objective').value === 'survey' ? 'survey' : 'rescue',
          limit: input('initial-limit').valueAsNumber,
          radio: input('initial-radio').valueAsNumber,
          handling: input('initial-handling').valueAsNumber,
        },
      };
    } catch (error) { reject(error); return undefined; }
  }

  button('configure').onclick = () => {
    pause();
    const config = get();
    appliedConfig = config;
    if (!config.map) choice = 'district';
    restoreAppliedMap();
    input('seed').valueAsNumber = config.seed;
    input('count').valueAsNumber = config.count;
    input('total').valueAsNumber = config.total ?? 16;
    input('radius').valueAsNumber = config.radius;
    select('strategy').value = config.strategy;
    select('planner').value = config.planner;
    select('objective').value = config.rules?.objective ?? 'survey';
    select('landscape').value = config.map ? choice : 'district';
    input('initial-radio').valueAsNumber = config.rules?.radio ?? 12;
    input('initial-limit').valueAsNumber = config.rules?.limit ?? 0;
    input('initial-handling').valueAsNumber = config.rules?.handling ?? 0;
    placement.value = 'none';
    syncPlacement();
    selectedLandscape = select('landscape').value;
    input('upload').value = '';
    refresh();
    dialog.showModal();
  };
  form.oninput = event => {
    const field = event.target;
    if (field === select('landscape') && select('landscape').value !== selectedLandscape) {
      placementKey = '';
      if (select('landscape').value === 'drill') input('initial-handling').value = '5';
      else if (selectedLandscape === 'drill') input('initial-handling').value = '0';
      selectedLandscape = select('landscape').value;
    }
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
    placementKey = '';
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
  dialog.onclose = () => {
    selection++;
    placementKey = '';
    draftStarts = [];
    draftTargets = [];
    placementMap = undefined;
    restoreAppliedMap();
  };
  form.onsubmit = event => {
    event.preventDefault();
    const config = refresh();
    if (!config) return;
    choice = select('landscape').value;
    appliedConfig = config;
    reader = choice === 'custom' && config.map ? { kind: 'grid', read: () => config.map! } : undefined;
    dialog.close();
    apply(config);
  };
}
