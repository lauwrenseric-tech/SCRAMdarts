'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
require('../rules.js');
require('../caller.js');
const R = globalThis.ScramRules;
const C = globalThis.ScramCaller;

function setup() {
  const log = [];
  const caller = C.createCaller({ play: (...what) => log.push(what), stop: () => log.push('stop') });
  return { caller, log };
}

test('the crowd grows at 80, 100, 140 and 180', () => {
  const totals = [0, 79, 80, 99, 100, 139, 140, 179, 180];
  assert.deepEqual(totals.map(C.crowdFor),
    [null, null, 'short', 'short', 'cheer', 'cheer', 'roar', 'roar', 'huge']);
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

test('every total is called, including no score', () => {
  const { caller, log } = setup();
  for (let n = 0; n <= 180; n++) caller.call(n);
  assert.deepEqual(log.map(([total]) => total), Array.from({ length: 181 }, (_, n) => n));
});

test('with the caller off the crowd still cheers, and Test sound still speaks', () => {
  const { caller, log } = setup();
  caller.setVoice(false);
  caller.call(60);
  caller.call(100);
  caller.test();
  assert.deepEqual(log, ['stop', 'stop', [null, 'cheer'], [180, 'huge']]);
});
