
import type { Robot, Snapshot } from '../../../../packages/core/src/index.ts';

export interface Pose {
  x: number;
  y: number;
  heading: number;
  carrying: boolean;
  /** Number of trail vertices beyond the visible vehicle. */
  ahead: number;
}

const reserve = 0.25;
const halfTurn = Math.PI;

function bearing(from: number, to: number, width: number): number {
  return Math.atan2(Math.floor(to / width) - Math.floor(from / width), to % width - from % width);
}

function heading(robot: Robot, width: number): number {
  const trail = robot.trail;
  return trail.length > 1 ? bearing(trail[trail.length - 2], robot.at, width) : -halfTurn / 2;
}

/**
 * t = 0 is the junction between two confirmed legs. A quadratic fillet
 * replaces only the tips inside the junction cell. At a reversal the
 * vehicle brakes to zero and turns around. Never predict a planner move.
 */
export function pose(robot: Robot, prior: Robot | undefined, width: number, t: number, radius: number): Pose {
  const b = robot.last, c = robot.at;
  const x = (id: number) => id % width + 0.5;
  const y = (id: number) => Math.floor(id / width) + 0.5;
  if (!prior || t >= 1 || !robot.active || prior.at !== b) {
    return { x: x(c), y: y(c), heading: heading(robot, width), carrying: robot.cargo !== null, ahead: 0 };
  }
  const a = prior.last;
  const round = radius > 0 && Math.abs(t) < radius;
  const incoming = round ? (radius - t) ** 2 / (4 * radius) : Math.max(0, -t);
  const outgoing = round ? (radius + t) ** 2 / (4 * radius) : Math.max(0, t);
  const interpolate = (axis: (cell: number) => number) =>
    axis(b) + (axis(a) - axis(b)) * incoming + (axis(c) - axis(b)) * outgoing;
  const before = heading(prior, width);
  const after = b === c ? before : bearing(b, c, width);
  const turn = Math.atan2(Math.sin(after - before), Math.cos(after - before));
  const start = -Math.min(radius, reserve);
  const f = Math.max(0, Math.min(1, (t - start) / (reserve - start)));
  return {
    x: interpolate(x), y: interpolate(y),
    heading: before + turn * f * f * (3 - 2 * f),
    carrying: (t < 0.8 ? prior : robot).cargo !== null,
    ahead: Number(b !== c) + Number(a !== b && t < radius),
  };
}

/** Playback time is measured in simulation ticks. Keep a small jitter buffer
 * and adjust its rate gradually. A seek or manual step is always exact. */
export class Motion {
  #frame?: Snapshot;
  #prior?: Robot[];
  #start = 0;
  #period = 0;
  #offset = 1;
  #rate = 1;
  #radius = 0;

  progress(now: number): number {
    return this.#period ? Math.min(1, this.#offset + Math.max(0, now - this.#start) * this.#rate / this.#period) : 1;
  }

  accept(frame: Snapshot, period: number, now: number): void {
    const last = this.#frame;
    const delta = last ? frame.metrics.tick - last.metrics.tick : -1;
    this.#frame = frame;
    const elapsed = this.progress(now);
    if (!period || !last || delta < 0 || delta > 1 || last.width !== frame.width || last.height !== frame.height) {
      this.#period = 0;
      this.#prior = undefined;
      return;
    }
    if (!delta && this.#period === period) return;
    this.#start = now;
    this.#period = period;
    if (!delta) {
      // Focus, tuning and edits must not restart the current leg.
      this.#offset = elapsed;
      return;
    }
    this.#prior = last.robots;
    // A throttled tab can deliver several ticks together. Do not accumulate a backlog.
    this.#offset = Math.max(-0.5, elapsed - 1);
    this.#radius = Math.min(reserve, -this.#offset);
    this.#rate = 1 - (reserve + this.#offset) * 0.55;
  }

  at(robot: Robot, t: number): Pose {
    return pose(robot, this.#prior?.[robot.id], this.#frame!.width, t, this.#radius);
  }
}
