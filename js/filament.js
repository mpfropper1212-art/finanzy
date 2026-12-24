// Filamentlager: der echte Filamentschrank von vorn, maßstäblich als SVG.
// Eine Einheit im SVG ist ein Millimeter.

import { el, svg, clear, money } from './util.js';
import { symbolSvg } from './logo.js';
import { downloadJson, readJsonFile, slugFilename } from './export.js';
import {
  SCHRANK as M, GRIFF_Y, DRUCKER, platzName, allePlaetze, spuleAuf, fuellstand, wickelHoehe,
  belegung, gesamtgewicht, zahlOderNull, saubereSpule, migrateFilament, istBeispiel,
  verschieben, abziehen, wiegen, ergaenzen,
} from './filament-logik.js';

const gramm = g => (g === null ? 'unbekannt' : `${Math.round(g)} g`);
// Geschätzte Reste immer mit "ca." - auch in Vorlesetexten.
const restText = s => (s.rest_g !== null && s.rest_geschaetzt ? 'ca. ' : '') + gramm(s.rest_g);
const restVonVoll = s => restText(s) + (s.fuellgewicht_g === null ? '' : ` von ${gramm(s.fuellgewicht_g)}`);
const kurzname = s => [s.hersteller, s.material, s.farbname].filter(Boolean).join(' ');
const platzText = p => (p === DRUCKER ? 'Im Drucker' : p ?? 'Ohne Platz');
const datumText = iso => (iso ? iso.split('-').reverse().join('.') : null);

// Lange Namen wie PETG-CF kleiner setzen, statt sie abzuschneiden.
const passend = (text, breite, gross) => Math.min(gross, breite / (text.length * 0.64));

const beschreibung = s => `${kurzname(s)}, Rest ${restVonVoll(s)}${s.ungeoeffnet ? ', ungeöffnet' : ''}`;

/** Eine Spule von vorn, um die Mitte (x, y) herum gezeichnet. */
function zeichneSpule(spule, x, y) {
  const g = svg('g', { class: 'fl-spule', transform: `translate(${x} ${y})` });
  const b = M.spuleBreite;
  const h = M.spuleHoehe;
  const rand = 5;
  const anteil = fuellstand(spule);
  const wickel = wickelHoehe(anteil);

  // Kern, Wickel, dann die beiden Spulenränder davor.
  g.appendChild(svg('rect', { x: -b / 2 + rand, y: -40, width: b - 2 * rand, height: 80, class: 'fl-kern' }));
  g.appendChild(svg('rect', {
    x: -b / 2 + rand, y: -wickel / 2, width: b - 2 * rand, height: wickel, rx: 3,
    fill: spule.farbe_hex, class: 'fl-wickel',
  }));
  for (let i = -wickel / 2 + 7; i < wickel / 2 - 3; i += 7) {
    g.appendChild(svg('line', { x1: -b / 2 + rand, x2: b / 2 - rand, y1: i, y2: i, class: 'fl-lage' }));
  }
  for (const rx of [-b / 2, b / 2 - rand]) {
    g.appendChild(svg('rect', { x: rx, y: -h / 2, width: rand, height: h, rx: 2, class: 'fl-rand' }));
  }

  // Schild: Material und Rest immer als Text, dazu der Füllstand als Balken.
  // "PLA Matte" steht auf zwei Zeilen, sonst würde die Schrift winzig.
  const sb = b - 2 * rand - 1;
  const [, sorte, zusatz] = spule.material.match(/^(\S+?)[\s-]+(.+)$/) ?? [null, spule.material, ''];
  g.appendChild(svg('rect', { x: -sb / 2, y: -36, width: sb, height: 72, rx: 6, class: 'fl-schild' }));
  g.appendChild(svg('text', { y: zusatz ? -23 : -16, 'font-size': passend(sorte, sb - 5, 16), class: 'fl-material' }, sorte));
  if (zusatz) g.appendChild(svg('text', { y: -7, 'font-size': passend(zusatz, sb - 5, 13.5), class: 'fl-material' }, zusatz));

  const ca = spule.rest_g !== null && spule.rest_geschaetzt;
  const zahl = spule.rest_g === null ? '? g' : gramm(spule.rest_g);
  const platz = sb - 5 - (ca ? 17 : 0);
  const rest = svg('text', { y: 12, 'font-size': Math.min(14.5, platz / (zahl.length * 0.58)), class: 'fl-rest' });
  if (ca) rest.appendChild(svg('tspan', { 'font-size': 10 }, 'ca. '));
  rest.appendChild(svg('tspan', {}, zahl));
  g.appendChild(rest);
  if (anteil !== null) {
    const bb = sb - 12;
    g.appendChild(svg('rect', { x: -bb / 2, y: 24, width: bb, height: 6, rx: 3, class: 'fl-balken' }));
    if (anteil > 0) {
      g.appendChild(svg('rect', { x: -bb / 2, y: 24, width: Math.max(4, bb * anteil), height: 6, rx: 3, class: 'fl-balken-voll' }));
    }
  }
  if (spule.ungeoeffnet) {
    g.appendChild(svg('rect', { x: -17, y: -66, width: 34, height: 18, rx: 9, class: 'fl-schild' }));
    g.appendChild(svg('text', { y: -57, 'font-size': 12.5, class: 'fl-material' }, 'neu'));
  }
  return g;
}

