/* Plays the real app in a browser, with the device's voice swapped for a recorder. */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { open, game, skip, ROOT } = require('./browser.js');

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
  await a.called('100', 'cheer');
});

// How each total is thrown: [Double 2 or Treble 3, number]. 50 is the Bull and 0 a miss.
const TURNS = {
  0: [[1, 0], [1, 0], [1, 0]], 3: [[1, 1], [1, 1], [1, 1]], 60: [[1, 20], [1, 20], [1, 20]],
  85: [[3, 20], [1, 20], [1, 5]], 100: [[3, 20], [1, 20], [1, 20]], 140: [[3, 20], [3, 20], [1, 20]],
  180: [[3, 20], [3, 20], [3, 20]],
};
const CROWD = { 85: 'short', 100: 'cheer', 140: 'roar', 180: 'huge' };

test('full turns from Start match: the right recording, once, before the Bowler throws', { skip }, async (t) => {
  const a = await open(t);
  await a.tap('Start game'); await a.wait();
  await a.page.locator('[data-do=closest]').first().tap(); await a.wait();
  await a.tap('Start match'); await a.wait();
  for (const [total, darts] of Object.entries(TURNS)) {
    await a.page.evaluate(() => { window.calls = []; window.starts = []; });
    for (const [i, [m, n]] of darts.entries()) {
      assert.deepEqual(await a.calls(), [], 'nothing is called before the third dart');
      if (m > 1) await a.page.locator(`[data-do=multiplier][data-v="${m}"]`).tap();
      await a.key(n).tap();
      if (i === 2) assert.ok(await a.page.locator('[data-do=bowl]').count(), 'the Bowler can throw at once');
    }
    const want = [total, CROWD[total]].filter(Boolean);
    const played = async () => (await a.calls()).filter((c) => !c.startsWith('(')); // the last turn's may be cut short
    await a.page.waitForFunction((n) => window.starts.length >= n, want.length);
    await a.page.waitForTimeout(150);
    assert.deepEqual(await played(), want);
    const [voice, crowd] = await a.page.evaluate(() => window.starts);
    assert.ok(voice.at - voice.now < 0.35, 'called promptly');
    if (crowd) assert.ok(crowd.at > voice.at + 0.4 && crowd.at < voice.at + voice.length, 'the crowd rises behind the voice');
    await a.wait();
    if (total === '180') await a.page.locator('#big').tap();
    for (let i = 0; i < 3; i++) await a.page.locator('[data-do=bowl][data-v="0"]').tap();
    await a.wait();
    assert.deepEqual(await played(), want, 'the Bowler is never called');
  }
  assert.deepEqual(a.page.errors, []);
});

test('undo stops the call and re-entering calls the corrected total', { skip }, async (t) => {
  const a = await open(t, { saved: { 'scram.game': game([{ n: 20, m: 3 }, { n: 20, m: 1 }]) } });
  await a.tap('20');
  await a.called('100', 'cheer');
  await a.wait();
  await a.tap('Undo'); await a.wait();
  await a.called('100', 'cheer', '(stopped 100)', '(stopped cheer)');
  await a.tap('5');
  await a.called('100', 'cheer', '(stopped 100)', '(stopped cheer)', '85', 'short');
});

test('an undo before the recording is ready means it never plays', { skip }, async (t) => {
  const a = await open(t, { saved: { 'scram.game': game([{ n: 1, m: 1 }, { n: 1, m: 1 }]) } });
  await a.page.evaluate(() => {
    ScramFx.call(60, null);
    ScramFx.stopCall();
  });
  await a.page.waitForTimeout(500);
  assert.deepEqual(await a.calls(), []);
});

test('calls never overlap: a new one stops the last', { skip }, async (t) => {
  const a = await open(t);
  await a.tap('Test sound');
  await a.called('180', 'huge');
  await a.tap('Test sound');
  await a.called('180', 'huge', '(stopped 180)', '(stopped huge)', '180', 'huge');
});

test('mute and the caller setting are separate, and both are remembered', { skip }, async (t) => {
  const a = await open(t, { saved: { 'scram.game': game([{ n: 20, m: 3 }, { n: 20, m: 1 }]) } });
  const again = async () => { await a.tap('20'); await a.wait(); await a.tap('Undo'); await a.wait(); };
  await a.tap('Score caller');
  await again();
  await a.called('cheer', '(stopped cheer)');
  await a.page.reload();
  assert.equal(await a.page.locator('.voice').getAttribute('aria-pressed'), 'false');
  assert.equal(await a.page.locator('[data-do=mute]').getAttribute('aria-pressed'), 'true');
  await a.tap('Score caller');
  await a.tap('Sound');
  await again();
  assert.deepEqual(await a.calls(), []);
  await a.tap('Sound');
  await a.tap('20');
  await a.called('100', 'cheer');
  await a.wait();
  await a.tap('Sound');
  await a.called('100', 'cheer', '(stopped 100)', '(stopped cheer)');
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
  await a.called('15');
  assert.deepEqual(a.page.errors, []);
});

test('every file the page loads is stored for offline use', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  for (const [, file] of html.matchAll(/(?:src|href)="([^"]+)"/g)) assert.ok(sw.includes(`'${file}'`), file);
});

test('the version shown matches the offline cache', () => {
  const number = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').match(/const VERSION = (\d+)/)[1];
  assert.equal(number('app.js'), number('sw.js'));
});

test('there is one whole recording for every total, and the file is under 5 MB', () => {
  require('../calls.js');
  const { bytes, voice, crowd } = globalThis.ScramCalls;
  const data = fs.readFileSync(path.join(ROOT, 'calls.bin'));
  assert.equal(data.length, bytes);
  assert.ok(bytes < 5e6);
  assert.equal(voice.length, 181);
  let at = 0;
  for (const [start, length] of [...voice, ...Object.values(crowd)]) {
    assert.equal(start, at);
    assert.equal(data[start], 0xff, 'starts with an MP3 frame');
    at += length;
  }
  assert.equal(at, bytes);
});
