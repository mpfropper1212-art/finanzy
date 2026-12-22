// Formatierung, Farben, kleine DOM-Helfer.

const SVG_NS = 'http://www.w3.org/2000/svg';

// Datum als YYYY-MM-DD in der Zeitzone des Nutzers.
//
// toISOString() rechnet nach UTC um. In deutscher Sommerzeit liegt
// Mitternacht lokal schon zwei Stunden im Vortag - ein Haken um 0:30 Uhr
// wäre also auf gestern gelandet und ein Kalendergitter um einen Tag
// verschoben. Deshalb überall die lokalen Felder nehmen.
export function isoDatum(d = new Date()) {
  const zwei = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`;
}

export function uid(prefix) {
  return prefix + Math.random().toString(36).slice(2, 9);
}

export const PALETTE = [
  '#2f6feb', '#16a34a', '#dc2626', '#d97706', '#7c3aed', '#0891b2',
  '#db2777', '#65a30d', '#ea580c', '#4f46e5', '#0d9488', '#a16207',
];

const nfWhole = new Intl.NumberFormat('de-DE', {
  style: 'currency', currency: 'EUR', maximumFractionDigits: 0,
});
const nfCents = new Intl.NumberFormat('de-DE', {
  style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2,
});

export function money(value) {
  const v = Number(value) || 0;
  return Number.isInteger(v) ? nfWhole.format(v) : nfCents.format(v);
}

export function moneyShort(value) {
  return nfWhole.format(Number(value) || 0);
}

export function el(tag, attrs = {}, text) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else if (v === true) node.setAttribute(k, '');
    else node.setAttribute(k, v);
  }
  if (text !== undefined) node.textContent = text;
  return node;
}

export function svg(tag, attrs = {}, text) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    node.setAttribute(k, v);
  }
  if (text !== undefined) node.textContent = text;
  return node;
}

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex([r, g, b]) {
  const p = v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');
  return '#' + p(r) + p(g) + p(b);
}

export function mixWithWhite(hex, t) {
  const [r, g, b] = hexToRgb(hex);
  const f = Math.max(0, Math.min(0.75, t));
  return rgbToHex([r + (255 - r) * f, g + (255 - g) * f, b + (255 - b) * f]);
}

export function isValidHex(value) {
  return typeof value === 'string' && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value);
}

// Nur eine Schätzung für das Kürzen von Labels - reicht, um Überlappungen zu vermeiden.
export function fitText(text, maxWidth, pxPerChar = 6.6) {
  const max = Math.floor(maxWidth / pxPerChar);
  if (max >= text.length) return text;
  if (max <= 1) return '';
  return text.slice(0, Math.max(1, max - 1)).trimEnd() + '…';
}

export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

// Bereiche, die nach jeder Änderung alles neu zeichnen, reißen dabei das Feld
// weg, in dem man gerade steht: Tab springt ins Leere, und ein Datum verliert
// mitten im Tippen den Cursor (Chrome meldet nach Tag und Monat schon eine
// Änderung). Bei Textfeldern wird deshalb erst neu gezeichnet, wenn der Cursor
// das Feld verlassen hat. Danach bekommt das Feld an derselben Stelle den
// Fokus zurück.
//
// document.activeElement taugt dafür nicht: Chrome meldet dort während einer
// Datumseingabe und beim Tab-Wechsel kurz <body>. Deshalb merken wir uns das
// Feld selbst über focusin/focusout.
const FOKUSSIERBAR = 'input, select, textarea, button';
const TIPPFELD = 'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]), textarea';
let fokusFeld = null;
let zeichnetGerade = false;
if (typeof document !== 'undefined') {
  document.addEventListener('focusin', e => { fokusFeld = e.target; }, true);
  document.addEventListener('focusout', e => { if (fokusFeld === e.target) fokusFeld = null; }, true);
}

export function schonendNeuZeichnen(bereich, zeichnen) {
  const fertig = () => {
    if (bereich.__geplant) return;
    bereich.__geplant = true;
    // Erst nach dem Wechsel steht fest, wo der Cursor gelandet ist.
    setTimeout(() => {
      bereich.__geplant = false;
      const ziel = document.activeElement !== document.body ? document.activeElement : fokusFeld;
      const stelle = ziel && bereich.contains(ziel) ? [...bereich.querySelectorAll(FOKUSSIERBAR)].indexOf(ziel) : -1;
      zeichnetGerade = true;
      try {
        zeichnen();
        const neu = stelle >= 0 ? [...bereich.querySelectorAll(FOKUSSIERBAR)][stelle] : null;
        if (neu) {
          neu.focus();
          // Wie bei Tab: Inhalt markieren, damit man direkt überschreiben kann.
          try { if (neu.matches(TIPPFELD)) neu.select(); } catch { /* nicht jedes Feld kann markieren */ }
        }
      } finally {
        zeichnetGerade = false;
      }
    }, 0);
  };

  if (zeichnetGerade) return;
  const feld = fokusFeld;
  if (!feld || !bereich.contains(feld) || !feld.matches(TIPPFELD)) {
    fertig();
    return;
  }
  if (feld.__wartet) return;
  feld.__wartet = true;
  feld.addEventListener('blur', () => {
    // Beim Neuzeichnen verschwindet das Feld selbst – das ist kein Verlassen.
    if (zeichnetGerade) return;
    fertig();
  }, { once: true });
}
