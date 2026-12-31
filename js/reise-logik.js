// Rechnen für die Reisekarte, ohne DOM: Kartenprojektion, Ausschnitt,
// Bündeln naher Orte und Aufräumen der Daten.

export const KACHEL = 256;
export const ZOOM_MAX = 17;
const LAT_MAX = 85.0511;

const begrenze = (v, min, max) => Math.min(max, Math.max(min, v));

/** Länge und Breite auf ein Quadrat von 0 bis 1 (Web-Mercator, wie die Kacheln). */
export function projiziere(lat, lon) {
  const s = Math.sin(begrenze(lat, -LAT_MAX, LAT_MAX) * Math.PI / 180);
  return {
    x: (lon + 180) / 360,
    y: 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI),
  };
}

/** Kantenlänge der ganzen Weltkarte in Pixeln bei dieser Zoomstufe. */
export const weltgroesse = zoom => KACHEL * 2 ** zoom;

/** Kleinster Zoom, bei dem die Welt die Fläche ohne leere Ränder füllt. */
export const zoomMin = (breite, hoehe) => Math.log2(Math.max(breite, hoehe, 1) / KACHEL);

/** Zoom und Mitte so begrenzen, dass nie über den Kartenrand hinaus geschoben wird. */
export function begrenzeSicht(sicht, breite, hoehe) {
  const zoom = begrenze(sicht.zoom, zoomMin(breite, hoehe), ZOOM_MAX);
  const welt = weltgroesse(zoom);
  const rx = breite / 2 / welt;
  const ry = hoehe / 2 / welt;
  return {
    zoom,
    x: rx >= 0.5 ? 0.5 : begrenze(sicht.x, rx, 1 - rx),
    y: ry >= 0.5 ? 0.5 : begrenze(sicht.y, ry, 1 - ry),
  };
}

/** Ausschnitt, in dem alle Orte zu sehen sind. */
export function einpassen(orte, breite, hoehe, { rand = 60, hoechstens = 12 } = {}) {
  if (!orte.length) return begrenzeSicht({ zoom: 0, x: 0.5, y: 0.35 }, breite, hoehe);
  const p = orte.map(o => projiziere(o.lat, o.lon));
  const xs = p.map(q => q.x);
  const ys = p.map(q => q.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const platz = (px, spanne) => Math.log2(Math.max(px - 2 * rand, 40) / KACHEL / Math.max(spanne, 1e-9));
  const zoom = Math.min(hoechstens, platz(breite, x1 - x0), platz(hoehe, y1 - y0));
  return begrenzeSicht({ zoom, x: (x0 + x1) / 2, y: (y0 + y1) / 2 }, breite, hoehe);
}

/** Zoomen, ohne dass der Punkt unter dem Mauszeiger wegrutscht. */
export function zoomeUm(sicht, neuerZoom, px, py, breite, hoehe) {
  const zoom = begrenze(neuerZoom, zoomMin(breite, hoehe), ZOOM_MAX);
  const alt = weltgroesse(sicht.zoom);
  const neu = weltgroesse(zoom);
  const dx = px - breite / 2;
  const dy = py - hoehe / 2;
  return begrenzeSicht({ zoom, x: sicht.x + dx / alt - dx / neu, y: sicht.y + dy / alt - dy / neu }, breite, hoehe);
}

/** Wo ein Ort im Kartenfenster liegt. */
export function aufSchirm(ort, sicht, breite, hoehe) {
  const p = projiziere(ort.lat, ort.lon);
  const welt = weltgroesse(sicht.zoom);
  return { px: (p.x - sicht.x) * welt + breite / 2, py: (p.y - sicht.y) * welt + hoehe / 2 };
}

/** Orte, deren Pins sich überdecken würden, zu einem Bündel zusammenfassen. */
export function buendeln(orte, zoom, abstand = 30) {
  const welt = weltgroesse(zoom);
  const buendel = [];
  for (const ort of orte) {
    const p = projiziere(ort.lat, ort.lon);
    const b = zoom >= ZOOM_MAX ? null
      : buendel.find(k => Math.hypot(k.x - p.x, k.y - p.y) * welt < abstand);
    if (b) {
      b.orte.push(ort);
      b.x += (p.x - b.x) / b.orte.length;
      b.y += (p.y - b.y) / b.orte.length;
    } else buendel.push({ ...p, orte: [ort] });
  }
  return buendel;
}

const text = v => (typeof v === 'string' ? v : '');
const adresse = v => (/^https:\/\//.test(text(v)) ? v : '');

/** Die Datei wird von Hand ergänzt - ein kaputter Eintrag soll nicht alles lahmlegen. */
export function saubereOrte(roh) {
  const gesehen = new Set();
  return (Array.isArray(roh?.orte) ? roh.orte : []).filter(o => {
    const gut = o && text(o.id) && text(o.name) && !gesehen.has(o.id)
      && Number.isFinite(o.lat) && Number.isFinite(o.lon) && Math.abs(o.lat) <= 90 && Math.abs(o.lon) <= 180;
    if (gut) gesehen.add(o.id);
    return gut;
  }).map(o => ({
    id: o.id, name: o.name, lat: o.lat, lon: o.lon,
    region: text(o.region), land: text(o.land), text: text(o.text), tipp: text(o.tipp),
    quelle: adresse(o.quelle?.url) ? { name: text(o.quelle.name), url: o.quelle.url } : null,
    bilder: (Array.isArray(o.bilder) ? o.bilder : []).filter(b => adresse(b?.src)).map(b => ({
      src: b.src, zeigt: text(b.zeigt), urheber: text(b.urheber), lizenz: text(b.lizenz), seite: adresse(b.seite),
    })),
  }));
}

/** Im Konto liegt nur, was der Nutzer selbst markiert hat. Die Orte stehen in der Datei. */
export function migrateReise(roh) {
  const gesehen = new Set();
  return {
    marken: (Array.isArray(roh?.marken) ? roh.marken : [])
      .filter(m => m && m.id && !gesehen.has(String(m.id)) && gesehen.add(String(m.id)))
      .map(m => ({ id: String(m.id), gemerkt: m.gemerkt === true, besucht: m.besucht === true })),
  };
}
