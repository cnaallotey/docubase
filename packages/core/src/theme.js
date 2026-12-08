/**
 * Colour tokens derived from a site's accent, so any brand colour reads well in the default theme.
 * The accent fills the brand mark, the Ask AI button and the glow behind a start page; text on it is
 * near black or white, whichever has more contrast. Links and focus rings need a version that reads
 * as text on white and on near black, links get a translucent wash of the accent behind them, and the
 * start page a glow that shows on black.
 */

const INK = [26, 26, 28]; // --fg in light mode, #1a1a1c
const PAPER = [255, 255, 255];
const NIGHT = [11, 11, 12]; // --bg in dark mode, #0b0b0c

function parseHex(hex) {
  let h = String(hex).replace(/^#/, '');
  if (h.length === 3 || h.length === 4) h = [...h.slice(0, 3)].map((c) => c + c).join('');
  h = h.slice(0, 6);
  if (!/^[0-9a-f]{6}$/i.test(h)) return null;
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

const toHex = (rgb) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

function luminance(rgb) {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Move a colour toward `target` until it reaches 4.5:1 against `ground`, the WCAG level for text. */
function readableOn(rgb, ground, target) {
  for (let t = 0; t <= 1.0001; t += 0.05) {
    const c = mix(rgb, target, t);
    if (contrast(c, ground) >= 4.5) return c;
  }
  return target;
}

/** The custom properties for one accent, as the body of a `:root{...}` rule. */
export function accentStyle(accent) {
  const rgb = parseHex(accent) || parseHex('#fbff54');
  const light = luminance(rgb) > 0.4;
  const onAccent = contrast(rgb, INK) >= contrast(rgb, PAPER) ? '#111112' : '#ffffff';
  const wash = `rgba(${rgb.map(Math.round).join(', ')}, ${light ? 0.75 : 0.28})`;
  // The glow behind a start page sits on black, so a dark accent is lifted toward white and shown stronger.
  const glow = light ? `rgba(${rgb.map(Math.round).join(', ')}, 0.28)` : `rgba(${mix(rgb, PAPER, 0.3).map(Math.round).join(', ')}, 0.5)`;
  return [
    `--accent:${toHex(rgb)}`,
    `--on-accent:${onAccent}`,
    `--accent-text:${toHex(readableOn(rgb, PAPER, INK))}`,
    `--accent-text-dark:${toHex(readableOn(rgb, NIGHT, PAPER))}`,
    `--accent-wash:${wash}`,
    `--accent-glow:${glow}`,
  ].join(';');
}
