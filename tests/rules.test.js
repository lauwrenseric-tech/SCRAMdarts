'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
require('../rules.js');
const R = globalThis.ScramRules;

const S = (n) => ({ n, m: 1 }), D = (n) => ({ n, m: 2 }), T = (n) => ({ n, m: 3 });
const MISS = { n: 0, m: 0 }, HIT = { hit: true }, WIDE = { hit: false };
const play = (game, ...darts) => darts.flat(Infinity).reduce(R.throwDart, game);
const fresh = (first = 0) => R.createGame(['Ann', 'Bob'], first, { id: 'g1' });
const none = [WIDE, WIDE, WIDE], hits = [HIT, HIT, HIT];

/** One whole innings: three scoring darts, then nothing while the Bowler hits 1 to 10. */
const innings = (...scoring) =>
  [scoring, hits, [MISS, MISS, MISS], hits, [MISS, MISS, MISS], hits, [MISS, MISS, MISS], HIT];

test('closest to the bull bats first and throws first', () => {
  let bull = R.createBullOff(['Ann', 'Bob']);
  assert.throws(() => R.startMatch(bull));
  bull = R.tooClose(R.chooseClosest(bull, 0));
  assert.deepEqual([bull.closest, bull.rethrows], [null, 1]);
  const s = R.getState(R.startMatch(R.chooseClosest(bull, 1), { id: 'x' }));
  assert.deepEqual([s.batter, s.bowler, s.role, s.player, s.dartsLeft, s.target], [1, 0, 'batter', 1, 3, 1]);
  assert.equal(R.clearClosest(R.chooseClosest(bull, 1)).closest, null);
});

test('number buttons: single, double and treble', () => {
  for (let n = 1; n <= 20; n++) {
    for (const m of [1, 2, 3]) assert.deepEqual(R.batterDart(n, m), { n, m });
  }
  assert.deepEqual(R.batterDart(0, 3), MISS);
  assert.deepEqual(R.batterDart(25, 1), S(25));
  assert.deepEqual(R.batterDart(50, 1), D(25));
});

test('with Double lit 25 counts 50 and Bull stays 50; neither exists as a treble', () => {
  assert.deepEqual(R.batterDart(25, 2), D(25));
  assert.deepEqual(R.batterDart(50, 2), D(25));
  assert.equal(R.batterDart(25, 3), null);
  assert.equal(R.batterDart(50, 3), null);
});

test('Batter scores the full value of each dart', () => {
  const s = R.getState(play(fresh(), S(20), D(20), T(20)));
  assert.deepEqual(s.scores, [120, 0]);
  assert.equal(s.lastTurn.points, 120);
  assert.deepEqual(s.lastTurn.darts.map((d) => d.label), ['20', 'D20', 'T20']);
  assert.equal(R.getState(play(fresh(), S(25), D(25), MISS)).scores[0], 75);
  assert.equal(R.getState(play(fresh(), T(20), T(20), T(20))).lastTurn.points, 180);
});

test('turns alternate every three darts', () => {
  let g = fresh();
  const roles = [];
  for (const d of [S(1), S(1), S(1), ...none, MISS]) { roles.push(R.getState(g).role); g = R.throwDart(g, d); }
  assert.deepEqual(roles, ['batter', 'batter', 'batter', 'bowler', 'bowler', 'bowler', 'batter']);
  assert.equal(R.getState(g).dartsLeft, 2);
});

test('Bowler must hit 1 to 10 in order, and scores no points', () => {
  const s = R.getState(play(fresh(), S(1), S(1), S(1), HIT, WIDE, HIT));
  assert.deepEqual([s.hits, s.target, s.scores[1]], [2, 3, 0]);
});

test('invalid darts are refused', () => {
  for (const d of [T(25), S(21), S(-1), D(0), { n: 5, m: 4 }, { n: 1.5, m: 1 }, HIT, null]) {
    assert.throws(() => R.throwDart(fresh(), d));
  }
  assert.throws(() => play(fresh(), S(1), S(1), S(1), S(1)), /bowler/);
});

test('hitting 10 ends the innings at once, even mid-turn, and roles swap', () => {
  const g = play(fresh(), innings(T(20), S(5), S(1)));
  const s = R.getState(g);
  assert.deepEqual([s.phase, s.firstScore, s.pointsNeeded, s.target], ['break', 66, 67, null]);
  assert.throws(() => R.throwDart(g, S(1)));
  const s2 = R.getState(R.startSecondInnings(g));
  assert.deepEqual([s2.phase, s2.innings, s2.batter, s2.role, s2.target, s2.dartsLeft], ['playing', 1, 1, 'batter', 1, 3]);
});

test('second innings plays on after the target is passed; higher score wins', () => {
  let g = R.startSecondInnings(play(fresh(), innings(S(10), S(10), S(10))));
  g = play(g, S(20), S(20), S(20));
  assert.deepEqual([R.getState(g).phase, R.getState(g).pointsNeeded], ['playing', 0]);
  g = play(g, innings().slice(1));
  assert.deepEqual(R.getState(g).result, { winner: 1, margin: 30, draw: false });
  assert.throws(() => R.throwDart(g, S(1)));
});

test('first Batter can win, and equal scores draw', () => {
  const second = (n) => play(R.startSecondInnings(play(fresh(), innings(S(10), S(10), S(10)))), innings(S(10), S(10), S(n)));
  assert.deepEqual(R.getState(second(9)).result, { winner: 0, margin: 1, draw: false });
  assert.deepEqual(R.getState(second(10)).result, { winner: null, margin: 0, draw: true });
});

test('undo retraces every position in a whole match', () => {
  let g = fresh();
  const seen = [];
  const add = (d) => { seen.push(g); g = R.throwDart(g, d); };
  innings(T(20), D(5), S(1)).flat().forEach(add);
  const atBreak = g;
  g = R.startSecondInnings(g);
  innings(S(1), S(2), S(3)).flat().forEach(add);
  while (seen.length) {
    g = R.undo(g);
    assert.deepEqual(R.getState(g), R.getState(seen.pop()));
  }
  assert.equal(R.undo(g), g);
  assert.equal(R.getState(R.undo(R.startSecondInnings(atBreak))).innings, 0);
});

test('throwing and undoing never change the original game', () => {
  const g = fresh(), before = JSON.stringify(g);
  R.undo(R.throwDart(g, S(3)));
  assert.equal(JSON.stringify(g), before);
});
