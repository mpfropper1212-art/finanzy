// Posten probeweise ausblenden: "Was hätte ich übrig, wenn das wegfällt?"
//
// Ausgeblendet wird nur in der Ansicht. Die gespeicherten Posten bleiben
// unverändert, mit allen Beträgen - einblenden stellt den alten Zustand also
// ohne jeden Rest wieder her.

import { HUB_ID } from './store.js';

const zahl = v => (Number.isFinite(Number(v)) ? Number(v) : 0);

// Bei einer Einnahme zeigt der Pfeil auf den Einnahmen-Knoten - gemeint ist
// dann die Quelle, sonst das Ziel.
const postenVon = flow => (flow.to === HUB_ID ? flow.from : flow.to);

// Auf Cent gerundet, damit keine Fließkomma-Reste in den Summen stehen.
const addiere = flows => Math.round(flows.reduce((s, f) => s + zahl(f.amount), 0) * 100) / 100;

function summen(flows) {
  const ein = addiere(flows.filter(f => f.to === HUB_ID));
  const aus = addiere(flows.filter(f => f.from === HUB_ID));
  return { ein, aus, rest: ein - aus };
}

/**
 * Das Diagramm, wie es ohne die ausgeblendeten Posten aussähe, und was sich
 * dadurch an Einnahmen, Ausgaben und Rest ändert.
 */
export function sichtbarerSankey(sankey) {
  const flows = sankey?.flows ?? [];
  const nameVon = id => sankey?.nodes?.find(n => n.id === id)?.name ?? id;

  // Ausgeblendet ist der Posten selbst und, bei einer Ausgabe, alles darunter.
  // Die Suche hält wie beim Löschen am Einnahmen-Knoten an.
  const aus = new Set(flows.filter(f => f.ausgeblendet).map(postenVon));
  for (;;) {
    const vorher = aus.size;
    for (const f of flows) {
      if (aus.has(f.from) && f.from !== HUB_ID && f.to !== HUB_ID) aus.add(f.to);
    }
    if (aus.size === vorher) break;
  }
  aus.delete(HUB_ID);

  let sichtbar = flows.filter(f => !aus.has(postenVon(f)));

  // Kategorien mit Unterposten sind deren Summe. Fällt ein Unterposten weg,
  // muss die Kategorie im Diagramm mitschrumpfen - sonst stimmt der Rest nicht.
  const hatKinder = new Set(flows.filter(f => f.from !== HUB_ID && f.to !== HUB_ID).map(f => f.from));
  sichtbar = sichtbar
    .map(f => {
      if (f.from !== HUB_ID || !hatKinder.has(f.to)) return f;
      const kinder = sichtbar.filter(k => k.from === f.to);
      return { ...f, amount: addiere(kinder) };
    })
    // Eine Kategorie, deren Unterposten alle ausgeblendet sind, ist leer.
    .filter(f => !(f.from === HUB_ID && hatKinder.has(f.to) && zahl(f.amount) === 0));

  const gebraucht = new Set([HUB_ID]);
  for (const f of sichtbar) { gebraucht.add(f.from); gebraucht.add(f.to); }

  // Nur die direkt ausgeblendeten nennen, nicht jeden mitgezogenen Unterposten.
  const direkt = flows.filter(f => f.ausgeblendet).map(f => nameVon(postenVon(f)));

  return {
    sankey: {
      ...sankey,
      flows: sichtbar,
      nodes: (sankey?.nodes ?? []).filter(n => gebraucht.has(n.id)),
    },
    ausgeblendet: direkt,
    ausgeblendetIds: aus,
    vorher: summen(flows),
    nachher: summen(sichtbar),
  };
}

/** Alles wieder einblenden. */
export function alleEinblenden(sankey) {
  for (const f of sankey?.flows ?? []) delete f.ausgeblendet;
}
