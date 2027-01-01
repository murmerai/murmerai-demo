import { readFileSync, readdirSync } from 'node:fs';
import { posix as path } from 'node:path';
import { stripTypeScriptTypes } from 'node:module';

export const rootDirs = ['apps/studio', 'packages/behaviors', 'packages/core', 'packages/scenarios',
  'packages/search', 'packages/protocol'];

export function filesUnder(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter(file => file.isFile())
    .map(file => path.join(file.parentPath.replaceAll('\\', '/'), file.name))
    .sort();
}

export const read = file => readFileSync(file, 'utf8');
export const sources = () => rootDirs.flatMap(root => filesUnder(root + '/src').filter(f => f.endsWith('.ts')));
export const resolve = (source, name) => path.join(path.dirname(source), name);

// Only relative, static ES imports and re-exports are supported in the browser graph.
export function transform(source, replace) {
  return source.replace(/\bfrom\s+(['"])([^'"]+)\1/g, (_, quote, specifier) => {
    if (!specifier.startsWith('.') || !specifier.endsWith('.ts')) {
      throw new Error('Expected a relative .ts import, got ' + specifier);
    }
    return 'from ' + quote + replace(specifier) + quote;
  });
}

export function compile(file) {
  return stripTypeScriptTypes(read(file), { mode: 'transform' });
}
