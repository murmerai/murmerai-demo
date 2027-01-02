import { initial, rescue, tickPeriod, type Config, type Response, type Trial } from '../../../packages/protocol/src/index.ts';
import type { Edit } from '../../../packages/core/src/index.ts';
import { connect } from './transport.ts';
import { MapView } from './render/map.ts';
import type { Layer } from './render/terrain.ts';
import { button, download, element, input, select } from './ui/format.ts';
import { icon, mountIcons } from './ui/icons.ts';
import { updatePanels } from './ui/inspector.ts';
import { showTrace } from './ui/trace-dialog.ts';
import { drawReport, playback } from './ui/report.ts';
import { presentation } from './ui/tour.ts';
import { configure, saveWorld } from './ui/worlds.ts';
import { liveControls, soundEffects } from './ui/live.ts';
import { gestures } from './ui/gestures.ts';

export function start(workerUrl: string): void {
  mountIcons();
  const send = connect(workerUrl, receive);
  const view = new MapView(element<HTMLCanvasElement>('world'));
  const effects = soundEffects();
  let config: Config = { ...rescue, strategy: 'coordinated' };
  let frame: Extract<Response, { type: 'frame' }> | undefined;
  let trials: Trial[] = [];
  let reporting = false;
  let stopPlayback: (() => void) | undefined;
  let toast = 0;
  let scrubbing = false;
  let panelTime = -Infinity;
  const layer = () => select('layer').value as Layer;
  const speed = () => Number(select('speed').value);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const pause = () => send({ type: 'pause' });
  const play = () => send({ type: 'play', speed: speed() });
  const change = (edit: Edit) => send({ type: 'edit', edit });
  const snapshot = () => frame!.snapshot;
  const focus = (id: number) => send({ type: 'focus', id });
  const resetView = gestures(view, snapshot, change, focus);
  const clock = input('time');
  const activeConfig = (): Config => {
    const rules = frame?.snapshot.rules;
    return rules ? { ...config, rules, planner: rules.planner, radius: rules.radius } : config;
  };

  function load(preview = 0, next: Config = config): void {
    config = next;
    resetView();
    frame = undefined;
    send({ type: 'load', config, preview });
    if (preview && config.rules?.objective === 'rescue') focus(Math.min(11, config.count - 1));
  }

  const motion = select('motion');
  const smoothing = () => motion.value === 'smooth' || (motion.value === 'auto' && !reduced.matches);
  const period = () => frame?.playing && smoothing() ? tickPeriod(speed()) : 0;
  motion.onchange = () => draw();
  reduced.onchange = () => draw();

  function draw(force = true, settling = false) {
    if (!frame || reporting) return;
    view.render(frame.snapshot, layer(), settling && smoothing() ? tickPeriod(speed()) : period());
    const now = performance.now();
    if (force || !frame.playing || now - panelTime >= 120) {
      updatePanels(frame.snapshot, config, frame.playing, frame.history);
      panelTime = now;
    }
    element('tick').textContent = String(frame.snapshot.metrics.tick).padStart(3, '0');
    if (!scrubbing) {
      clock.max = String(frame.end);
      clock.valueAsNumber = frame.snapshot.metrics.tick;
      element('time-label').textContent = clock.value + ' / ' + frame.end;
    }
  }

  function receive(data: Response): void {
    switch (data.type) {
      case 'notice':
        clearTimeout(toast);
        element('notice').hidden = false;
        element('notice').textContent = data.message;
        toast = window.setTimeout(() => { element('notice').hidden = true; }, 3400);
        break;
      case 'error':
        element('failure').hidden = false;
        element('failure').textContent = data.message;
        button('play').disabled = true;
        break;
      case 'frame': {
        const force = frame?.playing !== data.playing || frame?.snapshot.focus.id !== data.snapshot.focus.id;
        const settling = frame?.playing && !data.playing && data.snapshot.phase !== 'searching' &&
          data.snapshot.metrics.tick === frame.snapshot.metrics.tick + 1;
        effects(frame?.snapshot, data.snapshot, data.playing && !reporting);
        frame = data;
        draw(force, settling);
        break;
      }
      case 'comparison':
        trials = data.trials;
        if (reporting) {
          drawReport(data.config, trials);
          stopPlayback = playback(trials, data.start);
          button('sync').disabled = false;
          button('rerun').disabled = false;
          button('export').disabled = false;
        }
    }
  }

  button('play').onclick = () => {
    if (frame?.playing) return pause();
    if (frame?.snapshot.phase === 'timeout') change({ kind: 'tune', rules: { limit: 0 } });
    else if (frame?.snapshot.phase !== 'searching') load(0, activeConfig());
    play();
  };
  button('step').onclick = () => send({ type: 'step' });
  button('reset').onclick = () => load(0, activeConfig());
  button('disable').onclick = () => send({ type: 'disable' });
  select('speed').onchange = () => { if (frame?.playing) play(); };
  select('robot').onchange = () => focus(Number(select('robot').value));
  function displayLayer() {
    if (frame) view.render(snapshot(), layer(), period());
    element('surface-key').textContent = { private: 'Known', team: 'Explored', scent: 'Signal', radio: 'Explored', traffic: 'Explored' }[layer()];
  }
  select('layer').onchange = displayLayer;
  button('links').onclick = () => {
    select('layer').value = 'radio';
    displayLayer();
    element('map-panel').scrollIntoView({ block: 'center' });
  };
  clock.onkeydown = event => {
    if (event.key !== 'Home' && event.key !== 'End') return;
    event.preventDefault();
    scrubbing = false;
    send({ type: 'seek', tick: event.key === 'Home' ? 0 : Number(clock.max) });
  };
  clock.oninput = () => {
    if (!scrubbing && frame?.playing) pause();
    scrubbing = true;
    element('time-label').textContent = clock.value + ' / ' + clock.max;
  };
  clock.onchange = () => { scrubbing = false; send({ type: 'seek', tick: clock.valueAsNumber }); };
  button('latest').onclick = () => send({ type: 'seek', tick: Number(clock.max) });
  button('save-world').onclick = () => saveWorld(snapshot());
  const panel = element('map-panel');
  button('expand').onclick = () => {
    const expanded = panel.classList.toggle('expanded');
    button('expand').innerHTML = icon(expanded ? 'close' : 'expand');
    button('expand').setAttribute('aria-label', expanded ? 'Restore map' : 'Expand map');
  };
  button('trace').onclick = () => { pause(); if (frame) showTrace(snapshot()); };
  button('guide').onclick = () => { pause(); element<HTMLDialogElement>('guide-dialog').showModal(); };
  button('lesson').onclick = () => {
    config = initial;
    select('layer').value = 'private';
    displayLayer();
    button('flat').click();
    load(24);
    panel.scrollIntoView({ block: 'center' });
  };
  for (const close of document.querySelectorAll<HTMLButtonElement>('.close')) {
    close.onclick = () => close.closest('dialog')?.close();
  }
  presentation(pause);
  button('review').onclick = () => send({ type: 'seek', tick: snapshot().metrics.tick - 1 });
  configure(activeConfig, next => { config = next;
    if (next.map?.name === 'Passing Lane') {
      select('layer').value = 'traffic';
      button('flat').click();
    }
    load();
    displayLayer(); }, pause);
  liveControls(snapshot, change);
  function runComparison(): void {
    stopPlayback?.();
    button('export').disabled = true;
    button('rerun').disabled = true;
    button('sync').disabled = true;
    element('chart').textContent = 'Running fresh missions…';
    element('rows').replaceChildren();
    trials = [];
    send({ type: 'compare', config: activeConfig() });
  }
  function navigate(report: boolean): void {
    if (reporting === report) return;
    reporting = report;
    button('simulation').setAttribute('aria-pressed', String(!report));
    button('experiments').setAttribute('aria-pressed', String(report));
    element('lab').hidden = report;
    element('report').hidden = !report;
    if (report) runComparison();
    else { stopPlayback?.(); draw(); }
  }
  button('simulation').onclick = () => navigate(false);
  button('experiments').onclick = () => navigate(true);
  button('rerun').onclick = runComparison;
  window.addEventListener('resize', () => { if (reporting && trials.length) drawReport(activeConfig(), trials); });
  button('export').onclick = () => {
    if (reporting) download(activeConfig(), trials);
    else if (frame) download(activeConfig(), [{ strategy: config.strategy, samples: frame.history }]);
  };
  document.addEventListener('keydown', event => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || document.querySelector('dialog[open]') || reporting) return;
    if (event.code === 'Escape' && panel.classList.contains('expanded')) button('expand').click();
    if (event.target instanceof HTMLSelectElement || event.target instanceof HTMLInputElement) return;
    if (event.code === 'Space' && event.target instanceof HTMLButtonElement && event.target !== button('play')) return;
    const shortcut = new Map([['Space', 'play'], ['KeyN', 'step'], ['KeyR', 'reset'], ['KeyF', 'expand'], ['KeyC', 'follow']]);
    const id = shortcut.get(event.code);
    if (id) { event.preventDefault(); button(id).click(); }
  });
  load(24);
}