function zeichneSchrank(lager, schrank, oben) {
  const g = svg('g', { transform: `translate(0 ${oben})` });
  // Gemessen wurde von unten, im SVG zeigt y nach unten.
  const vonUnten = mm => M.hoehe - mm;
  const innenB = M.breite - 2 * M.wand;

  g.appendChild(svg('rect', { x: 0.5, y: 0.5, width: M.breite - 1, height: M.hoehe - 1, rx: 3, class: 'fl-korpus' }));
  g.appendChild(svg('rect', { x: M.wand, y: M.boden, width: innenB, height: M.hoehe - 2 * M.boden, class: 'fl-innen' }));
  g.appendChild(svg('rect', { x: M.wand, y: M.boden, width: innenB, height: 9, class: 'fl-schatten' }));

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
      });
      // Die ganze Fläche des Platzes reagiert, nicht nur das Gezeichnete.
      platz.appendChild(svg('rect', { x: x - 33.75, y: y - 104, width: 67.5, height: 208, rx: 8, class: 'fl-flaeche-tipp' }));
      platz.appendChild(svg('title', {}, `${name} · ${text}`));
      if (spule) {
        platz.appendChild(zeichneSpule(spule, x, y));
      } else {
        platz.appendChild(svg('rect', {
          x: x - M.spuleBreite / 2 + 4, y: y - M.spuleHoehe / 2 + 4,
          width: M.spuleBreite - 8, height: M.spuleHoehe - 8, rx: 8, class: 'fl-leer',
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
    g.appendChild(svg('rect', { x: M.wand, y: y - M.stangeDicke / 2 + 3, width: innenB, height: 3, class: 'fl-glanz' }));
    for (const x of [M.wand, M.breite - M.wand - 13]) {
      g.appendChild(svg('rect', { x, y: y - 13, width: 13, height: 26, rx: 4, class: 'fl-halter' }));
    }
  }
  g.appendChild(svg('rect', {
    x: M.wand, y: vonUnten(M.boden + M.leisteHoehe), width: innenB, height: M.leisteHoehe, rx: 2, class: 'fl-druckteil',
  }));

  // Tür, links angeschlagen. Offen sieht man von vorn nur ihre Kante.
  const griffY = vonUnten(GRIFF_Y[schrank.id] ?? M.hoehe / 2);
  const kante = svg('g', { class: 'fl-tuer-offen' });
  kante.appendChild(svg('rect', { x: -M.tuerDicke - 10, y: griffY - 14, width: 12, height: 28, rx: 5, class: 'fl-griff' }));
  kante.appendChild(svg('rect', { x: -M.tuerDicke, y: 2, width: M.tuerDicke, height: M.hoehe - 4, rx: 2, class: 'fl-tuer' }));
  g.appendChild(kante);

  const tuer = svg('g', { class: 'fl-tuer-zu' });
  tuer.appendChild(svg('rect', { x: 1, y: 2, width: M.breite - 2, height: M.hoehe - 4, rx: 3, class: 'fl-tuer' }));
  tuer.appendChild(svg('circle', { cx: 365, cy: griffY, r: 17, class: 'fl-griff' }));
  g.appendChild(tuer);
  return g;
}

export function createFilamentView({ host, store }) {
  let tuerenOffen = true;
  const L = () => store.data.filament;

  // Das Fenster liegt neben dem Inhalt, damit Neuzeichnen es nicht wegreißt.
  const inhalt = el('div', { class: 'fl-inhalt' });
  const dialog = el('dialog', { class: 'fl-dialog' });
  const dateiFeld = el('input', { type: 'file', accept: 'application/json,.json', hidden: true });
  host.replaceChildren(inhalt, dialog, dateiFeld);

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

  /* ----------------------------- Seite ----------------------------- */

  function silicagelZeile(schrank) {
    const datum = datumText(schrank.silicagel_getrocknet_am);
    const zeile = el('div', { class: 'fl-gel' });
    zeile.append(
      symbolSvg('silicagel', { size: 20 }),
      el('strong', {}, schrank.name),
      el('span', {}, datum ? `Silicagel getrocknet am ${datum}` : 'Silicagel: noch kein Datum'),
    );
    return zeile;
  }

  // Spulen außerhalb des Schranks: im Drucker oder gerade ohne Platz.
  function spulenKarte(titel, unterzeile, spulen, leerText) {
    const karte = el('section', { class: 'fl-drucker', 'aria-label': titel });
    const kopf = el('div', { class: 'fl-drucker-text' });
    kopf.append(el('h3', {}, titel), el('span', { class: 'fl-leise' }, unterzeile));
    karte.appendChild(kopf);
    if (!spulen.length) karte.appendChild(el('span', {}, leerText));
    for (const s of spulen) {
      const zeile = el('button', { type: 'button', class: 'fl-zeile' });
      const bild = svg('svg', { viewBox: '-36 -102 72 204', class: 'fl-drucker-spule', 'aria-hidden': 'true' });
      bild.appendChild(zeichneSpule(s, 0, 0));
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

    const seite = el('div', { class: 'fl-seite' });
    seite.appendChild(spulenKarte('Im Drucker', 'Bambu Lab P2S', l.spulen.filter(s => s.platz === DRUCKER), 'Keine Spule eingelegt'));
    const lose = l.spulen.filter(s => s.platz === null);
    if (lose.length) seite.appendChild(spulenKarte('Ohne Platz', 'Nicht im Schrank', lose, ''));
    const gel = el('section', { class: 'fl-gel-liste', 'aria-label': 'Silicagel' });
    for (const s of l.schraenke) gel.appendChild(silicagelZeile(s));
    const daten = el('section', { class: 'fl-gel-liste', 'aria-label': 'Daten' });
    const datenKnoepfe = el('div', { class: 'fl-knoepfe' });
    datenKnoepfe.append(knopf('Als Datei sichern', '', exportieren), knopf('Datei einspielen', '', () => dateiFeld.click()));
    daten.append(el('strong', {}, 'Daten'), datenKnoepfe);
    seite.append(gel, daten);

    const bild = svg('svg', {
      viewBox: `0 0 ${M.breite} ${M.hoehe * l.schraenke.length}`, class: 'fl-schrank',
      role: 'group', 'aria-label': 'Filamentschrank von vorn',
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
    const flaeche = el('div', { class: 'fl-flaeche' });
    flaeche.append(seite, rahmen);
    inhalt.appendChild(flaeche);
  }

  return { renderAll };
}
