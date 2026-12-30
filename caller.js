/*
 * Scram score caller: decides what is called, and with what crowd, after the Batter's third dart.
 * The voice and the crowd are recordings, played by fx.js. Nothing in the game ever waits for them.
 */
(function (root) {
  'use strict';

  /** The crowd for a total: none below 80, then four sizes. */
  function crowdFor(total) {
    if (total === 180) return 'huge';
    if (total >= 140) return 'roar';
    if (total >= 100) return 'cheer';
    return total >= 80 ? 'short' : null;
  }

  /** The total to call for the dart just thrown, or null if it did not end a Batter's turn. */
  function totalToCall(before, after) {
    return before.role === 'batter' && before.dartsLeft === 1 ? after.lastTurn.points : null;
  }

  /** play(total or null, crowd or null) starts a call, replacing any other; stop() ends it. */
  function createCaller({ play, stop }) {
    let voiceOn = true;
    return {
      call(total) {
        const crowd = crowdFor(total);
        if (voiceOn || crowd) play(voiceOn ? total : null, crowd);
        else stop();
      },
      /** The Test sound button speaks even with the caller turned off. */
      test() { play(180, crowdFor(180)); },
      stop,
      /** Turns the voice on or off. The crowd still cheers without it. */
      setVoice(value) { voiceOn = value; if (!voiceOn) stop(); },
    };
  }

  root.ScramCaller = { crowdFor, totalToCall, createCaller };
})(typeof globalThis !== 'undefined' ? globalThis : this);
