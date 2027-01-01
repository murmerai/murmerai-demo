import type { Snapshot } from '../../../../packages/core/src/index.ts';
import { traceLength, traceSvg } from '../render/trace.ts';
import { element, input, robotName } from './format.ts';

export function showTrace(frame: Snapshot): void {
  const steps = traceLength(frame);
  if (!steps) return;
  const slider = input('expansion');
  slider.max = String(steps);
  slider.value = String(steps);
  element('trace-title').textContent = `${robotName(frame.focus.id)} · Search at tick ${frame.metrics.tick}`;
  function update(): void {
    element('trace-output').innerHTML = traceSvg(frame, slider.valueAsNumber);
    element('expansion-label').textContent = `${slider.value} / ${steps}`;
  }
  slider.oninput = update;
  update();
  element<HTMLDialogElement>('trace-dialog').showModal();
}
