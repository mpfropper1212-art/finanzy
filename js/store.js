// Zustand der App: halten, verteilen, in die Cloud zurückschreiben und mit
// Änderungen anderer Geräte abgleichen.

import * as cloud from './cloud.js';
import { schlicht, gleich, dreiWege, einspielen } from './abgleich.js';
import { uid, isoDatum } from './util.js';
import { SEED_AUTO, SEED_KOSTEN, SEED_WARTUNG, SEED_LAUFEND,
  KATEGORIE_IDS, RHYTHMUS_IDS, VOLLKOSTEN_VORGABE } from './auto-daten.js';
import { BEREICH_IDS, WIDGET_IDS, START_VORGABE } from './bereiche.js';
import { istLokalZeit } from './frei-logik.js';
import { migrateReise } from './reise-logik.js';
import { beispielLager, migrateFilament } from './filament-logik.js';

export const DATA_VERSION = 2;
const SAVE_DEBOUNCE_MS = 400;

// Der Knoten, in den alle Einnahmen laufen und aus dem alle Ausgaben kommen.
// Der Editor ist um ihn herum gebaut, deshalb hat er eine feste id.
export const HUB_ID = 'einnahmen';

export function createDefaultData() {
  const n = (id, name) => ({ id, name, color: null });
  const f = (from, to, amount) => ({ id: uid('f'), from, to, amount, note: '' });

  const sankey = {
    title: 'Monatsübersicht',
    currency: 'EUR',
    height: 620,
    anzeige: 'euro',
    nodes: [
      n('gehalt', 'Gehalt'), n('nebenjob', 'Nebeneinkünfte'), n(HUB_ID, 'Einnahmen'),
      n('wohnen', 'Wohnen'), n('miete', 'Miete'), n('strom', 'Strom'),
      n('internet', 'Internet'), n('nebenkosten', 'Nebenkosten'),
      n('lebensmittel', 'Lebensmittel'), n('mobilitaet', 'Mobilität'),
      n('oepnv', 'ÖPNV'), n('auto', 'Auto'),
      n('freizeit', 'Freizeit'), n('versicherung', 'Versicherungen'),
      n('sparen', 'Sparen'), n('notgroschen', 'Notgroschen'), n('etf', 'ETF-Depot'),
    ],
    flows: [
      f('gehalt', HUB_ID, 2300), f('nebenjob', HUB_ID, 300),
      f(HUB_ID, 'wohnen', 950), f(HUB_ID, 'lebensmittel', 420), f(HUB_ID, 'mobilitaet', 220),
      f(HUB_ID, 'freizeit', 260), f(HUB_ID, 'versicherung', 110), f(HUB_ID, 'sparen', 640),
      f('wohnen', 'miete', 780), f('wohnen', 'strom', 70),
      f('wohnen', 'internet', 40), f('wohnen', 'nebenkosten', 60),
      f('mobilitaet', 'oepnv', 60), f('mobilitaet', 'auto', 160),
      f('sparen', 'notgroschen', 150), f('sparen', 'etf', 490),
    ],
  };

  return mitSzenarien({
    version: DATA_VERSION,
    szenarien: [{ id: 'sz-aktuell', sankey }],
    szenarioId: 'sz-aktuell',
    accounts: {
      edgeStyle: 'kurve',
      nodes: [
        { id: 'giro', name: 'Girokonto', type: 'giro', bank: 'DKB', info: 'Gehalt & Lastschriften', color: null, balance: 2400, x: 60, y: 60 },
        { id: 'tagesgeld', name: 'Tagesgeld', type: 'tagesgeld', bank: 'ING', info: 'Notgroschen, 3 Monatsausgaben', color: null, balance: 8500, x: 470, y: 30 },
        { id: 'depot', name: 'ETF-Depot', type: 'depot', bank: 'Trade Republic', info: 'MSCI World, Sparplan am 1.', color: null, balance: 12400, x: 470, y: 170 },
        { id: 'kreditkarte', name: 'Kreditkarte', type: 'kredit', bank: 'DKB', info: '', color: null, balance: -320, x: 470, y: 310 },
        { id: 'bargeld', name: 'Bargeld', type: 'bar', bank: '', info: '', color: null, balance: 150, x: 60, y: 310 },
      ],
      transfers: [
        { id: uid('t'), from: 'giro', to: 'tagesgeld', amount: 100, label: 'Notgroschen', interval: 'monatlich' },
        { id: uid('t'), from: 'giro', to: 'depot', amount: 240, label: 'ETF-Sparplan', interval: 'monatlich' },
        { id: uid('t'), from: 'giro', to: 'kreditkarte', amount: 320, label: 'Ausgleich', interval: 'monatlich' },
      ],
    },
    schulden: { eintraege: [] },
    gruppen: { items: [], activeId: null },
    start: { ...START_VORGABE, widgets: [...START_VORGABE.widgets], karten: [...START_VORGABE.karten], favoriten: [...START_VORGABE.favoriten] },
    frei: { nikotin: { seit: null }, alkohol: { seit: null } },
    reise: { marken: [] },
    auto: autoVorlage(),
    filament: beispielLager(),
    strom: { staende: [], tarif: { arbeitspreis: 0.35, grundpreis: 12, abschlag: 0 } },
    tanken: { eintraege: [], zeitraum: 'alle', eigen: { monate: 1, von: '', bis: '' }, ausgeschlosseneTags: [], fixkosten: { versicherung: 0, steuer: 0, wartung: 0, sonstiges: 0 } },
  });
}


