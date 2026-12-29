// WCAG AA contrast check of the design tokens (light and dark) and of the text color the app
// picks on every category chip color, then the same for the new look
// in each main colour on each background colour. No dependencies: `npm run contrast`. Exits 1 on a failure.
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const css = read('../src/styles.css');

const parseTokens = (block) => {
  const out = {};
  for (const m of block.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{3,6})\s*;/g)) out[m[1]] = m[2];
  return out;
};
const light = parseTokens(css.match(/:root \{([\s\S]*?)\n\}/)[1]);
const dark = { ...light, ...parseTokens(css.match(/:root\[data-theme='dark'\] \{([\s\S]*?)\n\}/)[1]) };

const lin = (v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
function luminance(hex) {
  let h = hex.slice(1);
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  const [r, g, b] = [0, 2, 4].map((i) => lin(parseInt(h.slice(i, i + 2), 16) / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const ratio = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// [foreground token, background token, minimum ratio, what it is]
const PAIRS = [
  ['text', 'surface-0', 4.5, 'body text on page'],
  ['text', 'surface-1', 4.5, 'body text on cards and sheets'],
  ['text', 'surface-2', 4.5, 'text on tracks / skeleton'],
  ['text', 'segment-on', 4.5, 'selected segment'],
  ['text-2', 'surface-2', 4.5, 'unselected segment on the track'],
  ['text-2', 'surface-0', 4.5, 'secondary text on page'],
  ['text-2', 'surface-1', 4.5, 'secondary text on cards'],
  ['text-2', 'surface-2', 4.5, 'secondary text on inset (badge, segmented)'],
  ['text-3', 'surface-0', 4.5, 'hints on page'],
  ['text-3', 'surface-1', 4.5, 'hints on cards (tab labels, meta)'],
  ['text-3', 'surface-2', 4.5, 'hints on inset (inactive badge)'],
  ['accent', 'surface-0', 4.5, 'links on page'],
  ['accent', 'surface-1', 4.5, 'active tab, ghost buttons on cards'],
  ['accent', 'accent-soft', 4.5, 'admin badge, ghost hover'],
  ['on-accent', 'accent', 4.5, 'primary button text'],
  ['on-accent', 'accent-hover', 4.5, 'primary button hover text'],
  ['success', 'surface-1', 4.5, 'success text on cards'],
  ['success', 'success-soft', 4.5, 'success badge / notice'],
  ['warning', 'warning-soft', 4.5, 'offline banner'],
  ['danger', 'surface-0', 4.5, 'error text on page'],
  ['danger', 'surface-1', 4.5, 'error text on cards / sheets'],
  ['danger', 'danger-soft', 4.5, 'danger outline hover'],
  ['on-danger', 'danger-solid', 4.5, 'danger button text'],
  ['surface-0', 'text', 4.5, 'toast / retry pill (inverted)'],
  ['accent', 'surface-1', 3, 'focus ring and icons (non-text)'],
  ['line-strong', 'surface-1', 3, 'input borders (non-text)'],
];

let failures = 0;
const row = (theme, a, b, min, what, got) => {
  const ok = got >= min;
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${theme.padEnd(5)} ${(a + ' on ' + b).padEnd(34)} ${got.toFixed(2).padStart(5)} (min ${min})  ${what}`);
};
for (const [name, tokens] of [['light', light], ['dark', dark]]) {
  for (const [a, b, min, what] of PAIRS) row(name, a, b, min, what, ratio(tokens[a], tokens[b]));
}

// The new look (look-new.css): every main colour in both themes, and the text on a chosen category.
// Outlines are pastel on purpose (the text names the category), so they are only listed.
const look = read('../src/look-new.css');
const rule = (selector) => {
  const at = look.indexOf(`${selector} {`);
  return at < 0 ? {} : parseTokens(look.slice(at, look.indexOf('}', at)));
};
const COLORS = Object.keys(parseTokens(read('../src/look.ts').match(/HUES[^{]*\{([\s\S]*?)\};/)[1].replace(/(\w+): '(#\w{6})',?/g, '--$1: $2;')));
if (COLORS.length < 8) { failures++; console.log('FAIL  main colours not found in look.ts'); }
// color-mix(in srgb, a part, b), as the browser does it
const mix = (a, part, b) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * part + parseInt(b.slice(i, i + 2), 16) * (1 - part)).toString(16).padStart(2, '0')).join('');
// both ends of the amount field, with the same numbers as [data-field] in look-new.css
const fieldEnds = (field, glow, page, isMain) =>
  field === 'light' ? [mix(glow, 0.03, page), mix(glow, 0.25, page)]
  : field === 'mid' ? [mix(glow, 0.24, page), mix(glow, 0.5, page)]
  : isMain ? [glow, mix(glow, 0.74, '#0b1230')]
  : [mix(glow, 0.5, '#172038'), mix(glow, 0.36, '#121a30')];
function checkField(theme, name, glow, base, isMain) {
  for (const field of ['light', 'mid', 'full']) {
    for (const end of fieldEnds(field, glow, base.card, isMain)) {
      const quiet = field === 'full' ? mix('#ffffff', 0.95, end) : mix(base.text, 0.86, end);
      row(theme, 'quiet text', `${name} ${field}`, 4.5, 'placeholder in the amount field', ratio(quiet, end));
    }
  }
}
const NEW_PAIRS = [
  ...PAIRS,
  ['family', 'family-soft', 4.5, 'chosen "family" segment'],
  ['family', 'surface-1', 4.5, '"family" in lists'],
  ['surface-1', 'success', 4.5, 'save button, saved'],
];
// the surfaces with a background colour in them, with the numbers written in look-new.css
const SURFACES = ['surface-0', 'surface-1', 'surface-2', 'surface-3', 'line', 'tint', 'tint-line'];
const toned = (theme, base, tone) => {
  const from = look.indexOf(theme === 'dark' ? "[data-look='new'][data-theme='dark'] {\n  --card" : "[data-look='new'] {\n  --card");
  const block = look.slice(from, look.indexOf('}', from));
  const out = { ...base };
  for (const name of SURFACES) {
    const m = block.match(new RegExp(`--${name}: color-mix\\(in srgb, var\\(--tone\\) (\\d+)%, (#\\w{6})\\)`));
    if (!m) { failures++; console.log(`FAIL  no --${name} in ${theme}`); continue; }
    out[name] = mix(tone, m[1] / 100, m[2]);
  }
  out.wash = theme === 'dark' ? mix(tone, 0.24, '#07080b') : mix(tone, 0.28, '#f3f4f7');
  return out;
};
let thinnest = 99;
for (const [theme, base, prefix] of [['light', { ...light, card: '#ffffff' }, "[data-look='new']"], ['dark', { ...dark, card: '#14171d' }, "[data-look='new'][data-theme='dark']"]]) {
  for (const color of COLORS) {
    const own = rule(`\n${prefix}[data-color='${color}']`);
    if (!own.accent) { failures++; console.log(`FAIL  no main colour ${color} in ${theme}`); continue; }
    // a colour may have its own --family in a second rule with the same selector
    const second = look.indexOf(`${prefix}[data-color='${color}'] { --family:`);
    const family = second < 0 ? {} : parseTokens(look.slice(second, look.indexOf('}', second)));
    const tokens = { ...base, family: base.success, 'family-soft': base['success-soft'], ...own, ...family };
    const id = `${theme[0]}.${color.slice(0, 3)}`;
    // every main colour on every background colour
    for (const tone of COLORS) {
      const on = toned(theme, tokens, rule(`\n[data-look='new'][data-tone='${tone}']`).tone);
      const pair = `${id}/${tone.slice(0, 3)}`;
      for (const [a, b, min, what] of NEW_PAIRS) row(pair, a, b, min, what, ratio(on[a], on[b]));
      row(pair, 'text', 'wash', 4.5, 'name and titles on the background', ratio(on.text, on.wash));
      row(pair, 'text-2', 'wash', 4.5, 'icons and arrows on the background', ratio(on['text-2'], on.wash));
      row(pair, 'text', 'tint', 4.5, 'title of a panel', ratio(on.text, on.tint));
    }
    const hue = rule(`\n[data-look='new'][data-color='${color}']`).hue;
    for (const end of [mix(hue, 0.94, '#ffffff'), mix(hue, 0.8, '#0b1230')]) row(id, 'white', 'button', 4.5, 'main button text', ratio('#ffffff', end));
    checkField(id, 'main', hue, base, true);
    const scan = theme === 'dark' ? mix(hue, 0.22, '#ffffff') : mix(hue, 0.54, '#0b1230');
    for (const field of ['light', 'mid']) for (const end of fieldEnds(field, hue, base.card, true)) row(id, 'scan', field, 4.5, 'scan button in the amount field', ratio(scan, end));
  }
  for (let i = 0; i < 10; i++) {
    const hue = rule(`\n${theme === 'dark' ? "[data-theme='dark'] " : ''}.hue-${i}`);
    row(theme, 'text', `hue-${i} fill`, 4.5, 'text on a chosen category', ratio(base.text, hue['cat-fill']));
    row(theme, 'text', `hue-${i} tone`, 4.5, 'text on a filled category', ratio(theme === 'dark' ? look.match(/--cat-ink: (#\w{6})/)[1] : base.text, hue['cat-tone']));
    checkField(theme, `hue-${i}`, hue['cat-glow'], base, false);
    thinnest = Math.min(thinnest, ratio(hue['cat-line'], base['surface-0']));
  }
}
console.log(`NOTE  weakest category outline on the page: ${thinnest.toFixed(2)}`);

// Category chips: the app picks the text color per chip color (format.ts textColorFor; keep in sync).
const chipText = (hex) => {
  const lum = luminance(hex);
  if ((lum + 0.05) / (luminance('#1b1b1b') + 0.05) >= 4.5) return '#1b1b1b';
  if (1.05 / (lum + 0.05) >= 4.5) return '#ffffff';
  return '#000000';
};
const colors = new Set([
  ...(read('../src/supabase.ts').match(/PALETTE = \[([^\]]+)\]/)[1].match(/#[0-9a-fA-F]{6}/g) ?? []), // category colors
  ...(read('../src/format.ts').match(/NEUTRAL_COLOR = '(#[0-9a-fA-F]{6})'/) ?? []).slice(1),
  '#000000', '#ffffff', '#777777', '#767676', '#808080', '#0000ff', '#ff0000', '#00aa00', '#ff8800', // worst cases
]);
let worst = { r: 99, c: '' };
for (const c of colors) {
  const r = ratio(chipText(c), c);
  if (r < worst.r) worst = { r, c };
  if (r < 4.5) { failures++; console.log(`FAIL  chip ${c}: ${r.toFixed(2)}`); }
}
console.log(`${worst.r >= 4.5 ? 'PASS' : 'FAIL'}  ${colors.size} chip colors checked, lowest text contrast ${worst.r.toFixed(2)} (${worst.c}), min 4.5`);

console.log(failures === 0 ? '\nALL CONTRAST CHECKS PASSED' : `\n${failures} CONTRAST CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
