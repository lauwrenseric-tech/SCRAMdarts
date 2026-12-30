'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
require('../rules.js');
require('../caller.js');
const R = globalThis.ScramRules;
const C = globalThis.ScramCaller;

const V = (name, lang, extra) => ({ name, lang, voiceURI: name, localService: true, ...extra });

function setup({ voices = [V('Daniel', 'en-GB')], starts = () => true } = {}) {
  const log = [];
  const synth = {
    speaking: false, pending: false, paused: false,
    getVoices: () => voices,
    speak(u) { log.push(u); synth.speaking = true; if (u.onstart && starts(log.length)) u.onstart(); },
    cancel() { log.push('cancel'); synth.speaking = false; },
  };
  const crowd = [];
  const caller = C.createCaller({
    synth, Utterance: function (text) { this.text = text; },
    cheer: (size) => crowd.push(size), hushCheer: () => crowd.push('hush'),
  });
  return { caller, synth, log, crowd, spoken: () => log.filter((u) => u.text && u.volume).map((u) => u.text) };
}
const cheers = (crowd) => crowd.filter((c) => c !== 'hush');

test('numbers are read as words', () => {
  const text = (n) => C.callFor(n).phrases.map((p) => p.text).join(' ');
  assert.equal(text(0), 'No score');
  assert.equal(text(3), 'Three');
  assert.equal(text(26), 'Twenty-six');
  assert.equal(text(60), 'Sixty');
  assert.equal(text(100), 'One hundred!');
  assert.equal(text(101), 'One hundred and one!');
  assert.equal(text(117), 'One hundred and seventeen!');
  assert.equal(text(140), 'One hundred and forty!');
  assert.equal(text(180), 'One hundred and eighty!');
  const all = Array.from({ length: 181 }, (_, n) => text(n));
  assert.equal(new Set(all).size, 181);
  assert.ok(!all.some((t) => /undefined/.test(t)));
});

test('excitement steps up at 100, 140 and 180', () => {
  const size = (n) => C.callFor(n).cheer;
  assert.deepEqual([0, 99, 100, 139, 140, 179, 180].map(size), [null, null, 'small', 'small', 'big', 'big', 'huge']);
  const rate = (n) => C.callFor(n).phrases.at(-1).rate;
  assert.ok(rate(180) < rate(140) && rate(140) < rate(100));
});

test('only the third Batter dart is called', () => {
  let g = R.createGame(['A', 'B'], 0);
  const called = [];
  const one = { n: 1, m: 1 };
  for (const d of [one, one, one, { hit: true }, { hit: false }, { hit: true }, one, one, { n: 0, m: 0 }]) {
    const before = R.getState(g);
    g = R.throwDart(g, d);
    called.push(C.totalToCall(before, R.getState(g)));
  }
  assert.deepEqual(called, [null, null, 3, null, null, null, null, null, 2]);
});

test('picks a deep British voice that works offline', () => {
  const pick = (...v) => C.pickVoice(v).name;
  const daniel = V('Daniel', 'en-GB');
  assert.equal(pick(V('Samantha', 'en-US'), V('Kate', 'en-GB'), daniel, V('Thomas', 'fr-FR')), 'Daniel');
  assert.equal(pick(daniel, V('Daniel (Enhanced)', 'en-GB')), 'Daniel (Enhanced)');
  assert.equal(pick(V('Google UK English Male', 'en-GB', { localService: false }), V('Samantha', 'en-US')), 'Samantha');
  assert.equal(pick(V('Grandpa (English (UK))', 'en-GB'), V('Rocko (English (UK))', 'en-GB'), V('Martha', 'en-GB')), 'Martha');
  assert.equal(pick(V('Albert', 'en-US'), V('Samantha', 'en-US')), 'Samantha');
  assert.equal(pick(V('Microsoft Hazel', 'en-GB'), V('Microsoft George', 'en-GB')), 'Microsoft George');
  assert.equal(C.pickVoice([V('Thomas', 'fr-FR')]), null);
  assert.equal(C.pickVoice([]), null);
});

test('a call speaks at once, with the right voice and crowd', () => {
  const { caller, log, crowd, spoken } = setup();
  caller.call(140);
  assert.deepEqual(spoken(), ['One hundred and forty!']);
  assert.equal(log[0].voice.name, 'Daniel');
  assert.deepEqual(cheers(crowd), ['big']);
});

test('voices that load late are still found', () => {
  const voices = [];
  const { caller, log } = setup({ voices });
  voices.push(V('Daniel', 'en-GB'));
  caller.call(5);
  assert.equal(log[0].voice.name, 'Daniel');
});