// Ein einzelnes Geldfluss-Diagramm aufräumen.
function migrateSankey(s, baseSankey) {
  const nodes = Array.isArray(s.nodes) ? s.nodes.filter(x => x && x.id).map(x => ({
    id: String(x.id),
    name: String(x.name ?? x.id),
    color: typeof x.color === 'string' ? x.color : null,
  })) : [];
  if (!nodes.some(x => x.id === HUB_ID)) nodes.push({ id: HUB_ID, name: 'Einnahmen', color: null });

  const known = new Set(nodes.map(x => x.id));
  const flows = Array.isArray(s.flows) ? s.flows.filter(x => x && known.has(x.from) && known.has(x.to)).map(x => ({
    id: x.id || uid('f'),
    from: x.from,
    to: x.to,
    amount: Number(x.amount) || 0,
    note: String(x.note ?? ''),
    // Probeweise ausgeblendet - nur setzen, wenn es wirklich so ist, damit
    // die gespeicherten Daten sonst schlank bleiben.
    ...(x.ausgeblendet === true ? { ausgeblendet: true } : {}),
  })) : [];


  return {
    title: String(s.title ?? baseSankey.title),
    currency: String(s.currency ?? 'EUR'),
    height: Math.min(1400, Math.max(420, Number(s.height) || baseSankey.height)),
    anzeige: ['euro', 'prozent', 'beide'].includes(s.anzeige) ? s.anzeige : 'euro',
    nodes,
    flows,
  };
}

/**
 * `data.sankey` zeigt immer auf das gerade gewählte Szenario.
 *
 * So bleibt jede Stelle, die "den" Geldfluss liest oder ändert, unverändert
 * richtig. Der Zugriff ist absichtlich aufzählbar: Er landet damit beim
 * Speichern als Kopie des aktiven Szenarios mit in den Daten, und eine noch
 * offene ältere Fassung der App, die Szenarien nicht kennt, findet dort
 * wenigstens den Geldfluss, mit dem gerade gearbeitet wird.
 */
export function mitSzenarien(data) {
  const aktiv = () => data.szenarien.find(x => x.id === data.szenarioId) ?? data.szenarien[0];
  Object.defineProperty(data, 'sankey', {
    get: () => aktiv().sankey,
    set: wert => { aktiv().sankey = wert; },
    enumerable: true,
    configurable: true,
  });
  return data;
}

