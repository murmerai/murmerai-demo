// Optional Playwright smoke test. The CI job installs Playwright in an isolated prefix.
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function check(browser, width, url) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
  const errors = [];
  const network = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    if (/^https?:/.test(request.url())) network.push(request.url());
  });
  await page.goto(url);
  const control = id => page.locator('#' + id);
  const waitFor = (id, text) => control(id).filter({ hasText: text }).waitFor({ timeout: 7000 });
  await waitFor('tick', '024');
  assert.equal(await control('coverage').textContent(), '63.7%');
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
  await control('simulation').click();
  await control('guide').click();
  await page.keyboard.press('Escape');
  assert.equal(await control('guide-dialog').isVisible(), false);
  if (url.startsWith('file:')) assert.deepEqual(network, []);
  assert.deepEqual(errors, []);
  await page.close();
}

async function main() {
  const browser = await chromium.launch();
  try {
    const url = process.env.STUDIO_URL ?? pathToFileURL(resolve('dist/Murmur-Studio.html')).href;
    for (const width of [1366, 390]) await check(browser, width, url);
    console.log('Desktop and phone smoke tests passed');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
