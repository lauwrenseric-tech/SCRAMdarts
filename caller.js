/*
 * Scram score caller: announces the Batter's total after the third dart, using the
 * voice built into the device. The crowd itself is made in fx.js and passed in.
 * Nothing here touches the game, and nothing in the game ever waits for it.
 */
(function (root) {
  'use strict';

  // Browsers can drop a call made in the same instant as cancelling the last one.
  const AFTER_CANCEL_MS = 200;
  // iOS can swallow a call without a word, mostly after the app has been in the background.
  const START_MS = 1500;
  const LOOK_AGAIN_MS = [250, 1000, 3000];

  const ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven',
    'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

  function words(n) {
    if (n >= 100) return ONES[Math.floor(n / 100)] + ' hundred' + (n % 100 ? ' and ' + words(n % 100) : '');
    if (n >= 20) return TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '');
    return ONES[n];
  }
  const capital = (s) => s[0].toUpperCase() + s.slice(1);

  /** How a total is called: the phrases to speak, one after the other, and the size of the cheer. */
  function callFor(total) {
    if (total === 180) {
      return {
        cheer: 'huge',
        phrases: [
          { text: 'One hundred', rate: 0.6, pitch: 0.85 },
          { text: 'and eighty!', rate: 0.42, pitch: 1.1 },
        ],
      };
    }
    const text = total === 0 ? 'No score' : capital(words(total));
    if (total >= 140) return { cheer: 'big', phrases: [{ text: text + '!', rate: 0.72, pitch: 1.05 }] };
    if (total >= 100) return { cheer: 'small', phrases: [{ text: text + '!', rate: 1, pitch: 1.12 }] };
    return { cheer: null, phrases: [{ text, rate: 0.92, pitch: 0.85 }] };
  }

  /** The total to call for the dart just thrown, or null if it did not end a Batter's turn. */
  function totalToCall(before, after) {
    return before.role === 'batter' && before.dartsLeft === 1 ? after.lastTurn.points : null;
  }

  // Built-in voices that are deep, and ones that are jokes or sound like a robot.
  const DEEP = /\b(daniel|arthur|oliver|jamie|george|ryan|thomas|gordon|lee|aaron|alex|evan|nathan|tom|david|guy|mark|james|male)\b|-x-(rjs|gbb|gbd)-/i;
  const ODD = /\b(eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley|albert|bad news|bahh|bells|boing|bubbles|cellos|fred|good news|jester|junior|kathy|organ|ralph|superstar|trinoids|whisper|wobble|zarvox)\b/i;

  function rank(voice) {
    const lang = voice.lang.replace('_', '-').toLowerCase();
    const id = voice.name + ' ' + voice.voiceURI;
    let points = 0;
    if (voice.localService !== false) points += 1000; // the others need the internet
    if (!ODD.test(voice.name)) points += 500;
    if (lang.startsWith('en-gb')) points += 100;
    if (DEEP.test(id)) points += 40;
    if (/premium/i.test(id)) points += 20;
    else if (/enhanced|natural/i.test(id)) points += 15;
    return points;
  }

  /** The best English voice on this device, or null to leave the choice to the device. */
  function pickVoice(voices) {
    let best = null;
    for (const v of voices) {
      if (/^en([-_]|$)/i.test(v.lang) && (!best || rank(v) > rank(best))) best = v;
    }
    return best;
  }

  /** synth and Utterance are the browser's speech, or undefined where there is none. */
  function createCaller({ synth, Utterance, cheer, hushCheer, beforeSpeech = () => {} }) {
    const canSpeak = Boolean(synth && Utterance);
    let muted = false;
    let voiceOn = true;
    let unlocked = false;
    let voice = null;
    let found = 0;
    let timer = null; // the pause after cancelling, or the wait for a call to start
    let speaking = []; // held on to, because some browsers cut off a call they have tidied away
    let turn = 0; // goes up with every call and stop, so late news of an old call is ignored
    let progress = 'not used yet';
    let problem = '';

    function findVoice() {
      try {
        const voices = synth.getVoices() || [];
        found = voices.length;
        voice = pickVoice(voices);
      } catch (e) { voice = null; problem = 'Voices: ' + e.message; }
    }
    if (canSpeak) {
      findVoice();
      // The list can arrive a moment after the page, with or without an announcement.
      try {
        if (synth.addEventListener) synth.addEventListener('voiceschanged', findVoice);
        else synth.onvoiceschanged = findVoice;
      } catch (e) { /* looked for again below, and before each call */ }
      LOOK_AGAIN_MS.forEach((ms) => {
        const wait = setTimeout(() => { if (!voice) findVoice(); }, ms);
        if (wait.unref) wait.unref();
      });
    }

    /** With no voice found, or on a second try, the device chooses its own English one. */
    function utter(p, chosen) {
      const u = new Utterance(p.text);
      u.lang = chosen ? chosen.lang.replace('_', '-') : 'en-GB';
      if (chosen) u.voice = chosen;
      u.rate = p.rate;
      u.pitch = p.pitch;
      u.volume = p.volume === undefined ? 1 : p.volume;
      return u;
    }

    function speak(phrases, mine, again) {
      timer = null;
      if (!voice) findVoice();
      let started = false;
      let over = false; // this try has been given up
      const retry = (why) => {
        if (mine !== turn || over) return;
        over = true;
        clearTimeout(timer);
        if (again || started) { progress = 'failed'; problem = 'Speech: ' + why; return; }
        progress = 'trying again';
        try { synth.cancel(); } catch (e) { /* the next try will tell */ }
        timer = setTimeout(speak, AFTER_CANCEL_MS, phrases, mine, true);
      };
      try {
        if (synth.paused) synth.resume();
        speaking = phrases.map((p) => utter(p, again ? null : voice));
        speaking.forEach((u, i) => {
          u.onstart = () => {
            if (mine !== turn || over) return;
            started = true;
            clearTimeout(timer);
            progress = 'speaking';
            problem = '';
          };
          u.onend = () => { if (mine === turn && i === speaking.length - 1) progress = 'spoke'; };
          u.onerror = (e) => retry(e.error || 'unknown error');
        });
        progress = 'asked to speak';
        timer = setTimeout(retry, START_MS, 'did not start');
        speaking.forEach((u) => synth.speak(u));
        unlocked = true;
      } catch (e) { progress = 'failed'; problem = 'Speech: ' + e.message; /* but never stop play */ }
    }

    /** Stops the voice. Returns true if there was something to stop. */
    function stopVoice() {
      turn += 1;
      clearTimeout(timer);
      timer = null;
      speaking = [];
      if (!canSpeak) return false;
      try {
        // Cancelling when nothing is being said can itself block the next call.
        if (!synth.speaking && !synth.pending) return false;
        synth.cancel();
      } catch (e) { return false; }
      return true;
    }

    function stop() {
      stopVoice();
      hushCheer();
    }

    function announce(total, withVoice) {
      const wasBusy = stopVoice();
      hushCheer();
      if (muted) return;
      const { phrases, cheer: size } = callFor(total);
      if (canSpeak && withVoice) {
        beforeSpeech();
        if (wasBusy) timer = setTimeout(speak, AFTER_CANCEL_MS, phrases, turn);
        else speak(phrases, turn);
      }
      if (size) cheer(size);
    }

    /**
     * iPhones only allow speech once a tap has started some, so the first tap after each opening
     * says one word at no volume. A real word, because iOS may never finish an empty one.
     */
    function unlock(again) {
      if (!canSpeak || !voiceOn || muted || (unlocked && !again)) return;
      try {
        if (synth.speaking || synth.pending) return;
        if (synth.paused) synth.resume();
        beforeSpeech();
        speaking = [utter({ text: 'Ready', rate: 2, pitch: 1, volume: 0 }, voice)];
        synth.speak(speaking[0]);
        unlocked = true;
      } catch (e) { problem = 'Speech: ' + e.message; }
    }

    return {
      call(total) { announce(total, voiceOn); },
      /** The Test sound button: speaks even with the caller turned off, but not when muted. */
      test() { announce(180, true); },
      stop,
      unlock,
      /** The app was left: be quiet, and unlock speech again on the first tap back. */
      left() { stop(); unlocked = false; },
      setMuted(value) { muted = value; if (muted) stop(); },
      /** Turns the voice alone on or off. The crowd still cheers without it. */
      setVoice(value) { voiceOn = value; if (!voiceOn) stopVoice(); },
      status: () => ({
        voice: !canSpeak ? 'no speech on this device' : voice ? `${voice.name} (${voice.lang})` : 'chosen by the device',
        found, progress, problem,
      }),
    };
  }

  root.ScramCaller = { words, callFor, totalToCall, pickVoice, createCaller };
})(typeof globalThis !== 'undefined' ? globalThis : this);
