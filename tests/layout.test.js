/* Every screen at iPhone and iPad sizes, in the browser and opened from the Home Screen. */
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { open, game, skip } = require('./browser.js');

// Width, height, then the space iOS keeps at the top and bottom of a Home Screen app.
const SIZES = {
  'iPhone SE': [375, 667, 20, 0], 'iPhone SE in Safari': [375, 553], 'iPhone 13 mini': [375, 812, 50, 34], 'iPhone 15': [393, 852, 59, 34], 'iPhone Pro Max': [440, 956, 62, 34],
  'iPad mini': [744, 1133, 24, 20], 'iPad 10.9': [820, 1180, 24, 20], 'iPad Pro 12.9': [1024, 1366, 24, 20],
  'iPad mini, sideways': [1133, 744, 24, 20], 'iPad 10.9, sideways': [1180, 820, 24, 20], 'iPad Pro 12.9, sideways': [1366, 1024, 24, 20],
};
const BLUR = 45; // how far below the status bar iOS 26 and later blur the page

const rep = (n, d) => Array.from({ length: n }, () => d);
const T20 = { n: 20, m: 3 }, HIT = { hit: true }, MISS = { n: 0, m: 0 };
const innings = [...rep(3, [...rep(3, T20), ...rep(3, HIT)]).flat(), ...rep(3, T20), HIT];
const names = { players: ['Christopher', 'Bob'] };
const past = (n) => rep(n, 0).map((_, i) => ({ id: 'h' + i, date: 1700000000000 + i, players: ['Ann', 'Bob'], scores: [212, 180] }));
const SCREENS = {
  start: { go: (a) => a.tap('‹ Home'), saved: { 'scram.game': game() } },
  bull: { saved: { 'scram.bull': { ...names, closest: null, rethrows: 1 } } },
  walkon: { saved: { 'scram.bull': { ...names, closest: 0, rethrows: 0 } } },
  batting: { saved: { 'scram.game': game([...innings, T20], { secondStarted: true }) } },
  double: { go: (a) => a.tap('Double'), saved: { 'scram.game': game([...innings, T20], { secondStarted: true }) } },
  treble: { go: (a) => a.tap('Treble'), saved: { 'scram.game': game([...innings, T20], { secondStarted: true }) } },
  bowling: { saved: { 'scram.game': game([...innings, ...rep(3, MISS), HIT], { secondStarted: true }) } },
  break: { saved: { 'scram.game': game(innings) } },
  result: { saved: { 'scram.game': game([...innings, ...innings.slice(0, -4), ...rep(3, MISS), HIT], { secondStarted: true }) } },
  history: { scrolls: true, saved: { 'scram.history': past(12) }, go: (a) => a.tap('History') },
};

function faults([limit, scrolls]) {
  const out = [];
  const app = document.getElementById('app');
  if (!scrolls && app.scrollHeight > app.clientHeight + 1) out.push('page scrolls by ' + (app.scrollHeight - app.clientHeight));
  for (const el of app.querySelectorAll('button, input, h1, h2, h3, p, span, b, li')) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const id = el.tagName + ' ' + (el.innerText || el.getAttribute('aria-label') || '').slice(0, 20);
    if (r.top < limit) out.push(`${id} is in the blur, at ${r.top}`);
    if (r.left < -0.5 || r.right > innerWidth + 0.5 || (!scrolls && r.bottom > innerHeight + 0.5)) out.push(id + ' is off the screen');
    if (el.tagName !== 'BUTTON') continue;
    if (el.scrollWidth > el.clientWidth + 1) out.push(id + ' is cut off');
    if (r.height < 26) out.push(id + ' is too small: ' + r.height);
  }
  return out;
}

for (const [name, [w, h, top, bottom]] of Object.entries(SIZES)) {
  for (const homeScreen of top === undefined ? [false] : [false, true]) {
    test(`every screen fits: ${name}${homeScreen ? ', Home Screen' : ''}`, { skip }, async (t) => {
      const bad = {};
      await Promise.all(Object.entries(SCREENS).map(async ([screen, { saved, go, scrolls }]) => {
        const a = await open(t, { size: [w, h], saved, homeScreen, insets: homeScreen ? [top, bottom] : undefined });
        if (go) await go(a);
        await a.page.waitForTimeout(600); // opening animations
        if (process.env.SHOTS && homeScreen) await a.page.screenshot({ path: `${process.env.SHOTS}/${name}-${screen}.png` });
        const found = await a.page.evaluate(faults, [homeScreen ? top + BLUR : 0, Boolean(scrolls)]);
        if (found.length) bad[screen] = found;
      }));
      assert.deepEqual(bad, {});
    });
  }
}
