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

  let ctx = null;
  let out = null;
  let crowdOut = null; // the caller's crowd, kept apart so tapping on does not cut it short
  let muted = false;

  /** iPhones only allow sound after a tap, so this runs on every tap. */
  function wake() {
    if (muted) return;
    try {
      if (!ctx) {
        const Context = root.AudioContext || root.webkitAudioContext;
        if (!Context) return;
        // Play alongside the pub's music rather than stopping it.
        if (navigator.audioSession) navigator.audioSession.type = 'ambient';
        ctx = new Context();
        openOutput();
        openCrowd();
      }
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
    } catch (e) { ctx = null; }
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
    if (!ctx) return;
    crowdOut.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
    openCrowd();
  }

  /** Cuts off anything still playing, apart from the caller's crowd. */
  function hush() {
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
    wake();
    if (!ctx) return;
    try {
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
    } catch (e) { /* a missing cheer must never stop play */ }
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
    wake();
    if (!ctx) return;
    try { sounds[name](value); } catch (e) { /* a missing sound must never stop play */ }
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
    wake();
    if (document.getElementById('big').hidden) skip();
  });
  document.addEventListener('click', wake);
  document.addEventListener('keydown', skip);

  root.ScramFx = {
    sound, countUp, flash, oneEighty, win, skip, cheer, hushCheer,
    setMuted(value) { muted = value; if (muted) hush(); else wake(); },
  };
})(globalThis);
