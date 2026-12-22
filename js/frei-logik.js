// Rechenlogik für die Zähler „Nikotinfrei“ und „Alkoholfrei“.
// Bewusst ohne DOM, damit sie sich direkt mit Node prüfen lässt.

export const ZAEHLER = [
  { id: 'nikotin', name: 'Nikotinfrei', farbe: '#0d9488' },
  { id: 'alkohol', name: 'Alkoholfrei', farbe: '#2f6feb' },
];

export const ZAEHLER_IDS = ZAEHLER.map(z => z.id);

const ZEIT_MUSTER = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

const pad = n => String(n).padStart(2, '0');

/** Aktuelle lokale Zeit als YYYY-MM-DDTHH:MM. */
export function lokalZeit(datum = new Date()) {
  const d = datum instanceof Date ? datum : new Date(datum);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
    + `T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function datumTeil(seit) {
  return istLokalZeit(seit) ? seit.slice(0, 10) : '';
}

export function zeitTeil(seit) {
  return istLokalZeit(seit) ? seit.slice(11, 16) : '';
}

/** Baut YYYY-MM-DDTHH:MM aus getrenntem Datum und optionaler Uhrzeit (Vorgabe 00:00). */
export function baueLokalZeit(datum, zeit = '00:00') {
  if (!datum) return null;
  const uhr = /^\d{2}:\d{2}$/.test(zeit) ? zeit : '00:00';
  const komb = `${datum}T${uhr}`;
  return istLokalZeit(komb) ? komb : null;
}

export function istLokalZeit(wert) {
  return typeof wert === 'string' && ZEIT_MUSTER.test(wert) && parseLokalZeit(wert) !== null;
}

/** Parst YYYY-MM-DDTHH:MM explizit in lokaler Zeit, nie über UTC. */
export function parseLokalZeit(str) {
  if (typeof str !== 'string' || !ZEIT_MUSTER.test(str)) return null;
  const [datumTeil, zeitTeil] = str.split('T');
  const [jahr, monat, tag] = datumTeil.split('-').map(Number);
  const [stunde, minute] = zeitTeil.split(':').map(Number);
  const d = new Date(jahr, monat - 1, tag, stunde, minute, 0, 0);
  if (Number.isNaN(d.getTime())) return null;
  // Überläufe wie 31. Februar abweisen.
  if (d.getFullYear() !== jahr || d.getMonth() !== monat - 1 || d.getDate() !== tag
      || d.getHours() !== stunde || d.getMinutes() !== minute) {
    return null;
  }
  return d;
}

/**
 * Kommt der Zeitpunkt als Aufhördatum ernsthaft in Frage?
 *
 * Wichtig beim Eintippen am Rechner: Chrome meldet ein Datumsfeld schon
 * während des Tippens, und "202" in der Jahreszahl ist dort ein gültiges
 * Datum im Jahr 202. Solche Zwischenstände werden so ausgesiebt, statt den
 * Zähler auf fast 2000 Jahre zu setzen. Ein Jahr in die Zukunft bleibt
 * erlaubt - für einen geplanten Rauchstopp zu Neujahr.
 */
export function istPlausibel(seit, jetzt = new Date()) {
  const d = parseLokalZeit(seit);
  if (!d) return false;
  const spaetestens = new Date(jetzt);
  spaetestens.setFullYear(spaetestens.getFullYear() + 1);
  return d.getFullYear() >= 1950 && d <= spaetestens;
}

/** Verstrichene Zeit seit einem Startzeitpunkt. Gibt null zurück, wenn nicht gesetzt. */
export function dauerSeit(seit, jetzt = new Date()) {
  const start = parseLokalZeit(seit);
  if (!start) return null;
  const diffMs = jetzt.getTime() - start.getTime();
  if (diffMs < 0) {
    return { zukunft: true, gesamtMinuten: 0, gesamtStunden: 0, tage: 0, stunden: 0, minuten: 0 };
  }
  const gesamtMinuten = Math.floor(diffMs / 60000);
  const gesamtStunden = Math.floor(gesamtMinuten / 60);
  const tage = Math.floor(gesamtMinuten / 1440);
  const stunden = Math.floor((gesamtMinuten % 1440) / 60);
  const minuten = gesamtMinuten % 60;
  return { zukunft: false, gesamtMinuten, gesamtStunden, tage, stunden, minuten };
}

/** Haupt- und Nebenzeile für kompakte Darstellungen (Widget, Kachel). */
export function formatDauerKurz(dauer) {
  if (!dauer) return { haupt: '–', neben: 'noch nicht gestartet' };
  if (dauer.zukunft) return { haupt: 'Startet bald', neben: 'Startzeit liegt in der Zukunft' };
  if (dauer.tage > 0) {
    return {
      haupt: `${dauer.tage} ${dauer.tage === 1 ? 'Tag' : 'Tage'}`,
      neben: `${dauer.stunden} Std. ${dauer.minuten} Min.`,
    };
  }
  if (dauer.stunden > 0) {
    return {
      haupt: `${dauer.stunden} Std. ${dauer.minuten} Min.`,
      neben: 'erster Tag läuft',
    };
  }
  if (dauer.minuten > 0) {
    return {
      haupt: `${dauer.minuten} Min.`,
      neben: 'erste Stunde läuft',
    };
  }
  return { haupt: 'Gerade gestartet', neben: '0 Min.' };
}

export function formatStart(seit) {
  const d = parseLokalZeit(seit);
  if (!d) return '';
  return d.toLocaleString('de-DE', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  }) + ' Uhr';
}
