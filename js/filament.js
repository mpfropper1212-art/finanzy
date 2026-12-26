// Filamentlager: der echte Filamentschrank, maßstäblich als SVG. Eine Einheit
// im SVG ist ein Millimeter. Gezeichnet ist er von schräg rechts gesehen:
// Entferntes rückt nach rechts, deshalb sieht man die rechte Scheibe jeder Spule.

import { el, svg, clear, moneyShort, isoDatum } from './util.js';
import { symbolSvg } from './logo.js';
import { downloadJson, readJsonFile, slugFilename } from './export.js';
import {
  SCHRANK as M, GRIFF_Y, DRUCKER, AMS, LAGER, imDrucker, freierAmsPlatz,
  platzName, allePlaetze, spuleAuf, fuellstand, wickelHoehe,
  belegung, gesamtgewicht, zahlOderNull, saubereSpule, migrateFilament, istBeispiel,
  verschieben, abziehen, wiegen, ergaenzen, jeSorte, passtZurSuche, nachkaufliste,
  richtpreisJeKilo, preisVoll, kostenFuer, gesamtwert, druckkosten, leerspulen, leergewichtFuer, packungen,
} from './filament-logik.js';
import { KATALOG } from './filament-daten.js';

// Ziel beim Ziehen für Spulen, die nirgends liegen sollen.
const OHNE_PLATZ = 'ohne';

const gramm = g => (g === null ? 'unbekannt' : `${Math.round(g)} g`);
// Geschätzte Reste immer mit "ca." - auch in Vorlesetexten.
const restText = s => (s.rest_g !== null && s.rest_geschaetzt ? 'ca. ' : '') + gramm(s.rest_g);
const restVonVoll = s => restText(s) + (s.fuellgewicht_g === null ? '' : ` von ${gramm(s.fuellgewicht_g)}`);
const kurzname = s => [s.hersteller, s.material, s.farbname].filter(Boolean).join(' ');
const rufname = s => [s.material, s.farbname].filter(Boolean).join(' ');
const platzText = p => (p === DRUCKER ? 'Externe Spule' : p === LAGER ? 'Kartonregal' : p?.startsWith('AMS-') ? `AMS ${p.slice(4)}` : p ?? 'Ohne Platz');
// Mitten im Satz: „jetzt auf O-1-2“.
const platzSatz = p => (p === DRUCKER ? 'hinten am Drucker' : p === LAGER ? 'im Kartonregal' : p?.startsWith('AMS-') ? `in ${platzText(p)}` : p ? `auf ${p}` : 'ohne Platz');
const euro = n => n.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
const circa = (k, text) => (k.geschaetzt ? 'ca. ' : '') + text;
const datumText = iso => (iso ? iso.split('-').reverse().join('.') : null);

// Lange Namen wie PETG-CF kleiner setzen, statt sie abzuschneiden.
const passend = (text, breite, gross) => Math.min(gross, breite / (text.length * 0.64));

const beschreibung = s => `${kurzname(s)}, Rest ${restVonVoll(s)}${s.ungeoeffnet ? ', ungeöffnet' : ''}`;

// Farbverläufe für Licht und Schatten. Einmal für die ganze Seite, damit auch
// die kleinen Bilder und die gezogene Spule darauf zugreifen können.
function verlaeufe() {
  const bild = svg('svg', { class: 'fl-verlaeufe', width: 0, height: 0, 'aria-hidden': 'true' });
  const defs = svg('defs');
  const verlauf = (id, richtung, stufen) => {
    const v = svg('linearGradient', { id, x1: 0, y1: 0, x2: richtung === 'quer' ? 1 : 0, y2: richtung === 'quer' ? 0 : 1 });
    for (const [offset, farbe, deckkraft = 1] of stufen) {
      v.appendChild(svg('stop', { offset, 'stop-color': farbe, 'stop-opacity': deckkraft }));
    }
    defs.appendChild(v);
  };
  // Ein liegender Zylinder: oben Licht, unten Schatten.
  verlauf('fl-v-rund', 'hoch', [[0, '#000', 0.3], [0.16, '#fff', 0.08], [0.3, '#fff', 0.42], [0.46, '#fff', 0.04], [0.7, '#000', 0.12], [1, '#000', 0.5]]);
  verlauf('fl-v-scheibe', 'hoch', [[0, '#676d76'], [0.35, '#454a52'], [1, '#24272c']]);
  verlauf('fl-v-innen', 'hoch', [[0, '#2b2e34'], [1, '#17191d']]);
  verlauf('fl-v-stange', 'hoch', [[0, '#eccb9d'], [0.35, '#dcb684'], [1, '#a47d4c']]);
  verlauf('fl-v-wand', 'quer', [[0, '#d9d5c9'], [1, '#c3beaf']]);
  verlauf('fl-v-rueck', 'hoch', [[0, '#cfcbbe'], [0.12, '#e3e0d6'], [1, '#ebe8df']]);
  verlauf('fl-v-boden', 'hoch', [[0, '#cbc7ba'], [1, '#f1efe8']]);
  verlauf('fl-v-tuer', 'quer', [[0, '#ffffff'], [1, '#d8d5cb']]);
  verlauf('fl-v-drucker', 'hoch', [[0, '#8b8d8c'], [0.12, '#777978'], [1, '#626463']]);
  verlauf('fl-v-glas', 'hoch', [[0, '#1b1d1e'], [0.5, '#0c0d0e'], [1, '#141617']]);
  verlauf('fl-v-haube', 'hoch', [[0, '#fff', 0.42], [0.25, '#fff', 0.1], [0.7, '#fff', 0.03], [1, '#fff', 0.14]]);
  verlauf('fl-v-ams', 'hoch', [[0, '#3a3d3f'], [0.1, '#232527'], [1, '#17191a']]);
  bild.appendChild(defs);
  return bild;
}

// Maße der gezeichneten Spule: Mitte der beiden Scheiben, halbe Breite ihrer
// Ellipse und die Materialstärke. Zusammen ergibt das die echten 67 mm.
const LINKS = -17;
const RECHTS = 21;
const TIEFE = 11;
const DICKE = 4;

/** Eine Spule, um die Mitte (x, y) herum gezeichnet. */
function zeichneSpule(spule, x, y, mitSchild = true) {
  const aussen = svg('g', { class: 'fl-spule', transform: `translate(${x} ${y})` });
  const g = svg('g', { class: 'fl-spule-innen' });
  aussen.appendChild(g);
  const r = M.spuleHoehe / 2;
  const anteil = fuellstand(spule);
  const w = wickelHoehe(anteil) / 2;
  const wt = TIEFE * (w / r);

  const scheibe = (mitte, klasse) => {
    g.appendChild(svg('path', {
      d: `M${mitte},${-r} L${mitte - DICKE},${-r} A${TIEFE},${r} 0 0 0 ${mitte - DICKE},${r} L${mitte},${r} Z`,
      class: 'fl-kante',
    }));
    g.appendChild(svg('ellipse', { cx: mitte, cy: 0, rx: TIEFE, ry: r, class: klasse }));
  };

  // Von hinten nach vorn: linke Scheibe, Wickel, rechte Scheibe.
  scheibe(LINKS, 'fl-scheibe-innen');
  const wickel = `M${LINKS},${-w} L${RECHTS},${-w} L${RECHTS},${w} L${LINKS},${w} A${wt},${w} 0 0 1 ${LINKS},${-w} Z`;
  g.appendChild(svg('path', { d: wickel, fill: spule.farbe_hex, class: 'fl-wickel' }));
  for (let lage = LINKS + 4; lage < RECHTS - 4; lage += 4) {
    g.appendChild(svg('path', { d: `M${lage},${-w} A${wt},${w} 0 0 0 ${lage},${w}`, class: 'fl-lage' }));
  }
  g.appendChild(svg('path', { d: wickel, fill: 'url(#fl-v-rund)' }));
  scheibe(RECHTS, 'fl-scheibe');
  // Durch die Scheibe schimmert, wie weit die Spule gefüllt ist.
  g.appendChild(svg('ellipse', { cx: RECHTS, cy: 0, rx: wt * 0.92, ry: w * 0.94, fill: spule.farbe_hex, class: 'fl-schimmer' }));
  g.appendChild(svg('ellipse', { cx: RECHTS, cy: 0, rx: TIEFE * 0.36, ry: r * 0.32, class: 'fl-nabe' }));
  g.appendChild(svg('ellipse', { cx: RECHTS + 0.6, cy: 0, rx: TIEFE * 0.24, ry: r * 0.24, class: 'fl-loch' }));

  if (mitSchild) zeichneSchild(g, spule);
  if (spule.ungeoeffnet) {
    g.appendChild(svg('rect', { x: -26, y: -22, width: 34, height: 18, rx: 4, class: 'fl-schild' }));
    g.appendChild(svg('text', { x: -9, y: -13, 'font-size': 12.5, class: 'fl-material' }, 'neu'));
  }
  return aussen;
}

// Schild: Material und Rest immer als Text, dazu der Füllstand als Balken.
// "PLA Matte" steht auf zwei Zeilen, sonst würde die Schrift winzig.
function zeichneSchild(g, spule) {
  const anteil = fuellstand(spule);
  const sb = 62;
  const [, sorte, zusatz] = spule.material.match(/^(\S+?)[\s-]+(.+)$/) ?? [null, spule.material, ''];
  g.appendChild(svg('rect', { x: -sb / 2 + 1, y: 6, width: sb, height: 70, rx: 3, class: 'fl-schild-schatten' }));
  g.appendChild(svg('rect', { x: -sb / 2, y: 4, width: sb, height: 70, rx: 3, class: 'fl-schild' }));
  g.appendChild(svg('text', { y: zusatz ? 16 : 23, 'font-size': passend(sorte, sb - 6, 16), class: 'fl-material' }, sorte));
  if (zusatz) g.appendChild(svg('text', { y: 32, 'font-size': passend(zusatz, sb - 6, 13.5), class: 'fl-material' }, zusatz));

  const ca = spule.rest_g !== null && spule.rest_geschaetzt;
  const zahl = spule.rest_g === null ? '? g' : gramm(spule.rest_g);
  const platz = sb - 5 - (ca ? 17 : 0);
  const rest = svg('text', { y: 50, 'font-size': Math.min(14.5, platz / (zahl.length * 0.58)), class: 'fl-rest' });
  if (ca) rest.appendChild(svg('tspan', { 'font-size': 10 }, 'ca. '));
  rest.appendChild(svg('tspan', {}, zahl));
  g.appendChild(rest);
  if (anteil !== null) {
    const bb = sb - 12;
    g.appendChild(svg('rect', { x: -bb / 2, y: 62, width: bb, height: 6, rx: 3, class: 'fl-balken' }));
    if (anteil > 0) {
      g.appendChild(svg('rect', { x: -bb / 2, y: 62, width: Math.max(6, bb * anteil), height: 6, rx: 3, class: 'fl-balken-voll' }));
    }
  }
}