// Fehlende Felder auffüllen, damit eine ältere oder handgeschriebene Datei nicht
// irgendwo tief im Rendering auf undefined läuft.
export function migrate(raw) {
  const base = createDefaultData();
  if (!raw || typeof raw !== 'object') return base;

  const a = raw.accounts && typeof raw.accounts === 'object' ? raw.accounts : {};

  // Vor Version 2 lief der Geldfluss über Brutto/Netto statt über einen
  // Einnahmen-Knoten. Der Editor setzt diese Form voraus, also wird der
  // Geldfluss-Teil auf die Startvorlage gesetzt; die Konten bleiben erhalten.
  const passendeVersion = Number(raw.version) === DATA_VERSION;

  // Mehrere Geldfluss-Szenarien. Wer noch keine hat, bekommt seinen bisherigen
  // Geldfluss als erstes Szenario - der darf hier auf keinen Fall verloren gehen.
  let szenarien = passendeVersion && Array.isArray(raw.szenarien)
    ? raw.szenarien
      .filter(x => x && x.sankey && typeof x.sankey === 'object')
      .map(x => ({ id: String(x.id || uid('sz')), sankey: migrateSankey(x.sankey, base.sankey) }))
    : [];
  if (!szenarien.length) {
    const alt = passendeVersion && raw.sankey && typeof raw.sankey === 'object' ? raw.sankey : base.sankey;
    szenarien = [{ id: 'sz-aktuell', sankey: migrateSankey(alt, base.sankey) }];
  }
  // Doppelte ids würden das Umschalten durcheinanderbringen.
  const gesehen = new Set();
  for (const sz of szenarien) {
    if (gesehen.has(sz.id)) sz.id = uid('sz');
    gesehen.add(sz.id);
  }
  const szenarioId = szenarien.some(x => x.id === raw.szenarioId) ? raw.szenarioId : szenarien[0].id;

  const accNodes = Array.isArray(a.nodes) ? a.nodes.filter(x => x && x.id).map((x, i) => ({
    id: String(x.id),
    name: String(x.name ?? x.id),
    type: ['giro', 'tagesgeld', 'depot', 'bar', 'kredit'].includes(x.type) ? x.type : 'giro',
    bank: String(x.bank ?? ''),
    info: String(x.info ?? ''),
    color: typeof x.color === 'string' ? x.color : null,
    balance: Number(x.balance) || 0,
    x: Number.isFinite(Number(x.x)) ? Number(x.x) : 60 + (i % 3) * 320,
    y: Number.isFinite(Number(x.y)) ? Number(x.y) : 60 + Math.floor(i / 3) * 140,
  })) : [];

  const accKnown = new Set(accNodes.map(x => x.id));
  const transfers = Array.isArray(a.transfers) ? a.transfers.filter(x => x && accKnown.has(x.from) && accKnown.has(x.to)).map(x => ({
    id: x.id || uid('t'),
    from: x.from,
    to: x.to,
    amount: Number(x.amount) || 0,
    label: String(x.label ?? ''),
    interval: ['monatlich', 'jaehrlich', 'einmalig'].includes(x.interval) ? x.interval : 'monatlich',
    labelDx: Number(x.labelDx) || 0,
    labelDy: Number(x.labelDy) || 0,
  })) : [];

  return mitSzenarien({
    version: DATA_VERSION,
    szenarien,
    szenarioId,
    accounts: {
      edgeStyle: a.edgeStyle === 'knick' ? 'knick' : 'kurve',
      nodes: accNodes,
      transfers,
    },
    schulden: { eintraege: migrateSchulden(raw.schulden?.eintraege) },
    gruppen: migrateGruppen(raw.gruppen),
    auto: migrateAuto(raw.auto),
    start: migrateStart(raw.start, raw.frei === undefined),
    frei: migrateFrei(raw.frei),
    reise: migrateReise(raw.reise),
    // Bereiche, die aus der App genommen wurden: ihre Daten reisen unverändert
    // mit, statt beim nächsten Speichern still aus der Cloud zu verschwinden.
    ...stillgelegt(raw),
    filament: migrateFilament(raw.filament),
    strom: migrateStrom(raw.strom),
    tanken: {
      eintraege: migrateTankungen(raw.tanken?.eintraege),
      zeitraum: ['alle', '12monate', '3monate', 'eigen'].includes(raw.tanken?.zeitraum) ? raw.tanken.zeitraum : 'alle',
      eigen: {
        monate: Math.max(1, Number(raw.tanken?.eigen?.monate) || 1),
        von: typeof raw.tanken?.eigen?.von === 'string' ? raw.tanken.eigen.von : '',
        bis: typeof raw.tanken?.eigen?.bis === 'string' ? raw.tanken.eigen.bis : '',
      },
      ausgeschlosseneTags: Array.isArray(raw.tanken?.ausgeschlosseneTags)
        ? raw.tanken.ausgeschlosseneTags.filter(x => typeof x === 'string')
        : [],
      fixkosten: {
        versicherung: Number(raw.tanken?.fixkosten?.versicherung) || 0,
        steuer: Number(raw.tanken?.fixkosten?.steuer) || 0,
        wartung: Number(raw.tanken?.fixkosten?.wartung) || 0,
        sonstiges: Number(raw.tanken?.fixkosten?.sonstiges) || 0,
      },
    },
  });
}

