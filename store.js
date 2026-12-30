/*
 * Scram storage. Everything stays on this device, in the browser's localStorage.
 * Pass a different backend to createStore() for testing.
 */
(function (root) {
  'use strict';

  const KEYS = { game: 'scram.game', bull: 'scram.bull', history: 'scram.history', setup: 'scram.setup', muted: 'scram.muted', voice: 'scram.voice' };

  function createStore(backend) {
    function read(key, fallback) {
      try {
        const value = JSON.parse(backend.getItem(key));
        return value === null ? fallback : value;
      } catch (e) {
        return fallback;
      }
    }
    function write(key, value) {
      try {
        if (value === null) backend.removeItem(key);
        else backend.setItem(key, JSON.stringify(value));
        return true;
      } catch (e) {
        return false; // storage full or blocked
      }
    }

    function loadHistory() {
      const list = read(KEYS.history, []);
      return Array.isArray(list) ? list : [];
    }

    return {
      loadSetup: () => read(KEYS.setup, null),
      saveSetup: (setup) => write(KEYS.setup, setup),

      loadMuted: () => read(KEYS.muted, false) === true,
      saveMuted: (muted) => write(KEYS.muted, muted),

      /** The score caller's voice is on until it is turned off. */
      loadVoice: () => read(KEYS.voice, true) !== false,
      saveVoice: (on) => write(KEYS.voice, on),

      /** The saved game, or null if there is none or it cannot be replayed. */
      loadGame() {
        const game = read(KEYS.game, null);
        if (!game) return null;
        try {
          root.ScramRules.getState(game);
          return game;
        } catch (e) {
          return null;
        }
      },
      saveGame: (game) => write(KEYS.game, game),

      /** The throw for the bull in progress, or null. */
      loadBull() {
        const bull = read(KEYS.bull, null);
        const ok = bull && Array.isArray(bull.players) && bull.players.length === 2 &&
          [null, 0, 1].includes(bull.closest) && Number.isInteger(bull.rethrows);
        return ok ? bull : null;
      },
      saveBull: (bull) => write(KEYS.bull, bull),

      loadHistory,
      /** Adds a finished game, replacing any earlier entry for the same game. */
      record(entry) {
        const list = loadHistory().filter((g) => g.id !== entry.id);
        list.unshift(entry);
        return write(KEYS.history, list);
      },
      remove(id) {
        return write(KEYS.history, loadHistory().filter((g) => g.id !== id));
      },
    };
  }

  /** Highest single innings in the list, or null. The earliest game keeps a tie. */
  function bestInnings(history) {
    let best = null;
    for (const g of history) {
      g.scores.forEach((score, i) => {
        if (!best || score > best.score || (score === best.score && g.date < best.date)) {
          best = { score, name: g.players[i], date: g.date };
        }
      });
    }
    return best;
  }

  root.ScramStore = { createStore, bestInnings };
})(typeof globalThis !== 'undefined' ? globalThis : this);
