/*
 * Scram rules. Knows nothing about the screen or about storage.
 *
 * A game is just the players, who bats first, and the list of darts thrown.
 * Everything else (scores, whose turn, target, winner) is worked out by
 * replaying the darts, so undo is simply "drop the last dart and replay".
 *
 * Before a game there is a throw for the bull, kept as its own small record so
 * that it never touches the darts, the score or undo.
 *
 * In each innings the Batter throws first, then turns alternate. The innings
 * ends the moment the Bowler hits 10.
 *
 * Batter dart: { n: 1-20, m: 1-3 }, { n: 25, m: 1 or 2 }, or { n: 0, m: 0 } for a miss
 * Bowler dart: { hit: true or false }
 */
(function (root) {
  'use strict';

  const DARTS_PER_TURN = 3;
  const LAST_TARGET = 10;

  function createGame(names, firstBatter, info) {
    if (firstBatter !== 0 && firstBatter !== 1) throw new Error('firstBatter must be 0 or 1');
    return Object.assign({}, info, {
      players: [names[0], names[1]],
      firstBatter,
      darts: [],
      secondStarted: false,
    });
  }

  // ---------- closest to the bull: decides who bats first ----------

  /** closest is null until a name is chosen; rethrows counts "too close" calls. */
  function createBullOff(names) {
    return { players: [names[0], names[1]], closest: null, rethrows: 0 };
  }
  function chooseClosest(bull, player) {
    if (player !== 0 && player !== 1) throw new Error('player must be 0 or 1');
    return Object.assign({}, bull, { closest: player });
  }
  function tooClose(bull) {
    return Object.assign({}, bull, { closest: null, rethrows: bull.rethrows + 1 });
  }
  /** Goes back to the question after tapping the wrong name. */
  function clearClosest(bull) {
    return Object.assign({}, bull, { closest: null });
  }
  /** The closest player bats first, and the Batter throws first. */
  function startMatch(bull, info) {
    if (bull.closest === null) throw new Error('Nobody has won the bull yet');
    return createGame(bull.players, bull.closest, info);
  }

  // ---------- the match ----------

  function isValidDart(role, dart) {
    if (!dart || typeof dart !== 'object') return false;
    if (role === 'bowler') return typeof dart.hit === 'boolean';
    const { n, m } = dart;
    if (!Number.isInteger(n) || !Number.isInteger(m)) return false;
    if (n === 0) return m === 0;
    if (n === 25) return m === 1 || m === 2;
    return n >= 1 && n <= 20 && m >= 1 && m <= 3;
  }

  function dartLabel(dart) {
    if (dart.n === 0) return 'Miss';
    if (dart.n === 25) return dart.m === 2 ? 'Bull' : '25';
    return ['', '', 'D', 'T'][dart.m] + dart.n;
  }

  /**
   * The dart for a number button (1-20, 25, 50 for the Bull, 0 for a miss) with Single (1),
   * Double (2) or Treble (3) chosen. Null if the board has no such bed.
   */
  function batterDart(value, multiplier) {
    if (value === 0) return { n: 0, m: 0 };
    const dart = value === 50 ? { n: 25, m: multiplier === 3 ? 3 : 2 } : { n: value, m: multiplier };
    return isValidDart('batter', dart) ? dart : null;
  }

  const batterOf = (game, innings) => (innings === 0 ? game.firstBatter : 1 - game.firstBatter);

  /** Works out the full position from the darts thrown so far. */
  function getState(game) {
    if (game.firstBatter !== 0 && game.firstBatter !== 1) throw new Error('Game has no first Batter');
    const innings = [0, 1].map((i) => ({
      batter: batterOf(game, i),
      bowler: 1 - batterOf(game, i),
      score: 0,
      hits: 0,
      over: false,
    }));
    let at = 0; // innings being played; 2 once both are over
    let role = 'batter';
    let turn = [];
    let lastTurn = null;

    for (const dart of game.darts) {
      if (at > 1) throw new Error('Dart thrown after the game ended');
      if (!isValidDart(role, dart)) throw new Error('Invalid ' + role + ' dart');
      const inn = innings[at];

      if (role === 'bowler') {
        const target = inn.hits + 1;
        if (dart.hit) inn.hits += 1;
        turn.push({ hit: dart.hit, target, points: 0, label: dart.hit ? 'Hit ' + target : 'Miss' });
      } else {
        const points = dart.n * dart.m;
        inn.score += points;
        turn.push({ hit: points > 0, points, label: dartLabel(dart) });
      }

      inn.over = inn.hits === LAST_TARGET;
      if (inn.over || turn.length === DARTS_PER_TURN) {
        lastTurn = summarise(turn, role, inn[role], at);
        turn = [];
        role = inn.over || role === 'bowler' ? 'batter' : 'bowler';
        if (inn.over) at += 1;
      }
    }

    let phase = 'playing';
    if (at === 2) phase = 'finished';
    else if (at === 1 && !game.secondStarted) phase = 'break';

    // At the break, the innings on show is still the first one.
    const shown = phase === 'playing' ? at : phase === 'break' ? 0 : 1;
    const current = innings[shown];
    const scores = [0, 0];
    innings.forEach((inn) => { scores[inn.batter] = inn.score; });

    const state = {
      phase,
      innings: shown,
      batter: current.batter,
      bowler: current.bowler,
      role: phase === 'playing' ? role : null,
      player: phase === 'playing' ? current[role] : null,
      dartsLeft: phase === 'playing' ? DARTS_PER_TURN - turn.length : 0,
      turn: summarise(turn, role, current[role], shown),
      lastTurn,
      hits: current.hits,
      target: current.over ? null : current.hits + 1,
      scores,
      firstScore: innings[0].score,
      // Points the second Batter still needs to win. 0 means already in front.
      pointsNeeded: at >= 1 ? Math.max(0, innings[0].score + 1 - innings[1].score) : null,
      result: null,
    };
    if (phase === 'finished') {
      const margin = Math.abs(scores[0] - scores[1]);
      state.result = {
        winner: margin === 0 ? null : scores[0] > scores[1] ? 0 : 1,
        margin,
        draw: margin === 0,
      };
    }
    return state;
  }

  function summarise(darts, role, player, innings) {
    return {
      role,
      player,
      innings,
      darts,
      points: darts.reduce((sum, d) => sum + d.points, 0),
      hits: darts.filter((d) => d.hit).length,
    };
  }

  /** Returns a new game with the dart added. The original is not changed. */
  function throwDart(game, dart) {
    const state = getState(game);
    if (state.phase !== 'playing') throw new Error('No dart can be thrown now');
    if (!isValidDart(state.role, dart)) throw new Error('Invalid ' + state.role + ' dart');
    return Object.assign({}, game, { darts: game.darts.concat([dart]) });
  }

  function startSecondInnings(game) {
    if (getState(game).phase !== 'break') throw new Error('Not at the innings break');
    return Object.assign({}, game, { secondStarted: true });
  }

  /** Takes back the last dart, across turns, the innings break and the result. */
  function undo(game) {
    if (game.darts.length === 0) return game;
    const back = Object.assign({}, game, { darts: game.darts.slice(0, -1), secondStarted: false });
    // With the flag off, 'break' means the first innings is still complete,
    // so the dart taken back was in the second innings and play stays there.
    back.secondStarted = getState(back).phase === 'break';
    return back;
  }

  root.ScramRules = {
    DARTS_PER_TURN, LAST_TARGET,
    createBullOff, chooseClosest, tooClose, clearClosest, startMatch,
    createGame, getState, throwDart, startSecondInnings, undo, dartLabel, batterDart,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