// Die gesammelten Fahrzeugdaten als Startbestand.
function autoVorlage() {
  return {
    ...SEED_AUTO,
    kosten: SEED_KOSTEN.map(k => ({ ...k, id: uid('ak') })),
    wartung: SEED_WARTUNG.map(w => ({ ...w, id: uid('aw') })),
    laufend: SEED_LAUFEND.map(l => ({ ...l, id: uid('al') })),
    kmStaende: [],
    vollkosten: { ...VOLLKOSTEN_VORGABE },
  };
}

function migrateAuto(roh) {
  if (!roh || typeof roh !== 'object') return autoVorlage();
  const istDatum = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
  // Leer heißt hier wirklich leer - wer alles löscht, soll die Vorlage
  // nicht beim nächsten Laden zurückbekommen.
  const zahlOderNull = v => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.round(Number(v)) : null);

  return {
    name: String(roh.name ?? SEED_AUTO.name),
    hsn: String(roh.hsn ?? ''),
    tsn: String(roh.tsn ?? ''),
    startKm: Math.max(0, Math.round(Number(roh.startKm) || 0)),
    kmQuelle: roh.kmQuelle === 'tanken' ? 'tanken' : 'manuell',
    aktuellKm: Math.max(0, Math.round(Number(roh.aktuellKm) || 0)),
    kaufpreisMitrechnen: roh.kaufpreisMitrechnen !== false,
    kosten: roh.kosten === undefined
      ? SEED_KOSTEN.map(k => ({ ...k, id: uid('ak') }))
      : Array.isArray(roh.kosten)
      ? roh.kosten.filter(x => x && x.id).map(x => ({
        id: String(x.id),
        datum: istDatum(x.datum) ? x.datum : isoDatum(),
        art: String(x.art ?? ''),
        betrag: Math.round((Number(x.betrag) || 0) * 100) / 100,
        kategorie: KATEGORIE_IDS.includes(x.kategorie) ? x.kategorie : 'sonstiges',
      }))
      : [],
    // Fehlender Schlüssel und leere Liste sind zweierlei: wer alles gelöscht
    // hat, soll die Vorlage nicht zurückbekommen - wer das Feld aber noch nie
    // hatte, weil es damals nicht existierte, schon.
    kmStaende: Array.isArray(roh.kmStaende)
      ? roh.kmStaende.filter(x => x && x.id && istDatum(x.datum)).map(x => ({
        id: String(x.id),
        datum: x.datum,
        km: Math.max(0, Math.round(Number(x.km) || 0)),
        notiz: String(x.notiz ?? ''),
      }))
      : [],
    vollkosten: {
      werkstattQuelle: roh.vollkosten?.werkstattQuelle === 'manuell' ? 'manuell' : 'historie',
      werkstattProMonat: Math.max(0, Math.round((Number(roh.vollkosten?.werkstattProMonat) || 0) * 100) / 100),
      restwert: Number.isFinite(Number(roh.vollkosten?.restwert)) && roh.vollkosten?.restwert !== null
        ? Math.max(0, Math.round(Number(roh.vollkosten.restwert) * 100) / 100)
        : null,
      pauschalenAn: roh.vollkosten?.pauschalenAn !== false,
      zinssatz: Math.min(20, Math.max(0, Number(roh.vollkosten?.zinssatz) || 0)),
    },
    laufend: roh.laufend === undefined
      ? SEED_LAUFEND.map(l => ({ ...l, id: uid('al') }))
      : (Array.isArray(roh.laufend)
        ? roh.laufend.filter(x => x && x.id).map(x => ({
          id: String(x.id),
          art: String(x.art ?? ''),
          betrag: Math.round((Number(x.betrag) || 0) * 100) / 100,
          rhythmus: RHYTHMUS_IDS.includes(x.rhythmus) ? x.rhythmus : 'monatlich',
          kategorie: KATEGORIE_IDS.includes(x.kategorie) ? x.kategorie : 'fix',
        }))
        : []),
    wartung: roh.wartung === undefined
      ? SEED_WARTUNG.map(w => ({ ...w, id: uid('aw') }))
      : Array.isArray(roh.wartung)
      ? roh.wartung.filter(x => x && x.id).map(x => ({
        id: String(x.id),
        teil: String(x.teil ?? 'Position'),
        km: zahlOderNull(x.km),
        datum: istDatum(x.datum) ? x.datum : null,
        intervallKm: zahlOderNull(x.intervallKm),
        intervallJahre: x.intervallJahre ? Math.min(20, Math.max(1, Math.round(Number(x.intervallJahre)))) : null,
      }))
      : [],
  };
}


