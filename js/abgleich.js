// Zwei Geräte, ein Datenstand: Änderungen zusammenführen statt überschreiben.
// Ohne DOM und ohne Netz, damit es sich für sich prüfen lässt.

const istObjekt = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const istIdListe = v => Array.isArray(v) && v.every(x => istObjekt(x) && x.id !== undefined);
const hat = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/**
 * Reine Daten ohne `sankey`. Das ist nur ein Zeiger auf das aktive Szenario -
 * mitgenommen würde es doppelt verglichen.
 */
export function schlicht(data) {
  const kopie = JSON.parse(JSON.stringify(data));
  if (Array.isArray(kopie.szenarien)) delete kopie.sankey;
  return kopie;
}

/** Gleicher Inhalt? Die Datenbank sortiert Schlüssel um, deshalb kein Textvergleich. */
export function gleich(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((x, i) => gleich(x, b[i]));
  }
  if (istObjekt(a) && istObjekt(b)) {
    const ka = Object.keys(a);
    return ka.length === Object.keys(b).length && ka.every(k => hat(b, k) && gleich(a[k], b[k]));
  }
  return false;
}

/**
 * `basis` ist der letzte gemeinsame Stand. Was nur eine Seite geändert hat,
 * wird übernommen. Haben beide dasselbe Feld geändert, gilt das lokale, denn
 * das hat gerade jemand eingegeben. Gelöschtes bleibt gelöscht, außer die
 * andere Seite hat es inzwischen geändert.
 */
export function dreiWege(basis, lokal, fern) {
  if (gleich(lokal, fern)) return lokal;
  if (basis !== undefined && gleich(lokal, basis)) return fern;
  if (basis !== undefined && gleich(fern, basis)) return lokal;

  if (istObjekt(lokal) && istObjekt(fern)) {
    const b = istObjekt(basis) ? basis : {};
    const raus = {};
    for (const k of new Set([...Object.keys(lokal), ...Object.keys(fern)])) {
      if (hat(lokal, k) && hat(fern, k)) raus[k] = dreiWege(b[k], lokal[k], fern[k]);
      else {
        const wert = hat(lokal, k) ? lokal[k] : fern[k];
        if (!hat(b, k) || !gleich(wert, b[k])) raus[k] = wert;
      }
    }
    return raus;
  }

  if (istIdListe(lokal) && istIdListe(fern)) {
    const nachId = liste => new Map(liste.map(x => [x.id, x]));
    const b = nachId(istIdListe(basis) ? basis : []);
    const l = nachId(lokal);
    const f = nachId(fern);
    const raus = [];
    for (const [id, x] of l) {
      if (f.has(id)) raus.push(dreiWege(b.get(id), x, f.get(id)));
      else if (!b.has(id) || !gleich(x, b.get(id))) raus.push(x);
    }
    for (const [id, x] of f) {
      if (!l.has(id) && (!b.has(id) || !gleich(x, b.get(id)))) raus.push(x);
    }
    return raus;
  }
  return lokal;
}

/**
 * Neuen Stand in die vorhandenen Objekte schreiben. Offene Fenster und
 * Eingabefelder halten Verweise auf einzelne Einträge - würden die Objekte
 * ausgetauscht, liefen deren Änderungen ins Leere.
 */
export function einspielen(ziel, quelle) {
  if (Array.isArray(ziel)) {
    const alt = istIdListe(ziel) && istIdListe(quelle) ? new Map(ziel.map(x => [x.id, x])) : new Map();
    const neu = quelle.map(x => (alt.has(x?.id) ? einspielen(alt.get(x.id), x) : x));
    ziel.splice(0, ziel.length, ...neu);
    return ziel;
  }
  for (const k of Object.keys(ziel)) if (!hat(quelle, k)) delete ziel[k];
  for (const [k, v] of Object.entries(quelle)) {
    const passt = (istObjekt(ziel[k]) && istObjekt(v)) || (Array.isArray(ziel[k]) && Array.isArray(v));
    if (passt) einspielen(ziel[k], v);
    else ziel[k] = v;
  }
  return ziel;
}
