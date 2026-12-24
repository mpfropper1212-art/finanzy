// Filamentlager ohne DOM: Schrankmaße, Platznamen, Füllstand und die
// Beispielspulen. Alle Maße in Millimetern, wie am echten Schrank gemessen.

import { uid } from './util.js';

export const SCHRANK = {
  breite: 400,
  hoehe: 750,
  wand: 16.5,
  boden: 17,
  spuleBreite: 67,
  spuleHoehe: 200,
  // Mitte der Plätze von links, Platz 1 bis 5.
  plaetzeX: [65, 132.5, 200, 267.5, 335],
  // Mitte der Reihen von unten gemessen, Reihe 1 (oben) bis 3 (unten).
  reihenY: [599, 327, 119],
  // Stangen von unten, für Reihe 1 und 2. Reihe 3 steht auf der Leiste.
  stangenY: [513, 241],
  stangeDicke: 16,
  leisteHoehe: 8,
  tuerDicke: 18,
};

// Der Türgriff sitzt jeweils dort, wo sich die beiden Schränke treffen.
export const GRIFF_Y = { O: 97, U: 650 };

export const DRUCKER = 'drucker';

export const platzName = (schrank, reihe, platz) => `${schrank}-${reihe}-${platz}`;

/** Alle Plätze eines Lagers von oben links nach unten rechts. */
export function allePlaetze(lager) {
  const liste = [];
  for (const s of lager.schraenke) {
    for (let r = 1; r <= s.reihen; r += 1) {
      for (let p = 1; p <= s.plaetze; p += 1) {
        liste.push({ name: platzName(s.id, r, p), schrank: s.id, reihe: r, platz: p });
      }
    }
  }
  return liste;
}

export const spuleAuf = (lager, platz) => lager.spulen.find(s => s.platz === platz) ?? null;

/** Anteil von 0 bis 1. Ohne Füll- oder Restgewicht lässt sich nichts sagen: null. */
export function fuellstand(spule) {
  if (!(spule.fuellgewicht_g > 0) || spule.rest_g === null) return null;
  return Math.min(1, Math.max(0, spule.rest_g / spule.fuellgewicht_g));
}

/** Summe aller Reste. Ein geschätzter Rest macht auch die Summe geschätzt. */
export function gesamtgewicht(lager) {
  const bekannt = lager.spulen.filter(s => s.rest_g !== null);
  return {
    gramm: bekannt.reduce((summe, s) => summe + s.rest_g, 0),
    geschaetzt: bekannt.some(s => s.rest_geschaetzt),
    unbekannt: lager.spulen.length - bekannt.length,
  };
}

/** „PLA Matte“ und „PLA Basic“ sind beide PLA. */
export const sorte = s => s.material.split(/[\s-]/)[0].toUpperCase();

