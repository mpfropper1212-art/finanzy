// Filamentlager: der echte Filamentschrank, maßstäblich als SVG. Eine Einheit
// im SVG ist ein Millimeter. Gezeichnet ist er von schräg rechts gesehen:
// Entferntes rückt nach rechts, deshalb sieht man die rechte Scheibe jeder Spule.

import { el, svg, clear, money, isoDatum } from './util.js';
import { symbolSvg } from './logo.js';
import { downloadJson, readJsonFile, slugFilename } from './export.js';
import {
  SCHRANK as M, GRIFF_Y, DRUCKER, platzName, allePlaetze, spuleAuf, fuellstand, wickelHoehe,
  belegung, gesamtgewicht, zahlOderNull, saubereSpule, migrateFilament, istBeispiel,
  verschieben, abziehen, wiegen, ergaenzen, jeSorte, passtZurSuche, nachkaufliste,
} from './filament-logik.js';

// Ziel beim Ziehen für Spulen, die nirgends liegen sollen.
const OHNE_PLATZ = 'ohne';

const gramm = g => (g === null ? 'unbekannt' : `${Math.round(g)} g`);
// Geschätzte Reste immer mit "ca." - auch in Vorlesetexten.
const restText = s => (s.rest_g !== null && s.rest_geschaetzt ? 'ca. ' : '') + gramm(s.rest_g);
const restVonVoll = s => restText(s) + (s.fuellgewicht_g === null ? '' : ` von ${gramm(s.fuellgewicht_g)}`);
const kurzname = s => [s.hersteller, s.material, s.farbname].filter(Boolean).join(' ');
const rufname = s => [s.material, s.farbname].filter(Boolean).join(' ');
const platzText = p => (p === DRUCKER ? 'Im Drucker' : p ?? 'Ohne Platz');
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
function zeichneSpule(spule, x, y) {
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

  // Schild: Material und Rest immer als Text, dazu der Füllstand als Balken.
  // "PLA Matte" steht auf zwei Zeilen, sonst würde die Schrift winzig.
  const sb = 62;
  const [, sorte, zusatz] = spule.material.match(/^(\S+?)[\s-]+(.+)$/) ?? [null, spule.material, ''];
  g.appendChild(svg('rect', { x: -sb / 2 + 1, y: 6, width: sb, height: 70, rx: 6, class: 'fl-schild-schatten' }));
  g.appendChild(svg('rect', { x: -sb / 2, y: 4, width: sb, height: 70, rx: 6, class: 'fl-schild' }));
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
  if (spule.ungeoeffnet) {
    g.appendChild(svg('rect', { x: -26, y: -22, width: 34, height: 18, rx: 9, class: 'fl-schild' }));
    g.appendChild(svg('text', { x: -9, y: -13, 'font-size': 12.5, class: 'fl-material' }, 'neu'));
  }
  return aussen;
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

export function createFilamentView({ host, store, zeigeToast = () => {} }) {
  let tuerenOffen = true;
  const L = () => store.data.filament;

  // Das Fenster liegt neben dem Inhalt, damit Neuzeichnen es nicht wegreißt.
  const inhalt = el('div', { class: 'fl-inhalt' });
  const dialog = el('dialog', { class: 'fl-dialog' });
  const dateiFeld = el('input', { type: 'file', accept: 'application/json,.json', hidden: true });
  host.replaceChildren(verlaeufe(), inhalt, dialog, dateiFeld);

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

  function feld(text, attrs = {}) {
    const huelle = el('label', { class: 'field' });
    const input = el('input', { type: 'text', autocomplete: 'off', ...attrs });
    huelle.append(el('span', {}, text), input);
    return { huelle, input };
  }

  const grammFeld = (text, wert, attrs = {}) =>
    feld(text, { type: 'number', inputmode: 'decimal', min: 0, step: 'any', value: wert ?? '', ...attrs });

  function abschnitt(titel, beiAbsenden, ...teile) {
    const f = el('form', { class: 'fl-abschnitt' });
    if (titel) f.appendChild(el('h4', {}, titel));
    f.append(...teile);
    f.addEventListener('submit', ev => { ev.preventDefault(); beiAbsenden(); });
    return f;
  }

  /* ----------------------------- Details ----------------------------- */

  function zeigeDetails(id, meldung) {
    const s = L().spulen.find(x => x.id === id);
    if (!s) { dialog.close(); return; }
    const fertig = text => { sichern(); zeigeDetails(id, text); };
    // Ohne Neuaufbau, damit das schon Eingetippte stehen bleibt.
    const fehler = text => {
      dialog.querySelector('.msg')?.remove();
      dialog.querySelector('.fl-dialog-kopf').after(el('p', { class: 'msg is-error', role: 'alert' }, text));
      dialog.scrollTop = 0;
    };

    const hinweis = meldung
      ? el('p', { class: 'msg is-info', role: 'status' }, meldung)
      : null;

    const stand = el('div', { class: 'fl-stand' });
    const farbe = el('input', { type: 'color', value: s.farbe_hex, 'aria-label': 'Farbe ändern' });
    farbe.addEventListener('change', () => { s.farbe_hex = farbe.value; fertig('Farbe geändert.'); });
    const farbFeld = el('label', { class: 'fl-farbe' });
    farbFeld.append(farbe, el('span', {}, 'Farbe ändern'));
    const rest = el('div', { class: 'fl-stand-rest' });
    rest.append(el('strong', {}, restText(s)), el('span', { class: 'fl-leise' },
      s.fuellgewicht_g === null ? 'Rest' : `Rest von ${gramm(s.fuellgewicht_g)}`));
    stand.append(rest, farbFeld);

    const angaben = [
      s.rest_geschaetzt && 'Der Rest ist geschätzt. Nach dem Wiegen stimmt er genau.',
      s.ungeoeffnet && 'Noch ungeöffnet',
      s.geoeffnet_am && `Geöffnet am ${datumText(s.geoeffnet_am)}`,
      s.getrocknet_am && `Getrocknet am ${datumText(s.getrocknet_am)}`,
      s.preis_eur !== null && `Preis ${money(s.preis_eur)}`,
      s.notiz && `Notiz: ${s.notiz}`,
    ].filter(Boolean);
    const liste = el('ul', { class: 'fl-angaben' });
    for (const a of angaben) liste.appendChild(el('li', {}, a));

    const druck = grammFeld('Verbraucht (g)', null, { placeholder: 'z. B. 84' });
    const verbrauch = abschnitt('Verbrauch abziehen', () => {
      const g = zahlOderNull(druck.input.value);
      if (!g) return fehler('Trag ein, wie viel Gramm der Druck gebraucht hat.');
      if (s.rest_g === null) return fehler('Der Rest ist noch unbekannt. Wieg die Spule zuerst.');
      const zuViel = g > s.rest_g;
      abziehen(s, g);
      return fertig(zuViel ? 'Mehr abgezogen, als noch da war. Der Rest steht jetzt auf 0 g.' : `${gramm(g)} abgezogen.`);
    }, druck.huelle, knopf('Abziehen', 'btn-primary'));

    const gewogen = grammFeld('Gewicht mit Spule (g)');
    const leer = grammFeld('Leere Spule (g)', s.leergewicht_spule_g ?? L().leergewichte[s.hersteller]);
    const waage = abschnitt('Wiegen', () => {
      const g = zahlOderNull(gewogen.input.value);
      const l = zahlOderNull(leer.input.value);
      if (g === null || l === null) return fehler('Zum Berechnen brauche ich beide Gewichte.');
      if (!wiegen(L(), s, g, l)) return fehler('Das Gewicht ist kleiner als das der leeren Spule.');
      return fertig(`Gewogen: noch ${gramm(s.rest_g)}.`);
    }, gewogen.huelle, leer.huelle, knopf('Rest berechnen', 'btn-primary'),
    el('p', { class: 'fl-leise fl-breit' }, `Das Leergewicht merke ich mir für ${s.hersteller || 'diese Spule'}.`));

    const wahl = el('select');
    const option = (wert, text) => wahl.appendChild(el('option', { value: wert, selected: (s.platz ?? '') === wert }, text));
    for (const p of allePlaetze(L())) {
      const da = spuleAuf(L(), p.name);
      option(p.name, da === s ? `${p.name} (hier)` : da ? `${p.name} – tauschen mit ${kurzname(da)}` : `${p.name} – frei`);
    }
    option(DRUCKER, 'Im Drucker');
    option('', 'Ohne Platz');
    const wahlFeld = el('label', { class: 'field' });
    wahlFeld.append(el('span', {}, 'Neuer Platz'), wahl);
    const wohin = ziel => {
      const andere = verschieben(L(), s, ziel);
      fertig(andere ? `Getauscht mit ${kurzname(andere)}.` : `Jetzt: ${platzText(s.platz)}.`);
    };
    const umzug = abschnitt('Platz wechseln', () => {
      if (wahl.value === (s.platz ?? '')) return fehler('Die Spule ist schon dort. Wähl einen anderen Platz.');
      return wohin(wahl.value || null);
    }, wahlFeld, knopf('Verschieben', 'btn-primary'));
    if (s.platz !== DRUCKER) {
      umzug.appendChild(knopf('In den Drucker', '', () => wohin(DRUCKER)));
    } else if (s.letzter_platz && !spuleAuf(L(), s.letzter_platz)) {
      umzug.appendChild(knopf(`Zurück auf ${s.letzter_platz}`, '', () => wohin(s.letzter_platz)));
    }

    const unten = el('div', { class: 'fl-knoepfe' });
    unten.append(
      knopf('Bearbeiten', '', () => zeigeFormular(s)),
      knopf('Als leer markieren', '', () => { s.rest_g = 0; s.rest_geschaetzt = false; s.ungeoeffnet = false; fertig('Als leer markiert.'); }),
      knopf('Löschen', 'fl-loeschen', () => {
        if (!window.confirm(`${kurzname(s)} löschen?`)) return;
        L().spulen = L().spulen.filter(x => x !== s);
        dialog.close();
        sichern();
      }),
    );
    zeigeDialog(`${s.material} · ${s.farbname || 'ohne Farbname'}`,
      `${s.hersteller || 'Hersteller unbekannt'} · ${platzText(s.platz)}`,
      hinweis, stand, angaben.length ? liste : null, verbrauch, waage, umzug, unten);
  }

  /* ---------------------- Anlegen & Bearbeiten ---------------------- */

  function vorschlaege(id, werte) {
    const d = el('datalist', { id });
    for (const w of new Set(werte.filter(Boolean))) d.appendChild(el('option', { value: w }));
    return d;
  }

  function zeigeFormular(s, platz = null) {
    const v = s ?? saubereSpule({ platz, fuellgewicht_g: 1000, rest_g: 1000 });
    const material = feld('Material', { value: s ? v.material : '', required: true, list: 'fl-materialien', placeholder: 'z. B. PLA' });
    const hersteller = feld('Hersteller', { value: v.hersteller, list: 'fl-hersteller' });
    const farbname = feld('Farbname', { value: v.farbname });
    const farbe = feld('Farbe', { type: 'color', value: v.farbe_hex });
    const voll = grammFeld('Füllgewicht (g)', v.fuellgewicht_g);
    const rest = grammFeld('Rest (g)', v.rest_g);
    const leer = grammFeld('Leere Spule (g)', v.leergewicht_spule_g);
    const preis = grammFeld('Preis (€)', v.preis_eur);
    const auf = feld('Geöffnet am', { type: 'date', value: v.geoeffnet_am ?? '' });
    const trocken = feld('Getrocknet am', { type: 'date', value: v.getrocknet_am ?? '' });
    const notiz = feld('Notiz', { value: v.notiz });
    notiz.huelle.classList.add('fl-breit');
    const haken = (text, an) => {
      const h = el('label', { class: 'fl-haken fl-breit' });
      const input = el('input', { type: 'checkbox', checked: an });
      h.append(input, el('span', {}, text));
      return { huelle: h, input };
    };
    const geschaetzt = haken('Rest ist nur geschätzt', v.rest_geschaetzt);
    const neu = haken('Noch ungeöffnet', v.ungeoeffnet);

    // Bekanntes Leergewicht des Herstellers vorschlagen, nichts überschreiben.
    hersteller.input.addEventListener('change', () => {
      const g = L().leergewichte[hersteller.input.value.trim()];
      if (g !== undefined && leer.input.value === '') leer.input.value = g;
    });

    const f = abschnitt(null, () => {
      const fertig = saubereSpule({
        ...v,
        material: material.input.value, hersteller: hersteller.input.value, farbname: farbname.input.value,
        farbe_hex: farbe.input.value, fuellgewicht_g: voll.input.value, rest_g: rest.input.value,
        rest_geschaetzt: geschaetzt.input.checked, ungeoeffnet: neu.input.checked,
        leergewicht_spule_g: leer.input.value, preis_eur: preis.input.value,
        geoeffnet_am: auf.input.value, getrocknet_am: trocken.input.value, notiz: notiz.input.value,
      });
      if (s) Object.assign(s, fertig);
      else L().spulen.push(fertig);
      if (fertig.hersteller && fertig.leergewicht_spule_g !== null) {
        L().leergewichte[fertig.hersteller] = fertig.leergewicht_spule_g;
      }
      sichern();
      zeigeDetails(fertig.id, s ? 'Änderungen gespeichert.' : 'Spule angelegt.');
    },
    material.huelle, hersteller.huelle, farbname.huelle, farbe.huelle, voll.huelle, rest.huelle,
    geschaetzt.huelle, neu.huelle, leer.huelle, preis.huelle, auf.huelle, trocken.huelle, notiz.huelle,
    knopf('Speichern', 'btn-primary'),
    knopf('Abbrechen', '', () => (s ? zeigeDetails(s.id) : dialog.close())),
    vorschlaege('fl-materialien', ['PLA', 'PETG', 'ABS', 'ASA', 'TPU', ...L().spulen.map(x => x.material)]),
    vorschlaege('fl-hersteller', L().spulen.filter(x => !istBeispiel(x)).map(x => x.hersteller)));
    zeigeDialog(s ? 'Spule bearbeiten' : 'Spule hinzufügen', platzText(v.platz), f);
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
    zug.geist.append(spulenBild(s, 'fl-geist-spule'), zug.wohin);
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
    const da = ziel && !hier && platz && platz !== DRUCKER ? spuleAuf(L(), platz) : null;
    zug.wohin.textContent = !ziel || hier ? '' : da ? `Tauschen mit ${platz}` : platzText(platz);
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
    const vorher = L().spulen.map(x => [x.id, x.platz, x.letzter_platz]);
    const andere = verschieben(L(), s, platz);
    sichern();
    inhalt.querySelector(`[data-spule="${CSS.escape(id)}"]`)?.classList.add('ist-gelandet');
    zeigeToast(
      andere ? `${rufname(s)} und ${rufname(andere)} getauscht.` : `${rufname(s)}: jetzt ${platz === DRUCKER ? 'im Drucker' : platz ? `auf ${platz}` : 'ohne Platz'}.`,
      {
        text: 'Rückgängig',
        tun: () => {
          for (const [spule, p, letzter] of vorher) {
            const x = L().spulen.find(y => y.id === spule);
            if (x) Object.assign(x, { platz: p, letzter_platz: letzter });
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
    const karte = el('section', { class: 'fl-gel-liste', 'aria-label': 'Nachkaufen' });
    karte.appendChild(el('strong', {}, 'Nachkaufen'));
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
    const prozent = (text, wert) => feld(text, {
      type: 'number', inputmode: 'decimal', min: 0, max: 100, step: 'any', value: wert ?? '',
    });
    const feuchte = prozent('Luftfeuchte (%)', schrank.feuchte_prozent);
    const ziel = prozent('Höchstens (%)', L().einstellungen.feuchte_ziel_prozent);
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
    const karte = el('section', { class: 'fl-drucker', 'aria-label': titel, 'data-ziel': ziel });
    const kopf = el('div', { class: 'fl-drucker-text' });
    kopf.append(el('h3', {}, titel), el('span', { class: 'fl-leise' }, unterzeile));
    karte.appendChild(kopf);
    if (!spulen.length) karte.appendChild(el('span', {}, leerText));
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

  function renderAll() {
    if (!store.data) return;
    const l = L();
    const { belegt, gesamt } = belegung(l);
    const g = gesamtgewicht(l);
    clear(inhalt);

    const kopf = el('div', { class: 'fl-kopf' });
    const titel = el('div');
    const kg = (g.gramm / 1000).toLocaleString('de-DE', { maximumFractionDigits: 2 });
    titel.append(
      el('h2', {}, 'Filamentlager'),
      el('span', { class: 'fl-leise' }, `${belegt} belegt, ${gesamt - belegt} frei · ${g.geschaetzt ? 'ca. ' : ''}${kg} kg`
        + (g.unbekannt ? ` (${g.unbekannt} ohne Gewicht)` : '')),
    );
    const tueren = el('button', { type: 'button', class: 'btn' });
    kopf.append(titel, tueren);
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
    seite.appendChild(spulenKarte('Im Drucker', 'Bambu Lab P2S', l.spulen.filter(s => s.platz === DRUCKER), 'Keine Spule eingelegt', DRUCKER));
    const lose = l.spulen.filter(s => s.platz === null);
    if (lose.length) seite.appendChild(spulenKarte('Ohne Platz', 'Nicht im Schrank', lose, '', OHNE_PLATZ));
    if (l.spulen.length) seite.appendChild(nachkaufKarte());
    const gel = el('section', { class: 'fl-gel-liste', 'aria-label': 'Feuchte und Silicagel' });
    gel.appendChild(el('strong', {}, 'Feuchte und Silicagel'));
    for (const s of l.schraenke) gel.appendChild(klimaZeile(s));
    const daten = el('section', { class: 'fl-gel-liste', 'aria-label': 'Daten' });
    const datenKnoepfe = el('div', { class: 'fl-knoepfe' });
    datenKnoepfe.append(knopf('Als Datei sichern', '', exportieren), knopf('Datei einspielen', '', () => dateiFeld.click()));
    daten.append(el('strong', {}, 'Daten'), datenKnoepfe);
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
      if (!tuerenOffen) { tuerenWechseln(); return; }
      const name = ziel.closest?.('[data-platz]')?.dataset.platz;
      if (!name) return;
      const spule = spuleAuf(L(), name);
      if (spule) zeigeDetails(spule.id);
      else zeigeFormular(null, name);
    };
    bild.addEventListener('click', ev => oeffne(ev.target));
    bild.addEventListener('keydown', ev => {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      ev.preventDefault();
      oeffne(ev.target);
    });

    const rahmen = el('div', { class: 'fl-rahmen' });
    rahmen.appendChild(bild);
    if (l.spulen.length) {
      rahmen.appendChild(el('p', { class: 'fl-leise fl-ziehhinweis' },
        'Zum Umräumen eine Spule auf einen anderen Platz ziehen. Am Handy erst kurz gedrückt halten.'));
    }
    const flaeche = el('div', { class: 'fl-flaeche' });
    flaeche.append(seite, rahmen);
    inhalt.appendChild(flaeche);
    filtern();
  }

  return { renderAll };
}
