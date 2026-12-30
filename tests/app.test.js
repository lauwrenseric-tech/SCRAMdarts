/*
 * Plays the real app in a browser. Needs Playwright, and is skipped where it is not installed.
 * The device's speech is swapped for a recorder, so calls can be checked word for word.
 */
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

let chromium = null;
try { ({ chromium } = require('playwright')); } catch (e) { /* skipped below */ }
const skip = chromium ? false : 'Playwright is not installed';
const ROOT = path.join(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.ttf': 'font/ttf', '.webmanifest': 'application/json' };
const SIZES = {
  'iPhone SE': [375, 667], 'iPhone SE in Safari': [375, 553], 'iPhone 15': [393, 852], 'iPhone Pro Max': [440, 956],
  'iPad mini': [744, 1133], 'iPad 10.9': [820, 1180], 'iPad Pro 12.9': [1024, 1366],
  'iPad mini, sideways': [1133, 744], 'iPad 10.9, sideways': [1180, 820], 'iPad Pro 12.9, sideways': [1366, 1024],
};

let server, browser, url;
before(async () => {
  if (skip) return;
  server = http.createServer((req, res) => {
    const name = new URL(req.url, 'http://x').pathname.replace(/\/$/, '/index.html');
    fs.readFile(path.join(ROOT, name), (err, data) => {
      res.writeHead(err ? 404 : 200, { 'content-type': TYPES[path.extname(name)] || 'text/plain' });
      res.end(err ? '' : data);
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch();
});
after(async () => {
  if (browser) await browser.close();
  if (server) { server.closeAllConnections(); server.close(); }
});

const game = (darts = [], extra) => ({ id: 'g', players: ['Christopher', 'Bob'], firstBatter: 0, darts, secondStarted: false, ...extra });

async function open(t, { size = [393, 852], saved = {}, serviceWorkers = 'block' } = {}) {
  const context = await browser.newContext({ viewport: { width: size[0], height: size[1] }, hasTouch: true, isMobile: true, serviceWorkers });
  t.after(() => context.close());
  await context.addInitScript((data) => {
    if (!localStorage.length) for (const k in data) localStorage.setItem(k, JSON.stringify(data[k]));
    window.calls = [];
    const synth = {
      speaking: false, pending: false, paused: false,
      getVoices: () => [{ name: 'Daniel', lang: 'en-GB', voiceURI: 'Daniel', localService: true }],
      addEventListener() {},
      speak(u) { if (u.volume) { window.calls.push(u.text); synth.speaking = true; } },
      cancel() { window.calls.push('(stopped)'); synth.speaking = false; },
    };
    Object.defineProperty(window, 'speechSynthesis', { value: synth });
    window.SpeechSynthesisUtterance = function (text) { this.text = text; };
  }, saved);
  const page = await context.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(String(e)));
  await page.goto(url);
  const p = {
    page, context,
    tap: (name) => page.getByRole('button', { name, exact: true }).tap(),
    wait: () => page.waitForTimeout(370), // the app ignores taps briefly after the buttons swap
    calls: () => page.evaluate(() => window.calls),
    lit: () => page.locator('.beds [aria-pressed="true"]').allTextContents(),
    strip: () => page.locator('.strip').innerText(),
    score: (i = 0) => page.locator('.score .num').nth(i).innerText(),
    settled: async (i, want) => page.waitForFunction(([n, w]) => document.querySelectorAll('.score .num')[n].textContent === w, [i, want]),
    key: (v) => page.locator(`.key[data-v="${v}"]`),
  };
  return p;
}

test('Double and Treble light, swap, switch off, and last one dart', { skip }, async (t) => {
  const a = await open(t, { saved: { 'scram.game': game() } });
  assert.deepEqual(await a.page.locator('.beds button').allTextContents(), ['Double', 'Treble']);
  assert.equal(await a.page.getByRole('button', { name: 'Single' }).count(), 0);

  await a.tap('20');
  assert.match(await a.strip(), /^This turn\s+20\s/);
  await a.tap('Double');
  assert.deepEqual(await a.lit(), ['Double']);
  assert.equal(await a.key(20).innerText(), 'D20');
  assert.equal(await a.key(25).innerText(), 'D25');
  assert.equal(await a.key(50).innerText(), 'Bull');
  await a.tap('Treble');
  assert.deepEqual(await a.lit(), ['Treble']);
  assert.equal(await a.key(20).innerText(), 'T20');
  assert.ok(await a.key(25).isDisabled() && await a.key(50).isDisabled());
  await a.tap('Treble');
  assert.deepEqual(await a.lit(), []);
  assert.equal(await a.key(20).innerText(), '20');
  assert.ok(await a.key(25).isEnabled());

  await a.tap('Treble');
  await a.key(20).tap();
  assert.deepEqual(await a.lit(), []);
  await a.settled(0, '80');
  await a.tap('Double');
  await a.key(25).tap();
  await a.settled(0, '130');
  assert.deepEqual(a.page.errors, []);
});

test('Bull is 50 with or without Double; a miss uses Double up', { skip }, async (t) => {
  const a = await open(t, { saved: { 'scram.game': game() } });
  await a.tap('Bull');
  await a.tap('Double');
  await a.tap('Bull');
  await a.settled(0, '100');
  await a.tap('Double');
  await a.tap('Miss');
  await a.settled(0, '100');
  assert.deepEqual((await a.calls()), ['One hundred!']);
});

test('a whole turn from Start match: one call, none for the Bowler', { skip }, async (t) => {
  const a = await open(t);
  await a.tap('Start game'); await a.wait();
  await a.page.locator('[data-do=closest]').first().tap(); await a.wait();
  await a.tap('Start match'); await a.wait();
  await a.tap('1'); await a.tap('1');
  assert.deepEqual(await a.calls(), []);
  await a.tap('1');
  assert.deepEqual(await a.calls(), ['Three']);
  await a.wait();
  for (const v of [1, 0, 1]) await a.page.locator(`[data-do=bowl][data-v="${v}"]`).tap();
  await a.wait();
  assert.deepEqual(await a.calls(), ['Three']);
  for (let i = 0; i < 3; i++) await a.tap('Miss');
  await a.page.waitForTimeout(200);
  assert.equal((await a.calls()).at(-1), 'No score');
});

test('undo stops the call and re-entering calls the corrected total', { skip }, async (t) => {
  const a = await open(t, { saved: { 'scram.game': game([{ n: 20, m: 1 }, { n: 20, m: 1 }]) } });
  await a.tap('20'); await a.wait();
  await a.tap('Undo'); await a.wait();
  assert.deepEqual(await a.calls(), ['Sixty', '(stopped)']);
  await a.tap('Treble');
  await a.key(20).tap();
  await a.page.waitForTimeout(200);
  assert.deepEqual(await a.calls(), ['Sixty', '(stopped)', 'One hundred!']);
});

test('180 is called with its celebration, and a tap carries straight on', { skip }, async (t) => {
  const t20 = { n: 20, m: 3 };
  const a = await open(t, { saved: { 'scram.game': game([t20, t20]) } });
  await a.tap('Treble');
  await a.key(20).tap();
  assert.deepEqual(await a.calls(), ['One hundred', 'and eighty!']);
  assert.ok(await a.page.locator('#big').isVisible());
  await a.wait();
  await a.page.locator('#big').tap();
  await a.page.locator('[data-do=bowl][data-v="1"]').tap();
  assert.match(await a.strip(), /Hit 1/);
  assert.deepEqual(await a.calls(), ['One hundred', 'and eighty!']);
});

test('mute and the caller setting are separate, and both are remembered', { skip }, async (t) => {
  const two = [{ n: 1, m: 1 }, { n: 1, m: 1 }];
  const a = await open(t, { saved: { 'scram.game': game(two) } });
  const again = async () => { await a.tap('1'); await a.wait(); await a.tap('Undo'); await a.wait(); };
  await a.tap('Score caller');
  await again();
  assert.deepEqual(await a.calls(), []);
  await a.page.reload();
  assert.equal(await a.page.locator('.voice').getAttribute('aria-pressed'), 'false');
  assert.equal(await a.page.locator('[data-do=mute]').getAttribute('aria-pressed'), 'true');
  await a.tap('Score caller');
  await a.tap('Sound');
  await again();
  assert.deepEqual(await a.calls(), []);
  await a.tap('Sound');
  await a.tap('1');
  assert.deepEqual(await a.calls(), ['Three']);
});

test('games and history saved by the previous version carry on', { skip }, async (t) => {
  const darts = [{ n: 20, m: 3 }, { n: 25, m: 2 }, { n: 0, m: 0 }, { hit: true }];
  const a = await open(t, { saved: {
    'scram.game': game(darts), 'scram.setup': { names: ['Christopher', 'Bob'] }, 'scram.muted': false,
    'scram.history': [{ id: 'old', date: 1700000000000, players: ['Ann', 'Bob'], scores: [212, 180] }],
  } });
  assert.equal(await a.score(), '110');
  assert.match(await a.strip(), /Hit 1/);
  await a.tap('‹ Home');
  await a.tap('History');
  assert.match(await a.page.locator('.history').innerText(), /212[\s\S]*Ann[\s\S]*180/);
});

test('works with no connection', { skip }, async (t) => {
  const a = await open(t, { saved: { 'scram.game': game() }, serviceWorkers: 'allow' });
  await a.page.evaluate(() => navigator.serviceWorker.ready);
  await a.context.setOffline(true);
  await a.page.reload();
  for (let i = 0; i < 3; i++) await a.tap('5');
  assert.deepEqual(await a.calls(), ['Fifteen']);
  assert.deepEqual(a.page.errors, []);
});

test('every file the page loads is stored for offline use', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  for (const [, file] of html.matchAll(/(?:src|href)="([^"]+)"/g)) assert.ok(sw.includes(`'${file}'`), file);
});

for (const [name, size] of Object.entries(SIZES)) {
  test(`everything fits: ${name}`, { skip }, async (t) => {
    const chase = game(
      [...Array(3)].flatMap(() => [...Array(3)].map(() => ({ n: 20, m: 3 })).concat([...Array(3)].map(() => ({ hit: true }))))
        .concat([...Array(3)].map(() => ({ n: 20, m: 3 })), [{ hit: true }]), { secondStarted: true });
    const a = await open(t, { size, saved: { 'scram.game': chase } });
    for (const bed of [null, 'Double', 'Treble']) {
      if (bed) await a.tap(bed);
      const bad = await a.page.evaluate(() => {
        const out = [];
        const app = document.getElementById('app');
        if (app.scrollHeight > app.clientHeight + 1) out.push('page scrolls by ' + (app.scrollHeight - app.clientHeight));
        for (const b of document.querySelectorAll('button')) {
          const r = b.getBoundingClientRect();
          if (!r.width) continue;
          const id = b.innerText || b.getAttribute('aria-label');
          if (r.left < 0 || r.top < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) out.push(id + ' is off the screen');
          if (b.scrollWidth > b.clientWidth + 1) out.push(id + ' is cut off');
          if (r.height < 28) out.push(id + ' is too small: ' + r.height);
        }
        return out;
      });
      assert.deepEqual(bad, []);
    }
  });
}