/** Dieselbe Spule als eigenes kleines Bild. */
function spulenBild(spule, klasse) {
  const bild = svg('svg', { viewBox: '-36 -102 72 204', class: klasse, 'aria-hidden': 'true' });
  bild.appendChild(zeichneSpule(spule, 0, 0));
  return bild;
}

function zeichneSchrank(lager, schrank, oben) {
  const g = svg('g', { transform: `translate(0 ${oben})` });
  // Gemessen wurde von unten, im SVG zeigt y nach unten.
  const vonUnten = mm => M.hoehe - mm;
  const innenB = M.breite - 2 * M.wand;

  g.appendChild(svg('rect', { x: 0.5, y: 0.5, width: M.breite - 1, height: M.hoehe - 1, rx: 3, class: 'fl-korpus' }));
  // Der Innenraum: Rückwand, linke Seitenwand und Boden. Die rechte Wand und
  // die Decke sieht man aus diesem Blickwinkel nicht.
  const l = M.wand;
  const re = M.breite - M.wand;
  const o = M.boden;
  const u = M.hoehe - M.boden;
  g.appendChild(svg('rect', { x: l, y: o, width: innenB, height: u - o, fill: 'url(#fl-v-rueck)' }));
  g.appendChild(svg('path', { d: `M${l},${o} L${l + 28},${o} L${l + 28},${u - 20} L${l},${u} Z`, fill: 'url(#fl-v-wand)' }));
  g.appendChild(svg('path', { d: `M${l},${u} L${l + 28},${u - 20} L${re},${u - 20} L${re},${u} Z`, fill: 'url(#fl-v-boden)' }));
  g.appendChild(svg('rect', { x: l, y: o, width: innenB, height: 9, class: 'fl-schatten' }));
  // Die hinteren Stangen, auf denen die Spulen ebenfalls liegen.
  for (const mm of M.stangenY) {
    g.appendChild(svg('rect', { x: l + 20, y: vonUnten(mm) - 24, width: innenB - 20, height: 12, class: 'fl-stange-hinten' }));
  }

  // Reihen- und Platznummern auf dem Korpus, damit man U-2-4 abzählen kann.
  M.plaetzeX.forEach((x, i) => g.appendChild(svg('text', { x, y: M.boden / 2, class: 'fl-nummer' }, i + 1)));
  M.reihenY.forEach((y, i) => g.appendChild(svg('text', { x: M.wand / 2, y: vonUnten(y), class: 'fl-nummer' }, i + 1)));

  M.reihenY.forEach((mitte, r) => {
    const y = vonUnten(mitte);
    M.plaetzeX.forEach((x, p) => {
      const name = platzName(schrank.id, r + 1, p + 1);
      const spule = spuleAuf(lager, name);
      const text = spule ? beschreibung(spule) : 'leer';
      const platz = svg('g', {
        class: 'fl-platz', role: 'button', tabindex: 0, 'data-platz': name,
        'aria-label': `Platz ${name}: ${text}${spule ? '' : ', Spule hinzufügen'}`,
        'data-ziel': name, 'data-spule': spule?.id,
      });
      // Die ganze Fläche des Platzes reagiert, nicht nur das Gezeichnete.
      platz.appendChild(svg('rect', { x: x - 33.75, y: y - 104, width: 67.5, height: 208, rx: 8, class: 'fl-flaeche-tipp' }));
      platz.appendChild(svg('title', {}, `${name} · ${text}`));
      if (spule) {
        platz.appendChild(zeichneSpule(spule, x, y));
      } else {
        platz.appendChild(svg('path', {
          d: `M${x + LINKS},${y - 92} L${x + RECHTS},${y - 92} A${TIEFE},92 0 0 1 ${x + RECHTS},${y + 92}`
            + ` L${x + LINKS},${y + 92} A${TIEFE},92 0 0 1 ${x + LINKS},${y - 92} Z`,
          class: 'fl-leer',
        }));
        platz.appendChild(svg('text', { x, y, class: 'fl-leer-name' }, name));
      }
      g.appendChild(platz);
    });
  });

  // Die vordere Stange läuft vor den Spulen durch, gehalten von zwei Haltern.
  for (const mm of M.stangenY) {
    const y = vonUnten(mm);
    g.appendChild(svg('rect', { x: M.wand, y: y - M.stangeDicke / 2, width: innenB, height: M.stangeDicke, class: 'fl-stange' }));
    for (const x of [M.wand, M.breite - M.wand - 13]) {
      g.appendChild(svg('rect', { x, y: y - 13, width: 13, height: 26, rx: 4, class: 'fl-halter' }));
    }
  }
  g.appendChild(svg('rect', {
    x: M.wand, y: vonUnten(M.boden + M.leisteHoehe), width: innenB, height: M.leisteHoehe, rx: 2, class: 'fl-druckteil',
  }));

  // Tür, links angeschlagen. Offen steht sie nach vorn, man sieht ihre Innenseite.
  const griffY = vonUnten(GRIFF_Y[schrank.id] ?? M.hoehe / 2);
  const kante = svg('g', { class: 'fl-tuer-offen' });
  kante.appendChild(svg('rect', { x: -34, y: griffY - 10, width: 12, height: 28, rx: 5, class: 'fl-griff' }));
  kante.appendChild(svg('path', { d: `M0,2 L-25,7 L-25,${M.hoehe + 2} L0,${M.hoehe - 3} Z`, class: 'fl-tuer-innen' }));
  kante.appendChild(svg('path', { d: `M-25,7 L-28,7.5 L-28,${M.hoehe + 2.5} L-25,${M.hoehe + 2} Z`, class: 'fl-tuer' }));
  g.appendChild(kante);

  const tuer = svg('g', { class: 'fl-tuer-zu' });
  tuer.appendChild(svg('rect', { x: 1, y: 2, width: M.breite - 2, height: M.hoehe - 4, rx: 3, class: 'fl-tuer' }));
  tuer.appendChild(svg('circle', { cx: 365, cy: griffY, r: 17, class: 'fl-griff' }));
  g.appendChild(tuer);
  return g;
}

// Der P2S mit dem AMS 2 Pro obendrauf, von vorn und im selben Maßstab wie der
// Schrank. Maße laut Bambu Lab: Drucker 392 x 478, AMS 372 x 226.
const D = { breite: 392, hoehe: 478, amsBreite: 372, amsHoehe: 226, sockel: 90 };
const AMS_X = AMS.map((_, i) => D.breite / 2 + (i - 1.5) * 82);

function zeichneDrucker(lager) {
  const bild = svg('svg', {
    viewBox: `0 0 ${D.breite} ${D.amsHoehe + D.hoehe + 8}`, class: 'fl-p2s',
    role: 'group', 'aria-label': 'Bambu Lab P2S mit AMS 2 Pro',
  });
  const teil = (tag, attrs, text) => bild.appendChild(svg(tag, attrs, text));
  const oben = D.amsHoehe;
  const amsX = (D.breite - D.amsBreite) / 2;
  const sockelY = D.amsHoehe - D.sockel;

  // Haube: hinten dunkel, davor die Spulen, vorn das klare Plastik.
  const haube = `M${amsX + 14},${sockelY + 6} V74 Q${amsX + 14},6 ${amsX + 82},6 H${D.breite - amsX - 82} Q${D.breite - amsX - 14},6 ${D.breite - amsX - 14},74 V${sockelY + 6} Z`;
  teil('path', { d: haube, class: 'fl-haube-hinten' });
  teil('rect', { x: amsX, y: sockelY, width: D.amsBreite, height: D.sockel, rx: 4, class: 'fl-ams-front' });
  AMS.forEach((name, i) => {
    const spule = spuleAuf(lager, name);
    const x = AMS_X[i];
    const platz = svg('g', {
      class: 'fl-platz', role: 'button', tabindex: 0, 'data-platz': name, 'data-ziel': name, 'data-spule': spule?.id,
      'aria-label': `AMS ${i + 1}: ${spule ? beschreibung(spule) : 'leer, Spule hinzufügen'}`,
    });
    platz.appendChild(svg('title', {}, `AMS ${i + 1} · ${spule ? beschreibung(spule) : 'leer'}`));
    if (spule) platz.appendChild(zeichneSpule(spule, x, 118, false));
    else platz.appendChild(svg('path', { d: `M${x - 24},${sockelY} V44 Q${x - 24},26 ${x - 8},26 H${x + 8} Q${x + 24},26 ${x + 24},44 V${sockelY}`, class: 'fl-ams-leer' }));
    // Der Sockel liegt vor der Spule, darauf das Schild.
    platz.appendChild(svg('rect', { x: x - 41, y: sockelY, width: 82, height: D.sockel - 6, class: 'fl-ams-front' }));
    const schild = svg('g', { transform: `translate(${x} ${sockelY + 6})` });
    if (spule) zeichneSchild(schild, spule);
    else schild.appendChild(svg('text', { y: 40, 'font-size': 14, class: 'fl-ams-frei' }, 'frei'));
    platz.appendChild(schild);
    platz.appendChild(svg('rect', { x: x - 40, y: 14, width: 80, height: D.amsHoehe - 22, rx: 4, class: 'fl-flaeche-tipp' }));
    bild.appendChild(platz);
  });
  teil('path', { d: `M${amsX},${sockelY} H${D.breite - amsX} V${D.amsHoehe - 4} Q${D.breite - amsX},${D.amsHoehe} ${D.breite - amsX - 4},${D.amsHoehe} H${amsX + 4} Q${amsX},${D.amsHoehe} ${amsX},${D.amsHoehe - 4} Z`, class: 'fl-ams-rahmen' });
  teil('path', { d: haube, class: 'fl-haube' });

  // Gehäuse, Glastür und Innenraum.
  teil('rect', { x: 14, y: oben + D.hoehe - 2, width: 60, height: 8, rx: 2, class: 'fl-fuss' });
  teil('rect', { x: D.breite - 74, y: oben + D.hoehe - 2, width: 60, height: 8, rx: 2, class: 'fl-fuss' });
  teil('rect', { x: 0.5, y: oben, width: D.breite - 1, height: D.hoehe, rx: 12, class: 'fl-gehaeuse' });
  const t = { x: 22, y: oben + 62, b: D.breite - 44, h: D.hoehe - 92 };
  teil('rect', { x: t.x, y: t.y, width: t.b, height: t.h, rx: 6, class: 'fl-glastuer' });
  teil('rect', { x: t.x + 22, y: t.y + 48, width: t.b - 44, height: 7, class: 'fl-schiene' });
  for (const x of [t.x + 30, t.x + t.b - 34]) teil('rect', { x, y: t.y + 60, width: 4, height: t.h - 84, class: 'fl-schiene' });
  const bettY = t.y + 262;
  // Auf dem Bett steht ein Druck in der Farbe der ersten eingelegten Spule.
  const farbe = [...AMS, DRUCKER].map(p => spuleAuf(lager, p)).find(Boolean)?.farbe_hex;
  const mitte = D.breite / 2;
  if (farbe) {
    const vase = `M${mitte - 26},${bettY} C${mitte - 52},${bettY - 44} ${mitte - 40},${bettY - 66} ${mitte - 20},${bettY - 92} H${mitte + 20} C${mitte + 40},${bettY - 66} ${mitte + 52},${bettY - 44} ${mitte + 26},${bettY} Z`;
    teil('path', { d: vase, fill: farbe, class: 'fl-druck' });
    teil('path', { d: vase, fill: 'url(#fl-v-tuer)', opacity: 0.12 });
    for (let y = bettY - 84; y < bettY; y += 8) {
      teil('path', { d: `M${mitte - 46},${y} H${mitte + 46}`, class: 'fl-schicht' });
    }
  }
  const kopfY = farbe ? bettY - 176 : t.y + 34;
  teil('rect', { x: mitte - 32, y: kopfY, width: 64, height: 66, rx: 6, class: 'fl-kopfteil' });
  teil('circle', { cx: mitte, cy: kopfY + 30, r: 19, class: 'fl-luefter' });
  teil('path', { d: `M${mitte - 9},${kopfY + 66} H${mitte + 9} L${mitte + 3},${kopfY + 80} H${mitte - 3} Z`, class: 'fl-duese' });
  teil('rect', { x: mitte - 128, y: bettY, width: 256, height: 9, rx: 2, class: 'fl-bett' });
  teil('path', { d: `M${t.x + 6},${t.y + t.h - 60} L${t.x + 170},${t.y + 6} H${t.x + 236} L${t.x + 40},${t.y + t.h - 6} H${t.x + 6} Z`, class: 'fl-spiegelung' });
  teil('rect', { x: t.x + t.b - 18, y: t.y + t.h / 2 - 30, width: 26, height: 14, rx: 5, class: 'fl-tuergriff' });
  // Bildschirm vorn links, rechts daneben der Name.
  teil('rect', { x: 18, y: oben - 8, width: 108, height: 62, rx: 7, class: 'fl-schirm' });
  teil('rect', { x: 24, y: oben - 2, width: 96, height: 50, rx: 3, class: 'fl-schirm-bild' });
  AMS.forEach((name, i) => {
    const spule = spuleAuf(lager, name);
    teil('circle', { cx: 40 + i * 21, cy: oben + 34, r: 7, class: 'fl-schirm-punkt', fill: spule?.farbe_hex ?? 'none' });
  });
  teil('text', { x: 32, y: oben + 13, class: 'fl-schirm-text' }, 'AMS 2 Pro');
  teil('text', { x: D.breite - 24, y: oben + 34, class: 'fl-schriftzug' }, 'P2S');
  return bild;
}

