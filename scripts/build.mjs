import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { posix as path } from 'node:path';
import { compile, read, resolve, sources, transform } from './modules.mjs';

const destination = 'dist';
const assets = 'apps/studio/public';
const main = 'apps/studio/src/index.ts';
const worker = 'apps/studio/src/worker.ts';
const js = file => file.replace(/\.ts$/, '.js');
const data = (file, type) => 'data:' + type + ';base64,' + readFileSync(assets + '/' + file).toString('base64');

function write(file, text) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
}

/** Make one blob URL per module. Native ESM handles live bindings and shared instances.
 * The graph is acyclic, checked before packaging. No eval or third-party runtime.
 */
function portable(modules) {
  const entries = new Map();
  const pending = new Set();
  const output = ['const urls = [];'];
  function link(file) {
    if (entries.has(file)) return entries.get(file);
    if (pending.has(file)) throw new Error('Import cycle at ' + file);
    pending.add(file);
    const source = transform(modules.get(file), specifier => {
      const dep = link(resolve(file, specifier));
      return '__MURMUR_MODULE_' + dep + '__';
    });
    pending.delete(file);
    const id = entries.size;
    entries.set(file, id);
    const chunks = source.split(/__MURMUR_MODULE_(\d+)__/g)
      .map((part, i) => i % 2 === 1 ? 'urls[' + part + ']' : JSON.stringify(part));
    output.push('urls.push(URL.createObjectURL(new Blob([' + chunks.join(',') + '], {type:"text/javascript"})));');
    return id;
  }
  const entry = link(main);
  const thread = link(worker);
  output.push(`const { start } = await import(urls[${entry}]); start(urls[${thread}]);`);
  return output.join('\n').replaceAll('</script', '<\\/script');
}

export function build() {
  const modules = new Map(sources().map(file => [file, compile(file)]));
  const inline = portable(modules);
  rmSync(destination, { recursive: true, force: true });
  cpSync(assets, destination, { recursive: true });
  for (const [file, source] of modules) write('dist/' + js(file), transform(source, js));
  write('dist/start.js', `import { start } from './${js(main)}';\nstart('./${js(worker)}');\n`);
  const css = read(assets + '/studio.css').replace(/url\("([^"]+\.ttf)"\)/g,
    (_, file) => 'url("' + data(file, 'font/ttf') + '")');
  const licenses = ['dm-sans', 'dm-mono'].map(f => read(assets + '/fonts/' + f + '-OFL.txt'));
  const html = read(assets + '/index.html')
    .replace(/src="(fx\/[^"]+\.mp3)"/g, (_, path) => 'src="' + data(path, 'audio/mpeg') + '"')
    .replaceAll('mark.svg', data('mark.svg', 'image/svg+xml'))
    .replace('<link rel="stylesheet" href="studio.css">', () => '<style>' + css + '</style>')
    .replace('<script type="module" src="start.js"></script>',
      () => '<!--\n' + licenses.join('\n') + '\n-->\n<script type="module">\n' + inline + '\n</script>');
  write('dist/Murmur-Studio.html', html);
  console.log('Built static site and portable dist/Murmur-Studio.html');
}

build();
