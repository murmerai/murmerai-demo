import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SourceTextModule, createContext } from 'node:vm';
import { initial } from '../packages/protocol/src/index.ts';

// Exercise the *emitted* graph in an isolated JS runtime. A separate Playwright job
// covers file navigation, the DOM, downloads and actual module-worker startup.
const html = readFileSync('dist/Murmur-Studio.html', 'utf8');
// Attribution is an optional outbound link, never an asset fetched on startup.
const resources = html.replaceAll('href="https://www.openstreetmap.org/copyright"', '');
assert.doesNotMatch(resources, /(?:href|src)="(?!data:)|url\("(?!data:)/);
const inline = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
const graph = new Map();
const frames = [];
const host = {
  Blob: class { constructor(parts) { this.source = parts.join(''); } },
  URL: { createObjectURL(blob) {
    const id = 'blob:module-' + graph.size;
    graph.set(id, new SourceTextModule(blob.source, { context, identifier: id }));
    return id;
  } },
  self: { postMessage: message => frames.push(structuredClone(message)) },
  structuredClone, clearInterval, setInterval,
};
const context = createContext(host);
const init = inline.split('const { start } = await import(')[0];
const loader = new SourceTextModule(init, { context });
const link = name => {
  assert.ok(graph.has(name), 'Unresolved module ' + name);
  return graph.get(name);
};
await loader.link(link);
await loader.evaluate();
assert.ok(graph.size >= 10);
for (const module of graph.values()) {
  if (module.status === 'unlinked') await module.link(link);
  await module.evaluate();
}
const dispatch = data => {
  host.self.onmessage({ data });
  assert.ok(frames.length);
  const message = frames.at(-1);
  assert.notEqual(message.type, 'error', message.message);
  return message;
};
const demo = dispatch({ type: 'load', config: initial, preview: 24 });
assert.equal(demo.snapshot.metrics.found, 11);
assert.equal(demo.snapshot.focus.comparison.bfs.expanded.length, 17);
assert.equal(demo.history.length, 25);
assert.equal(dispatch({ type: 'step' }).snapshot.metrics.tick, 25);
assert.equal(dispatch({ type: 'disable' }).snapshot.metrics.active, 8);
assert.equal(dispatch({ type: 'focus', id: 5 }).snapshot.focus.id, 5);
assert.equal(dispatch({ type: 'load', config: initial, preview: 0 }).snapshot.metrics.tick, 0);
const comparison = dispatch({ type: 'compare', config: initial });
assert.equal(comparison.trials.length, 2);
assert.equal(comparison.trials[0].samples.at(-1).found, 15);
assert.equal(comparison.trials[1].samples.at(-1).tick, 96);
assert.equal(dispatch({ type: 'play', speed: 4 }).playing, true);
assert.equal(dispatch({ type: 'pause' }).playing, false);
console.log('Verified the portable module graph and worker commands.');