// Startseite und Reiterleiste. Eine leere Auswahl ist erlaubt - wer alles
// abwählt, meint das auch. Nur ein fehlender Schlüssel bekommt die Vorgabe.
function migrateStart(roh, neuFrei = false) {
  const sauber = (liste, erlaubt, vorgabe, maximum = null) => {
    if (!Array.isArray(liste)) return [...vorgabe];
    const eindeutig = [...new Set(liste.filter(x => erlaubt.includes(x)))];
    return maximum ? eindeutig.slice(0, maximum) : eindeutig;
  };
  const r = roh && typeof roh === 'object' ? roh : {};
  const widgets = sauber(r.widgets, WIDGET_IDS, START_VORGABE.widgets);
  // Einmalig für bestehende Konten ergänzen, die den neuen Bereich noch nie
  // hatten. Danach respektiert ein bewusstes Abwählen den Nutzerwunsch.
  if (neuFrei && Array.isArray(r.widgets) && !widgets.includes('frei')) {
    widgets.unshift('frei');
  }
  return {
    widgets,
    karten: sauber(r.karten, BEREICH_IDS, START_VORGABE.karten),
    favoriten: sauber(r.favoriten, BEREICH_IDS, START_VORGABE.favoriten, 5),
    muenze: typeof r.muenze === 'boolean' ? r.muenze : START_VORGABE.muenze,
  };
}

function migrateFrei(roh) {
  const seitVon = eintrag => (istLokalZeit(eintrag?.seit) ? eintrag.seit : null);
  return {
    nikotin: { seit: seitVon(roh?.nikotin) },
    alkohol: { seit: seitVon(roh?.alkohol) },
  };
}



// Zählerstände: alles, was kein brauchbares Datum hat, ist nicht zu retten.
function migrateStrom(roh) {
  const t = roh?.tarif ?? {};
  return {
    staende: Array.isArray(roh?.staende)
      ? roh.staende
        .filter(x => x && typeof x.datum === 'string' && x.datum)
        .map(x => ({
          id: x.id || uid('st'),
          datum: x.datum,
          zaehler: Number(x.zaehler) || 0,
          notiz: String(x.notiz ?? ''),
        }))
      : [],
    tarif: {
      arbeitspreis: Number(t.arbeitspreis) >= 0 ? Number(t.arbeitspreis) || 0.35 : 0.35,
      grundpreis: Number(t.grundpreis) || 0,
      abschlag: Number(t.abschlag) || 0,
    },
  };
}

