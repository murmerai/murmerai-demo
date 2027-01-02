
import type { Edit, Snapshot } from '../../../../packages/core/src/index.ts';
import type { MapView } from '../render/map.ts';
import { button, element } from './format.ts';

const hints = {
  inspect: '', wall: 'Drag to block streets', clear: 'Drag to reopen streets',
  person: 'Drag across streets to add survivors', agent: 'Drag across streets to add responders',
  base: 'Click to relocate the clinic', disable: 'Select a responder to disable it',
  dispatch: 'Choose an amber pickup for the selected responder',
};

type Tool = keyof typeof hints;
type PaintTool = Extract<Tool, 'wall' | 'clear' | 'person' | 'agent'>;
const isPaintTool = (tool: Tool): tool is PaintTool =>
  tool === 'wall' || tool === 'clear' || tool === 'person' || tool === 'agent';

/** Connect consecutive pointer samples even when the pointer crosses
 * several streets between display frames. */
export function stroke(from: number, to: number, width: number): number[] {
  const x = from % width, y = Math.floor(from / width);
  const dx = to % width - x, dy = Math.floor(to / width) - y;
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  const cells: number[] = [];
  for (let n = 1; n <= steps; n++) {
    cells.push(Math.round(x + dx * n / steps) + Math.round(y + dy * n / steps) * width);
  }
  return cells;
}

export function gestures(view: MapView, get: () => Snapshot, edit: (change: Edit) => void, focus: (id: number) => void) {
  const canvas = element<HTMLCanvasElement>('world');
  let tool: Tool = 'inspect';
  let start: { x: number; y: number; moved: boolean } | undefined;
  let last = -1;
  let following = false;
  const follow = (on: boolean) => {
    following = on;
    view.follow(on);
    button('follow').setAttribute('aria-pressed', String(on));
    element('tracked').hidden = !on;
  };
  const painting = () => isPaintTool(tool);
  const pending = new Set<number>();
  let scheduled: number | undefined;
  function flush() {
    if (scheduled !== undefined) cancelAnimationFrame(scheduled);
    scheduled = undefined;
    if (pending.size && isPaintTool(tool)) {
      edit({ kind: 'paint', tool, cells: [...pending] });
    }
    pending.clear();
  }
  const tools = [...document.querySelectorAll<HTMLButtonElement>('[data-tool]')];
  function choose(name: Tool) {
    flush();
    if (name !== 'inspect' && following) follow(false);
    tool = name;
    start = undefined;
    view.highlight(null);
    for (const b of tools) b.setAttribute('aria-pressed', String(b.dataset.tool === name));
    element('tip').textContent = tool === 'person' && get()?.base === null ?
      'Drag across streets to add hidden survivors' : hints[tool];
    element('tip').hidden = !hints[tool];
    canvas.style.cursor = tool === 'inspect' ? 'grab' : 'crosshair';
  }
  for (const b of tools) b.onclick = () => choose(b.dataset.tool as Tool);
  function spatial(on: boolean) {
    view.orient(on);
    button('spatial').setAttribute('aria-pressed', String(on));
    button('flat').setAttribute('aria-pressed', String(!on));
    button('turn').disabled = !on;
  }
  button('flat').onclick = () => spatial(false);
  button('spatial').onclick = () => spatial(true);
  button('turn').onclick = () => view.orient(true, view.camera.angle + Math.PI / 6);
  button('closer').onclick = () => view.adjust(1.25, 0, 0);
  button('further').onclick = () => view.adjust(0.8, 0, 0);
  button('fit').onclick = () => { follow(false); view.fit(); };
  button('follow').onclick = () => { choose('inspect'); follow(!following); };
  button('release').onclick = () => edit({ kind: 'dispatch', id: get().focus.id, cell: null });
  canvas.onwheel = event => {
    if (!event.ctrlKey && !event.shiftKey) return;
    event.preventDefault();
    view.adjust(Math.exp(-event.deltaY * 0.002), 0, 0);
  };
  function apply(event: PointerEvent) {
    const { x, y, robot } = view.hit(event, !painting());
    const frame = get();
    if (!frame || x < 0 || y < 0 || x >= frame.width || y >= frame.height) {
      last = -1;
      return;
    }
    const cell = x + y * frame.width;
    if (last === cell) return;
    if (tool === 'inspect') {
      if (robot !== undefined) focus(robot);
    } else if (tool === 'disable') {
      if (robot !== undefined) edit({ kind: 'disable', id: robot });
    } else if (tool === 'dispatch') {
      edit({ kind: 'dispatch', id: frame.focus.id, cell });
    } else if (painting()) {
      const cells = last < 0 ? [cell] : stroke(last, cell, frame.width);
      if (tool === 'wall' || tool === 'clear') {
        for (const c of cells) if (frame.terrain[c] !== (tool === 'wall' ? 2 : 1)) pending.add(c);
        if (pending.size && scheduled === undefined) scheduled = requestAnimationFrame(flush);
      } else {
        for (const c of cells) if (frame.terrain[c] === 1) pending.add(c);
      }
    } else edit({ kind: tool, cell });
    last = cell;
  }
  canvas.onpointerdown = event => {
    if (!event.isPrimary) return;
    start = { x: event.clientX, y: event.clientY, moved: false };
    canvas.setPointerCapture(event.pointerId);
    last = -1;
    if (painting()) apply(event);
  };
  canvas.onpointermove = event => {
    const { x, y } = view.hit(event, false);
    const f = get();
    const inside = f && x >= 0 && y >= 0 && x < f.width && y < f.height;
    element('coordinate').textContent = inside ? 'X ' + x + '  Y ' + y : '';
    view.highlight(inside && tool !== 'inspect' ? x + y * f.width : null);
    if (!start || !event.isPrimary) return;
    const dx = event.clientX - start.x, dy = event.clientY - start.y;
    if (Math.hypot(dx, dy) < 3 && !start.moved) return;
    start = { x: event.clientX, y: event.clientY, moved: true };
    if (painting()) apply(event);
    if (tool !== 'inspect') return;
    const cam = view.camera;
    if (event.shiftKey && cam.tilt) view.orient(true, cam.angle + dx / 150, Math.max(0.15, Math.min(1.15, cam.tilt + dy / 180)));
    else {
      if (following) follow(false);
      view.adjust(1, dx, dy);
    }
  };
  canvas.onpointerup = event => {
    if (!event.isPrimary) return;
    if (start && (!start.moved || painting())) apply(event);
    flush();
    start = undefined;
  };
  canvas.onpointercancel = () => { start = undefined; flush(); };
  canvas.onpointerleave = () => { view.highlight(null); element('coordinate').textContent = ''; };
  choose('inspect');
  return () => { choose('inspect'); follow(false); view.fit(); };
}