// Das Regal für die Kartons, im selben Maßstab wie der Schrank.
const R = { jeReihe: 5, fach: 82, pfosten: 15, reihe: 252, brett: 13, tiefe: 16 };
const REGAL_BREITE = R.jeReihe * R.fach + 2 * R.pfosten;

/** Höchstens zwei Zeilen, umbrochen nur zwischen Wörtern. */
function zweiZeilen(text) {
  const worte = text.split(/\s+/).filter(Boolean);
  if (worte.length < 2 || text.length <= 9) return [text];
  let beste = null;
  for (let i = 1; i < worte.length; i += 1) {
    const paar = [worte.slice(0, i).join(' '), worte.slice(i).join(' ')];
    const lang = Math.max(...paar.map(z => z.length));
    if (!beste || lang < beste.lang) beste = { paar, lang };
  }
  return beste.paar;
}

/** Ein Karton mit der schmalen Seite nach vorn, 76 x 212. Angebrochene stehen offen. */
function zeichneKarton(s) {
  const aussen = svg('g', { class: 'fl-spule' });
  const g = svg('g', { class: 'fl-spule-innen' });
  aussen.appendChild(g);
  const teil = (tag, attrs, text) => g.appendChild(svg(tag, attrs, text));
  if (s.ungeoeffnet) {
    teil('path', { d: 'M1,8 L9,1 H75 L68,8 Z', class: 'fl-karton-oben' });
    teil('path', { d: 'M29,8 L37,1 H45 L37,8 Z', class: 'fl-klebeband' });
  } else {
    teil('path', { d: 'M1,8 L9,1 H75 L68,8 Z', class: 'fl-karton-innen' });
    teil('path', { d: 'M9,1 L4,-15 H70 L75,1 Z', class: 'fl-karton-oben' });
  }
  teil('path', { d: 'M68,8 L75,1 V203 L68,211 Z', class: 'fl-karton-seite' });
  teil('rect', { x: 1, y: 8, width: 67, height: 203, class: 'fl-karton' });
  if (s.ungeoeffnet) teil('rect', { x: 29, y: 8, width: 8, height: 13, class: 'fl-klebeband' });
  teil('rect', { x: 1, y: 26, width: 67, height: 56, fill: s.farbe_hex });
  teil('path', { d: 'M1,26 H68 M1,82 H68', class: 'fl-karton-linie' });
  const zeile = (y, text, gross, klasse) => text
    && teil('text', { x: 34.5, y, 'font-size': passend(text, 60, gross), class: klasse }, text);
  const [erstes, ...rest] = s.material.split(/\s+/);
  zeile(99, erstes, 18, 'fl-material');
  zeile(116, rest.join(' '), 14, 'fl-material');
  // Beide Zeilen gleich groß, die längere gibt die Größe vor.
  const farbe = zweiZeilen(s.farbname);
  const gross = Math.min(...farbe.map(z => passend(z, 60, 12.5)));
  farbe.forEach((z, i) => zeile(137 + i * 13, z, gross, 'fl-rest'));
  zeile(172, s.hersteller, 11.5, 'fl-rest');
  zeile(194, s.ungeoeffnet ? (s.refill ? 'Refill' : gramm(s.fuellgewicht_g)) : s.rest_g === null ? '? g' : restText(s), 13, 'fl-material');
  return aussen;
}

/** Derselbe Karton als eigenes kleines Bild, zum Ziehen. */
function kartonBild(s, klasse) {
  const bild = svg('svg', { viewBox: '0 -16 76 228', class: `${klasse} fl-packung`, 'aria-hidden': 'true' });
  bild.appendChild(zeichneKarton(s));
  return bild;
}

/** Jeder Karton steht einzeln im Regal, auf dem ersten freien Platz ein „+“. */
function zeichneRegal(kartons) {
  // Mindestens zwei Böden, und immer Platz für einen weiteren Karton.
  const reihen = Math.max(2, Math.ceil((kartons.length + 1) / R.jeReihe));
  const hoehe = reihen * R.reihe + R.brett;
  const innen = REGAL_BREITE - 2 * R.pfosten;
  const bild = svg('svg', {
    viewBox: `0 0 ${REGAL_BREITE} ${hoehe + 8}`, class: 'fl-kartonregal', role: 'group', 'aria-label': 'Regal mit Kartons',
  });
  const teil = (tag, attrs, text) => bild.appendChild(svg(tag, attrs, text));
  teil('rect', { x: R.pfosten, y: 0, width: innen, height: hoehe, class: 'fl-regal-rueck' });
  teil('path', { d: `M${R.pfosten},0 h12 V${hoehe} h-12 Z`, class: 'fl-regal-wand' });
  const brett = y => teil('rect', { x: 2, y, width: REGAL_BREITE - 4, height: R.brett, rx: 1.5, class: 'fl-regal-brett' });
  for (let r = 0; r < reihen; r += 1) {
    const unten = (r + 1) * R.reihe;
    teil('rect', { x: R.pfosten, y: r * R.reihe + R.brett, width: innen, height: 10, class: 'fl-schatten' });
    teil('path', { d: `M${R.pfosten},${unten} l12,${-R.tiefe} H${REGAL_BREITE - R.pfosten} V${unten} Z`, class: 'fl-regal-boden' });
  }
  for (let r = 0; r <= reihen; r += 1) brett(r * R.reihe);
  for (const x of [0, REGAL_BREITE - R.pfosten]) {
    teil('rect', { x, y: 0, width: R.pfosten, height: hoehe + 8, rx: 1.5, class: 'fl-regal-pfosten' });
  }

  const platz = (i, attrs, titel) => {
    const x = R.pfosten + (i % R.jeReihe) * R.fach + 3;
    const y = (Math.floor(i / R.jeReihe) + 1) * R.reihe - 214;
    const g = svg('g', { class: 'fl-platz', role: 'button', tabindex: 0, 'aria-label': titel, transform: `translate(${x} ${y})`, ...attrs });
    g.append(svg('title', {}, titel), svg('rect', { x: -2, y: -18, width: 80, height: 231, rx: 3, class: 'fl-flaeche-tipp' }));
    bild.appendChild(g);
    return g;
  };
  kartons.forEach((s, i) => platz(i, { 'data-spule': s.id }, beschreibung(s)).appendChild(zeichneKarton(s)));
  const frei = platz(kartons.length, { 'data-neu': '' }, 'Karton hinzufügen');
  frei.append(
    svg('rect', { x: 3, y: 8, width: 68, height: 203, rx: 3, class: 'fl-leer' }),
    svg('path', { d: 'M37,96 v28 M23,110 h28', class: 'fl-regal-plus' }),
  );
  return bild;
}

// Zoom des Schranks: 0 = passt ganz auf den Bildschirm, 100 = volle Breite.
// Gilt je Gerät, nicht je Konto.
const ZOOM_KEY = 'finanzy.filament.zoom';
function leseZoom() {
  try {
    const roh = localStorage.getItem(ZOOM_KEY);
    const z = Number(roh);
    return roh !== null && z >= 0 && z <= 100 ? z : 100;
  } catch {
    return 100;
  }
}

// Größe von Drucker und Kartonregal in Prozent der normalen Größe, ebenfalls
// je Gerät. Größer als 100 geht nur, wenn neben dem Schrank Platz ist.
const GROESSE_KEY = 'finanzy.filament.groesse.';
const GROESSE = { min: 40, normal: 100, max: 160 };
const SPALTE = { breite: 440, abstand: 40 }; // wie .fl-flaeche in style.css
function leseGroesse(teil) {
  try {
    const g = Number(localStorage.getItem(GROESSE_KEY + teil));
    return g >= GROESSE.min && g <= GROESSE.max ? g : GROESSE.normal;
  } catch {
    return GROESSE.normal;
  }
}

