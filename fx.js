/*
 * Scram showmanship: sounds, the recorded caller and crowd, flashes, the 180 and the confetti.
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
  let master = null; // everything goes through here, held just short of clipping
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
    primeSpeaker();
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
        master = limiter(ctx);
        openOutput();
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
        if (current && current.again) current.again(); // that call was never heard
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
  const playing = new Set();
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
    const live = [ctx, out, master];
    try {
      const Offline = root.OfflineAudioContext || root.webkitOfflineAudioContext;
      const tape = new Offline(1, Math.ceil(length * 44100), 44100);
      let made;
      try {
        ctx = tape;
        master = limiter(ctx);
        openOutput();
        build();
        made = tape.startRendering();
      } finally { [ctx, out, master] = live; }
      clips[key] = wav((await made).getChannelData(0), 44100);
    } catch (e) { delete clips[key]; failed('Clip', e); }
  }

  async function recordClips() {
    await record('hit', 0.3, () => sounds.hit());
    await record('big', 0.5, () => sounds.big());
    for (let n = 1; n <= 10; n++) await record('number' + n, 0.4, () => sounds.number(n));
    await record('win', 2.4, () => sounds.win());
  }

  function playClip(key) {
    if (!clips[key]) return;
    const el = new Audio(clips[key]);
    playing.add(el);
    el.onended = () => playing.delete(el);
    const started = el.play();
    if (started) started.catch((e) => { if (e.name !== 'AbortError') failed('Clip', e); });
  }

  /** What the Test sound button reports. */
  function status() {
    let mode = '';
    try { mode = navigator.audioSession ? navigator.audioSession.type : 'no mode setting'; } catch (e) { /* unknown */ }
    const state = muted ? 'muted' : !ctx ? 'waiting for a tap' : stuck ? 'stuck, using clips'
      : healthy && ctx.state === 'running' ? 'running' : ctx.state === 'running' ? 'starting' : ctx.state;
    return { state, mode, clock: ctx ? ctx.currentTime : 0, problem, call: callState };
  }

  /** The way out for every sound: a limiter that holds the total just short of clipping. */
  function limiter(audio) {
    const c = audio.createDynamicsCompressor();
    c.threshold.value = -3;
    c.knee.value = 0;
    c.ratio.value = 20;
    c.attack.value = 0.002;
    c.release.value = 0.15;
    const trim = audio.createGain(); // takes back the lift that browsers add to a compressor
    trim.gain.value = 0.8;
    c.connect(trim).connect(audio.destination);
    return c;
  }
  function openOutput() {
    out = ctx.createGain();
    out.gain.value = 0.55;
    out.connect(master);
  }

  /** Cuts off anything still playing, apart from the caller and crowd. */
  function hush() {
    playing.forEach((el) => el.pause());
    playing.clear();
    if (!ctx) return;
    out.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
    openOutput();
  }

  // ---------- the recorded caller and crowd ----------

  // All the recordings are in one file; ScramCalls (calls.js) says where each one starts.
  const CALL_AFTER = 0.3; // lets the sound of the dart itself finish first
  const DUCKED = 0.16; // the crowd while the caller is still speaking
  // How long before the end of the call each crowd starts to rise, and how loud it gets.
  const CROWDS = {
    short: { lead: 0.35, level: 0.5 },
    cheer: { lead: 0.6, level: 0.65 },
    roar: { lead: 0.9, level: 0.7 },
    huge: { lead: 1.3, level: 0.8 },
  };
  let pack = null;
  let callNo = 0; // goes up with every call and stop, so a late one knows it is out of date
  let current = null; // what is playing now: { stop }
  let callState = 'not used yet';
  let speaker = null; // plays the calls when live audio is stuck
  const crowds = {}; // decoded once and kept

  function loadPack() {
    if (!pack) {
      pack = fetch('calls.bin').then((r) => {
        if (!r.ok) throw new Error('calls.bin ' + r.status);
        return r.arrayBuffer();
      }).then((data) => {
        if (data.byteLength !== ScramCalls.bytes) throw new Error('calls.bin is not whole');
        return data;
      });
      pack.catch((e) => { pack = null; failed('Caller', e); }); // tried again at the next call
    }
    return pack;
  }

  async function decode([start, length]) {
    const data = (await loadPack()).slice(start, start + length);
    const Offline = root.OfflineAudioContext || root.webkitOfflineAudioContext;
    const reader = new Offline(1, 1, 44100);
    return new Promise((done, fail) => {
      const p = reader.decodeAudioData(data, done, fail);
      if (p && p.catch) p.catch(fail);
    });
  }
  function crowdSound(name) {
    if (!crowds[name]) {
      crowds[name] = decode(ScramCalls.crowd[name]);
      crowds[name].catch(() => { delete crowds[name]; });
    }
    return crowds[name];
  }

  /** Lays the call and its crowd out in time. Used live, and to record both when audio is stuck. */
  function lay(audio, to, start, voice, spoken, crowd, name) {
    const bus = audio.createGain();
    bus.gain.value = 0.9;
    bus.connect(to);
    const parts = [];
    const add = (buffer, at, node) => {
      const src = audio.createBufferSource();
      src.buffer = buffer;
      src.connect(node);
      src.start(at);
      parts.push(src);
      return at + buffer.duration;
    };
    let end = voice ? add(voice, start, bus) : start;
    if (crowd) {
      const { lead, level } = CROWDS[name];
      const over = start + (voice ? spoken : 0);
      const at = voice ? Math.max(start, over - lead) : start;
      const g = audio.createGain();
      g.gain.setValueAtTime(0, at);
      if (voice) {
        g.gain.linearRampToValueAtTime(DUCKED, at + Math.min(0.25, lead / 2));
        g.gain.setValueAtTime(DUCKED, over - 0.1);
        g.gain.linearRampToValueAtTime(level, over + 0.55);
      } else {
        g.gain.linearRampToValueAtTime(level, at + 0.3);
      }
      g.connect(bus);
      end = Math.max(end, add(crowd, at, g));
    }
    return { bus, parts, end };
  }

  /** Fades out the caller and crowd at once. */
  function stopCall() {
    callNo += 1;
    if (current) current.stop();
    current = null;
  }

  /**
   * Calls a total (or null for none) with a crowd (or null for none). Any earlier call stops
   * first, so there is only ever one. Returns at once: the game never waits for it.
   */
  async function call(total, crowdName) {
    stopCall();
    if (muted) return;
    const mine = callNo;
    const label = [total === null ? '' : String(total), crowdName || ''].filter(Boolean).join(' + ');
    const asked = performance.now();
    callState = label + ' loading';
    try {
      const entry = total === null ? null : ScramCalls.voice[total];
      const [voice, crowd] = await Promise.all([
        entry ? decode(entry) : null,
        crowdName ? crowdSound(crowdName) : null,
      ]);
      if (mine !== callNo || muted) return;
      const wait = Math.max(0.02, CALL_AFTER - (performance.now() - asked) / 1000);
      const ended = () => { if (mine === callNo) { current = null; callState = label + ' played'; } };
      if (stuck || !ctx) {
        const Offline = root.OfflineAudioContext || root.webkitOfflineAudioContext;
        const seconds = wait + (voice ? voice.duration : 0) + (crowd ? crowd.duration : 0);
        const tape = new Offline(1, Math.ceil(seconds * 32000), 32000);
        lay(tape, limiter(tape), wait, voice, entry && entry[2], crowd, crowdName);
        const url = wav((await tape.startRendering()).getChannelData(0), 32000);
        if (mine !== callNo || muted) { URL.revokeObjectURL(url); return; }
        const el = speaker || (speaker = new Audio());
        el.src = url;
        el.onended = ended;
        current = { stop() { el.pause(); URL.revokeObjectURL(url); } };
        await el.play();
      } else {
        const audio = ctx;
        const set = lay(audio, master, audio.currentTime + wait, voice, entry && entry[2], crowd, crowdName);
        let left = set.parts.length;
        set.parts.forEach((src) => { src.onended = () => { left -= 1; if (!left) ended(); }; });
        current = {
          again() { call(total, crowdName); },
          stop() {
            const now = audio.currentTime;
            set.bus.gain.setTargetAtTime(0, now, 0.035);
            set.parts.forEach((src) => { try { src.stop(now + 0.3); } catch (e) { /* already over */ } });
          },
        };
      }
      callState = label + ' playing';
    } catch (e) {
      if (mine === callNo) { callState = label + ' failed'; failed('Caller', e); /* but never stop play */ }
    }
  }

  /** An audio player that has once been started by a tap may be started again without one. */
  function primeSpeaker() {
    if (speaker || !silence) return;
    speaker = new Audio(silence.src);
    const started = speaker.play();
    if (started) started.catch(() => {});
  }

  // Have the recordings to hand before they are needed.
  root.addEventListener('load', () => {
    loadPack().then(() => Promise.all(Object.keys(CROWDS).map(crowdSound))).catch(() => {});
  });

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
    win() {
      thud();
      fanfare([[0.08, 523, 0.18], [0.27, 523, 0.1], [0.38, 523, 0.1], [0.5, 659, 0.24], [0.75, 587, 0.2],
        [0.96, 784, 1.3], [0.96, 659, 1.3], [0.96, 523, 1.3]]);
    },
  };

  function sound(name, value) {
    if (muted) return;
    if (stuck) { playClip(clipName(name, value)); return; }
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
      finish(early);
      if (early) hush();
    }
    endShow = () => end(true);
  }

  function oneEighty(name) {
    const el = document.getElementById('big');
    begin(BIG_MS, () => { el.hidden = true; });
    el.querySelector('.name').textContent = name;
    el.hidden = false;
    sound('hit');
  }

  function win() {
    const canvas = document.getElementById('confetti');
    let running = true;
    begin(CONFETTI_MS, (early) => {
      running = false;
      canvas.hidden = true;
      if (early) stopCall();
    });
    sound('win');
    call(null, 'roar');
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
    sound, countUp, flash, oneEighty, win, skip, call, stopCall, status,
    setMuted(value) {
      const was = muted;
      muted = value;
      if (muted) { hush(); stopCall(); } else if (was) wake();
    },
  };
})(globalThis);