test('stopping silences voice and crowd, and the corrected total follows', async () => {
  const { caller, crowd, spoken, log } = setup();
  caller.call(100);
  caller.stop();
  assert.equal(log.at(-1), 'cancel');
  assert.equal(crowd.at(-1), 'hush');
  caller.call(60);
  assert.deepEqual(spoken(), ['One hundred!', 'Sixty']);
});

test('a new call replaces one still being spoken, and can itself be stopped', async () => {
  const { caller, spoken } = setup();
  const wait = () => new Promise((r) => setTimeout(r, 300));
  caller.call(20);
  caller.call(30);
  await wait();
  assert.deepEqual(spoken(), ['Twenty', 'Thirty']);
  caller.call(40);
  caller.stop();
  await wait();
  assert.deepEqual(spoken(), ['Twenty', 'Thirty']);
});

test('mute silences everything; the voice setting leaves the crowd', () => {
  const { caller, spoken, crowd, log } = setup();
  caller.setMuted(true);
  caller.unlock();
  caller.call(180);
  assert.deepEqual([spoken(), cheers(crowd)], [[], []]);
  caller.setMuted(false);
  caller.setVoice(false);
  caller.call(180);
  assert.deepEqual([spoken(), cheers(crowd)], [[], ['huge']]);
  caller.setVoice(true);
  caller.call(1);
  caller.setMuted(true);
  assert.equal(log.at(-1), 'cancel');
});

test('unlocking is silent, and happens again only when asked', () => {
  const { caller, log, synth } = setup();
  caller.unlock();
  synth.speaking = false;
  caller.unlock();
  assert.deepEqual(log.map((u) => u.volume), [0]);
  assert.ok(log[0].text.trim(), 'iOS may never finish an empty phrase');
  caller.unlock(true);
  assert.equal(log.length, 2);
  synth.speaking = false;
  caller.left();
  caller.unlock();
  assert.equal(log.length, 3, 'unlocks again after the app has been left');
});

test('a device with no speech still plays, with its crowd', () => {
  const crowd = [];
  const caller = C.createCaller({ cheer: (s) => crowd.push(s), hushCheer() {} });
  caller.unlock(true);
  caller.call(100);
  caller.stop();
  assert.deepEqual(crowd, ['small']);
});

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

test('nothing is cancelled when nothing is being said', () => {
  const { caller, log, synth } = setup();
  caller.stop();
  caller.call(3);
  synth.speaking = false;
  caller.call(4);
  assert.ok(!log.includes('cancel'));
});

test('a call iOS swallows is tried once more with its own voice, then reported', async () => {
  const works = setup({ starts: (n) => n > 1 });
  works.caller.call(26);
  const broken = setup({ starts: () => false });
  broken.caller.call(26);
  await pause(1900);
  assert.deepEqual(works.spoken(), ['Twenty-six', 'Twenty-six']);
  assert.equal(works.log.at(-1).voice, undefined);
  assert.equal(works.caller.status().problem, '');
  await pause(1700);
  assert.equal(broken.spoken().length, 2);
  assert.match(broken.caller.status().problem, /did not start/);
});

test('a late error from the abandoned try does not disturb the second', async () => {
  const { caller, log, spoken } = setup({ starts: (n) => n > 1 });
  caller.call(26);
  const first = log[0];
  first.onerror({ error: 'synthesis-failed' });
  await pause(300);
  first.onerror({ error: 'canceled' });
  await pause(300);
  assert.deepEqual(spoken(), ['Twenty-six', 'Twenty-six']);
  assert.equal(caller.status().progress, 'speaking');
});

test('stopping also stops the second try', async () => {
  const { caller, spoken } = setup({ starts: () => false });
  caller.call(26);
  caller.stop();
  await pause(1900);
  assert.equal(spoken().length, 1);
});

test('no voices at all: still asks for British English, and says so', () => {
  const { caller, log } = setup({ voices: [] });
  caller.call(7);
  assert.deepEqual([log[0].lang, log[0].voice], ['en-GB', undefined]);
  assert.match(caller.status().voice, /chosen by the device/);
  assert.equal(caller.status().found, 0);
});

test('Test sound speaks with the caller off, but not when muted', () => {
  const { caller, spoken, crowd } = setup();
  caller.setVoice(false);
  caller.test();
  assert.deepEqual([spoken(), cheers(crowd)], [['One hundred', 'and eighty!'], ['huge']]);
  caller.setMuted(true);
  caller.test();
  assert.equal(spoken().length, 2);
});
