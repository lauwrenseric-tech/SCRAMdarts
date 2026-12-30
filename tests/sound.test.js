/* The audio itself: starting it, losing it, getting it back, and doing without it. */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { open, game, skip } = require('./browser.js');

/** Counts contexts and clips, and lets a test break the audio as iOS does. */
function spy() {
  window.made = [];
  window.clips = [];
  window.session = { type: 'auto' };
  Object.defineProperty(navigator, 'audioSession', { value: window.session });
  const Real = window.AudioContext;
  window.AudioContext = class extends Real {
    constructor() { super(); window.made.push({ ctx: this, inTap: navigator.userActivation.isActive }); }
    get state() { return window.dead ? 'interrupted' : super.state; }
    get currentTime() { return window.dead ? 0 : super.currentTime; }
  };
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () { window.clips.push(this.src); return play.call(this); };
}
const status = (a) => a.page.locator('#sound-status').innerText();
const shows = (a, text) => a.page.waitForFunction((t) => document.getElementById('sound-status').innerText.includes(t), text);
const away = (a) => a.page.evaluate(() => {
  for (const hidden of [true, false]) {
    Object.defineProperty(document, 'hidden', { value: hidden, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }
});

test('nothing starts before a tap, and the first tap starts it in playback mode', { skip }, async (t) => {
  const a = await open(t, { prepare: spy });
  assert.equal(await a.page.evaluate(() => window.made.length), 0);
  assert.match(await status(a), /waiting for a tap/);
  await a.tap('Test sound');
  await a.called('180', 'huge');
  await shows(a, 'Audio: running, playback');
  assert.match(await status(a), /Caller: 180 \+ huge playing[\s\S]*Error: none[\s\S]*Scram v\d+, browser/);
  assert.deepEqual(await a.page.evaluate(() => window.made.map((m) => m.inTap)), [true]);
  await a.tap('Test sound');
  assert.equal(await a.page.evaluate(() => window.made.length), 1, 'healthy audio is left alone');
});

test('Resume game starts the audio too', { skip }, async (t) => {
  const a = await open(t, { prepare: spy, saved: { 'scram.game': game([{ n: 1, m: 1 }]) } });
  await a.tap('‹ Home');
  await a.page.reload();
  await a.page.locator('.key[data-v="5"]').tap();
  assert.equal(await a.page.evaluate(() => window.made.length), 1);
});

test('after leaving the app, the next tap starts fresh audio', { skip }, async (t) => {
  const a = await open(t, { prepare: spy });
  await a.tap('Test sound');
  await shows(a, 'Audio: running');
  await away(a);
  await a.tap('Test sound');
  await shows(a, 'Audio: running');
  assert.deepEqual(await a.page.evaluate(() => window.made.map((m) => m.ctx.state)), ['closed', 'running']);
});

test('when live audio is stuck it plays clips, and goes back once it recovers', { skip }, async (t) => {
  const a = await open(t, { prepare: `(${spy})(); window.dead = true;` });
  await a.tap('Test sound');
  await shows(a, 'stuck, using clips');
  assert.match(await status(a), /Error: Audio did not start: interrupted/);
  await a.page.evaluate(() => { window.clips.length = 0; });
  await a.tap('Test sound');
  const silence = await a.page.evaluate(() => window.clips[0]);
  await a.page.waitForFunction((quiet) => window.clips.some((c) => c !== quiet), silence);
  await shows(a, 'huge playing');
  const heard = await a.page.evaluate(async () => {
    const wav = await (await fetch(window.clips.at(-1))).arrayBuffer();
    const buffer = await new OfflineAudioContext(1, 1, 32000).decodeAudioData(wav);
    return { seconds: buffer.duration, peak: buffer.getChannelData(0).reduce((m, v) => Math.max(m, Math.abs(v)), 0) };
  });
  assert.ok(heard.seconds > 8 && heard.peak > 0.5, 'the call and its crowd, recorded as one');
  assert.match(await status(a), /Caller: 180 \+ huge playing/);
  await a.page.evaluate(() => { window.dead = false; });
  await a.tap('Test sound');
  await shows(a, 'Audio: running');
  assert.deepEqual(a.page.errors, []);
});

test('mute stays silent, and turning sound on starts it in that tap', { skip }, async (t) => {
  const a = await open(t, { prepare: spy, saved: { 'scram.muted': true } });
  await a.tap('Test sound');
  assert.deepEqual([await a.calls(), await a.page.evaluate(() => window.made.length + window.clips.length)], [[], 0]);
  assert.match(await status(a), /muted/);
  await a.tap('Sound');
  await shows(a, 'Audio: running');
});

test('a call and its crowd never clip, and end in silence', { skip }, async (t) => {
  const a = await open(t);
  const peaks = await a.page.evaluate(async () => {
    const out = {};
    for (const [total, crowd] of [[60, null], [85, 'short'], [100, 'cheer'], [140, 'roar'], [180, 'huge']]) {
      // The app's own player, run into a recorder in place of the loudspeaker.
      const src = await new Promise((done) => {
        const play = HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play = function () { HTMLMediaElement.prototype.play = play; done(this.src); return Promise.resolve(); };
        ScramFx.call(total, crowd);
      });
      const buffer = await new OfflineAudioContext(1, 1, 32000).decodeAudioData(await (await fetch(src)).arrayBuffer());
      const d = buffer.getChannelData(0);
      let peak = 0;
      for (const v of d) peak = Math.max(peak, Math.abs(v));
      let tail = 0;
      for (const v of d.slice(-300)) tail = Math.max(tail, Math.abs(v));
      out[total] = [peak, tail];
    }
    return out;
  });
  for (const [total, [peak, tail]] of Object.entries(peaks)) {
    assert.ok(peak > 0.4 && peak < 0.999, `${total} peaks at ${peak}`);
    assert.ok(tail < 0.01, `${total} ends at ${tail}`);
  }
});