function migrateGruppen(roh) {
  const items = Array.isArray(roh?.items) ? roh.items.filter(x => x && x.id).map(x => {
    const personen = Array.isArray(x.personen)
      ? x.personen.filter(p => p && p.id).map(p => ({ id: String(p.id), name: String(p.name ?? '') }))
      : [];
    const bekannt = new Set(personen.map(p => p.id));
    return {
      id: String(x.id),
      name: String(x.name ?? 'Gruppe'),
      ichId: bekannt.has(x.ichId) ? x.ichId : (personen[0]?.id ?? null),
      personen,
      ausgaben: Array.isArray(x.ausgaben) ? x.ausgaben.filter(a => a && a.id).map(a => ({
        id: String(a.id),
        titel: String(a.titel ?? ''),
        betrag: Number(a.betrag) || 0,
        zahlerId: bekannt.has(a.zahlerId) ? a.zahlerId : (personen[0]?.id ?? ''),
        beteiligte: Array.isArray(a.beteiligte) ? a.beteiligte.filter(id => bekannt.has(id)) : [],
        datum: typeof a.datum === 'string' ? a.datum : '',
      })) : [],
    };
  }).filter(g => g.personen.length) : [];

  const activeId = items.some(g => g.id === roh?.activeId) ? roh.activeId : (items[0]?.id ?? null);
  return { items, activeId };
}

function migrateSchulden(roh) {
  if (!Array.isArray(roh)) return [];
  return roh.filter(x => x && x.id).map(x => ({
    id: String(x.id),
    person: String(x.person ?? ''),
    betrag: Number(x.betrag) || 0,
    richtung: x.richtung === 'schulde' ? 'schulde' : 'bekomme',
    grund: String(x.grund ?? ''),
    datum: typeof x.datum === 'string' ? x.datum : '',
    erledigt: x.erledigt === true,
  }));
}

function migrateTankungen(roh) {
  if (!Array.isArray(roh)) return [];
  return roh.filter(x => x && x.id).map(x => ({
    id: String(x.id),
    datum: typeof x.datum === 'string' ? x.datum : '',
    liter: Number(x.liter) || 0,
    euro: Number(x.euro) || 0,
    tacho: Number(x.tacho) || 0,
    notiz: String(x.notiz ?? ''),
    tags: Array.isArray(x.tags) ? x.tags.filter(t => typeof t === 'string' && t.trim()) : [],
  }));
}


export class Store {
  constructor() {
    this.data = null;
    this._listeners = new Set();
    this._statusCb = () => {};
    this._timer = null;
    this._pending = false;
    this._waechter = null;
    this._onGeloescht = () => {};
    this._onFern = () => {};
    this._laeuft = null;
    this._stand = null;
    this._basis = null;
  }

  // Merkt sich vor jedem Speichern den vorigen Stand, wenn etwas gelöscht
  // wurde - siehe versionen.js.
  setWaechter(waechter, onGeloescht) {
    this._waechter = waechter;
    this._onGeloescht = onGeloescht ?? (() => {});
  }

  // `stand` ist der Zeitstempel der Cloud, `basis` der Inhalt dazu.
  attach(data, { stand = null, basis = null } = {}) {
    this.data = data;
    this._stand = stand;
    this._basis = basis ?? schlicht(data);
    this._pending = false;
  }

  // Gespeichert wird hier nicht mehr: wer sich abmeldet, ruft vorher
  // flushNow(). Nach einer abgelaufenen Sitzung ginge es ohnehin nicht.
  detach() {
    clearTimeout(this._timer);
    this._pending = false;
    this.data = null;
    this._listeners.clear();
    this._waechter = null;
  }

  // Wird gerufen, wenn Daten von einem anderen Gerät dazugekommen sind.
  onFern(cb) { this._onFern = cb; }

  onStatus(cb) { this._statusCb = cb; }

  subscribe(cb) {
    this._listeners.add(cb);
    return () => this._listeners.delete(cb);
  }

  // Nach jeder Änderung aufrufen: Views neu zeichnen und gebündelt speichern.
  commit({ silent = false } = {}) {
    if (!silent) for (const cb of this._listeners) cb(this.data);
    this._pending = true;
    this._statusCb('dirty');
    clearTimeout(this._timer);
    this._timer = setTimeout(() => this.flushNow(), SAVE_DEBOUNCE_MS);
  }

  async flushNow() {
    clearTimeout(this._timer);
    this._timer = null;
    if (!this._pending || !this.data) return;

    // Erst lokal sichern, dann hochladen: schlägt der Upload fehl, ist der
    // Stand trotzdem nicht verloren.
    this._sichereLokal();

    // Nie zwei Uploads gleichzeitig, sonst könnte der ältere zuletzt ankommen.
    while (this._laeuft) await this._laeuft;
    if (!this._pending || !this.data) return;
    this._laeuft = this._speichern().finally(() => { this._laeuft = null; });
    await this._laeuft;
  }