export function createFilamentView({ host, store, zeigeToast = () => {} }) {
  let tuerenOffen = true;
  let zoom = leseZoom();
  const groessen = { drucker: leseGroesse('drucker'), regal: leseGroesse('regal') };
  let groessenTeile = []; // { teil, bild, regler } der aktuellen Zeichnung
  const L = () => store.data.filament;

  // Das Fenster liegt neben dem Inhalt, damit Neuzeichnen es nicht wegreißt.
  const inhalt = el('div', { class: 'fl-inhalt' });
  const dialog = el('dialog', { class: 'fl-dialog' });
  const dateiFeld = el('input', { type: 'file', accept: 'application/json,.json', hidden: true });
  host.replaceChildren(verlaeufe(), inhalt, dialog, dateiFeld);

  const schmal = window.matchMedia('(max-width: 1000px)');
  new ResizeObserver(() => groessenAnwenden()).observe(inhalt);

  function sichern() {
    store.commit({ silent: true });
    renderAll();
  }

  /* ----------------------------- Fenster ----------------------------- */

  function zeigeDialog(titel, untertitel, ...teile) {
    clear(dialog);
    const kopf = el('div', { class: 'fl-dialog-kopf' });
    const worte = el('div');
    worte.append(el('h3', {}, titel), el('span', { class: 'fl-leise' }, untertitel));
    const zu = el('button', { type: 'button', class: 'btn btn-ghost fl-zu', 'aria-label': 'Schließen' }, '×');
    zu.addEventListener('click', () => dialog.close());
    kopf.append(worte, zu);
    dialog.append(kopf, ...teile.filter(Boolean));
    dialog.setAttribute('aria-label', titel);
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  }

  // Tippen neben das Fenster schließt es.
  dialog.addEventListener('click', ev => {
    if (ev.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (ev.clientY < r.top || ev.clientY > r.bottom || ev.clientX < r.left || ev.clientX > r.right) dialog.close();
  });

  function knopf(text, klasse, beiKlick) {
    const k = el('button', { type: beiKlick ? 'button' : 'submit', class: `btn ${klasse}` }, text);
    if (beiKlick) k.addEventListener('click', beiKlick);
    return k;
  }

  function feld(text, { einheit, ...attrs } = {}) {
    const huelle = el('label', { class: 'field' });
    const input = el('input', { type: 'text', autocomplete: 'off', ...attrs });
    huelle.append(el('span', {}, text), einheit ? mitEinheit(input, einheit) : input);
    return { huelle, input };
  }

  function mitEinheit(input, einheit) {
    const kasten = el('span', { class: 'feld-input' });
    kasten.append(input, el('span', { class: 'feld-einheit' }, einheit));
    return kasten;
  }

  const zahlFeld = (text, wert, einheit, attrs = {}) =>
    feld(text, { type: 'number', inputmode: 'decimal', min: 0, step: 'any', value: wert ?? '', einheit, ...attrs });
  const grammFeld = (text, wert, attrs) => zahlFeld(text, wert, 'g', attrs);

  function wahlFeld(text, gruppen, wert) {
    const huelle = el('label', { class: 'field' });
    const wahl = el('select');
    for (const [titel, optionen] of gruppen) {
      if (!optionen.length) continue;
      const ziel = titel ? wahl.appendChild(el('optgroup', { label: titel })) : wahl;
      for (const [w, t] of optionen) ziel.appendChild(el('option', { value: w, selected: w === wert }, t));
    }
    huelle.append(el('span', {}, text), wahl);
    return { huelle, input: wahl };
  }

  /** Zugeklappter Teil eines Fensters. */
  function klappe(titel, zusatz, ...teile) {
    const d = el('details', { class: 'fl-klappe' });
    const kopf = el('summary');
    kopf.append(el('span', {}, titel), el('span', { class: 'fl-leise' }, zusatz));
    d.append(kopf, ...teile);
    return d;
  }

  // Leergewicht aus der Liste wählen oder selbst eintragen.
  function leerspulenFelder(s, wert) {
    const liste = leerspulen(s);
    const name = l => `${[l.hersteller, l.art].filter(Boolean).join(', ')} – ${l.g} g`;
    const passend = liste.filter(l => l.passt);
    const treffer = liste.findIndex(l => l.g === wert && (l.passt || !passend.length));
    const eintrag = l => [String(liste.indexOf(l)), name(l)];
    const art = wahlFeld('Leere Spule', [
      ['', [['', wert === null ? 'Bitte wählen' : 'Eigenes Gewicht']]],
      [`Passend zu ${s.hersteller}`, passend.map(eintrag)],
      ['Andere Spulen', liste.filter(l => !l.passt).map(eintrag)],
    ], treffer < 0 ? '' : String(treffer));
    const leer = grammFeld('Leergewicht', wert);
    art.input.addEventListener('change', () => {
      if (art.input.value === '') { leer.input.focus(); return; }
      leer.input.value = liste[Number(art.input.value)].g;
      leer.input.dispatchEvent(new Event('input'));
    });
    leer.input.addEventListener('input', ev => {
      if (!ev.isTrusted) return;
      art.input.value = '';
      art.input.options[0].textContent = 'Eigenes Gewicht';
    });
    return { art, leer };
  }

  function abschnitt(titel, beiAbsenden, ...teile) {
    const f = el('form', { class: 'fl-abschnitt' });
    if (titel) f.appendChild(el('h4', {}, titel));
    f.append(...teile);
    f.addEventListener('submit', ev => { ev.preventDefault(); beiAbsenden(); });
    return f;
  }

  /* ----------------------------- Details ----------------------------- */

  function zeigeDetails(id, meldung, zurueck) {
    const s = L().spulen.find(x => x.id === id);
    if (!s) { dialog.close(); return; }
    const fertig = (text, rueckweg) => { sichern(); zeigeDetails(id, text, rueckweg); };
    // Ohne Neuaufbau, damit das schon Eingetippte stehen bleibt.
    const fehler = text => {
      dialog.querySelector('.msg')?.remove();
      dialog.querySelector('.fl-dialog-kopf').after(el('p', { class: 'msg is-error', role: 'alert' }, text));
      dialog.scrollTop = 0;
    };

    const hinweis = meldung
      ? el('p', { class: 'msg is-info fl-meldung', role: 'status' }, meldung)
      : null;
    if (hinweis && zurueck) {
      const k = el('button', { type: 'button', class: 'link-btn' }, 'Rückgängig');
      k.addEventListener('click', zurueck);
      hinweis.appendChild(k);
    }

    const wert = s.rest_g === null ? null : kostenFuer(s, s.rest_g);
    const voll = preisVoll(s);
    const stand = el('div', { class: 'fl-stand' });
    const zahlen = el('div', { class: 'fl-stand-rest' });
    const anteil = fuellstand(s);
    const zeile = el('div', { class: 'fl-stand-zeile' });
    zeile.append(el('strong', {}, restText(s)), el('span', { class: 'fl-leise' },
      s.fuellgewicht_g === null ? 'übrig' : `von ${gramm(s.fuellgewicht_g)} übrig`));
    zahlen.appendChild(zeile);
    if (anteil !== null) {
      const balken = el('div', { class: 'fl-meter' });
      balken.appendChild(el('span', { style: `width:${anteil * 100}%;background:${s.farbe_hex}` }));
      zahlen.appendChild(balken);
    }
    if (voll) {
      zahlen.appendChild(el('span', { class: 'fl-leise' },
        (wert ? `Noch ${circa({ geschaetzt: wert.geschaetzt || s.rest_geschaetzt }, euro(wert.euro))} wert, ` : '')
        + `voll ${circa(voll, euro(voll.euro))}${voll.geschaetzt ? ' (Richtpreis)' : ''}`));
    }
    stand.append(spulenBild(s, 'fl-drucker-spule'), zahlen);

    const angaben = [
      s.rest_geschaetzt && 'Der Rest ist geschätzt. Nach dem Wiegen stimmt er genau.',
      s.ungeoeffnet && `Noch ungeöffnet${s.refill ? ', Refill ohne Spule' : ''}`,
      s.geoeffnet_am && `Geöffnet am ${datumText(s.geoeffnet_am)}`,
      s.getrocknet_am && `Getrocknet am ${datumText(s.getrocknet_am)}`,
      s.notiz && `Notiz: ${s.notiz}`,
    ].filter(Boolean);
    const liste = el('ul', { class: 'fl-angaben' });
    for (const a of angaben) liste.appendChild(el('li', {}, a));

    const weg = g => {
      if (!g) return fehler('Trag ein, wie viel Gramm der Druck gebraucht hat.');
      if (s.rest_g === null) return fehler('Der Rest ist noch unbekannt. Wieg die Spule zuerst.');
      const vorher = { rest_g: s.rest_g, ungeoeffnet: s.ungeoeffnet, geoeffnet_am: s.geoeffnet_am };
      const zuViel = g > s.rest_g;
      const k = kostenFuer(s, Math.min(g, s.rest_g));
      abziehen(s, g);
      return fertig(zuViel ? 'Mehr abgezogen, als noch da war. Der Rest steht jetzt auf 0 g.'
        : `${gramm(g)} abgezogen${k ? `, das waren ${circa(k, euro(k.euro))}` : ''}.`, () => {
        const x = L().spulen.find(y => y.id === id);
        if (x) Object.assign(x, vorher);
        fertig('Abzug zurückgenommen.');
      });
    };
    const druck = grammFeld('Verbraucht', null, { placeholder: 'z. B. 84', 'aria-label': 'Verbrauchte Gramm' });
    const schnell = el('div', { class: 'fl-schnell fl-breit', role: 'group', 'aria-label': 'Schnell abziehen' });
    for (const g of [10, 25, 50, 100, 250]) schnell.appendChild(knopf(`−${g} g`, '', () => weg(g)));
    const verbrauch = abschnitt('Verbrauch abziehen', () => weg(zahlOderNull(druck.input.value)),
      schnell, druck.huelle, knopf('Abziehen', 'btn-primary'));

    const { art, leer } = leerspulenFelder(s, leergewichtFuer(L(), s));
    const gewogen = grammFeld('Gewicht auf der Waage', null, { placeholder: 'mit Spule' });
    const ergebnis = el('p', { class: 'fl-leise fl-breit', role: 'status' });
    const rechne = () => {
      const g = zahlOderNull(gewogen.input.value);
      const l = zahlOderNull(leer.input.value);
      ergebnis.textContent = g === null || l === null
        ? `Dein Wert gilt danach für alle Spulen von ${s.hersteller || 'diesem Hersteller'}.`
        : g < l ? 'Das ist weniger, als die leere Spule wiegt.' : `${gramm(g)} − ${gramm(l)} = ${gramm(g - l)} Filament`;
    };
    for (const f of [gewogen, leer]) f.input.addEventListener('input', rechne);
    rechne();
    art.huelle.classList.add('fl-breit');
    const waage = klappe('Wiegen', s.rest_geschaetzt ? 'macht den Rest genau' : 'Rest neu bestimmen', abschnitt(null, () => {
      const g = zahlOderNull(gewogen.input.value);
      const l = zahlOderNull(leer.input.value);
      if (g === null || l === null) return fehler('Zum Berechnen brauche ich beide Gewichte.');
      if (!wiegen(L(), s, g, l)) return fehler('Das Gewicht ist kleiner als das der leeren Spule.');
      return fertig(`Gewogen: noch ${gramm(s.rest_g)}.`);
    }, art.huelle, leer.huelle, gewogen.huelle, ergebnis, knopf('Rest übernehmen', 'btn-primary fl-breit')));

    const da = p => spuleAuf(L(), p);
    const ort = p => [p, `${platzText(p)}${da(p) === s ? ' (hier)' : da(p) ? ` – tauschen mit ${kurzname(da(p))}` : ' – frei'}`];
    const wohinFeld = wahlFeld('Neuer Platz', [
      ['Drucker', [...AMS, DRUCKER].map(ort)],
      ...L().schraenke.map(k => [`Schrank ${k.name.toLowerCase()}`, allePlaetze(L()).filter(p => p.schrank === k.id).map(p => ort(p.name))]),
      ['Sonst', [[LAGER, 'Kartonregal'], ['', 'Ohne Platz']]],
    ], s.platz ?? '');
    const wohin = ziel => {
      const andere = verschieben(L(), s, ziel);
      fertig(andere ? `Getauscht mit ${kurzname(andere)}.` : `Jetzt ${platzSatz(s.platz)}.`);
    };
    const umzug = klappe('Platz', platzText(s.platz), abschnitt(null, () => {
      if (wohinFeld.input.value === (s.platz ?? '')) return fehler('Die Spule ist schon dort. Wähl einen anderen Platz.');
      return wohin(wohinFeld.input.value || null);
    }, wohinFeld.huelle, knopf('Verschieben', 'btn-primary')));

    const unten = el('div', { class: 'fl-knoepfe' });
    const ams = freierAmsPlatz(L());
    if (!imDrucker(s.platz) && ams) unten.appendChild(knopf('Ins AMS', '', () => wohin(ams)));
    if (imDrucker(s.platz) && s.letzter_platz && !da(s.letzter_platz)) {
      unten.appendChild(knopf(`Zurück auf ${s.letzter_platz}`, '', () => wohin(s.letzter_platz)));
    }
    unten.append(
      knopf('Bearbeiten', '', () => zeigeFormular(s)),
      knopf('Leer', '', () => { s.rest_g = 0; s.rest_geschaetzt = false; s.ungeoeffnet = false; fertig('Als leer markiert.'); }),
      knopf('Löschen', 'btn-ghost fl-loeschen', () => {
        if (!window.confirm(`${kurzname(s)} löschen?`)) return;
        L().spulen = L().spulen.filter(x => x !== s);
        dialog.close();
        sichern();
      }),
    );
    zeigeDialog(`${s.material} ${s.farbname || 'ohne Farbname'}`,
      `${s.hersteller || 'Hersteller unbekannt'} · ${platzText(s.platz)}`,
      hinweis, stand, angaben.length ? liste : null, verbrauch, waage, umzug, unten);
  }

  /* ---------------------- Anlegen & Bearbeiten ---------------------- */

  function vorschlaege(id, werte) {
    const d = el('datalist', { id });
    for (const w of new Set(werte.filter(Boolean))) d.appendChild(el('option', { value: w }));
    return d;
  }

  // Fertige Vorlagen: erst, was schon mal da war, dann der Katalog.
  function vorlagen() {
    const eigene = new Map();
    for (const s of L().spulen.filter(x => !istBeispiel(x))) {
      const k = [s.hersteller, s.material, s.farbname].join('|').toLowerCase();
      if (!eigene.has(k)) eigene.set(k, s);
    }
    return {
      eigene: [...eigene.values()].sort((a, b) => kurzname(a).localeCompare(kurzname(b))),
      katalog: KATALOG,
    };
  }

  function zeigeFormular(s, platz = null) {
    const insLager = !s && platz === LAGER;
    const v = s ?? saubereSpule({ platz, fuellgewicht_g: 1000, rest_g: 1000, farbe_hex: '#8a8f94', ungeoeffnet: insLager });
    const material = feld('Material', { value: s ? v.material : '', required: true, list: 'fl-materialien', placeholder: 'z. B. PLA Matte' });
    const hersteller = feld('Hersteller', { value: v.hersteller, list: 'fl-hersteller', placeholder: 'z. B. Bambu Lab' });
    // Farbe und Name gehören zusammen, also ein Feld.
    const farbname = feld('Farbe', { value: v.farbname, placeholder: 'Name der Farbe' });
    const farbe = el('input', { type: 'color', value: v.farbe_hex, 'aria-label': 'Farbton wählen' });
    const farbKasten = el('span', { class: 'feld-input fl-farbfeld' });
    farbKasten.append(farbe, farbname.input);
    farbname.huelle.appendChild(farbKasten);
    const voll = grammFeld('Inhalt, wenn voll', v.fuellgewicht_g);
    const rest = grammFeld('Noch drauf', v.rest_g);
    const leerWert = s ? v.leergewicht_spule_g : null;
    const leer = grammFeld('Leere Spule wiegt', leerWert);
    const preis = zahlFeld('Bezahlt', v.preis_eur, '€');
    const auf = feld('Geöffnet am', { type: 'date', value: v.geoeffnet_am ?? '' });
    const trocken = feld('Getrocknet am', { type: 'date', value: v.getrocknet_am ?? '' });
    const notiz = feld('Notiz', { value: v.notiz });
    const anzahl = feld('Wie viele Kartons', { type: 'number', inputmode: 'numeric', min: 1, max: 50, step: 1, value: 1 });
    const haken = (text, an) => {
      const h = el('label', { class: 'fl-haken' });
      const input = el('input', { type: 'checkbox', checked: an });
      h.append(input, el('span', {}, text));
      return { huelle: h, input };
    };
    const geschaetzt = haken('Rest ist nur geschätzt', v.rest_geschaetzt);
    const neu = haken('Noch ungeöffnet', v.ungeoeffnet);
    const refill = haken('Refill, ohne Spule', v.refill);

    // Leere Felder zeigen den Wert, mit dem sonst gerechnet wird.
    const vorschlagen = () => {
      const probe = saubereSpule({
        material: material.input.value, hersteller: hersteller.input.value,
        refill: refill.input.checked, fuellgewicht_g: voll.input.value,
      });
      const p = material.input.value ? preisVoll(probe) : null;
      preis.input.placeholder = p ? `ca. ${p.euro.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '';
      const g = leergewichtFuer(L(), probe);
      leer.input.placeholder = g === null ? '' : `ca. ${g}`;
    };
    for (const f of [material, hersteller, voll]) f.input.addEventListener('input', vorschlagen);
    refill.input.addEventListener('change', vorschlagen);

    let vorlage = null;
    if (!s) {
      const { eigene, katalog } = vorlagen();
      const preisText = k => {
        const p = richtpreisJeKilo({ ...k, refill: false });
        return p === null ? '' : ` – ca. ${euro(p)}`;
      };
      vorlage = wahlFeld('Vorlage', [
        ['', [['', 'Ohne Vorlage']]],
        ['Hattest du schon', eigene.map((x, i) => [`e${i}`, kurzname(x)])],
        ['Bekannte Sorten, 1 kg', katalog.map((x, i) => [`k${i}`, `${x.hersteller} ${x.material}${preisText(x)}`])],
      ], '');
      vorlage.huelle.classList.add('fl-breit');
      vorlage.input.addEventListener('change', () => {
        const w = vorlage.input.value;
        if (!w) return;
        const x = (w[0] === 'e' ? eigene : katalog)[Number(w.slice(1))];
        material.input.value = x.material;
        hersteller.input.value = x.hersteller;
        farbname.input.value = x.farbname ?? '';
        if (x.farbe_hex) farbe.value = x.farbe_hex;
        voll.input.value = x.fuellgewicht_g ?? 1000;
        rest.input.value = voll.input.value;
        preis.input.value = x.preis_eur ?? '';
        vorschlagen();
        if (!x.farbname) farbname.input.focus();
      });
    }

    const teil = (titel, ...felder) => {
      const g = el('fieldset', { class: 'fl-gruppe' });
      g.append(el('legend', {}, titel), ...felder);
      return g;
    };
    const extra = klappe('Weitere Angaben', 'Daten, Notiz', teil('', auf.huelle, trocken.huelle, notiz.huelle));
    notiz.huelle.classList.add('fl-breit');
    farbname.huelle.classList.add('fl-breit');
    const knoepfe = el('div', { class: 'fl-knoepfe fl-ende' });
    knoepfe.append(
      knopf('Abbrechen', 'btn-ghost', () => (s ? zeigeDetails(s.id) : dialog.close())),
      knopf(s ? 'Speichern' : insLager ? 'Ins Regal stellen' : 'Spule anlegen', 'btn-primary'),
    );

    const f = el('form', { class: 'fl-formular' });
    f.append(...[
      vorlage && teil('', vorlage.huelle),
      teil('Filament', material.huelle, hersteller.huelle, farbname.huelle),
      insLager ? teil('Menge', voll.huelle, anzahl.huelle, refill.huelle)
        : teil('Menge', voll.huelle, rest.huelle, geschaetzt.huelle, neu.huelle),
      insLager ? teil('Preis je Karton', preis.huelle) : teil('Spule und Preis', leer.huelle, preis.huelle, refill.huelle),
      insLager ? null : extra,
      knoepfe,
      vorschlaege('fl-materialien', ['PLA', 'PETG', 'ABS', 'ASA', 'TPU', ...KATALOG.map(x => x.material), ...L().spulen.map(x => x.material)]),
      vorschlaege('fl-hersteller', [...L().spulen.filter(x => !istBeispiel(x)).map(x => x.hersteller), ...KATALOG.map(x => x.hersteller)]),
    ].filter(Boolean));
    f.addEventListener('submit', ev => {
      ev.preventDefault();
      const fertig = saubereSpule({
        ...v,
        material: material.input.value, hersteller: hersteller.input.value, farbname: farbname.input.value,
        farbe_hex: farbe.value, fuellgewicht_g: voll.input.value,
        rest_g: insLager ? voll.input.value : rest.input.value,
        rest_geschaetzt: geschaetzt.input.checked, ungeoeffnet: neu.input.checked, refill: refill.input.checked,
        leergewicht_spule_g: leer.input.value, preis_eur: preis.input.value,
        geoeffnet_am: auf.input.value, getrocknet_am: trocken.input.value, notiz: notiz.input.value,
      });
      if (s) {
        // Der Abgleich mit anderen Geräten kann das Lager inzwischen ersetzt haben.
        const ziel = L().spulen.find(x => x.id === s.id);
        if (ziel) Object.assign(ziel, fertig, { platz: ziel.platz, letzter_platz: ziel.letzter_platz });
      } else {
        const wieViele = insLager ? Math.min(50, Math.max(1, Math.round(Number(anzahl.input.value) || 1))) : 1;
        L().spulen.push(fertig);
        for (let i = 1; i < wieViele; i += 1) L().spulen.push(saubereSpule({ ...fertig, id: '' }));
      }
      if (fertig.hersteller && fertig.leergewicht_spule_g !== null) {
        L().leergewichte[fertig.hersteller] = fertig.leergewicht_spule_g;
      }
      sichern();
      if (insLager) dialog.close();
      else zeigeDetails(fertig.id, s ? 'Änderungen gespeichert.' : 'Spule angelegt.');
    });
    vorschlagen();
    zeigeDialog(s ? 'Spule bearbeiten' : insLager ? 'Karton ins Regal' : 'Spule hinzufügen', insLager ? 'Ungeöffnetes Filament' : platzText(v.platz), f);
  }

  /* ------------------------- Druck eintragen ------------------------- */

  // Rechnet beim Tippen die Kosten aus. Abgezogen wird erst auf Knopfdruck,
  // man kann das Fenster also auch nur zum Kalkulieren benutzen.
  function zeigeDruck() {
    const zeilen = [];
    const liste = el('div', { class: 'fl-druckliste' });
    const summe = el('div', { class: 'fl-rechnung', 'aria-live': 'polite' });
    const stunden = feld('Druckzeit', { type: 'number', inputmode: 'decimal', min: 0, step: 'any', einheit: 'Std.', placeholder: 'z. B. 3,5' });
    const watt = zahlFeld('Leistung', L().einstellungen.drucker_watt, 'Watt');
    const strompreis = Number(store.data.strom?.tarif?.arbeitspreis) || 0;

    const posten = () => zeilen
      .map(z => ({ spule: L().spulen.find(x => x.id === z.id), gramm: zahlOderNull(z.input.value) }))
      .filter(p => p.spule && p.gramm);

    function rechne() {
      clear(summe);
      const k = druckkosten(posten(), {
        stunden: zahlOderNull(stunden.input.value) ?? 0, watt: zahlOderNull(watt.input.value) ?? 0, strompreis,
      });
      const zeile = (name, wert, klasse = '') => {
        const z = el('div', { class: klasse });
        z.append(el('span', {}, name), el('span', {}, wert));
        summe.appendChild(z);
      };
      zeile('Filament', k.ohnePreis ? `${euro(k.material)}, eine Spule ohne Preis` : circa(k, euro(k.material)));
      zeile(`Strom (${(strompreis * 100).toLocaleString('de-DE', { maximumFractionDigits: 1 })} ct je kWh)`, euro(k.strom));
      zeile('Druck kostet', circa(k, euro(k.gesamt)), 'fl-summe');
    }

    function neueZeile(s) {
      const z = el('label', { class: 'fl-druckzeile' });
      const input = el('input', { type: 'number', inputmode: 'decimal', min: 0, step: 'any', placeholder: '0', 'aria-label': `${kurzname(s)}, Gramm` });
      const text = el('span', { class: 'fl-druckname' });
      text.append(el('strong', {}, rufname(s)), el('span', { class: 'fl-leise' }, `${platzText(s.platz)}, noch ${restText(s)}`));
      z.append(el('span', { class: 'fl-farbpunkt', style: `background:${s.farbe_hex}` }), text, mitEinheit(input, 'g'));
      input.addEventListener('input', rechne);
      zeilen.push({ id: s.id, input });
      liste.appendChild(z);
      return input;
    }

    const alle = L().spulen.filter(s => s.platz !== LAGER);
    const eingelegt = [...AMS, DRUCKER].map(p => spuleAuf(L(), p)).filter(Boolean);
    eingelegt.forEach(neueZeile);
    const andere = wahlFeld('Andere Spule dazunehmen', [
      ['', [['', eingelegt.length ? 'Nicht nötig' : 'Spule wählen']]],
      ['Im Lager', alle.filter(s => !imDrucker(s.platz)).map(s => [s.id, `${platzText(s.platz)}: ${kurzname(s)}`])],
    ], '');
    andere.input.addEventListener('change', () => {
      const s = L().spulen.find(x => x.id === andere.input.value);
      if (!s) return;
      andere.input.selectedOptions[0].remove();
      andere.input.value = '';
      neueZeile(s).focus();
    });
    andere.huelle.classList.add('fl-breit');
    for (const f of [stunden, watt]) f.input.addEventListener('input', rechne);

    const f = abschnitt(null, () => {
      const p = posten();
      if (!p.length) {
        dialog.querySelector('.msg')?.remove();
        summe.before(el('p', { class: 'msg is-error fl-breit', role: 'alert' }, 'Trag bei mindestens einer Spule die Gramm ein.'));
        return;
      }
      const w = zahlOderNull(watt.input.value);
      if (w !== null) L().einstellungen.drucker_watt = w;
      const vorher = p.map(x => [x.spule.id, { rest_g: x.spule.rest_g, ungeoeffnet: x.spule.ungeoeffnet, geoeffnet_am: x.spule.geoeffnet_am }]);
      // Unbekannter Rest bleibt unbekannt, da gibt es nichts abzuziehen.
      const bekannt = p.filter(x => x.spule.rest_g !== null);
      for (const x of bekannt) abziehen(x.spule, x.gramm);
      dialog.close();
      sichern();
      const g = bekannt.reduce((n, x) => n + x.gramm, 0);
      zeigeToast(`${gramm(g)} abgezogen${bekannt.length < p.length ? '. Bei Spulen ohne bekannten Rest geht das erst nach dem Wiegen' : ''}.`, {
        text: 'Rückgängig',
        tun: () => {
          for (const [spule, alt] of vorher) {
            const x = L().spulen.find(y => y.id === spule);
            if (x) Object.assign(x, alt);
          }
          sichern();
        },
      }, 8000);
    }, liste, andere.huelle, stunden.huelle, watt.huelle, summe, knopf('Verbrauch abziehen', 'btn-primary fl-breit'));
    f.classList.add('fl-erster');
    liste.classList.add('fl-breit');
    summe.classList.add('fl-breit');
    rechne();
    zeigeDialog('Druck eintragen', 'Die Gramm stehen in Bambu Studio nach dem Slicen.', f);
  }

  /* ----------------------- Sichern & Einspielen ----------------------- */

  const exportieren = () => downloadJson(L(), slugFilename('filamentlager', 'json'));

  async function einspielen(datei) {
    let roh;
    try {
      roh = await readJsonFile(datei);
    } catch (err) {
      window.alert(err.message);
      return;
    }
    if (!Array.isArray(roh?.spulen)) {
      window.alert('In dieser Datei stehen keine Spulen.');
      return;
    }

    // Mit Schränken ist es eine vollständige Sicherung, sonst eine Bestandsliste.
    if (Array.isArray(roh.schraenke)) {
      if (!window.confirm('Das ist eine vollständige Sicherung. Sie ersetzt dein ganzes Filamentlager. Der jetzige Stand wird vorher als Datei gesichert. Fortfahren?')) return;
      exportieren();
      store.data.filament = migrateFilament(roh);
      sichern();
      window.alert(`Fertig: ${L().spulen.length} Spulen eingespielt.`);
      return;
    }

    if (!window.confirm(`${roh.spulen.length === 1 ? 'Eine Spule' : `${roh.spulen.length} Spulen`} eintragen? Der jetzige Stand wird vorher als Datei gesichert. Beispielspulen werden gelöscht, deine eigenen bleiben.`)) return;
    exportieren();
    const e = ergaenzen(L(), roh.spulen);
    let ausgelassen = 0;
    for (const { neu, vorhanden } of e.konflikte) {
      if (window.confirm(`Auf ${neu.platz} liegt schon ${kurzname(vorhanden)}. Durch ${kurzname(neu)} ersetzen? Die alte Spule bleibt unter „Ohne Platz“ erhalten.`)) {
        vorhanden.platz = null;
        L().spulen.push(neu);
        e.neu += 1;
      } else {
        ausgelassen += 1;
      }
    }
    sichern();
    const { belegt, gesamt } = belegung(L());
    window.alert([
      `Fertig: ${e.neu} neu, ${e.aktualisiert} aktualisiert${ausgelassen ? `, ${ausgelassen} ausgelassen` : ''}.`,
      `${belegt} Plätze belegt, ${gesamt - belegt} frei.`,
    ].join('\n'));
  }

  dateiFeld.addEventListener('change', () => {
    const datei = dateiFeld.files[0];
    dateiFeld.value = '';
    if (datei) einspielen(datei);
  });

  /* ------------------------ Ziehen und Ablegen ------------------------ */

  // Am Rechner geht es nach ein paar Pixeln los. Am Handy erst nach kurzem
  // Halten, sonst ließe sich die Seite über dem Schrank nicht mehr scrollen.
  const HALTEN_MS = 260;
  const SCHWELLE = 6;
  let zug = null;
  let keinKlick = false;

  function zugVormerken(ev) {
    if (zug || ev.button !== 0 || !ev.isPrimary) return;
    const quelle = ev.target.closest('[data-spule]');
    if (!quelle || (quelle.closest('.fl-schrank') && !tuerenOffen)) return;
    zug = {
      quelle, id: quelle.dataset.spule, zeiger: ev.pointerId, touch: ev.pointerType !== 'mouse',
      startX: ev.clientX, startY: ev.clientY, x: ev.clientX, y: ev.clientY, aktiv: false, ziel: null,
    };
    if (zug.touch) zug.timer = setTimeout(zugStarten, HALTEN_MS);
    window.addEventListener('pointermove', zugBewegen);
    window.addEventListener('pointerup', zugLoslassen);
    window.addEventListener('pointercancel', zugAbbrechen);
    window.addEventListener('blur', zugAbbrechen);
    window.addEventListener('keydown', zugTaste, true);
  }

  function zugStarten() {
    const s = L().spulen.find(x => x.id === zug.id);
    const schrank = inhalt.querySelector('.fl-schrank');
    if (!s || !schrank) { zugAufraeumen(); return; }
    zug.aktiv = true;
    zug.quelle.classList.add('ist-gezogen');
    document.body.classList.add('fl-zieht');
    zug.geist = el('div', { class: 'fl-geist' });
    zug.geist.style.width = `${(schrank.getBoundingClientRect().width / M.breite) * 72}px`;
    zug.wohin = el('span', { class: 'fl-geist-text' });
    zug.geist.append((zug.quelle.closest('.fl-kartonregal') ? kartonBild : spulenBild)(s, 'fl-geist-spule'), zug.wohin);
    document.body.appendChild(zug.geist);
    if (zug.touch) navigator.vibrate?.(12);
    zugZeigen();
    zug.takt = requestAnimationFrame(zugRollen);
  }

  function zugZeigen() {
    // Unter dem Finger sähe man nichts, dort schwebt die Spule darüber.
    const y = zug.touch ? zug.y - 50 : zug.y;
    zug.geist.style.transform = `translate(${zug.x}px, ${y}px) translate(-50%, -50%)`;
    const ziel = document.elementFromPoint(zug.x, y)?.closest('[data-ziel]') ?? null;
    if (ziel === zug.ziel) return;
    zug.ziel?.classList.remove('ist-ziel');
    zug.ziel = ziel;
    const s = L().spulen.find(x => x.id === zug.id);
    const platz = ziel && zielPlatz(ziel);
    const hier = ziel && s && platz === s.platz;
    if (ziel && !hier) ziel.classList.add('ist-ziel');
    const da = ziel && !hier && platz && platz !== LAGER ? spuleAuf(L(), platz) : null;
    zug.wohin.textContent = !ziel || hier ? '' : da ? `Tauschen: ${platzText(platz)}` : platzText(platz);
  }

  const zielPlatz = ziel => (ziel.dataset.ziel === OHNE_PLATZ ? null : ziel.dataset.ziel);

  // Der Schrank ist am Handy höher als der Bildschirm: am Rand mitscrollen.
  function zugRollen() {
    if (!zug?.aktiv) return;
    const oben = 130 - zug.y;
    const unten = zug.y - (window.innerHeight - 90);
    const weit = oben > 0 ? -oben : unten > 0 ? unten : 0;
    if (weit) {
      window.scrollBy(0, Math.max(-14, Math.min(14, weit / 5)));
      zugZeigen();
    }
    zug.takt = requestAnimationFrame(zugRollen);
  }

  function zugBewegen(ev) {
    if (ev.pointerId !== zug?.zeiger) return;
    zug.x = ev.clientX;
    zug.y = ev.clientY;
    if (!zug.aktiv) {
      if (Math.hypot(zug.x - zug.startX, zug.y - zug.startY) < SCHWELLE) return;
      // Finger bewegt sich vor Ablauf der Haltezeit: das ist Scrollen.
      if (zug.touch) { zugAufraeumen(); return; }
      zugStarten();
      return;
    }
    zugZeigen();
  }

  function zugLoslassen(ev) {
    if (ev.pointerId !== zug?.zeiger) return;
    const { aktiv, ziel, id } = zug;
    zugAufraeumen();
    if (!aktiv) return;
    klickSperren();
    if (ziel) ablegen(id, zielPlatz(ziel));
  }

  // Nach dem Loslassen meldet der Browser noch einen Klick, der sonst das
  // Fenster der Spule öffnen würde.
  function klickSperren() {
    keinKlick = true;
    setTimeout(() => { keinKlick = false; }, 60);
  }

  function zugAbbrechen(ev) {
    if (ev?.pointerId !== undefined && ev.pointerId !== zug?.zeiger) return;
    zugAufraeumen();
  }

  function zugTaste(ev) {
    if (ev.key !== 'Escape' || !zug?.aktiv) return;
    ev.preventDefault();
    zugAufraeumen();
    klickSperren();
  }

  function zugAufraeumen() {
    if (!zug) return;
    clearTimeout(zug.timer);
    cancelAnimationFrame(zug.takt);
    zug.geist?.remove();
    zug.ziel?.classList.remove('ist-ziel');
    zug.quelle.classList.remove('ist-gezogen');
    document.body.classList.remove('fl-zieht');
    window.removeEventListener('pointermove', zugBewegen);
    window.removeEventListener('pointerup', zugLoslassen);
    window.removeEventListener('pointercancel', zugAbbrechen);
    window.removeEventListener('blur', zugAbbrechen);
    window.removeEventListener('keydown', zugTaste, true);
    zug = null;
  }

  function ablegen(id, platz) {
    const s = L().spulen.find(x => x.id === id);
    if (!s || s.platz === platz) return;
    const vorher = L().spulen.map(x => [x.id, {
      platz: x.platz, letzter_platz: x.letzter_platz, ungeoeffnet: x.ungeoeffnet, geoeffnet_am: x.geoeffnet_am,
    }]);
    const andere = verschieben(L(), s, platz);
    sichern();
    inhalt.querySelector(`[data-spule="${CSS.escape(id)}"]`)?.classList.add('ist-gelandet');
    zeigeToast(
      andere ? `${rufname(s)} und ${rufname(andere)} getauscht.` : `${rufname(s)}: jetzt ${platzSatz(platz)}.`,
      {
        text: 'Rückgängig',
        tun: () => {
          for (const [spule, alt] of vorher) {
            const x = L().spulen.find(y => y.id === spule);
            if (x) Object.assign(x, alt);
          }
          sichern();
        },
      },
      8000,
    );
  }

  inhalt.addEventListener('pointerdown', zugVormerken);
  // Ist die Spule einmal am Finger, darf die Seite nicht mehr mitscrollen.
  inhalt.addEventListener('touchmove', ev => { if (zug?.aktiv) ev.preventDefault(); }, { passive: false });
  inhalt.addEventListener('contextmenu', ev => { if (zug?.touch) ev.preventDefault(); });
  inhalt.addEventListener('click', ev => {
    if (!keinKlick) return;
    ev.stopPropagation();
    ev.preventDefault();
  }, true);

  /* ----------------------------- Seite ----------------------------- */

  // Suchfeld und Filter leben neben dem Neuzeichnen her, damit eine Suche beim
  // Umräumen stehen bleibt. Gefiltert wird nur durch Verblassen.
  const suchfeld = el('input', {
    type: 'search', class: 'fl-suchfeld', placeholder: 'Suchen, z. B. Matte blau',
    'aria-label': 'Spulen suchen', autocomplete: 'off',
  });
  const treffer = el('span', { class: 'fl-leise', role: 'status' });
  let nurSorte = null;

  function filtern() {
    const suche = suchfeld.value.trim();
    const aktiv = Boolean(suche || nurSorte);
    const gefunden = new Set(L().spulen.filter(s => passtZurSuche(s, suche, nurSorte)).map(s => s.id));
    for (const k of inhalt.querySelectorAll('[data-spule]')) {
      k.classList.toggle('ist-weggefiltert', !gefunden.has(k.dataset.spule));
    }
    for (const k of inhalt.querySelectorAll('[data-sorte]')) {
      const an = k.dataset.sorte === nurSorte;
      k.classList.toggle('is-active', an);
      k.setAttribute('aria-pressed', String(an));
    }
    const orte = L().spulen.filter(s => gefunden.has(s.id)).map(s => platzText(s.platz)).sort();
    treffer.textContent = !aktiv ? '' : !orte.length ? 'Nichts gefunden'
      : `${orte.length} gefunden: ${orte.slice(0, 6).join(', ')}${orte.length > 6 ? ' …' : ''}`;
  }
  suchfeld.addEventListener('input', filtern);

  function suchleiste() {
    const leiste = el('div', { class: 'fl-suche' });
    const sorten = jeSorte(L());
    if (!sorten.some(([name]) => name === nurSorte)) nurSorte = null;
    leiste.appendChild(suchfeld);
    for (const [name, zahl] of sorten) {
      const k = el('button', { type: 'button', class: 'pill', 'data-sorte': name }, `${name} ${zahl}`);
      k.addEventListener('click', () => { nurSorte = nurSorte === name ? null : name; filtern(); });
      leiste.appendChild(k);
    }
    leiste.appendChild(treffer);
    return leiste;
  }

  function nachkaufKarte() {
    const e = L().einstellungen;
    const liste = nachkaufliste(L());
    const karte = el('section', { class: 'fl-block fl-gel-liste', 'aria-label': 'Nachkaufen' });
    karte.appendChild(el('h3', {}, 'Nachkaufen'));
    for (const g of liste) {
      const zeile = el('button', { type: 'button', class: 'fl-zeile fl-kauf' });
      zeile.append(
        el('span', { class: 'fl-farbpunkt', style: `background:${g.spule.farbe_hex}` }),
        el('span', { class: 'fl-kauf-name' }, kurzname(g.spule)),
        el('span', { class: 'fl-leise' }, `${g.geschaetzt ? 'ca. ' : ''}${gramm(g.rest_g)}`),
      );
      zeile.addEventListener('click', () => zeigeDetails(g.spule.id));
      karte.appendChild(zeile);
    }
    if (!liste.length) karte.appendChild(el('span', { class: 'fl-leise' }, 'Von allem ist noch genug da.'));

    const grenze = el('input', { type: 'number', inputmode: 'numeric', min: 0, step: 10, value: e.nachkaufen_unter_g });
    grenze.addEventListener('change', () => {
      const g = zahlOderNull(grenze.value);
      if (g === null) { grenze.value = e.nachkaufen_unter_g; return; }
      L().einstellungen.nachkaufen_unter_g = g;
      sichern();
    });
    const zeile = el('label', { class: 'fl-grenze' });
    zeile.append(el('span', {}, 'Auf die Liste unter'), grenze, el('span', {}, 'g'));
    karte.appendChild(zeile);

    if (liste.length) {
      karte.appendChild(knopf('Liste kopieren', '', async () => {
        const text = liste.map(g => `- ${kurzname(g.spule)}`).join('\n');
        try {
          await navigator.clipboard.writeText(text);
          zeigeToast('Einkaufsliste kopiert.');
        } catch {
          window.prompt('Zum Kopieren markieren:', text);
        }
      }));
    }
    return karte;
  }

  function klimaZeile(schrank) {
    const ziel = L().einstellungen.feuchte_ziel_prozent;
    const datum = datumText(schrank.silicagel_getrocknet_am);
    const f = schrank.feuchte_prozent;
    const zuFeucht = f !== null && f > ziel;
    const zeile = el('button', { type: 'button', class: 'fl-zeile fl-gel' });
    const text = el('span', { class: 'fl-drucker-text' });
    text.append(
      el('strong', { class: zuFeucht ? 'fl-feucht' : '' },
        `${schrank.name}: ${f === null ? 'Feuchte eintragen' : `${f.toLocaleString('de-DE')} %${zuFeucht ? ' – zu feucht' : ''}`}`),
      el('span', {}, datum ? `Silicagel getrocknet am ${datum}` : 'Silicagel: noch kein Datum'),
    );
    zeile.append(symbolSvg('silicagel', { size: 20 }), text);
    zeile.addEventListener('click', () => zeigeKlima(schrank.id));
    return zeile;
  }

  function zeigeKlima(id) {
    const schrank = L().schraenke.find(s => s.id === id);
    const prozent = (text, wert) => zahlFeld(text, wert, '%', { max: 100 });
    const feuchte = prozent('Luftfeuchte', schrank.feuchte_prozent);
    const ziel = prozent('Höchstens', L().einstellungen.feuchte_ziel_prozent);
    const tag = feld('Silicagel getrocknet am', { type: 'date', value: schrank.silicagel_getrocknet_am ?? '' });
    zeigeDialog(`Schrank ${schrank.name.toLowerCase()}`, 'Feuchte und Silicagel', abschnitt(null, () => {
      // Der Abgleich mit anderen Geräten kann das Lager inzwischen ersetzt haben.
      const s = L().schraenke.find(x => x.id === id);
      s.feuchte_prozent = zahlOderNull(feuchte.input.value);
      s.silicagel_getrocknet_am = tag.input.value || null;
      L().einstellungen.feuchte_ziel_prozent = zahlOderNull(ziel.input.value) ?? 20;
      dialog.close();
      sichern();
    }, feuchte.huelle, ziel.huelle, tag.huelle,
    knopf('Heute getrocknet', '', () => { tag.input.value = isoDatum(new Date()); }),
    knopf('Speichern', 'btn-primary fl-breit')));
  }

  // Spulen außerhalb des Schranks: im Drucker oder gerade ohne Platz.
  function spulenKarte(titel, unterzeile, spulen, leerText, ziel) {
    const karte = el('section', { class: 'fl-block fl-drucker', 'aria-label': titel, 'data-ziel': ziel });
    const kopf = el('div', { class: 'fl-drucker-text' });
    kopf.append(el('h3', {}, titel), el('span', { class: 'fl-leise' }, unterzeile));
    karte.appendChild(kopf);
    if (!spulen.length && leerText) karte.appendChild(el('span', {}, leerText));
    for (const s of spulen) {
      const zeile = el('button', { type: 'button', class: 'fl-zeile', 'data-spule': s.id });
      const bild = spulenBild(s, 'fl-drucker-spule');
      const text = el('span', { class: 'fl-drucker-text' });
      text.append(el('strong', {}, `${s.material} · ${s.farbname}`), el('span', {}, `Rest ${restVonVoll(s)}`));
      zeile.append(bild, text);
      zeile.addEventListener('click', () => zeigeDetails(s.id));
      karte.appendChild(zeile);
    }
    return karte;
  }

  function kartonregal() {
    const alle = packungen(L()).flat();
    const karte = el('section', { class: 'fl-block fl-regal', 'aria-label': 'Kartonregal', 'data-ziel': LAGER });
    const kopf = el('div', { class: 'fl-blockkopf' });
    const text = el('div', { class: 'fl-drucker-text' });
    const wert = gesamtwert(alle);
    text.append(el('h3', {}, 'Kartonregal'), el('span', { class: 'fl-leise' },
      !alle.length ? 'Filament, das noch im Karton im Regal steht'
        : `${alle.length === 1 ? 'Ein Karton' : `${alle.length} Kartons`}${wert.euro ? ` · ${circa(wert, euro(wert.euro))}` : ''}`));
    kopf.append(text, knopf('+ Karton', '', () => zeigeFormular(null, LAGER)));
    const bild = zeichneRegal(alle);
    const oeffne = ziel => {
      const platz = ziel.closest('.fl-platz');
      if (!platz) return;
      if (platz.dataset.spule) zeigeDetails(platz.dataset.spule);
      else zeigeFormular(null, LAGER);
    };
    bild.addEventListener('click', ev => oeffne(ev.target));
    bild.addEventListener('keydown', ev => {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      ev.preventDefault();
      oeffne(ev.target);
    });
    karte.append(kopf, groessenLeiste('regal', bild, 'Kartonregal'), bild);
    return karte;
  }

  function zoomLeiste(rahmen) {
    const leiste = el('div', { class: 'fl-zoom' });
    const regler = el('input', { type: 'range', min: 0, max: 100, step: 1, value: zoom });
    const setze = wert => {
      zoom = wert;
      regler.value = wert;
      regler.setAttribute('aria-valuetext', wert === 0 ? 'ganzer Schrank' : wert === 100 ? 'volle Größe' : `${wert} %`);
      rahmen.style.setProperty('--zoom', wert / 100);
    };
    const merken = () => {
      try { localStorage.setItem(ZOOM_KEY, String(zoom)); } catch { /* dann eben nur bis zum Neuladen */ }
      // Passt er ganz ins Bild, soll er auch ganz im Bild stehen.
      if (zoom === 0) rahmen.scrollIntoView({ block: 'start', behavior: 'smooth' });
    };
    regler.addEventListener('input', () => setze(Number(regler.value)));
    regler.addEventListener('change', merken);
    const huelle = el('label', { class: 'fl-zoom-regler' });
    huelle.append(el('span', {}, 'Zoom'), regler);
    leiste.append(huelle, knopf('Ganzer Schrank', '', () => { setze(0); merken(); }));
    setze(zoom);
    return leiste;
  }

  /** Größter Wert, der neben den Schrank passt, ohne ihn zusammenzudrücken. */
  function groessteGroesse() {
    if (schmal.matches) return GROESSE.normal;
    const frei = inhalt.clientWidth - SPALTE.breite - SPALTE.abstand;
    return Math.min(GROESSE.max, Math.max(GROESSE.normal, Math.floor(frei / SPALTE.breite * 100)));
  }

  /**
   * Die rechte Spalte ist immer so breit wie die größtmögliche Zeichnung.
   * Wüchse sie erst beim Ziehen mit, rutschte der Regler unter der Maus weg.
   */
  function groessenAnwenden() {
    if (!inhalt.clientWidth) return; // Bereich gerade nicht sichtbar
    const max = groessteGroesse();
    inhalt.style.setProperty('--seite', max / 100);
    for (const { teil, bild, regler } of groessenTeile) {
      const wert = Math.min(groessen[teil], max);
      const breit = Math.max(wert, GROESSE.normal);
      bild.parentElement.style.width = max > GROESSE.normal ? `${breit / max * 100}%` : '';
      bild.style.width = `${wert / breit * 100}%`;
      regler.max = max;
      regler.value = wert;
      regler.setAttribute('aria-valuetext', `${wert} %`);
    }
  }

  function groessenLeiste(teil, bild, name) {
    const leiste = el('div', { class: 'fl-zoom fl-groesse' });
    const regler = el('input', { type: 'range', min: GROESSE.min, max: GROESSE.max, step: 1, 'aria-label': `Größe ${name}` });
    const merken = () => {
      try { localStorage.setItem(GROESSE_KEY + teil, String(groessen[teil])); } catch { /* dann eben nur bis zum Neuladen */ }
    };
    const setze = wert => { groessen[teil] = wert; groessenAnwenden(); };
    regler.addEventListener('input', () => setze(Number(regler.value)));
    regler.addEventListener('change', merken);
    const huelle = el('label', { class: 'fl-zoom-regler' });
    huelle.append(el('span', {}, 'Größe'), regler);
    const normal = knopf('Normal', '', () => { setze(GROESSE.normal); merken(); });
    normal.setAttribute('aria-label', `${name} in normaler Größe`);
    leiste.append(huelle, normal);
    groessenTeile.push({ teil, bild, regler });
    return leiste;
  }

  function renderAll() {
    if (!store.data) return;
    groessenTeile = [];
    const l = L();
    const { belegt, gesamt } = belegung(l);
    const g = gesamtgewicht(l);
    const wert = gesamtwert(l.spulen);
    clear(inhalt);

    const kopf = el('div', { class: 'fl-kopf' });
    const titel = el('div');
    const kg = (g.gramm / 1000).toLocaleString('de-DE', { maximumFractionDigits: 2 });
    titel.append(
      el('h2', {}, 'Filamentlager'),
      el('span', { class: 'fl-leise' }, `${belegt} belegt, ${gesamt - belegt} frei · ${g.geschaetzt ? 'ca. ' : ''}${kg} kg`
        + (g.unbekannt ? ` (${g.unbekannt} ohne Gewicht)` : '')
        + (wert.euro ? ` · ${circa(wert, moneyShort(wert.euro))} wert` : '')),
    );
    const tueren = el('button', { type: 'button', class: 'btn' });
    const taten = el('div', { class: 'fl-knoepfe' });
    taten.append(tueren, knopf('Druck eintragen', 'btn-primary', zeigeDruck));
    kopf.append(titel, taten);
    inhalt.appendChild(kopf);

    const beispiele = l.spulen.filter(istBeispiel).length;
    if (beispiele) {
      const hinweis = el('div', { class: 'fl-hinweis' });
      hinweis.append(
        el('span', {}, beispiele === 1 ? 'Eine Spule ist nur ein Beispiel.' : `${beispiele} Spulen sind nur Beispiele, nicht dein echter Bestand.`),
        knopf('Bestand einspielen', '', () => dateiFeld.click()),
        knopf('Beispiele löschen', '', () => { l.spulen = l.spulen.filter(s => !istBeispiel(s)); sichern(); }),
      );
      inhalt.appendChild(hinweis);
    }

    if (l.spulen.length) inhalt.appendChild(suchleiste());

    const seite = el('div', { class: 'fl-seite' });
    const drucker = zeichneDrucker(l);
    const druckerRahmen = el('div', { class: 'fl-druckerplatz' });
    druckerRahmen.append(groessenLeiste('drucker', drucker, 'Drucker'), drucker, spulenKarte('Externe Spule', 'Halter hinten am Drucker', l.spulen.filter(s => s.platz === DRUCKER), 'Leer. Zum Einlegen eine Spule hierher ziehen.', DRUCKER));
    seite.append(druckerRahmen, kartonregal());
    const lose = l.spulen.filter(s => s.platz === null);
    if (lose.length) seite.appendChild(spulenKarte('Ohne Platz', 'Nicht im Schrank', lose, '', OHNE_PLATZ));
    if (l.spulen.length) seite.appendChild(nachkaufKarte());
    const gel = el('section', { class: 'fl-block fl-gel-liste', 'aria-label': 'Feuchte und Silicagel' });
    gel.appendChild(el('h3', {}, 'Feuchte und Silicagel'));
    for (const s of l.schraenke) gel.appendChild(klimaZeile(s));
    const daten = el('section', { class: 'fl-block fl-gel-liste', 'aria-label': 'Daten' });
    const datenKnoepfe = el('div', { class: 'fl-knoepfe' });
    datenKnoepfe.append(knopf('Als Datei sichern', '', exportieren), knopf('Datei einspielen', '', () => dateiFeld.click()));
    daten.append(el('h3', {}, 'Daten'), datenKnoepfe);
    seite.append(gel, daten);

    const bild = svg('svg', {
      viewBox: `0 0 ${M.breite} ${M.hoehe * l.schraenke.length}`, class: 'fl-schrank',
      role: 'group', 'aria-label': 'Filamentschrank',
    });
    l.schraenke.forEach((s, i) => bild.appendChild(zeichneSchrank(l, s, i * M.hoehe)));

    const zeigeTueren = () => {
      bild.classList.toggle('ist-zu', !tuerenOffen);
      tueren.textContent = tuerenOffen ? 'Türen zu' : 'Türen auf';
    };
    const tuerenWechseln = () => { tuerenOffen = !tuerenOffen; zeigeTueren(); };
    tueren.addEventListener('click', tuerenWechseln);
    zeigeTueren();

    const oeffne = ziel => {
      if (!tuerenOffen && bild.contains(ziel)) { tuerenWechseln(); return; }
      const name = ziel.closest?.('[data-platz]')?.dataset.platz;
      if (!name) return;
      const spule = spuleAuf(L(), name);
      if (spule) zeigeDetails(spule.id);
      else zeigeFormular(null, name);
    };
    for (const flaeche of [bild, drucker]) {
      flaeche.addEventListener('click', ev => oeffne(ev.target));
      flaeche.addEventListener('keydown', ev => {
        if (ev.key !== 'Enter' && ev.key !== ' ') return;
        ev.preventDefault();
        oeffne(ev.target);
      });
    }

    const rahmen = el('div', { class: 'fl-rahmen' });
    rahmen.append(zoomLeiste(rahmen), bild);
    if (l.spulen.length) {
      rahmen.appendChild(el('p', { class: 'fl-leise fl-ziehhinweis' },
        'Zum Umräumen eine Spule auf einen anderen Platz ziehen. Am Handy erst kurz gedrückt halten.'));
    }
    const flaeche = el('div', { class: 'fl-flaeche' });
    flaeche.append(seite, rahmen);
    inhalt.appendChild(flaeche);
    groessenAnwenden();
    filtern();
  }

  return { renderAll };
}
