import { initial, type Config, type Response, type Trial } from '../../../packages/protocol/src/index.ts';
import { connect } from './transport.ts';
import { MapView } from './render/map.ts';
import type { Layer } from './render/terrain.ts';
import { button, download, element, input, plannerName, select, strategyName } from './ui/format.ts';
import { icon, mountIcons } from './ui/icons.ts';
import { updatePanels } from './ui/inspector.ts';
import { showTrace } from './ui/trace-dialog.ts';
import { drawReport } from './ui/report.ts';

export function start(workerUrl: string): void {
  mountIcons();
  const send = connect(workerUrl, receive);
  const canvas = element<HTMLCanvasElement>('world');
  const view = new MapView(canvas);
  let config: Config = { ...initial };
  let frame: Extract<Response, { type: 'frame' }> | undefined;
  let trials: Trial[] = [];
  let reporting = false;
  const layer = () => select('layer').value as Layer;
  const speed = () => Number(select('speed').value);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const pause = () => send({ type: 'pause' });
  const play = () => send({ type: 'play', speed: speed() });

  function load(preview = 0): void {
    element('configuration').textContent = [
      strategyName(config.strategy), plannerName(config.planner), `Seed ${config.seed}`,
    ].join('  ·  ');
    send({ type: 'load', config, preview });
  }

  function fail(message: string): void {
    element('failure').hidden = false;
    element('failure').textContent = message;
    button('play').disabled = true;
  }

  function receive(data: Response): void {
    switch (data.type) {
      case 'error':
        fail(data.message);
        return;
      case 'frame': {
        const moving = data.playing && frame?.snapshot.metrics.tick !== data.snapshot.metrics.tick;
        frame = data;
        if (reporting) return;
        const duration = moving && !reduced.matches ? 170 / speed() : 0;
        view.render(data.snapshot, layer(), duration);
        updatePanels(data.snapshot, config, data.playing, data.history);
        return;
      }
      case 'comparison':
        trials = data.trials;
        if (reporting) {
          drawReport(data.config, trials);
          button('rerun').disabled = false;
          button('export').disabled = false;
        }
    }
  }

  button('play').onclick = () => {
    if (frame?.playing) return pause();
    if (frame?.snapshot.phase !== 'searching') load();
    play();
  };
  button('step').onclick = () => send({ type: 'step' });
  button('reset').onclick = () => load();
  button('disable').onclick = () => send({ type: 'disable' });
  select('speed').onchange = () => { if (frame?.playing) play(); };
  select('robot').onchange = () => send({ type: 'focus', id: Number(select('robot').value) });
  select('layer').onchange = () => {
    if (frame) view.render(frame.snapshot, layer());
    element('surface-key').textContent = { private: 'Known', team: 'Explored', scent: 'Signal' }[layer()];
  };
  canvas.onclick = event => {
    const { robot } = view.hit(event);
    if (robot !== undefined) send({ type: 'focus', id: robot });
  };
  canvas.onmousemove = event => {
    const { x, y, robot } = view.hit(event);
    canvas.style.cursor = robot === undefined ? 'crosshair' : 'pointer';
    const inside = frame && x >= 0 && x < frame.snapshot.width && y >= 0 && y < frame.snapshot.height;
    element('coordinate').textContent = inside ? `X ${x}   Y ${y}` : '';
  };
  canvas.onmouseleave = () => { element('coordinate').textContent = ''; };
  const panel = element('map-panel');
  button('expand').onclick = () => {
    const expanded = panel.classList.toggle('expanded');
    button('expand').innerHTML = icon(expanded ? 'close' : 'expand');
    button('expand').setAttribute('aria-label', expanded ? 'Restore map' : 'Expand map');
  };

  const dialog = element<HTMLDialogElement>('config-dialog');
  const guide = element<HTMLDialogElement>('guide-dialog');
  button('trace').onclick = () => {
    pause();
    if (frame) showTrace(frame.snapshot);
  };
  button('guide').onclick = () => { pause(); guide.showModal(); };
  button('configure').onclick = () => {
    pause();
    input('seed').valueAsNumber = config.seed;
    input('radius').valueAsNumber = config.radius;
    input('count').valueAsNumber = config.count;
    select('strategy').value = config.strategy;
    select('planner').value = config.planner;
    dialog.showModal();
  };
  for (const close of document.querySelectorAll<HTMLButtonElement>('.close')) {
    close.onclick = () => close.closest('dialog')?.close();
  }
  element<HTMLFormElement>('form').onsubmit = event => {
    event.preventDefault();
    config = {
      seed: input('seed').valueAsNumber, radius: input('radius').valueAsNumber,
      count: input('count').valueAsNumber, strategy: select('strategy').value as Config['strategy'],
      planner: select('planner').value as Config['planner'],
    };
    dialog.close();
    load();
  };

  function runComparison(): void {
    button('export').disabled = true;
    button('rerun').disabled = true;
    element('chart').textContent = 'Running two fresh missions…';
    element('rows').replaceChildren();
    trials = [];
    send({ type: 'compare', config });
  }

  function navigate(report: boolean): void {
    if (reporting === report) return;
    reporting = report;
    button('simulation').setAttribute('aria-pressed', String(!report));
    button('experiments').setAttribute('aria-pressed', String(report));
    element('lab').hidden = report;
    element('report').hidden = !report;
    if (report) runComparison();
    else if (frame) {
      view.render(frame.snapshot, layer());
      updatePanels(frame.snapshot, config, frame.playing, frame.history);
    }
  }

  button('simulation').onclick = () => navigate(false);
  button('experiments').onclick = () => navigate(true);
  button('rerun').onclick = runComparison;
  window.addEventListener('resize', () => { if (reporting && trials.length) drawReport(config, trials); });
  button('export').onclick = () => {
    if (reporting) download(config, trials);
    else if (frame) download(config, [{ strategy: config.strategy, samples: frame.history }]);
  };

  document.addEventListener('keydown', event => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || document.querySelector('dialog[open]') || reporting) return;
    if (event.code === 'Escape' && panel.classList.contains('expanded')) button('expand').click();
    if (event.target instanceof HTMLSelectElement || event.target instanceof HTMLInputElement) return;
    if (event.code === 'Space' && event.target instanceof HTMLButtonElement && event.target !== button('play')) return;
    const shortcut = new Map([['Space', 'play'], ['KeyN', 'step'], ['KeyR', 'reset'], ['KeyF', 'expand']]);
    const id = shortcut.get(event.code);
    if (id) {
      event.preventDefault();
      button(id).click();
    }
  });

  load(24);
}
