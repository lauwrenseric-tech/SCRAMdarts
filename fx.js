/*
 * Scram showmanship: sounds made in code, flashes, the 180 and the confetti.
 * Nothing here touches the game. Only the 180 covers the buttons, and a tap clears it.
 */
(function (root) {
  'use strict';

  const COUNT_MS = 400;
  const BIG_MS = 2400;
  const CONFETTI_MS = 3800;
  const COLOURS = ['#f0e4c8', '#c22a22', '#1c8048', '#dba63f', '#dba63f'];
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- sound ----------

  const CHECK_MS = 400; // how long audio gets to start before it counts as stuck

  let ctx = null;
  let out = null;
  let crowdOut = null; // the caller's crowd, kept apart so tapping on does not cut it short
  let muted = false;
  let healthy = false; // the audio clock has been seen moving since the last interruption
  let stuck = false; // it was given the chance to start, and did not: use recorded clips
  let checking = null;
  let problem = '';
  const failed = (what, e) => { problem = what + ': ' + ((e && (e.message || e.name)) || e || 'unknown'); };

  /**
   * Starts the audio, or brings it back after a call, a lock or a switch of app. iOS only
   * allows this directly inside a finished tap, so it runs on every one, and does nothing
   * when all is well.
   */
  function wake() {
    if (muted) return;
    // "playback" is heard even with the iPhone on silent; "ambient" and the default are not.
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { failed('Audio mode', e); }
    if (ctx && healthy && ctx.state === 'running') return;
    playSilence();
    try {
      // After an interruption iOS can leave the old audio silent for good, so start afresh.
      if (ctx && (stuck || !healthy) && !checking) {
        ctx.onstatechange = null;
        ctx.close().catch(() => {});
        ctx = null;
      }
      if (!ctx) {
        const Context = root.AudioContext || root.webkitAudioContext;
        if (!Context) { stuck = true; failed('Audio', 'not supported'); return; }
        const mine = ctx = new Context();
        mine.onstatechange = () => {
          if (mine !== ctx || mine.state === 'running') return;
          healthy = false;
          if (!document.hidden) mine.resume().catch(() => {});
        };
        openOutput();
        openCrowd();
        // Playing something, however silent, is what unlocks older iPhones.
        const blank = mine.createBufferSource();
        blank.buffer = mine.createBuffer(1, 1, mine.sampleRate);
        blank.connect(mine.destination);
        blank.start(0);
      }
      if (ctx.state !== 'running') ctx.resume().catch((e) => failed('Audio start', e));
      check();
    } catch (e) { ctx = null; stuck = true; failed('Audio', e); }
    if (stuck) recordClips();
  }

  /** Audio can claim to be running while nothing happens, so watch its clock instead. */
  function check() {
    if (checking || !ctx) return;
    const mine = ctx;
    const from = mine.currentTime;
    checking = setTimeout(() => {
      checking = null;
      if (mine !== ctx || document.hidden) return;
      healthy = mine.state === 'running' && mine.currentTime > from;
      stuck = !healthy;
      if (stuck) {
        failed('Audio did not start', mine.state === 'running' ? 'clock stopped' : mine.state);
        recordClips();
      } else problem = '';
    }, CHECK_MS);
  }

  /** Called as the app is left and opened again: the next tap starts the audio afresh. */
  function reopened() {
    healthy = false;
    clearTimeout(checking);
    checking = null;
    if (!document.hidden && ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
  }
  document.addEventListener('visibilitychange', reopened);
  root.addEventListener('pageshow', (e) => { if (e.persisted) reopened(); });

  // ---------- recorded clips, for when live audio will not start ----------

  const clips = {}; // name to address, or null while being made
  const playing = { main: new Set(), crowd: new Set() };
  const clipName = (name, value) => (value === undefined ? name : name + value);

  function wav(samples, rate) {
    const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
    const text = (at, s) => { for (let i = 0; i < s.length; i++) view.setUint8(at + i, s.charCodeAt(i)); };
    text(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); text(8, 'WAVEfmt ');
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true);
    view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    text(36, 'data'); view.setUint32(40, samples.length * 2, true);
    samples.forEach((v, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true));
    return URL.createObjectURL(new Blob([view], { type: 'audio/wav' }));
  }

  /** A moment of recorded silence: on iPhones it lets the voice be heard on silent too. */
  let silence = null;
  function playSilence() {
    try {
      if (!silence) {
        silence = new Audio(wav(new Float32Array(4000), 8000));
        silence.setAttribute('playsinline', '');
      }
      const started = silence.play();
      if (started) started.catch(() => {});
    } catch (e) { /* only a helper */ }
  }

  async function record(key, length, build) {
    if (key in clips) return;
    clips[key] = null;
    const live = [ctx, out, crowdOut];
    try {
      const Offline = root.OfflineAudioContext || root.webkitOfflineAudioContext;
      const tape = new Offline(1, Math.ceil(length * 44100), 44100);
      let made;
      try {
        ctx = tape;
        openOutput();
        openCrowd();
        build();
        made = tape.startRendering();
      } finally { [ctx, out, crowdOut] = live; }
      clips[key] = wav((await made).getChannelData(0), 44100);
    } catch (e) { delete clips[key]; failed('Clip', e); }
  }

  async function recordClips() {
    for (const size in CHEERS) await record(size, CHEERS[size].length, () => cheerGraph(size));
    await record('hit', 0.3, () => sounds.hit());
    await record('big', 0.5, () => sounds.big());
    for (let n = 1; n <= 10; n++) await record('number' + n, 0.4, () => sounds.number(n));
    await record('oneEighty', 2.4, () => sounds.oneEighty());
    await record('win', 3.4, () => sounds.win());
  }

  function playClip(key, group) {
    if (!clips[key]) return;
    const el = new Audio(clips[key]);
    playing[group].add(el);
    el.onended = () => playing[group].delete(el);
    const started = el.play();
    if (started) started.catch((e) => { if (e.name !== 'AbortError') failed('Clip', e); });
  }
  function stopClips(group) {
    playing[group].forEach((el) => el.pause());
    playing[group].clear();
  }

  /** What the Test sound button reports. */
  function status() {
    let mode = '';
    try { mode = navigator.audioSession ? navigator.audioSession.type : 'no mode setting'; } catch (e) { /* unknown */ }
    const state = muted ? 'muted' : !ctx ? 'waiting for a tap' : stuck ? 'stuck, using clips'
      : healthy && ctx.state === 'running' ? 'running' : ctx.state === 'running' ? 'starting' : ctx.state;
    return { state, mode, clock: ctx ? ctx.currentTime : 0, problem };
  }

  function openOutput() {
    out = ctx.createGain();
    out.gain.value = 0.55;
    out.connect(ctx.destination);
  }

  function openCrowd() {
    crowdOut = ctx.createGain();
    crowdOut.gain.value = 0.55;
    // Holds the loudest roars back from crackling.
    crowdOut.connect(ctx.createDynamicsCompressor()).connect(ctx.destination);
  }

  /** Cuts off the crowd that goes with a score. */
  function hushCheer() {
    stopClips('crowd');
    if (!ctx) return;
    crowdOut.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
    openCrowd();
  }

  /** Cuts off anything still playing, apart from the caller's crowd. */
  function hush() {
    stopClips('main');
    if (!ctx) return;
    out.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
    openOutput();
  }

  function envelope(at, length, level, attack) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(level, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + length);
    g.connect(out);
    return g;
  }

  function tone({ at = 0, from, to = from, length, level, type = 'sine', soften = 0 }) {
    const start = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, start);
    osc.frequency.exponentialRampToValueAtTime(to, start + length);
    let node = osc;
    if (soften) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = soften;
      node = osc.connect(f);
    }
    node.connect(envelope(start, length, level, 0.008));
    osc.start(start);
    osc.stop(start + length);
  }

  function noise({ at = 0, length, level, filter, freq, attack = 0.003 }) {
    const start = ctx.currentTime + at;
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.value = freq;
    src.connect(f).connect(envelope(start, length, level, attack));
    src.start(start);
  }

  function thud() {
    noise({ length: 0.07, level: 0.7, filter: 'lowpass', freq: 1100 });
    tone({ from: 170, to: 55, length: 0.11, level: 0.8 });
  }
  function fanfare(notes) {
    for (const [at, freq, length] of notes) {
      tone({ at, from: freq, length, level: 0.2, type: 'sawtooth', soften: 1900 });
      tone({ at, from: freq * 1.005, length, level: 0.14, type: 'sawtooth', soften: 1500 });
    }
  }
  function crowd(length) {
    noise({ length, level: 0.32, filter: 'bandpass', freq: 850, attack: length * 0.25 });
    noise({ length, level: 0.12, filter: 'bandpass', freq: 2200, attack: length * 0.35 });
  }

  // ---------- the crowd that greets a big score ----------

  // Each one starts low, under the caller, and swells to its peak as the call ends.
  const CHEERS = {
    small: { length: 2.2, peak: 0.9, level: 0.6, voices: 6, whistles: 0 },
    big: { length: 3.8, peak: 1.5, level: 1, voices: 12, whistles: 2 },
    huge: { length: 6.5, peak: 2.6, level: 1.6, voices: 20, whistles: 5 },
  };
  let hiss = null; // two seconds of noise, made once and looped

  function swell(start, { length, peak }, level) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(level * 0.3, start + 0.25);
    g.gain.linearRampToValueAtTime(level, start + peak);
    g.gain.setValueAtTime(level, start + peak + (length - peak) * 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, start + length);
    g.connect(crowdOut);
    return g;
  }
  function band(freq, q) {
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }

  function cheer(size) {
    if (muted) return;
    if (stuck) { playClip(size, 'crowd'); return; }
    if (!ctx) return;
    try { cheerGraph(size); } catch (e) { failed('Cheer', e); /* but never stop play */ }
  }

  function cheerGraph(size) {
    const c = CHEERS[size];
    const start = ctx.currentTime;
    const end = start + c.length;
    if (!hiss) {
      hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = hiss.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    // The body of the room: breathy noise shaped like an open "aah".
    for (const [freq, q, level] of [[620, 1.1, 0.75], [1150, 1.4, 0.6], [2600, 1.2, 0.22]]) {
      const src = ctx.createBufferSource();
      src.buffer = hiss;
      src.loop = true;
      src.connect(band(freq, q)).connect(swell(start, c, c.level * level));
      src.start(start, Math.random() * 1.5);
      src.stop(end);
    }
    // Single voices on top, each sliding up into the cheer and falling away.
    const throats = swell(start, c, c.level * 0.5 / Math.sqrt(c.voices));
    const mouths = [[700, 3], [1200, 4]].map(([freq, q]) => {
      const f = band(freq, q);
      f.connect(throats);
      return f;
    });
    for (let i = 0; i < c.voices; i++) {
      const osc = ctx.createOscillator();
      const pitch = 130 + Math.random() * 250;
      const late = start + Math.random() * c.peak * 0.7;
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(pitch * 0.8, late);
      osc.frequency.linearRampToValueAtTime(pitch * (1.15 + Math.random() * 0.25), start + c.peak);
      osc.frequency.linearRampToValueAtTime(pitch * 0.85, end);
      mouths.forEach((m) => osc.connect(m));
      osc.start(late);
      osc.stop(end);
    }
    for (let i = 0; i < c.whistles; i++) {
      const at = start + c.peak * 0.8 + Math.random() * (c.length - c.peak) * 0.5;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const note = 1900 + Math.random() * 500;
      osc.frequency.setValueAtTime(note, at);
      osc.frequency.linearRampToValueAtTime(note * 1.35, at + 0.18);
      osc.frequency.linearRampToValueAtTime(note * 0.9, at + 0.5);
      g.gain.setValueAtTime(0.0001, at);
      g.gain.linearRampToValueAtTime(c.level * 0.05, at + 0.05);
      g.gain.linearRampToValueAtTime(0.0001, at + 0.5);
      osc.connect(g).connect(crowdOut);
      osc.start(at);
      osc.stop(at + 0.5);
    }
  }

  const sounds = {
    hit: thud,
    /** A brighter ring for trebles and the bull. */
    big() {
      thud();
      tone({ at: 0.03, from: 880, length: 0.22, level: 0.2, type: 'triangle' });
      tone({ at: 0.09, from: 1320, length: 0.26, level: 0.2, type: 'triangle' });
    },
    /** Climbs with each number the Bowler ticks off. */
    number(n) {
      thud();
      tone({ at: 0.03, from: 330 * Math.pow(2, n / 10), length: 0.2, level: 0.26, type: 'triangle' });
    },
    oneEighty() {
      thud();
      crowd(2.2);
      fanfare([[0.08, 392, 0.16], [0.24, 523, 0.16], [0.4, 659, 0.16], [0.56, 784, 0.8], [0.56, 523, 0.8]]);
    },
    win() {
      thud();
      crowd(3.2);
      fanfare([[0.08, 523, 0.18], [0.27, 523, 0.1], [0.38, 523, 0.1], [0.5, 659, 0.24], [0.75, 587, 0.2],
        [0.96, 784, 1.3], [0.96, 659, 1.3], [0.96, 523, 1.3]]);
    },
  };

  function sound(name, value) {
    if (muted) return;
    if (stuck) { playClip(clipName(name, value), 'main'); return; }
    if (!ctx) return;
    try { sounds[name](value); } catch (e) { failed('Sound', e); /* but never stop play */ }
  }

  // ---------- pictures ----------

  /** Runs a score up to its new value. The final number is already in place. */
  function countUp(el, from, to) {
    if (!el || from === to || calm()) return;
    const start = performance.now();
    el.textContent = from;
    (function step(now) {
      const t = Math.min(1, Math.max(0, now - start) / COUNT_MS);
      el.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - t, 2)));
      if (t < 1 && el.isConnected) requestAnimationFrame(step);
    })(start);
    // If the page was too busy to animate, still land on the right number.
    setTimeout(() => { el.textContent = to; }, COUNT_MS + 20);
  }

  /** A quick glow round the edge of the screen; taps go straight through it. */
  function flash(kind) {
    if (calm()) return;
    const old = document.getElementById('flash');
    const el = old.cloneNode();
    el.className = kind;
    old.replaceWith(el);
  }

  let endShow = null;
  /** Ends whichever celebration is running. */
  function skip() { if (endShow) endShow(); }

  function begin(length, finish) {
    skip();
    const timer = setTimeout(() => end(false), length);
    function end(early) {
      clearTimeout(timer);
      endShow = null;
      finish();
      if (early) hush();
    }
    endShow = () => end(true);
  }

  function oneEighty(name) {
    const el = document.getElementById('big');
    begin(BIG_MS, () => { el.hidden = true; });
    el.querySelector('.name').textContent = name;
    el.hidden = false;
    sound('oneEighty');
  }

  function win() {
    const canvas = document.getElementById('confetti');
    let running = true;
    begin(CONFETTI_MS, () => { running = false; canvas.hidden = true; });
    sound('win');
    if (calm()) return;
    canvas.hidden = false;
    const scale = Math.min(2, root.devicePixelRatio || 1);
    const w = canvas.width = canvas.clientWidth * scale;
    const h = canvas.height = canvas.clientHeight * scale;
    const c = canvas.getContext('2d');
    const bits = Array.from({ length: 130 }, (_, i) => {
      const left = i % 2 === 0;
      return {
        x: left ? 0 : w, y: h * 0.62,
        vx: (left ? 1 : -1) * w * (0.15 + Math.random() * 0.75), vy: -h * (0.55 + Math.random() * 0.75),
        size: (5 + Math.random() * 7) * scale, spin: Math.random() * 6, turn: 3 + Math.random() * 7,
        colour: COLOURS[i % COLOURS.length],
      };
    });
    const start = performance.now();
    let last = start;
    (function frame(now) {
      if (!running) return;
      const dt = Math.min(0.05, Math.max(0, now - last) / 1000);
      last = now;
      c.clearRect(0, 0, w, h);
      c.globalAlpha = Math.max(0, Math.min(1, (CONFETTI_MS - (now - start)) / 700));
      for (const b of bits) {
        b.vy += h * 0.95 * dt;
        b.vx *= 1 - 1.1 * dt;
        b.vy *= 1 - 0.7 * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.spin += b.turn * dt;
        c.save();
        c.translate(b.x, b.y);
        c.rotate(b.spin);
        c.scale(1, Math.cos(b.spin * 1.7));
        c.fillStyle = b.colour;
        c.fillRect(-b.size / 2, -b.size / 3, b.size, b.size / 1.5);
        c.restore();
      }
      requestAnimationFrame(frame);
    })(start);
  }

  // The 180 swallows the tap that skips it. Confetti lets the tap through to the buttons.
  document.getElementById('big').addEventListener('click', skip);
  document.addEventListener('pointerdown', () => {
    if (document.getElementById('big').hidden) skip();
  });
  // iOS counts a tap when the finger lifts, not when it lands. Listening early (true) has
  // the audio ready before the button that was tapped asks for its sound.
  for (const type of ['touchend', 'click', 'keydown']) document.addEventListener(type, wake, true);
  document.addEventListener('keydown', skip);

  root.ScramFx = {
    sound, countUp, flash, oneEighty, win, skip, cheer, hushCheer, playSilence, status,
    setMuted(value) {
      const was = muted;
      muted = value;
      if (muted) { hush(); hushCheer(); } else if (was) wake();
    },
  };
})(globalThis);
