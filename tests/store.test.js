'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
require('../rules.js');
require('../store.js');
const { createStore, bestInnings } = globalThis.ScramStore;

function memory(data = {}) {
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
  };
}

// Exactly what the version before the score caller left on people's phones.
const OLD = {
  'scram.game': '{"id":"1-a","players":["Ann","Bob"],"firstBatter":1,"darts":[{"n":20,"m":3},{"n":25,"m":2},{"n":0,"m":0},{"hit":true}],"secondStarted":false}',
  'scram.history': '[{"id":"0-a","date":1700000000000,"players":["Ann","Bob"],"scores":[212,180]}]',
  'scram.setup': '{"names":["Ann","Bob"]}',
  'scram.muted': 'true',
};

test('saves from the previous version still load', () => {
  const store = createStore(memory({ ...OLD }));
  const s = globalThis.ScramRules.getState(store.loadGame());
  assert.deepEqual([s.scores, s.role, s.dartsLeft, s.target], [[0, 110], 'bowler', 2, 2]);
  assert.equal(store.loadHistory()[0].scores[0], 212);
  assert.deepEqual(store.loadSetup().names, ['Ann', 'Bob']);
  assert.equal(store.loadMuted(), true);
  assert.equal(store.loadVoice(), true);
});

test('voice setting is on at first, remembered, and separate from mute', () => {
  const backend = memory();
  assert.equal(createStore(backend).loadVoice(), true);
  createStore(backend).saveVoice(false);
  assert.equal(createStore(backend).loadVoice(), false);
  assert.equal(createStore(backend).loadMuted(), false);
});

test('history replaces a game recorded twice, and can remove one', () => {
  const store = createStore(memory());
  store.record({ id: 'a', date: 1, players: ['A', 'B'], scores: [1, 2] });
  store.record({ id: 'b', date: 2, players: ['A', 'B'], scores: [9, 2] });
  store.record({ id: 'a', date: 3, players: ['A', 'B'], scores: [5, 9] });
  assert.deepEqual(store.loadHistory().map((g) => g.id), ['a', 'b']);
  assert.deepEqual(bestInnings(store.loadHistory()), { score: 9, name: 'A', date: 2 });
  store.remove('a');
  assert.deepEqual(store.loadHistory().map((g) => g.id), ['b']);
});

test('damaged or blocked storage never throws', () => {
  const store = createStore(memory({ 'scram.game': '{"darts":', 'scram.history': '7', 'scram.voice': 'x' }));
  assert.equal(store.loadGame(), null);
  assert.deepEqual(store.loadHistory(), []);
  assert.equal(store.loadVoice(), true);
  const blocked = createStore({ getItem() { throw new Error(); }, setItem() { throw new Error(); } });
  assert.equal(blocked.saveVoice(false), false);
  assert.equal(blocked.loadVoice(), true);
});
