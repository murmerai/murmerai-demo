import type { Edit, Snapshot } from '../../../../packages/core/src/index.ts';
import type { MapView } from '../render/map.ts';
import { button, element } from './format.ts';

const hints = {
  inspect: '', wall: 'Drag to block streets', clear: 'Drag to reopen streets',
  person: 'Click a street to send a distress call', agent: 'Click to deploy a responder',
  base: 'Click to relocate the clinic', disable: 'Select a responder to disable it',
};

export function gestures(view: MapView, get: () => Snapshot, edit: (change: Edit) => void, focus: (id: number) => void) {
  const canvas = element<HTMLCanvasElement>('world');
  let tool: keyof typeof hints = 'inspect';
  let start: { x: number; y: number; moved: boolean } | undefined;
  let last = -1;
  const tools = [...document.querySelectorAll<HTMLButtonElement>('[data-tool]')];
  function choose(name: keyof typeof hints) {
    tool = name;
    for (const b of tools) b.setAttribute('aria-pressed', String(b.dataset.tool === name));
    element('tip').textContent = tool === 'person' && get()?.base === null ? 'Click to place a hidden survivor' : hints[tool];
    element('tip').hidden = !hints[tool];
    canvas.style.cursor = tool === 'inspect' ? 'grab' : 'crosshair';
  }
  for (const b of tools) b.onclick = () => choose(b.dataset.tool as keyof typeof hints);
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
  button('fit').onclick = () => view.fit();
  canvas.onwheel = event => {
    if (!event.ctrlKey && !event.shiftKey) return;
    event.preventDefault();
    view.adjust(Math.exp(-event.deltaY * 0.002), 0, 0);
  };
  function apply(event: PointerEvent) {
    const { x, y, robot } = view.hit(event);
    const frame = get();
    if (!frame || x < 0 || y < 0 || x >= frame.width || y >= frame.height) return;
    const cell = x + y * frame.width;
    if (last === cell) return;
    last = cell;
    if (tool === 'inspect') {
      if (robot !== undefined) focus(robot);
    } else if (tool === 'disable') {
      if (robot !== undefined) edit({ kind: 'disable', id: robot });
    } else if (!((tool === 'wall' && frame.terrain[cell] === 2) || (tool === 'clear' && frame.terrain[cell] === 1))) {
      edit({ kind: tool, cell });
    }
  }
  canvas.onpointerdown = event => {
    if (!event.isPrimary) return;
    start = { x: event.clientX, y: event.clientY, moved: false };
    canvas.setPointerCapture(event.pointerId);
    last = -1;
    if (tool === 'wall' || tool === 'clear') apply(event);
  };
  canvas.onpointermove = event => {
    const { x, y } = view.hit(event);
    const f = get();
    const inside = f && x >= 0 && y >= 0 && x < f.width && y < f.height;
    element('coordinate').textContent = inside ? 'X ' + x + '  Y ' + y : '';
    if (!start || !event.isPrimary) return;
    const dx = event.clientX - start.x, dy = event.clientY - start.y;
    if (Math.hypot(dx, dy) < 3 && !start.moved) return;
    start = { x: event.clientX, y: event.clientY, moved: true };
    if (tool === 'wall' || tool === 'clear') apply(event);
    if (tool !== 'inspect') return;
    const cam = view.camera;
    if (event.shiftKey && cam.tilt) view.orient(true, cam.angle + dx / 150, Math.max(0.15, Math.min(1.15, cam.tilt + dy / 180)));
    else view.adjust(1, dx, dy);
  };
  canvas.onpointerup = event => {
    if (start && !start.moved) apply(event);
    start = undefined;
  };
  canvas.onpointercancel = () => { start = undefined; };
  canvas.onpointerleave = () => { element('coordinate').textContent = ''; };
  choose('inspect');
  return () => { choose('inspect'); view.fit(); };
}
