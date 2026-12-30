/*
 * Scram score caller: announces the Batter's total after the third dart, using the
 * voice built into the device. The crowd itself is made in fx.js and passed in.
 * Nothing here touches the game, and nothing in the game ever waits for it.
 */
(function (root) {
  'use strict';

  // Browsers can drop a call made in the same instant as cancelling the last one.
  const AFTER_CANCEL_MS = 120;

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
  function createCaller({ synth, Utterance, cheer, hushCheer }) {
    const canSpeak = Boolean(synth && Utterance);
    let muted = false;
    let voiceOn = true;
    let unlocked = false;
    let voice = null;
    let timer = null;
    let speaking = []; // held on to, because some browsers cut off a call they have tidied away

    function findVoice() {
      try { voice = pickVoice(synth.getVoices()); } catch (e) { voice = null; }
    }
    if (canSpeak) {
      findVoice();
      // Most browsers load their voices a moment after the page.
      if (synth.addEventListener) synth.addEventListener('voiceschanged', findVoice);
      else synth.onvoiceschanged = findVoice;
    }

    function speak(phrases) {
      timer = null;
      if (!voice) findVoice();
      try {
        if (synth.paused) synth.resume();
        speaking = phrases.map((p) => {
          const u = new Utterance(p.text);
          u.lang = voice ? voice.lang : 'en-GB';
          if (voice) u.voice = voice;
          u.rate = p.rate;
          u.pitch = p.pitch;
          u.volume = p.volume === undefined ? 1 : p.volume;
          return u;
        });
        speaking.forEach((u) => synth.speak(u));
        unlocked = true;
      } catch (e) { /* a missing voice must never stop play */ }
    }

    /** Stops the voice. Returns true if there was something to stop. */
    function stopVoice() {
      clearTimeout(timer);
      timer = null;
      speaking = [];
      if (!canSpeak) return false;
      try {
        if (!synth.speaking && !synth.pending) return false;
        synth.cancel();
      } catch (e) { return false; }
      return true;
    }

    function stop() {
      stopVoice();
      hushCheer();
    }

    /** iPhones only allow speech once a tap has started some, so a tap speaks a silent blank. */
    function unlock(again) {
      if (canSpeak && voiceOn && !muted && (again || !unlocked)) speak([{ text: ' ', rate: 1, pitch: 1, volume: 0 }]);
    }

    return {
      call(total) {
        const wasBusy = stopVoice();
        hushCheer();
        if (muted) return;
        const { phrases, cheer: size } = callFor(total);
        if (canSpeak && voiceOn) {
          if (wasBusy) timer = setTimeout(speak, AFTER_CANCEL_MS, phrases);
          else speak(phrases);
        }
        if (size) cheer(size);
      },
      stop,
      unlock,
      setMuted(value) { muted = value; if (muted) stop(); },
      /** Turns the voice alone on or off. The crowd still cheers without it. */
      setVoice(value) { voiceOn = value; if (!voiceOn) stopVoice(); },
    };
  }

  root.ScramCaller = { words, callFor, totalToCall, pickVoice, createCaller };
})(typeof globalThis !== 'undefined' ? globalThis : this);
