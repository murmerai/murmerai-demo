import assert from 'node:assert/strict';
import { read, resolve, rootDirs, sources, transform } from './modules.mjs';

const owners = new Map(rootDirs.map(root => [root, JSON.parse(read(root + '/package.json'))]));
const files = new Set(sources());
const ownerOf = file => file.split('/').slice(0, 2).join('/');
const graph = new Map();

for (const file of files) {
  const dir = ownerOf(file);
  const pkg = owners.get(dir);
  const body = read(file);
  const edges = new Set();
  assert.ok(!/\bany\b|@ts-(ignore|nocheck)|\bMath\.random\(/.test(body), file + ' violates the typed, seeded code rules');
  assert.ok(!/\bimport\s*(?:\(|['"])/.test(body), 'Use named static imports in ' + file);
  if (dir.startsWith('packages/')) {
    assert.ok(!/\b(?:window|document|setInterval|setTimeout|requestAnimationFrame|Date\.now)\b/.test(body),
      'Host dependency in ' + file);
  }
  transform(body, spec => {
    const target = resolve(file, spec);
    assert.ok(files.has(target), 'Missing ' + target);
    const dep = ownerOf(target);
    if (dep !== dir) {
      const meta = owners.get(dep);
      assert.equal(pkg.dependencies[meta.name], 'workspace:*', 'Undeclared import in ' + file);
      assert.equal(target, dep + '/src/index.ts', 'Private module import in ' + file);
    }
    edges.add(target);
    return spec;
  });
  graph.set(file, edges);
}

const visited = new Set();
const visiting = new Set();
function visit(file) {
  if (visited.has(file)) return;
  assert.ok(!visiting.has(file), 'Dependency cycle at ' + file);
  visiting.add(file);
  for (const dep of graph.get(file)) visit(dep);
  visiting.delete(file);
  visited.add(file);
}
for (const file of files) visit(file);
console.log(`Checked ${files.size} modules across ${owners.size} workspaces.`);
