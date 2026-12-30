/*
 * Shared by the browser tests: serves the real app and opens it. Needs Playwright; the tests are
 * skipped where it is not installed. Every caller and crowd recording is named as it plays, so tests can check exactly what was heard.
 */
'use strict';
const { before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

let chromium = null;
try { ({ chromium } = require('playwright')); } catch (e) { /* skipped below */ }
const skip = chromium ? false : 'Playwright is not installed';
const ROOT = path.join(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.ttf': 'font/ttf', '.webmanifest': 'application/json' };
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

async function open(t, { size = [393, 852], saved = {}, serviceWorkers = 'block', homeScreen = false, insets, scale, prepare } = {}) {
  const context = await browser.newContext({ viewport: { width: size[0], height: size[1] }, hasTouch: true, isMobile: true, serviceWorkers, deviceScaleFactor: scale || 1 });
  t.after(() => context.close());
  if (homeScreen) await context.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
  if (prepare) await context.addInitScript(prepare);
  await context.addInitScript((data) => {
    if (!localStorage.length) for (const k in data) localStorage.setItem(k, JSON.stringify(data[k]));
    // Names every recording as it is decoded, then notes each one that really starts or stops.
    window.calls = [];
    window.starts = [];
    const names = new WeakMap();
    const decode = OfflineAudioContext.prototype.decodeAudioData;
    OfflineAudioContext.prototype.decodeAudioData = function (data, done, fail) {
      const bytes = new Uint8Array(data.slice(0));
      return decode.call(this, data, async (buffer) => {
        const all = window.packed || (window.packed = new Uint8Array(await (await fetch('calls.bin')).arrayBuffer()));
        const same = ([start, length]) => length === bytes.length && bytes.every((v, i) => v === all[start + i]);
        const total = ScramCalls.voice.findIndex(same);
        names.set(buffer, total >= 0 ? String(total) : Object.keys(ScramCalls.crowd).find((k) => same(ScramCalls.crowd[k])));
        if (done) done(buffer);
      }, fail);
    };
    const { start, stop } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (at, ...more) {
      const name = names.get(this.buffer);
      if (name) {
        window.calls.push(name);
        window.starts.push({ name, at, now: this.context.currentTime, length: this.buffer.duration });
      }
      return start.call(this, at, ...more);
    };
    AudioBufferSourceNode.prototype.stop = function (at) {
      const name = names.get(this.buffer);
      if (name) window.calls.push('(stopped ' + name + ')');
      return stop.call(this, at);
    };
  }, saved);
  const page = await context.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(String(e)));
  if (insets) {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: insets[0], topMax: insets[0], bottom: insets[1], bottomMax: insets[1] } });
  }
  await page.goto(url);
  const p = {
    page, context,
    tap: (name) => page.getByRole('button', { name, exact: true }).tap(),
    wait: () => page.waitForTimeout(370), // the app ignores taps briefly after the buttons swap
    calls: () => page.evaluate(() => window.calls),
    /** Waits for the recordings played so far to be exactly these. */
    async called(...want) {
      await page.waitForFunction((n) => window.calls.length >= n, want.length);
      await page.waitForTimeout(150);
      assert.deepEqual(await page.evaluate(() => window.calls), want);
    },
    lit: () => page.locator('.beds [aria-pressed="true"]').allTextContents(),
    strip: () => page.locator('.strip').innerText(),
    score: (i = 0) => page.locator('.score .num').nth(i).innerText(),
    settled: async (i, want) => page.waitForFunction(([n, w]) => document.querySelectorAll('.score .num')[n].textContent === w, [i, want]),
    key: (v) => page.locator(`.key[data-v="${v}"]`),
  };
  return p;
}

module.exports = { open, game, skip, ROOT };
