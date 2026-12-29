/* Original artwork as SVG markup: the dartboard, dart and bat. Also the source of the app icon. */
(function (root) {
  'use strict';
  const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
  const BLACK = '#171614', CREAM = '#ead9b0', RED = '#c22a22', GREEN = '#17733f', WIRE = '#b9b3a3';

  function at(r, deg) {
    const a = (deg - 90) * Math.PI / 180;
    return (r * Math.cos(a)).toFixed(2) + ' ' + (r * Math.sin(a)).toFixed(2);
  }
  function wedge(inner, outer, mid, fill) {
    const a = mid - 9, b = mid + 9;
    return `<path fill="${fill}" d="M${at(outer, a)}A${outer} ${outer} 0 0 1 ${at(outer, b)}L${at(inner, b)}A${inner} ${inner} 0 0 0 ${at(inner, a)}Z"/>`;
  }

  /** Board of radius 100, or 124 with its numbers. */
  function boardSvg({ numbers = true, wire = 0.7 } = {}) {
    let s = `<circle r="${numbers ? 124 : 104}" fill="#0b0b0a"/><g stroke="${WIRE}" stroke-width="${wire}">`;
    ORDER.forEach((n, i) => {
      const mid = i * 18, dark = i % 2 === 0;
      s += wedge(14, 100, mid, dark ? BLACK : CREAM);
      s += wedge(50, 61, mid, dark ? RED : GREEN);
      s += wedge(88, 100, mid, dark ? RED : GREEN);
    });
    s += `<circle r="15" fill="${GREEN}"/><circle r="7" fill="${RED}"/></g>`;
    if (numbers) {
      s += `<g fill="${CREAM}" font-size="15" font-weight="700" text-anchor="middle" font-family="'Avenir Next Condensed','Arial Narrow',sans-serif">`;
      ORDER.forEach((n, i) => {
        const [x, y] = at(112, i * 18).split(' ');
        s += `<text x="${x}" y="${Number(y) + 5}">${n}</text>`;
      });
      s += '</g>';
    }
    return s;
  }

  /** A dart with its point at 0,0 and its flights straight up, 126 long. */
  const DART = `
    <path d="M0 0 L-1.8 -24 H1.8Z" fill="#e9e6de"/>
    <rect x="-5.5" y="-66" width="11" height="43" rx="3" fill="#cfc9ba" stroke="#3a372f" stroke-width="1.4"/>
    <path d="M-5 -33H5M-5 -40H5M-5 -47H5M-5 -54H5" stroke="#6c675a" stroke-width="2"/>
    <rect x="-2.6" y="-88" width="5.2" height="23" fill="#f0e4c8" stroke="#3a372f" stroke-width="1"/>
    <path d="M0 -76 L-21 -94 V-126 L0 -110 L21 -126 V-94Z" fill="#f0e4c8" stroke="#1a1917" stroke-width="2.4" stroke-linejoin="round"/>
    <path d="M0 -78V-111" stroke="#1a1917" stroke-width="2.4"/>`;
  const SHADOW = '<path d="M3 4 L13 -8 L16 -92 L4 -92Z" fill="#000" opacity=".38" transform="translate(5 7)"/>';

  const BAT = `
    <path d="M-13 -86 Q0 -98 13 -86 L15 -6 Q0 6 -15 -6Z" fill="${CREAM}" stroke="#3a372f" stroke-width="1.6"/>
    <path d="M0 -88V0" stroke="#c9b27c" stroke-width="2"/>
    <path d="M-14 -34H14M-14 -28H14" stroke="${RED}" stroke-width="3"/>
    <rect x="-4.2" y="-128" width="8.4" height="42" rx="3.5" fill="#1a1917" stroke="#6c675a" stroke-width="1.2"/>
    <path d="M-4 -120H4M-4 -112H4M-4 -104H4" stroke="#6c675a" stroke-width="1.4"/>`;

  /** The board under a lamp, with a dart in the bull if asked. */
  function litBoard({ dart = false } = {}) {
    return `<div class="stage" aria-hidden="true"><div class="beam"></div>
      <svg class="board" viewBox="-126 -126 252 252">
        <defs>
          <radialGradient id="lamp" cx=".5" cy=".12" r=".95">
            <stop offset="0" stop-color="#ffdf9e" stop-opacity=".42"/><stop offset=".45" stop-color="#ffd58a" stop-opacity=".06"/>
            <stop offset="1" stop-color="#000" stop-opacity=".62"/>
          </radialGradient>
          <radialGradient id="drop"><stop offset=".8" stop-opacity=".75"/><stop offset="1" stop-opacity="0"/></radialGradient>
        </defs>
        <circle cy="9" r="136" fill="url(#drop)"/>
        <g class="face">${boardSvg()}<circle r="124" fill="url(#lamp)"/><circle r="123.4" fill="none" stroke="#6d6350" stroke-width="1.2"/></g>
        ${dart ? `<g class="dart"><g transform="rotate(38) scale(.8)">${SHADOW}${DART}</g></g>` : ''}
      </svg></div>`;
  }

  const symbol = (art, tilt) =>
    `<svg viewBox="-34 -132 68 140" aria-hidden="true"><g transform="rotate(${tilt} 0 -62)">${art}</g></svg>`;

  root.ScramBoard = {
    boardSvg, litBoard, DART, SHADOW,
    batIcon: () => symbol(BAT, 14),
    dartIcon: () => symbol(DART, -14),
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
