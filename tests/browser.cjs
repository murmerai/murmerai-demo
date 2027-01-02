// Optional Playwright smoke test. The CI job installs Playwright in an isolated prefix.
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function downloadText(download) {
  const stream = await download.createReadStream();
  let text = '';
  for await (const chunk of stream) text += chunk;
  return text;
}

function parseCsv(text) {
  return text.trimEnd().split(/\r?\n/).map(line => {
    const fields = [];
    let field = '', quoted = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (quoted && char === '"' && line[i + 1] === '"') { field += '"'; i++; }
      else if (char === '"') quoted = !quoted;
      else if (char === ',' && !quoted) { fields.push(field); field = ''; }
      else field += char;
    }
    fields.push(field);
    return fields;
  });
}

async function check(browser, width, url) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
  const errors = [];
  const network = [];
  const requests = [];
  page.on('pageerror', error => { errors.push(error.message); console.error(error); });
  page.on('request', request => {
    if (/^https?:/.test(request.url())) {
      network.push(request.url());
      requests.push(request.url());
    }
  });
  page.on('response', response => {
    if (response.url().startsWith(new URL(url).origin) && response.status() >= 400) {
      errors.push(`${response.status()} ${response.url()}`);
    }
  });
  await page.goto(url);
  const control = id => page.locator('#' + id);
  const waitFor = async (id, text, timeout = 7000) => {
    try {
      await control(id).filter({ hasText: text }).waitFor({ timeout });
    } catch (error) {
      console.error('Observed', width, id, await control(id).textContent(), await control('failure').textContent());
      throw error;
    }
  };
  const dragCells = async (id, gridWidth, gridHeight, from, to) => {
    const box = await control(id).boundingBox();
    const size = await control(id).evaluate(canvas => ({ width: canvas.width, height: canvas.height }));
    const scale = Math.min(box.width / size.width, box.height / size.height);
    const point = ([x, y]) => ({
      x: box.x + (box.width - size.width * scale) / 2 + (x + 0.5) * size.width * scale / gridWidth,
      y: box.y + (box.height - size.height * scale) / 2 + (y + 0.5) * size.height * scale / gridHeight,
    });
    const start = point(from), end = point(to);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y, { steps: Math.max(2, Math.abs(to[0] - from[0]) * 3) });
    await page.mouse.up();
  };
  await waitFor('tick', '024');
  await waitFor('carried', '6');
  await waitFor('safe', '2 / 16');
  await page.reload();
  await waitFor('tick', '024');
  await waitFor('carried', '6');
  if (/^https?:/.test(url)) {
    const site = new URL(url);
    const mount = site.pathname.endsWith('/') ? site.pathname : site.pathname + '/';
    assert.ok(requests.some(request => new URL(request).pathname.endsWith('/worker.js')),
      'Expected the module worker to load');
    assert.ok(requests.filter(request => new URL(request).origin === site.origin)
      .every(request => new URL(request).pathname.startsWith(mount)),
    'Expected all site assets to load from the configured mount path');
  }
  assert.equal(await control('spatial').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth), true);
  await control('present').click();
  await waitFor('tour-heading', 'responders');
  for (let chapter = 0; chapter < 3; chapter++) await control('tour-next').click();
  await waitFor('tour-trace', '17 expanded');
  await control('tour-step').press('Home');
  await waitFor('tour-trace', '0 expanded');
  for (let chapter = 0; chapter < 3; chapter++) await control('tour-next').click();
  await waitFor('tick', '024');
  await control('audio').click();
  assert.equal(await control('audio').getAttribute('aria-pressed'), 'true');
  await control('audio').click();
  await control('why').click();
  await control('explain').locator('table').waitFor();
  await page.keyboard.press('Escape');
  await control('turn').click();
  await control('links').click();
  assert.equal(await control('layer').inputValue(), 'radio');
  await control('tune').click();
  await control('live-planner').selectOption('bfs');
  await control('limit').fill('24');
  await control('limit').press('Tab');
  await control('live').getByText('Done').click();
  await waitFor('play', 'Continue');
  await control('play').click();
  await waitFor('status', 'Running');
  await control('play').click();
  await waitFor('status', 'Paused');
  await waitFor('configuration', 'No limit');
  await control('time').press('Home');
  await waitFor('tick', '000');
  await control('latest').click();
  await waitFor('tick', /0[2-4][0-9]/);
  await control('lesson').click();
  await waitFor('coverage', '63.7%');
  assert.equal(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth), true);
  assert.equal(await control('failure').isVisible(), false);
  await control('trace').click();
  await waitFor('expansion-label', '17 / 17');
  await control('expansion').press('Home');
  await waitFor('expansion-label', '0 / 17');
  await page.keyboard.press('Escape');
  await control('step').click();
  await waitFor('tick', '025');
  await control('layer').selectOption('private');
  await control('robot').selectOption('2');
  await control('disable').click();
  await waitFor('active', '8 / 16');
  await control('reset').click();
  await waitFor('tick', '000');
  await control('play').click();
  await waitFor('status', 'Running');
  await waitFor('tick', /00[1-9]/);
  await control('play').click();
  await waitFor('status', 'Paused');
  await control('configure').click();
  await control('count').fill('8');
  await control('planner').selectOption('bfs');
  await page.getByRole('button', { name: 'Apply & reset' }).click();
  await waitFor('configuration', 'BFS');
  await waitFor('active', '8 / 8');
  await control('experiments').click();
  await waitFor('rows', 'Independent');
  assert.equal(await control('rows').locator('tr').count(), 2);
  const downloaded = page.waitForEvent('download');
  await control('export').click();
  assert.equal((await downloaded).suggestedFilename(), 'murmur-111-comparison.csv');
  await control('compare-time').press('End');
  await waitFor('paired', 'Tick 100');
  await control('simulation').click();
  await control('configure').click();
  await control('landscape').selectOption('custom');
  const kml = '<kml><Document><Placemark><LineString><coordinates>31,30 31.01,30.01 31.02,30</coordinates></LineString></Placemark></Document></kml>';
  await control('upload').setInputFiles({name: 'Roads.kml', mimeType: 'application/xml', buffer: Buffer.from(kml)});
  await waitFor('map-note', 'Roads');
  await control('objective').selectOption('rescue');
  await control('apply').click();
  await waitFor('world-name', 'Roads');
  await control('configure').click();
  await control('landscape').selectOption('plaza');
  await control('apply').click();
  await waitFor('world-name', 'Training Ground');
  await control('flat').click();
  await page.locator('[data-tool=agent]').click();
  const box = await control('world').boundingBox();
  const unit = Math.min(box.width / 46, box.height / 30);
  const point = (x, y) => ({x: box.width / 2 + (x - 21.5) * unit, y: box.height / 2 + (y - 13.5) * unit});
  const dragWorld = async (from, to) => {
    const start = point(...from), end = point(...to);
    await page.mouse.move(box.x + start.x, box.y + start.y);
    await page.mouse.down();
    await page.mouse.move(box.x + end.x, box.y + end.y, { steps: Math.max(2, Math.abs(to[0] - from[0]) * 3) });
    await page.mouse.up();
  };
  await control('world').click({ position: point(2, 2) });
  await waitFor('active', '9 / 9');
  await dragWorld([20, 25], [22, 25]);
  await waitFor('active', '12 / 12');
  await page.locator('[data-tool=wall]').click();
  await control('world').click({ position: point(4, 2) });
  await waitFor('feed', 'Road blocked');
  await page.locator('[data-tool=clear]').click();
  await control('world').click({ position: point(4, 2) });
  await waitFor('feed', 'Road reopened');
  await page.locator('[data-tool=person]').click();
  await control('world').click({ position: point(4, 2) });
  await waitFor('found', '/ 17');
  await dragWorld([10, 10], [12, 10]);
  await waitFor('found', '/ 20');
  // Import the bundled examples and multiple source formats, including an in-browser raster.
  const openCustom = async () => {
    await control('configure').click();
    await control('landscape').selectOption('custom');
  };
  await openCustom();
  await control('upload').setInputFiles(resolve('docs/examples/courtyard.kml'));
  await waitFor('map-note', '3 pins');
  await control('apply').click();
  await waitFor('world-name', 'courtyard');
  await openCustom();
  await control('upload').setInputFiles(resolve('docs/examples/clinic.json'));
  await waitFor('map-note', 'Clinic drill');
  await control('apply').click();
  await waitFor('world-name', 'Clinic drill');
  await control('speed').selectOption('8');
  await control('tune').click();
  await control('live-planner').selectOption('astar');
  await control('live').getByText('Done').click();
  await control('play').click();
  await waitFor('safe', '4 / 4');
  await waitFor('status', 'Finished');
  await control('review').click();
  await waitFor('status', 'Paused');
  await openCustom();
  const osm = '<osm><node id="1" lat="30" lon="31"/><node id="2" lat="30.01" lon="31.02"/>' +
    '<way id="40"><nd ref="1"/><nd ref="2"/><tag k="highway" v="primary"/></way></osm>';
  await control('upload').setInputFiles({ name: 'Streets.osm', mimeType: 'application/xml', buffer: Buffer.from(osm) });
  await waitFor('map-note', 'Streets');
  const geo = { type: 'LineString', coordinates: [[30, 31], [31, 32]] };
  await control('upload').setInputFiles({ name: 'Lane.geojson', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(geo)) });
  await waitFor('map-note', 'Lane');
  const boundary = { type: 'Polygon', coordinates: [[[25,22],[35,22],[35,32],[25,32],[25,22]]] };
  await control('upload').setInputFiles({ name: 'Area.geojson', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(boundary)) });
  await waitFor('layer-summary', 'No street geometry');
  await control('resolution').selectOption('160');
  await control('road-file').setInputFiles({ name: 'Local.geojson', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ type: 'LineString', coordinates: [[31.2,30.04],[31.25,30.05]] })) });
  await waitFor('layer-summary', 'Street travel');
  await control('street-width').selectOption('1');
  await waitFor('map-note', '189 connected cells');
  await control('apply').click();
  await waitFor('world-name', 'Area');
  assert.ok(await control('street-key').isVisible());
  await control('step').click();
  await waitFor('tick', '001');
  await openCustom();
  await control('upload').setInputFiles(resolve('docs/assets/field.png'));
  await control('invert').check();
  await waitFor('map-note', 'field');
  await control('apply').click();
  await waitFor('world-name', 'field');
  await waitFor('tick', '000');
  await control('configure').click();
  await control('landscape').selectOption('drill');
  await waitFor('map-note', '5 ticks per transfer');
  await control('apply').click();
  await waitFor('world-name', 'Street Rescue');
  await waitFor('active', '5 / 5');
  await control('follow').click();
  await waitFor('tracked', 'A-05');
  await control('step').click();
  await waitFor('tick', '001');
  await control('trace').click();
  await waitFor('trace-title', 'A-05 · Search at tick 1');
  await page.keyboard.press('Escape');
  for (let i = 0; i < 2; i++) await control('step').click();
  await waitFor('purpose', 'Boarding');
  await waitFor('action', '5 ticks left');
  if (width === 1366) {
    await control('speed').selectOption('8');
    await control('play').click();
    await waitFor('safe', '8 / 8', 60000);
    await waitFor('status', 'Finished', 60000);
  }
  assert.equal(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth), true);
  await control('guide').click();
  await page.keyboard.press('Escape');
  assert.equal(await control('guide-dialog').isVisible(), false);
  await control('configure').click();
  await control('landscape').selectOption('passing');
  await control('planner').selectOption('astar');
  await control('apply').click();
  await waitFor('world-name', 'Passing Lane');
  assert.equal(await control('layer').inputValue(), 'traffic');
  await control('step').click();
  await control('step').click();
  await waitFor('traffic-status', 'Giving way');
  await waitFor('factors', 'Next five ticks');
  await control('experiments').click();
  await waitFor('rows', 'Coordinated');
  assert.equal(await control('rows').locator('tr').count(), 3);
  await waitFor('rows', 'Evacuated');
  assert.equal(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth), true);

  await control('simulation').click();
  await control('tune').click();
  await control('t-radio').fill('0');
  await control('t-trail').fill('0');
  await control('limit').fill('77');
  await control('live').getByText('Done').click();
  await control('configure').click();
  await control('planner').selectOption('bfs');
  await control('apply').click();
  await waitFor('world-name', 'Passing Lane');
  await control('tune').click();
  assert.equal(await control('t-radio').inputValue(), '0');
  assert.equal(await control('t-trail').inputValue(), '0');
  assert.equal(await control('limit').inputValue(), '77');
  await control('live').getByText('Done').click();

  await control('configure').click();
  await control('landscape').selectOption('district');
  await control('objective').selectOption('rescue');
  await control('initial-radio').fill('0');
  await control('initial-limit').fill('0');
  await control('apply').click();
  await waitFor('world-name', 'Harbor District');
  await waitFor('tick', '000');
  let csvDownload = page.waitForEvent('download');
  await control('export').click();
  let csv = parseCsv(await downloadText(await csvDownload));
  let header = csv[0];
  let initial = csv.find(row => row[header.indexOf('tick')] === '0');
  assert.equal(initial[header.indexOf('radio')], '0');
  assert.equal(initial[header.indexOf('messages')], '0');

  await control('experiments').click();
  await waitFor('rows', 'Coordinated');
  csvDownload = page.waitForEvent('download');
  await control('export').click();
  csv = parseCsv(await downloadText(await csvDownload));
  header = csv[0];
  const coordinatedRows = csv.filter(row => row[header.indexOf('strategy')] === 'coordinated');
  assert.ok(coordinatedRows.length > 0);
  assert.ok(coordinatedRows.every(row => row[header.indexOf('radio')] === '0' &&
    row[header.indexOf('messages')] === '0'));

  await control('simulation').click();
  await control('configure').click();
  await control('landscape').selectOption('custom');
  const restartMap = { name: 'Planner restart', width: 5, height: 5, cells: Array(25).fill(1),
    starts: [12], targets: [13], base: 11 };
  await control('upload').setInputFiles({ name: 'restart.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(restartMap)) });
  await waitFor('map-note', 'Planner restart');
  await control('planner').selectOption('bfs');
  await control('apply').click();
  await waitFor('world-name', 'Planner restart');
  await control('speed').selectOption('8');
  await control('play').click();
  await waitFor('safe', '1 / 1');
  await waitFor('status', 'Finished');
  await control('tune').click();
  await control('live-planner').selectOption('astar');
  await control('live').getByText('Done').click();
  await waitFor('configuration', 'A*');
  await control('play').click();
  await waitFor('tick', '000');
  await waitFor('configuration', 'A*');
  await control('play').click();

  const alpha = { name: 'Alpha', width: 15, height: 16, cells: Array(240).fill(1) };
  const bravoCells = Array(240).fill(1);
  bravoCells[7] = 2;
  const bravo = { name: 'Bravo', width: 15, height: 16, cells: bravoCells };
  await control('configure').click();
  await control('landscape').selectOption('custom');
  await control('upload').setInputFiles({ name: 'alpha.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(alpha)) });
  await waitFor('map-note', 'Alpha');
  await control('setup-placement').selectOption('agent');
  await dragCells('preview', 15, 16, [2, 2], [3, 2]);
  await waitFor('map-note', '2 agents');
  await control('setup-placement').selectOption('person');
  await dragCells('preview', 15, 16, [8, 7], [9, 7]);
  await waitFor('map-note', '2 pins');
  assert.equal(await control('count').inputValue(), '2');
  assert.equal(await control('total').inputValue(), '2');
  await control('apply').click();
  await waitFor('world-name', 'Alpha');
  await waitFor('active', '2 / 2');
  await waitFor('found', '0 / 2');
  await control('configure').click();
  await control('setup-placement').selectOption('agent');
  await dragCells('preview', 15, 16, [5, 2], [6, 2]);
  await waitFor('map-note', '4 agents');
  await page.keyboard.press('Escape');
  await control('configure').click();
  await waitFor('map-note', '2 agents');
  await control('apply').click();
  await waitFor('active', '2 / 2');
  await control('configure').click();
  await control('upload').setInputFiles({ name: 'bravo.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(bravo)) });
  await waitFor('map-note', 'Bravo');
  await page.keyboard.press('Escape');
  await control('configure').click();
  await waitFor('map-note', 'Alpha');
  await control('apply').click();
  await waitFor('world-name', 'Alpha');

  if (url.startsWith('file:')) assert.deepEqual(network, []);
  assert.deepEqual(errors, []);
  await page.close();
}

/** Count actual selected-vehicle paints on the live canvas. Elapsed time is
 * diagnostic only. Runner throughput is not a promise about a user's GPU. */
async function checkMotion(browser, url) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const control = id => page.locator('#' + id);
  const waitFor = (id, text) => control(id).filter({ hasText: text }).waitFor({ timeout: 8000 });
  await page.goto(url);
  await waitFor('tick', '024');
  await control('configure').click();
  await control('landscape').selectOption('custom');
  const cell = (x, y) => x + 44 * y;
  const fixture = { name: 'Motion drill', width: 44, height: 28, cells: Array(44 * 28).fill(1),
    starts: [cell(20, 12)], targets: [cell(23, 12)], base: cell(8, 12) };
  await control('upload').setInputFiles({ name: 'motion.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(fixture)) });
  await waitFor('map-note', 'Motion drill');
  await control('apply').click();
  await waitFor('world-name', 'Motion drill');
  await control('flat').click();
  await control('tune').click();
  await control('motion').selectOption('smooth');
  await control('t-handling').press('ArrowRight');
  await control('t-handling').press('ArrowRight');
  await waitFor('v-handling', '2');
  await control('live').getByText('Done').click();
  await page.locator('[data-tool=dispatch]').click();
  const box = await control('world').boundingBox();
  const unit = Math.min(box.width / 46, box.height / 30);
  const send = () => control('world').click({position: {
    x: box.width / 2 + 1.5 * unit, y: box.height / 2 - 1.5 * unit,
  }});
  await send();
  await waitFor('purpose', 'Priority pickup');
  await control('release').click();
  await waitFor('purpose', 'Approaching pickup');
  await send();
  await waitFor('purpose', 'Priority pickup');
  await page.evaluate(() => {
    const ctx = document.getElementById('world').getContext('2d');
    const original = ctx.fillText.bind(ctx);
    window.motionSamples = [];
    ctx.fillText = (id, x, y, ...args) => {
      if (id === 'A-01') window.motionSamples.push({ time: performance.now(), x });
      return original(id, x, y, ...args);
    };
  });
  await control('play').click();
  await waitFor('tick', /01[2-8]/);
  await control('play').click();
  await waitFor('status', 'Paused');
  const samples = await page.evaluate(() => window.motionSamples);
  const ticks = Number(await control('tick').textContent());
  const positions = new Set(samples.map(s => s.x.toFixed(3))).size;
  const elapsed = samples.at(-1).time - samples[0].time;
  const gaps = samples.slice(1).map((s, i) => s.time - samples[i].time).sort((a,b) => a - b);
  console.log('Motion drill', { ticks, positions, paints: samples.length,
    paintsPerSecond: Math.round((samples.length - 1) * 1000 / elapsed),
    p95GapMs: Math.round(gaps[Math.floor(gaps.length * 0.95)]) });
  assert.ok(positions > ticks + 2, 'Expected intermediate positions between confirmed ticks');
  await control('follow').click();
  await waitFor('tracked', 'A-01');
  await control('spatial').click();
  await control('links').click();
  await control('play').click();
  await waitFor('safe', '1 / 1');
  await waitFor('tick', '021');
  await control('fit').click();
  assert.equal(await control('follow').getAttribute('aria-pressed'), 'false');

  await control('configure').click();
  await control('landscape').selectOption('drill');
  await control('apply').click();
  await waitFor('world-name', 'Street Rescue');
  await control('follow').click();
  await waitFor('tracked', 'A-05');
  await control('links').click();
  // In follow mode the vehicle stays centered. Probe the translated scenery.
  await page.evaluate(() => {
    const ctx = document.getElementById('world').getContext('2d');
    const blit = ctx.drawImage.bind(ctx);
    window.street = [];
    ctx.drawImage = (canvas, x, y, ...args) => {
      window.street.push({time: performance.now(), x, y});
      return blit(canvas, x, y, ...args);
    };
  });
  await control('play').click();
  await waitFor('tick', /01[6-9]|02[0-9]/);
  await control('play').click();
  await waitFor('status', 'Paused');
  const street = await page.evaluate(() => window.street);
  const span = street.at(-1).time - street[0].time;
  const offsets = new Set(street.map(p => p.x.toFixed(3) + ',' + p.y.toFixed(3))).size;
  const delays = street.slice(1).map((s, i) => s.time - street[i].time).sort((a, b) => a - b);
  console.log('Motion drill with 5 agents, radio, 3D and follow', { positions: offsets, paints: street.length,
    paintsPerSecond: Math.round((street.length - 1) * 1000 / span),
    p95GapMs: Math.round(delays[Math.floor(delays.length * 0.95)]) });
  assert.ok(offsets > 8, 'Expected the background to track the responder while driving');
  assert.equal(await control('failure').isVisible(), false);
  assert.deepEqual(errors, []);
  await page.close();
}

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.STUDIO_CHROME });
  try {
    const url = process.env.STUDIO_URL ?? pathToFileURL(resolve('dist/Murmur-Studio.html')).href;
    for (const width of [1366, 390]) await check(browser, width, url);
    await checkMotion(browser, url);
    console.log('Desktop, phone and motion smoke tests passed');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
