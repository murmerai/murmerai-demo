import { defaults, type Edit, type Rules, type Snapshot } from '../../../../packages/core/src/index.ts';
import { button, element, input, select } from './format.ts';

export function liveControls(get: () => Snapshot, edit: (change: Edit) => void): void {
  const knobs = [
    ['handling', 'Handling (ticks)', 0, 20, 1],
    ['radius', 'Sensor range', 1, 16, 1],
    ['radio', 'Radio range', 0, 48, 1],
    ['decay', 'Trace decay', 0, 1, 0.01],
    ['gain', 'Information gain', 0, 6, 0.1],
    ['travel', 'Distance penalty', 0, 4, 0.1],
    ['trail', 'Trail avoidance', 0, 8, 0.1],
    ['crowd', 'Crowd avoidance', 0, 6, 0.05],
  ] as const;
  const dialog = element<HTMLDialogElement>('live');
  const set = (rules: Partial<Rules>) => edit({ kind: 'tune', rules });
  function sync(rules: Rules): void {
    input('t-handling').disabled = rules.objective !== 'rescue';
    select('live-planner').value = rules.planner;
    input('limit').valueAsNumber = rules.limit;
    for (const [key] of knobs) {
      const value = key === 'radius' || key === 'radio' || key === 'handling' || key === 'decay' ? rules[key] : rules.weights[key];
      input('t-' + key).valueAsNumber = value;
      element('v-' + key).textContent = String(value);
    }
  }
  element('knobs').innerHTML = knobs.map(([key, label, min, max, step]) =>
    '<label>' + label + '<input type="range" id="t-' + key + '" min="' + min + '" max="' + max +
    '" step="' + step + '"><output id="v-' + key + '"></output></label>').join('');
  for (const [key] of knobs) {
    const field = input('t-' + key);
    field.oninput = () => {
      element('v-' + key).textContent = field.value;
      if (key === 'radio' || key === 'radius' || key === 'handling' || key === 'decay') set({ [key]: field.valueAsNumber });
      else set({ weights: {
        gain: input('t-gain').valueAsNumber, travel: input('t-travel').valueAsNumber,
        crowd: input('t-crowd').valueAsNumber, trail: input('t-trail').valueAsNumber,
      } });
    };
  }
  button('tune').onclick = () => { sync(get().rules); dialog.showModal(); };
  input('limit').onchange = () => {
    if (input('limit').reportValidity()) set({ limit: input('limit').valueAsNumber || 0 });
  };
  select('live-planner').onchange = () => set({ planner: select('live-planner').value as Rules['planner'] });
  button('defaults').onclick = () => {
    const rules = { ...defaults, objective: get().rules.objective, limit: 0, radio: 12 };
    sync(rules);
    set(rules);
  };
}

export function soundEffects() {
  const toggle = button('audio');
  let enabled = false;
  const drive = element<HTMLAudioElement>('drive');
  let rolling = false;
  let last = -1000;
  drive.volume = 0.38;
  function motor(): void {
    if (!rolling || !enabled) drive.pause();
    else if (drive.paused) void drive.play().catch(() => { toggle.title = 'Enable audio in your browser'; });
  }
  const cue = (name: string) => {
    if (!enabled || performance.now() - last < 140) return;
    last = performance.now();
    const track = element<HTMLAudioElement>(name + '-cue');
    track.currentTime = 0;
    track.volume = 0.52;
    void track.play().catch(() => { toggle.title = 'Audio blocked. Enable sound in your browser.'; });
  };
  toggle.onclick = () => {
    enabled = !enabled;
    toggle.setAttribute('aria-pressed', String(enabled));
    toggle.querySelector('span')!.textContent = enabled ? 'Sound on' : 'Sound off';
    toggle.setAttribute('aria-label', enabled ? 'Mute sound' : 'Enable sound');
    motor();
    if (enabled) cue('radio');
    else document.querySelectorAll('audio').forEach(a => a.pause());
  };
  return (before: Snapshot | undefined, after: Snapshot, playing: boolean) => {
    const moving = playing && after.robots.some(r => r.active && r.at !== r.last);
    if (rolling !== moving) { rolling = moving; motor(); }
    if (!before) return;
    const a = before.metrics, b = after.metrics;
    if (b.tick < a.tick || b.tick > a.tick + 1) return;
    if (b.safe > a.safe) cue('dock');
    else if (b.carried > a.carried) cue('lift');
    else if (b.found > a.found || b.active < a.active || b.messages > a.messages) cue('radio');
  };
}