  _sichereLokal() {
    cloud.writeBackup(this.data, { basis: this._basis, stand: this._stand });
  }

  async _speichern() {
    // Bevor der neue Stand den alten in der Cloud überschreibt: war das ein
    // Löschen, wird der alte Stand lokal aufgehoben.
    const geloescht = this._waechter ? this._waechter.vorSpeichern(this.data) : 0;
    if (geloescht > 0) this._onGeloescht(geloescht);

    try {
      for (let versuch = 0; ; versuch += 1) {
        const kopie = JSON.parse(JSON.stringify(this.data));
        this._pending = false;
        try {
          this._stand = await cloud.saveData(kopie, this._stand);
          this._basis = schlicht(kopie);
          break;
        } catch (err) {
          if (!(err instanceof cloud.KonfliktError) || versuch >= 3) throw err;
          const fern = await cloud.loadData();
          if (!this.data) return;
          this._zusammenfuehren(fern);
        }
      }
      // Inzwischen weitergetippt? Dann beschreibt die Sicherung schon mehr.
      if (this._pending) this._sichereLokal();
      else cloud.clearBackup();
      this._statusCb('saved');
    } catch (err) {
      if (!this.data) return;
      this._pending = true;
      this._statusCb('error', err);
    }
  }

  _zusammenfuehren(fern) {
    this._stand = fern?.stand ?? null;
    // Gar keine Zeile mehr da: dann wird sie einfach neu angelegt.
    if (!fern) return;
    const lokal = schlicht(this.data);
    const dort = schlicht(migrate(fern.data));
    const neu = schlicht(migrate(dreiWege(this._basis, lokal, dort)));
    this._basis = dort;
    if (gleich(neu, lokal)) return;
    this._uebernehmen(neu, true);
  }

  _uebernehmen(neu, zusammen) {
    this._waechter?.vorFern(this.data, neu, zusammen);
    const { sankey, ...rest } = neu;
    // `sankey` bleibt stehen, es ist nur der Zeiger auf das aktive Szenario.
    for (const k of Object.keys(this.data)) {
      if (k !== 'sankey' && !(k in rest)) delete this.data[k];
    }
    for (const [k, v] of Object.entries(rest)) {
      if (v && typeof v === 'object' && this.data[k] && typeof this.data[k] === 'object') einspielen(this.data[k], v);
      else this.data[k] = v;
    }
    this._waechter?.zuruecksetzen(this.data);
    this._onFern({ zusammen });
  }

  /**
   * Nachsehen, ob ein anderes Gerät etwas geändert hat. Liegt hier selbst
   * noch etwas ungespeichert, wird stattdessen das hochgeladen.
   */
  async aktualisieren(darf = () => true) {
    if (!this.data || this._laeuft) return;
    if (this._pending) { await this.flushNow(); return; }
    const data = this.data;
    const frei = () => this.data === data && !this._pending && !this._laeuft && darf();
    if (!frei()) return;
    try {
      if (await cloud.loadStand() === this._stand || !frei()) return;
      const fern = await cloud.loadData();
      if (!fern || !frei()) return;
      const neu = schlicht(migrate(fern.data));
      const anders = !gleich(neu, schlicht(data));
      this._stand = fern.stand;
      this._basis = neu;
      if (anders) this._uebernehmen(JSON.parse(JSON.stringify(neu)), false);
    } catch (err) {
      // Kein Netz ist hier egal, es gibt ja nichts zu retten.
      if (err instanceof cloud.AuthError && this.data === data) this._statusCb('error', err);
    }
  }
}

// Daten stillgelegter Bereiche. Sie werden nicht mehr geprüft oder angezeigt,
// aber auch nicht weggeworfen - falls ein Bereich später zurückkommt.
const STILLGELEGT = ['immobilien', 'gerichte', 'wochenplan', 'habits', 'gym', 'projekte', 'pdf'];

export function stillgelegt(raw) {
  const raus = {};
  for (const schluessel of STILLGELEGT) {
    if (raw[schluessel] !== undefined) raus[schluessel] = raw[schluessel];
  }
  return raus;
}
