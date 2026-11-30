// Colour helpers (no dependencies). parseColor handles #rgb #rrggbb #rrggbbaa rgb() rgba() hsl() hsla().
export function parseColor(input) {
  const s = String(input).trim().toLowerCase();
  let m = s.match(/^#([0-9a-f]{3,8})$/);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('');
    if (h.length !== 6 && h.length !== 8) return null;
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1 };
  }
  m = s.match(/^rgba?\(\s*([\d.]+%?)[\s,]+([\d.]+%?)[\s,]+([\d.]+%?)(?:[\s,/]+([\d.]+%?))?\s*\)$/);
  if (m) { const n = (v) => (v.endsWith('%') ? (parseFloat(v) * 255) / 100 : parseFloat(v)); return { r: Math.round(n(m[1])), g: Math.round(n(m[2])), b: Math.round(n(m[3])), a: m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]) }; }
  m = s.match(/^hsla?\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%(?:[\s,/]+([\d.]+%?))?\s*\)$/);
  if (m) {
    const h = parseFloat(m[1]) / 360, sat = parseFloat(m[2]) / 100, l = parseFloat(m[3]) / 100;
    const q = l < 0.5 ? l * (1 + sat) : l + sat - l * sat, p = 2 * l - q;
    const f = (t) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
    return { r: Math.round(f(h + 1 / 3) * 255), g: Math.round(f(h) * 255), b: Math.round(f(h - 1 / 3) * 255), a: m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]) };
  }
  return null;
}
export const toHex = ({ r, g, b }) => '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
export function toHsl({ r, g, b }) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360; return { h, s, l };
}
export function luminance({ r, g, b }) { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); }
export const over = (fg, bg) => ({ r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a), a: 1 });
export function contrastRatio(fg, bg) {
  const white = { r: 255, g: 255, b: 255, a: 1 };
  const B = bg.a < 1 ? over(bg, white) : bg; const F = fg.a < 1 ? over(fg, B) : fg;
  const a = luminance(F), b = luminance(B); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
/** Hue family name of a colour; "neutral" for greys. */
export function hueFamily(c) {
  const { h, s, l } = toHsl(c);
  if (s < 0.12 || l < 0.04 || l > 0.96) return 'neutral';
  const bands = [[15, 'red'], [40, 'orange'], [52, 'amber'], [68, 'yellow'], [95, 'lime'], [160, 'green'], [185, 'teal'], [205, 'cyan'], [250, 'blue'], [275, 'indigo'], [295, 'violet'], [320, 'purple'], [345, 'pink'], [361, 'red']];
  return bands.find(([max]) => h < max)[1];
}