/** Wie viele Spulen es je Sorte gibt, die häufigste zuerst. */
export function jeSorte(lager) {
  const zahl = new Map();
  for (const s of lager.spulen) zahl.set(sorte(s), (zahl.get(sorte(s)) ?? 0) + 1);
  return [...zahl].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** Jedes Wort der Suche muss irgendwo vorkommen: „matte blau“ findet beides. */
export function passtZurSuche(s, suche, nurSorte = null) {
  if (nurSorte && sorte(s) !== nurSorte) return false;
  const text = [s.material, s.hersteller, s.farbname, s.notiz, s.platz].join(' ').toLowerCase();
  return suche.toLowerCase().split(/\s+/).every(wort => text.includes(wort));
}

/**
 * Was knapp wird. Gleiche Spulen zählen zusammen: eine fast leere ist egal,
 * wenn daneben noch eine volle steht. Unbekannte Reste werden nicht geraten.
 */
export function nachkaufliste(lager) {
  const gruppen = new Map();
  for (const s of lager.spulen) {
    const schluessel = [s.material, s.hersteller, s.farbname].join('|').toLowerCase();
    if (!gruppen.has(schluessel)) gruppen.set(schluessel, []);
    gruppen.get(schluessel).push(s);
  }
  return [...gruppen.values()]
    .filter(g => g.every(s => s.rest_g !== null))
    .map(g => ({
      spule: g[0], anzahl: g.length,
      rest_g: g.reduce((summe, s) => summe + s.rest_g, 0),
      geschaetzt: g.some(s => s.rest_geschaetzt),
    }))
    .filter(g => g.rest_g < lager.einstellungen.nachkaufen_unter_g)
    .sort((a, b) => a.rest_g - b.rest_g);
}

/* --------------------------- Aufräumen --------------------------- */

// Number(null) wäre 0 - unbekannt muss aber unbekannt bleiben.
export function zahlOderNull(v) {
  if (v === null || v === undefined || String(v).trim() === '') return null;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

const text = v => String(v ?? '').trim();
const datum = v => (/^\d{4}-\d{2}-\d{2}$/.test(v ?? '') ? v : null);

export function saubereSpule(roh = {}) {
  return {
    id: text(roh.id) || uid('spule-'),
    platz: text(roh.platz) || null,
    material: text(roh.material) || 'Unbekannt',
    hersteller: text(roh.hersteller),
    farbname: text(roh.farbname),
    farbe_hex: /^#[0-9a-f]{6}$/i.test(roh.farbe_hex ?? '') ? roh.farbe_hex : '#9a9a9a',
    ungeoeffnet: roh.ungeoeffnet === true,
    fuellgewicht_g: zahlOderNull(roh.fuellgewicht_g),
    rest_g: zahlOderNull(roh.rest_g),
    rest_geschaetzt: roh.rest_geschaetzt === true,
    leergewicht_spule_g: zahlOderNull(roh.leergewicht_spule_g),
    geoeffnet_am: datum(roh.geoeffnet_am),
    getrocknet_am: datum(roh.getrocknet_am),
    preis_eur: zahlOderNull(roh.preis_eur),
    notiz: text(roh.notiz),
    // Wohin die Spule gehört, solange sie im Drucker steckt.
    letzter_platz: text(roh.letzter_platz) || null,
  };
}

/** Fehlt das Lager ganz, gibt es Beispiele. Ein leeres Lager bleibt leer. */
export function migrateFilament(roh) {
  if (!roh || typeof roh !== 'object') return beispielLager();
  const vorlage = beispielLager();
  const lager = {
    version: 1,
    einstellungen: {
      nachkaufen_unter_g: zahlOderNull(roh.einstellungen?.nachkaufen_unter_g) ?? 150,
      feuchte_ziel_prozent: zahlOderNull(roh.einstellungen?.feuchte_ziel_prozent) ?? 20,
    },
    schraenke: vorlage.schraenke.map(v => {
      const s = Array.isArray(roh.schraenke) ? roh.schraenke.find(x => x?.id === v.id) : null;
      return {
        ...v,
        name: text(s?.name) || v.name,
        feuchte_prozent: zahlOderNull(s?.feuchte_prozent),
        silicagel_getrocknet_am: datum(s?.silicagel_getrocknet_am),
      };
    }),
    leergewichte: {},
    spulen: [],
  };
  for (const [hersteller, g] of Object.entries(roh.leergewichte ?? {})) {
    if (zahlOderNull(g) !== null) lager.leergewichte[hersteller] = zahlOderNull(g);
  }
  const erlaubt = new Set(allePlaetze(lager).map(p => p.name));
  const belegtePlaetze = new Set();
  const ids = new Set();
  for (const x of Array.isArray(roh.spulen) ? roh.spulen : []) {
    if (!x || typeof x !== 'object') continue;
    const s = saubereSpule(x);
    if (ids.has(s.id)) s.id = uid('spule-');
    ids.add(s.id);
    // Auf jedem Schrankplatz höchstens eine Spule - eine zweite verschwindet
    // nicht, sondern steht dann ohne Platz da.
    if (s.platz !== DRUCKER && (!erlaubt.has(s.platz) || belegtePlaetze.has(s.platz))) s.platz = null;
    if (s.platz && s.platz !== DRUCKER) belegtePlaetze.add(s.platz);
    lager.spulen.push(s);
  }
  return lager;
}

/* --------------------------- Änderungen --------------------------- */

export const istBeispiel = s => s.id.startsWith('beispiel-') && s.hersteller === 'Beispiel';

/** Verschieben. Liegt am Ziel schon eine Spule, tauschen die beiden. */
export function verschieben(lager, spule, ziel) {
  const vorher = spule.platz;
  if (vorher === ziel) return null;
  const andere = ziel && ziel !== DRUCKER ? spuleAuf(lager, ziel) : null;
  if (ziel === DRUCKER) spule.letzter_platz = vorher;
  spule.platz = ziel;
  if (andere) {
    andere.platz = vorher;
    if (vorher === DRUCKER) andere.letzter_platz = ziel;
  }
  return andere;
}

/** Ein Druck: nur abziehen. Eine Schätzung bleibt dabei eine Schätzung. */
export function abziehen(spule, gramm) {
  spule.rest_g = Math.max(0, spule.rest_g - gramm);
  spule.ungeoeffnet = false;
}

/** Gewogen: danach ist der Rest echt. Das Leergewicht gilt je Hersteller. */
export function wiegen(lager, spule, gewogen, leer) {
  if (gewogen < leer) return false;
  spule.rest_g = Math.round(gewogen - leer);
  spule.rest_geschaetzt = false;
  spule.leergewicht_spule_g = leer;
  if (spule.hersteller) lager.leergewichte[spule.hersteller] = leer;
  return true;
}

/**
 * Spulen aus einer Datei ergänzen. Beispiele fliegen raus, schon vorhandene
 * Spulen bekommen nur den neuen Rest. Wo eine andere echte Spule liegt, wird
 * nichts entschieden: das steht dann in `konflikte`.
 */
export function ergaenzen(lager, rohSpulen) {
  const beispiele = lager.spulen.filter(istBeispiel).length;
  lager.spulen = lager.spulen.filter(s => !istBeispiel(s));
  const erlaubt = new Set([DRUCKER, ...allePlaetze(lager).map(p => p.name)]);
  const ergebnis = { beispiele, neu: 0, aktualisiert: 0, konflikte: [] };
  for (const roh of rohSpulen) {
    if (!roh || typeof roh !== 'object') continue;
    const s = saubereSpule(roh);
    if (istBeispiel(s)) continue;
    if (!erlaubt.has(s.platz)) s.platz = null;
    const da = lager.spulen.find(x => x.id === s.id)
      ?? lager.spulen.find(x => x.platz && x.platz === s.platz && x.material === s.material
        && x.hersteller === s.hersteller && x.farbname === s.farbname);
    if (da) {
      da.rest_g = s.rest_g;
      da.rest_geschaetzt = s.rest_geschaetzt;
      ergebnis.aktualisiert += 1;
      continue;
    }
    const belegt = s.platz && s.platz !== DRUCKER ? spuleAuf(lager, s.platz) : null;
    if (belegt) {
      ergebnis.konflikte.push({ neu: s, vorhanden: belegt });
      continue;
    }
    lager.spulen.push(s);
    ergebnis.neu += 1;
  }
  return ergebnis;
}

// Wie hoch der Wickel von vorn aussieht. Die Menge wächst mit der
// Kreisfläche, nicht mit dem Durchmesser - deshalb die Wurzel.
const KERN = 80;
const WICKEL_VOLL = 188;
export function wickelHoehe(anteil) {
  const a = anteil ?? 1;
  return Math.sqrt(KERN ** 2 + a * (WICKEL_VOLL ** 2 - KERN ** 2));
}

export function belegung(lager) {
  const plaetze = allePlaetze(lager);
  return { belegt: plaetze.filter(p => spuleAuf(lager, p.name)).length, gesamt: plaetze.length };
}

/* ---------------------------- Beispiele ---------------------------- */

// Ausgedachte Spulen zum Anschauen, kein echter Bestand.
const BEISPIELE = [
  ['O-1-2', 'PLA', 'Weiß', '#f7f7f4', 920],
  ['O-2-4', 'PLA', 'Schwarz', '#1d1f22', 120],
  ['U-2-4', 'PETG', 'Orange', '#e8762c', 640],
  ['U-3-1', 'ASA', 'Blau', '#2b6cb8', 1000],
  [DRUCKER, 'TPU', 'Grün', '#3f9a54', 410],
];

export function beispielLager() {
  const schrank = (id, name) => ({
    id, name, reihen: 3, plaetze: 5, feuchte_prozent: null, silicagel_getrocknet_am: null,
  });
  return {
    version: 1,
    einstellungen: { nachkaufen_unter_g: 150, feuchte_ziel_prozent: 20 },
    schraenke: [schrank('O', 'Oben'), schrank('U', 'Unten')],
    leergewichte: {},
    spulen: BEISPIELE.map(([platz, material, farbname, farbe_hex, rest_g], i) => saubereSpule({
      id: `beispiel-${i + 1}`,
      platz, material, hersteller: 'Beispiel', farbname, farbe_hex,
      fuellgewicht_g: 1000, rest_g, leergewicht_spule_g: 250,
      geoeffnet_am: null, getrocknet_am: null, preis_eur: null, notiz: '',
    })),
  };
}
