
import assert from 'node:assert/strict';
import test from 'node:test';
import { Motion, pose } from '../apps/studio/src/render/motion.ts';
import { stroke } from '../apps/studio/src/ui/gestures.ts';
import { tickPeriod } from '../packages/protocol/src/index.ts';

const robot = (last, at, trail = [last, at]) => ({ id: 0, last, at, trail, active: true, cargo: null });
const frame = tick => ({ width: 80, height: 3, metrics: { tick }, robots: [robot(tick + 1, tick + 2)] });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + ' != ' + b);

test('straight travel has no idle video frames across tick boundaries, at all studio speeds', () => {
  for (const speed of [0.5, 1, 2, 4, 8]) {
    const period = tickPeriod(speed);
    const motion = new Motion();
    motion.accept(frame(0), 0, 0);
    let previous = 2.5;
    for (let i = 1; i <= 16; i++) {
      const state = frame(i);
      const time = i * period;
      motion.accept(state, period, time);
      for (let k = 0; k < 12; k++) {
        const pos = motion.at(state.robots[0], motion.progress(time + k * period / 12));
        if (i > 1 || k) assert.ok(pos.x > previous && pos.x - previous < 0.1);
        near(pos.y, 0.5);
        previous = pos.x;
      }
    }
  }
});

test('an early or late message, same-tick edit or speed change never restarts a confirmed leg', () => {
  const motion = new Motion();
  let current = frame(0);
  motion.accept(current, 0, 0);
  const position = t => motion.at(current.robots[0], motion.progress(t)).x;
  for (const now of [200, 392, 608, 802, 997, 1205]) {
    const x = position(now);
    current = frame(current.metrics.tick + 1);
    motion.accept(current, 200, now);
    near(position(now), x);
    const halfway = position(now + 100);
    motion.accept(structuredClone(current), 200, now + 100);
    near(position(now + 100), halfway);
  }
  const last = position(1320);
  motion.accept(current, 100, 1320);
  near(position(1320), last);
  assert.ok(position(1330) > last);
  motion.accept(current, 0, 1330);
  near(position(1330), 8.5);
  current = frame(2);
  motion.accept(current, 200, 1340);
  near(position(1340), 4.5);
});

test('corners remain inside the shared street and yaw turns through the short arc', () => {
  const incoming = robot(12, 11);
  const outgoing = robot(11, 1);
  const at = t => pose(outgoing, incoming, 10, t, 0.25);
  near(at(-0.25).x, 1.75);
  near(at(0.25).y, 1.25);
  near(at(0).heading, Math.PI * 1.25);
  for (let n = -25; n <= 25; n++) {
    const p = at(n / 100);
    assert.equal(Math.floor(p.x) + 10 * Math.floor(p.y), 11);
    assert.ok(p.heading >= Math.PI && p.heading <= Math.PI * 1.5);
  }
});

test('reversals brake, stationary units keep their last heading and boarding waits for arrival', () => {
  const a = robot(10, 11);
  const b = robot(11, 10);
  const point = t => pose(b, a, 10, t, 0.25);
  near(point(-0.01).x, point(0.01).x);
  assert.ok(point(0).x > point(-0.1).x);
  near(pose(robot(11, 11, [10, 11]), a, 10, 1, 0).heading, 0);
  b.cargo = 0;
  assert.equal(point(0.1).carrying, false);
  assert.equal(point(0.9).carrying, true);
  near(pose(b, undefined, 10, 0, 0).x, 0.5);
});

test('fast brush strokes fill missing samples without wrapping across rows', () => {
  assert.deepEqual(stroke(6, 10, 6), [7, 8, 9, 10]);
  assert.deepEqual(stroke(22, 4, 6), [16, 10, 4]);
  assert.deepEqual(stroke(0, 21, 6), [7, 14, 21]);
  assert.deepEqual(stroke(7, 7, 6), []);
});
