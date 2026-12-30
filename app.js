/* Scram interface: draws the screens and passes taps to the rules. */
(function () {
  'use strict';
  const R = ScramRules;
  const Fx = ScramFx;
  const store = ScramStore.createStore(window.localStorage);
  const app = document.getElementById('app');
  const NAME_LENGTH = 14;
  // Ignore taps briefly after the buttons change under your thumb.
  const SWAP_GUARD_MS = 350;
  const VERSION = 6; // the same number as in sw.js; shown with the sound test
  // Opened from an iPhone or iPad Home Screen, where iOS blurs the top of the page.
  const homeScreen = navigator.standalone === true;
  document.documentElement.classList.toggle('ios-app', homeScreen);

  let game = store.loadGame();
  let bull = store.loadBull(); // the throw for the bull, while it is being decided
  let screen = 'start';
  let multiplier = 1; // 2 or 3 while Double or Treble is lit, for one dart only
  let guardUntil = 0;
  let opening = true; // the dart only flies in when the app opens
  let muted = store.loadMuted();
  let voiceOn = store.loadVoice();
  const caller = ScramCaller.createCaller({
    synth: window.speechSynthesis,
    Utterance: window.SpeechSynthesisUtterance,
    cheer: Fx.cheer,
    hushCheer: Fx.hushCheer,
    beforeSpeech: Fx.playSilence,
  });
  Fx.setMuted(muted);
  caller.setMuted(muted);
  caller.setVoice(voiceOn);
  const setup = Object.assign({ names: ['', ''] }, store.loadSetup());

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
  const formatDate = (ms) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

  // ---------- screens ----------

  const views = {
    start() {
      const live = game && R.getState(game).phase !== 'finished';
      return `
      <section class="start ${opening ? 'landing' : ''}">
        ${ScramBoard.litBoard({ dart: true })}
        <div class="panel">
        <h1>Scram</h1>
        ${live ? `<button class="btn primary resume" data-do="resume">Resume game<small>${esc(game.players[0])} v ${esc(game.players[1])}</small></button>` : ''}
        <form id="setup" autocomplete="off">
          <div class="names">
            ${[0, 1].map((i) => `<label>Player ${i + 1}
              <input name="p${i}" data-name="${i}" maxlength="${NAME_LENGTH}" value="${esc(setup.names[i])}" placeholder="Name"
                autocapitalize="words" autocorrect="off" spellcheck="false" enterkeyhint="done"></label>`).join('')}
          </div>
          <button class="btn ${live ? '' : 'primary'} big">${live ? 'Start new game' : 'Start game'}</button>
        </form>
        <div class="row"><button class="btn quiet" data-do="history">History</button>${voiceButton()}${soundButton()}</div>
        <div class="check"><button class="btn" data-do="test">Test sound</button><p id="sound-status">${soundStatus()}</p></div>
        </div>
      </section>`;
    },

    bull() {
      const names = bull.players.map(esc);
      if (bull.closest !== null) {
        const batter = names[bull.closest], bowler = names[1 - bull.closest];
        return `
        <section class="card">
          <p class="eyebrow">${batter} was closest to the bull</p>
          <div class="walkon">
            <div class="side">${ScramBoard.batIcon()}<div><b class="fit">${batter}</b><span>is batting, and throws first</span></div></div>
            <div class="side away"><div><b class="fit">${bowler}</b><span>is bowling</span></div>${ScramBoard.dartIcon()}</div>
            <div class="vs">VS</div>
          </div>
          <div class="actions">
            <button class="btn primary big" data-do="match">Start match</button>
            <button class="btn" data-do="unchoose">Wrong name? Go back</button>
          </div>
        </section>`;
      }
      return `
      <section class="card bull">
        <header><button class="btn quiet" data-do="leavebull">‹ Back</button></header>
        ${ScramBoard.litBoard()}
        <div class="panel">
        <h2>Closest to the bull</h2>
        ${bull.rethrows
          ? '<p class="again">Too close! Both throw again.</p>'
          : '<p class="lead">Each player throws one dart at the bullseye.</p>'}
        <div class="actions">
          <h3>Who was closest?</h3>
          <div class="pick">${[0, 1].map((i) => `<button class="btn name" data-do="closest" data-v="${i}"><span class="fit">${names[i]}</span></button>`).join('')}</div>
          <button class="btn" data-do="tooclose">Too close to call, throw again</button>
        </div>
        </div>
      </section>`;
    },

    game() {
      const s = R.getState(game);
      const bowling = s.role === 'bowler';
      return `
      <section class="game ${s.role} ${s.innings === 1 ? 'chase' : ''}">
        <header>
          <button class="btn quiet" data-do="home">‹ Home</button>
          <div><span>${s.innings === 0 ? '1st' : '2nd'} innings</span>${voiceButton()}${soundButton()}</div>
        </header>
        <div class="scores">${[0, 1].map((i) => `
          <div class="score ${s.player === i ? 'on' : ''}">
            <div class="who fit">${esc(game.players[i])}</div>
            <div class="chalk num fit">${s.scores[i]}</div>
            <div class="role">${s.batter === i ? 'Batter' : 'Bowler'}</div>
          </div>`).join('')}
        </div>
        ${s.innings === 1 ? `<p class="need">${chaseText(s)}</p>` : ''}
        <div class="turn">
          <div class="now"><b class="fit">${esc(game.players[s.player])}</b><span>${bowling ? 'bowling' : 'batting'}</span></div>
          <div class="darts" role="img" aria-label="${plural(s.dartsLeft, 'dart')} left">${[3, 2, 1].map((d) => dartIcon(d <= s.dartsLeft)).join('')}</div>
        </div>
        <div class="progress ${s.target === R.LAST_TARGET ? 'pressure' : ''}">
          <div class="target"><span>Bowler<br>needs</span><b class="chalk">${s.target}</b></div>
          <ol aria-label="Bowler has hit ${s.hits} of 10">${Array.from({ length: 10 }, (_, i) => i + 1).map((n) =>
            `<li class="${n < s.target ? 'done' : n === s.target ? 'next' : ''}">${n}</li>`).join('')}</ol>
        </div>
        ${turnStrip(s)}
        ${bowling ? bowlerPad(s) : batterPad()}
      </section>`;
    },

    break() {
      const s = R.getState(game);
      const [batter, bowler] = [s.batter, s.bowler].map((i) => esc(game.players[i]));
      return `
      <section class="card two">
        <div class="tv push">
          <p class="bar">End of 1st innings</p>
          <div class="line"><span class="fit">${batter}</span><b class="chalk">${s.firstScore}</b></div>
          <h2>Target</h2>
          <div class="chalk huge fit">${s.pointsNeeded}</div>
          <p class="lead fit">${bowler} needs <b>${s.pointsNeeded}</b> to win</p>
        </div>
        <div class="panel">
        <div class="swap">
          <h3>Swap roles</h3>
          <p><b>${bowler}</b> is now the Batter and throws first</p>
          <p><b>${batter}</b> is now the Bowler</p>
        </div>
        <div class="actions push">
          <button class="btn primary big" data-do="second">Start 2nd innings</button>
          <button class="btn" data-do="undo">Undo last dart</button>
        </div>
        </div>
      </section>`;
    },

    result() {
      const s = R.getState(game);
      const { winner, margin, draw } = s.result;
      return `
      <section class="card two result">
        <div class="beam"></div>
        <div class="panel">
        <p class="eyebrow push">Final score</p>
        ${draw
          ? '<h2 class="winner draw fit">It’s a draw</h2>'
          : `<h2 class="winner fit">${esc(game.players[winner])}</h2><h3 class="wins">wins</h3>`}
        <p class="lead">${draw ? 'Nothing between you' : 'by <b>' + plural(margin, 'point') + '</b>'}</p>
        </div>
        <div class="panel">
        <div class="scores">${[0, 1].map((i) => `
          <div class="score ${winner === i ? 'on' : ''}">
            <div class="who fit">${esc(game.players[i])}</div>
            <div class="chalk num fit">${s.scores[i]}</div>
          </div>`).join('')}
        </div>
        <div class="actions push">
          <button class="btn primary big" data-do="rematch">Rematch</button>
          <button class="btn big" data-do="new">New game</button>
          <div class="row">
            <button class="btn quiet" data-do="undo">Undo last dart</button>
            <button class="btn quiet" data-do="history">History</button>
          </div>
        </div>
        </div>
      </section>`;
    },

    history() {
      const list = store.loadHistory();
      const best = ScramStore.bestInnings(list);
      return `
      <section class="history">
        <header><button class="btn quiet" data-do="back">‹ Back</button><h2>History</h2></header>
        ${best ? `<div class="best"><span>Highest innings</span><b class="chalk">${best.score}</b>
          <span>${esc(best.name)}, ${formatDate(best.date)}</span></div>
        <ul>${list.map((g) => `
          <li>
            <div class="when">${formatDate(g.date)}</div>
            ${[0, 1].map((i) => `<div class="line ${g.scores[i] > g.scores[1 - i] ? 'won' : ''}"><span>${esc(g.players[i])}</span><b>${g.scores[i]}</b></div>`).join('')}
            <button class="btn quiet del" data-do="delete" data-v="${esc(g.id)}" aria-label="Delete ${esc(g.players[0])} v ${esc(g.players[1])}, ${formatDate(g.date)}">Delete</button>
          </li>`).join('')}</ul>`
        : '<p class="empty">No games yet. Finished games will show up here.</p>'}
      </section>`;
    },
  };

  // ---------- pieces of the game screen ----------

  function chaseText(s) {
    const name = esc(game.players[s.batter]);
    if (s.pointsNeeded > 0) return `${name} needs <b>${s.pointsNeeded}</b> to win`;
    return `${name} leads by <b>${s.scores[s.batter] - s.firstScore}</b>. Play on!`;
  }

  const dartIcon = (left) =>
    `<svg viewBox="0 0 14 44" class="${left ? '' : 'gone'}"><path d="M7 43V30M5.5 30h3V17h-3zM7 17V9M7 12 2 8V1l5 4 5-4v7z"/></svg>`;

  const soundButton = () => `
    <button type="button" class="sound" data-do="mute" aria-label="Sound" aria-pressed="${!muted}">
      <svg viewBox="0 0 28 28"><path class="body" d="M4 10.5h4.5L14 6v16l-5.5-4.5H4z"/>
      ${muted ? '<path d="M18 11l6 6M24 11l-6 6"/>' : '<path d="M18 10.5a5 5 0 0 1 0 7M21 7.5a9.2 9.2 0 0 1 0 13"/>'}</svg>
    </button>`;

  const voiceButton = () => `
    <button type="button" class="sound voice" data-do="voice" aria-label="Score caller" aria-pressed="${voiceOn}">
      <svg viewBox="0 0 28 28"><rect class="body" x="10.5" y="4" width="7" height="12.5" rx="3.5"/><path d="M6.5 13.5a7.5 7.5 0 0 0 15 0M14 21v3.5"/>
      ${voiceOn ? '' : '<path class="gap" d="M5 4.5l18 19"/><path d="M5 4.5l18 19"/>'}</svg><span>Caller ${voiceOn ? 'on' : 'off'}</span>
    </button>`;

  /** Small print under Test sound, so a screenshot shows what the audio is doing. */
  function soundStatus() {
    const a = Fx.status();
    const v = caller.status();
    const problems = [a.problem, v.problem].filter(Boolean).join('. ');
    return [
      `Audio: ${a.state}${a.mode ? ', ' + a.mode : ''}, ${a.clock.toFixed(1)}s`,
      `Voice: ${v.voice}, ${v.progress}, ${plural(v.found, 'voice')}`,
      `Error: ${problems || 'none'}`,
      `Scram v${VERSION}, ${homeScreen ? 'Home Screen' : 'browser'}${muted ? ', muted' : ''}${voiceOn ? '' : ', caller off'}`,
    ].map(esc).join('<br>');
  }
  setInterval(() => {
    const el = document.getElementById('sound-status');
    if (el && !document.hidden) el.innerHTML = soundStatus();
  }, 500);

  function turnStrip(s) {
    // Until the first dart of a turn lands, keep the turn just finished on show.
    const previous = s.turn.darts.length === 0 && s.lastTurn && s.lastTurn.innings === s.innings;
    const t = previous ? s.lastTurn : s.turn;
    const total = t.role === 'bowler' ? plural(t.hits, 'hit') : t.points;
    return `
      <div class="strip ${previous ? 'previous' : ''}">
        <span class="cap">${previous ? esc(game.players[t.player]) + ' threw' : 'This turn'}</span>
        <div>${[0, 1, 2].map((i) => {
          const d = t.darts[i];
          return `<i class="${d ? (d.hit ? 'hit' : 'miss') : ''}">${d ? d.label : '·'}</i>`;
        }).join('')}<b>${total}</b></div>
      </div>`;
  }

  const undoKey = () => `<button class="key undo" data-do="undo" ${game.darts.length ? '' : 'disabled'}>Undo</button>`;

  function batterPad() {
    const prefix = ['', '', 'D', 'T'][multiplier];
    const name = ['', '', 'Double ', 'Treble '][multiplier];
    const face = (n) => `${prefix ? `<small>${prefix}</small>` : ''}${n}`;
    const treble = multiplier === 3; // the board has no treble 25 or treble Bull
    return `
      <div class="pad m${multiplier}">
        <div class="beds">${[[2, 'Double'], [3, 'Treble']].map(([m, label]) =>
          `<button data-do="multiplier" data-v="${m}" aria-pressed="${multiplier === m}">${label}</button>`).join('')}</div>
        <div class="keys">
          ${Array.from({ length: 20 }, (_, i) => i + 1).map((n) =>
            `<button class="key ${(n + Math.floor((n - 1) / 5)) % 2 ? 'a' : 'b'}" data-do="score" data-v="${n}" aria-label="${name}${n}">${face(n)}</button>`).join('')}
          <button class="key outer" data-do="score" data-v="25" ${treble ? 'disabled' : `aria-label="${name}25"`}>${treble ? 25 : face(25)}</button>
          <button class="key bull" data-do="score" data-v="50" ${treble ? 'disabled' : ''}>Bull</button>
          <button class="key none" data-do="score" data-v="0">Miss</button>
          ${undoKey()}
        </div>
      </div>`;
  }

  function bowlerPad(s) {
    return `
      <div class="pad bowl">
        <button class="key hit" data-do="bowl" data-v="1">Hit <b class="chalk">${s.target}</b></button>
        <button class="key none" data-do="bowl" data-v="0">Miss</button>
        ${undoKey()}
      </div>`;
  }

  // ---------- drawing ----------

  function render() {
    app.innerHTML = views[screen]();
    app.dataset.screen = screen;
    opening = false;
    fitText();
    updateWakeLock();
  }

  function show(name) {
    screen = name;
    render();
    app.scrollTop = 0;
  }

  /** Shows whichever screen the current game is up to. */
  function showGame() {
    show({ playing: 'game', break: 'break', finished: 'result' }[R.getState(game).phase]);
  }

  /** Shrinks long names and big scores until they fit their box. */
  function fitText() {
    app.querySelectorAll('.fit').forEach((el) => {
      el.style.fontSize = '';
      let size = parseFloat(getComputedStyle(el).fontSize);
      while (el.scrollWidth > el.clientWidth && size > 14) {
        size = Math.max(14, Math.floor(Math.min(size - 1, size * el.clientWidth / el.scrollWidth)));
        el.style.fontSize = size + 'px';
      }
    });
  }

  // ---------- playing ----------

  function save(next) {
    game = next;
    if (!store.saveGame(game)) say('This phone could not save the game.');
  }

  function saveBull(next) {
    bull = next;
    store.saveBull(bull);
  }

  /** Every match, rematches included, begins with a throw for the bull. */
  function throwForBull(names) {
    setup.names = names.slice();
    store.saveSetup(setup);
    saveBull(R.createBullOff(names.map((n, i) => n.trim() || 'Player ' + (i + 1))));
    show('bull');
    guardTaps();
  }

  function guardTaps() { guardUntil = Date.now() + SWAP_GUARD_MS; }

  // Any earlier game is kept until here, so backing out of the bull throw loses nothing.
  function startMatch() {
    caller.unlock(true);
    multiplier = 1;
    const id = Date.now() + '-' + Math.random().toString(36).slice(2, 8);
    save(R.startMatch(bull, { id }));
    saveBull(null);
    showGame();
    guardTaps();
  }
  function throwDart(dart) {
    const before = R.getState(game);
    save(R.throwDart(game, dart));
    multiplier = 1;
    const after = R.getState(game);
    if (after.phase === 'finished') {
      store.record({ id: game.id, date: Date.now(), players: game.players, scores: after.scores });
    }
    if (after.role !== before.role) guardTaps();
    const last = after.turn.darts.length ? after.turn : after.lastTurn;
    say(last.darts[last.darts.length - 1].label + (after.role !== before.role && after.role ? `. ${game.players[after.player]} to throw.` : ''));
    showGame();
    celebrate(before, after, last);
    const total = ScramCaller.totalToCall(before, after);
    if (total !== null) caller.call(total);
  }

  /** Light and sound for the dart just thrown. The game has already moved on by now. */
  function celebrate(before, after, turn) {
    const dart = turn.darts[turn.darts.length - 1];
    if (!dart.hit) return;
    if (turn.role === 'batter') {
      const score = app.querySelectorAll('.score .num')[turn.player];
      Fx.countUp(score, before.scores[turn.player], after.scores[turn.player]);
      const special = dart.label === 'Bull' ? 'bull' : dart.label[0] === 'T' ? 'treble' : null;
      if (turn.points === 180) {
        Fx.oneEighty(game.players[turn.player]);
      } else if (special) {
        Fx.flash(special);
        Fx.sound('big');
      } else {
        Fx.sound('hit');
      }
    } else if (after.phase === 'finished' && !after.result.draw) {
      Fx.win();
    } else {
      Fx.sound('number', dart.target);
      if (after.phase !== 'playing') return;
      app.querySelectorAll('.progress li')[dart.target - 1].classList.add('lit');
      if (after.target === R.LAST_TARGET) app.querySelector('.progress ol').classList.add('flare');
    }
  }

  function undo() {
    caller.stop();
    if (R.getState(game).phase === 'finished') store.remove(game.id);
    const before = R.getState(game).role;
    save(R.undo(game));
    multiplier = 1;
    if (R.getState(game).role !== before) guardTaps();
    say('Last dart undone');
    showGame();
  }

  const actions = {
    closest(v) {
      saveBull(R.chooseClosest(bull, Number(v)));
      show('bull');
      guardTaps();
      say(`${bull.players[bull.closest]} is batting. ${bull.players[1 - bull.closest]} is bowling.`);
    },
    tooclose() { saveBull(R.tooClose(bull)); show('bull'); say('Too close! Both throw again.'); },
    unchoose() { saveBull(R.clearClosest(bull)); show('bull'); guardTaps(); },
    match: startMatch,
    leavebull() {
      saveBull(null);
      if (game && R.getState(game).phase === 'finished') showGame(); else show('start');
    },
    resume: showGame,
    home() { caller.stop(); multiplier = 1; show('start'); },
    history() { show('history'); },
    back() { if (game && R.getState(game).phase === 'finished') showGame(); else show('start'); },
    /** Tapping the lit one puts it out; tapping the other swaps to it. */
    multiplier(v) { multiplier = multiplier === Number(v) ? 1 : Number(v); render(); },
    score(v) {
      const dart = R.batterDart(Number(v), multiplier);
      if (dart) throwDart(dart);
    },
    bowl(v) { throwDart({ hit: v === '1' }); },
    undo,
    mute() {
      muted = !muted;
      store.saveMuted(muted);
      Fx.setMuted(muted);
      caller.setMuted(muted);
      render();
      Fx.sound('hit');
    },
    test() { caller.test(); },
    voice() {
      voiceOn = !voiceOn;
      store.saveVoice(voiceOn);
      caller.setVoice(voiceOn);
      render();
      say('Score caller ' + (voiceOn ? 'on' : 'off'));
    },
    second() { save(R.startSecondInnings(game)); showGame(); },
    rematch() { throwForBull(game.players); },
    new() { save(null); show('start'); },
    async delete(id) {
      const g = store.loadHistory().find((x) => x.id === id);
      if (!g) return;
      const what = `${g.players[0]} ${g.scores[0]}, ${g.players[1]} ${g.scores[1]}`;
      if (await ask(`Delete this game? ${what}. This can’t be undone.`, 'Delete')) {
        store.remove(id);
        render();
      }
    },
  };

  // ---------- start screen ----------

  app.addEventListener('input', (e) => {
    const i = e.target.dataset.name;
    if (i === undefined) return;
    setup.names[i] = e.target.value;
    store.saveSetup(setup);
  });

  // The keyboard's Done key just closes the keyboard, rather than starting the game.
  app.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); e.target.blur(); }
  });

  app.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (game && R.getState(game).phase !== 'finished' && game.darts.length &&
        !(await ask(`Drop the unfinished game between ${game.players[0]} and ${game.players[1]}?`, 'Start new'))) return;
    throwForBull(setup.names);
  });

  // ---------- taps, dialogs, announcements ----------

  app.addEventListener('click', (e) => {
    const button = e.target.closest('[data-do]');
    if (!button || button.disabled || Date.now() < guardUntil) return;
    actions[button.dataset.do](button.dataset.v);
  });
  // The first tap after each opening, wherever it lands. A button's own call has gone first.
  document.addEventListener('click', () => caller.unlock());
  document.addEventListener('touchstart', () => {}, { passive: true }); // lets iOS show pressed buttons

  function ask(text, yes) {
    const dialog = document.getElementById('confirm');
    document.getElementById('confirm-text').textContent = text;
    document.getElementById('confirm-yes').textContent = yes;
    dialog.returnValue = '';
    dialog.showModal();
    return new Promise((done) => {
      dialog.onclick = (e) => { if (e.target.dataset.answer) dialog.close(e.target.dataset.answer); };
      dialog.onclose = () => done(dialog.returnValue === 'yes');
    });
  }

  function say(text) { document.getElementById('live').textContent = text; }

  // ---------- keep the screen awake during a game ----------

  let wakeLock = null;
  let wakePending = false;
  async function updateWakeLock() {
    if (!('wakeLock' in navigator)) return;
    const wanted = () => ['bull', 'game', 'break'].includes(screen) && document.visibilityState === 'visible';
    if (!wanted()) {
      if (wakeLock) { wakeLock.release(); wakeLock = null; }
      return;
    }
    if (wakePending || (wakeLock && !wakeLock.released)) return;
    wakePending = true;
    try {
      wakeLock = await navigator.wakeLock.request('screen');
    } catch (e) {
      wakeLock = null; // refused, e.g. low power mode; tried again on the next tap
    }
    wakePending = false;
    if (wakeLock && !wanted()) { wakeLock.release(); wakeLock = null; }
  }
  document.addEventListener('visibilitychange', updateWakeLock);
  document.addEventListener('visibilitychange', () => { if (document.hidden) caller.left(); });

  // ---------- start up ----------

  /**
   * Keeps the layout inside the part of the screen iOS really draws. Opened from the
   * Home Screen, an iPhone starts the page short by the height of the status bar and
   * may only grow it to full height a moment later, so this is checked again a few times.
   */
  function fitScreen() {
    const height = document.documentElement.clientHeight + 'px';
    const { style } = document.documentElement;
    if (style.getPropertyValue('--app-height') !== height) style.setProperty('--app-height', height);
    fitText();
  }
  // Turning the device only re-flows the page: nothing is redrawn, so nothing is lost.
  ['resize', 'orientationchange', 'pageshow'].forEach((type) => window.addEventListener(type, fitScreen));
  document.addEventListener('visibilitychange', fitScreen);
  [100, 400, 1000, 2000].forEach((ms) => setTimeout(fitScreen, ms));
  if (document.fonts) document.fonts.load('20px Ranchers').then(fitText).catch(() => {});
  fitScreen();
  if (bull) show('bull'); else if (game) showGame(); else show('start');

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
})();
