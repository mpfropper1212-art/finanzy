// Frühere Stände, damit ein Fehlklick nie wieder endgültig ist.
//
// Die Cloud hält nur den jeweils neuesten Stand - im kostenlosen
// Supabase-Tarif gibt es keine Sicherungen. Deshalb merkt sich jedes Gerät
// selbst, wie die Daten vorher aussahen:
//  - vor jedem Löschen der Stand unmittelbar davor
//  - beim Anmelden der Stand, wie er vom Server kam
//  - und sonst höchstens alle zehn Minuten ein Zwischenstand
//
// Gelöscht gilt hier, wenn eins der Dinge verschwindet, die man selbst
// angelegt hat: ein Posten, ein Konto, eine Tankfüllung. Text, den man beim
// Tippen kürzt, zählt nicht - sonst meldete sich das bei jedem Backspace.

const MAX_VERSIONEN = 40;
const ABSTAND_MS = 10 * 60 * 1000;
// Browser erlauben rund 5 Mio. Zeichen je Seite. Der Verlauf darf nicht alles
// belegen, sonst passt die Sicherung für den Offline-Fall nicht mehr hinein.
const MAX_ZEICHEN = 2500000;

// Listen, deren Einträge keine eigenständigen Dinge sind: abgehakte Tage,
// Merklisten, Markierungen. Die werden beim Zählen übergangen, und auch
// Trainingssätze nicht - leere Sätze fallen beim Beenden regulär weg.
const NICHT_ZAEHLEN = new Set(['saetze']);

const schluessel = uid => `finanzy.versionen.${uid}`;

/** Wie viele eigenständige Dinge in den Daten stecken - alles mit einer id. */
export function zaehleDinge(wert, name = '') {
  if (NICHT_ZAEHLEN.has(name)) return 0;
  if (Array.isArray(wert)) {
    let n = 0;
    for (const x of wert) {
      if (x && typeof x === 'object' && 'id' in x) n += 1;
      n += zaehleDinge(x);
    }
    return n;
  }
  if (wert && typeof wert === 'object') {
    let n = 0;
    for (const [k, v] of Object.entries(wert)) {
      // data.sankey zeigt nur auf das aktive Szenario, das in data.szenarien
      // schon gezählt ist – sonst zählte jeder gelöschte Posten doppelt.
      if (k === 'sankey' && Array.isArray(wert.szenarien)) continue;
      n += zaehleDinge(v, k);
    }
    return n;
  }
  return 0;
}

/** Kurzbeschreibung eines Stands, damit man in der Liste den richtigen findet. */
export function zusammenfassung(data) {
  const teile = [];
  const n = (anzahl, eins, mehr) => (anzahl ? `${anzahl} ${anzahl === 1 ? eins : mehr}` : null);
  teile.push(n(data?.sankey?.flows?.length ?? 0, 'Geldfluss-Posten', 'Geldfluss-Posten'));
  if ((data?.szenarien?.length ?? 0) > 1) teile.push(`${data.szenarien.length} Szenarien`);
  teile.push(n(data?.accounts?.nodes?.length ?? 0, 'Konto', 'Konten'));
  teile.push(n(data?.tanken?.eintraege?.length ?? 0, 'Tankfüllung', 'Tankfüllungen'));
  teile.push(n(data?.schulden?.eintraege?.length ?? 0, 'Schuldeneintrag', 'Schuldeneinträge'));
  teile.push(n(data?.auto?.kosten?.length ?? 0, 'Autokosten', 'Autokosten'));
  teile.push(n(data?.filament?.spulen?.length ?? 0, 'Spule', 'Spulen'));
  return teile.filter(Boolean).join(' · ') || 'leer';
}

export function lesen(uid) {
  if (!uid) return [];
  try {
    const liste = JSON.parse(localStorage.getItem(schluessel(uid)) ?? '[]');
    return Array.isArray(liste) ? liste : [];
  } catch {
    return [];
  }
}

/**
 * Einen Stand ablegen. Passt der Speicher nicht mehr, fliegen die ältesten
 * raus - lieber weniger Verlauf als gar keiner.
 */
export function ablegen(uid, data, grund) {
  if (!uid || !data) return;
  const liste = lesen(uid);
  // Denselben Stand nicht zweimal aufheben: sonst verdrängt jedes Öffnen der
  // App einen echten früheren Stand.
  if (liste.length && JSON.stringify(liste[liste.length - 1].data) === JSON.stringify(data)) return;
  liste.push({ at: Date.now(), grund, data });
  while (liste.length > MAX_VERSIONEN) liste.shift();
  while (liste.length > 1 && JSON.stringify(liste).length > MAX_ZEICHEN) liste.shift();

  for (;;) {
    try {
      localStorage.setItem(schluessel(uid), JSON.stringify(liste));
      return;
    } catch {
      if (liste.length <= 1) return;
      liste.shift();
    }
  }
}

/**
 * Wacht über die Speichervorgänge. Wird vor jedem Hochladen mit dem neuen
 * Stand gerufen und entscheidet, ob der vorige Stand aufgehoben werden muss.
 * Gibt die Zahl der verschwundenen Dinge zurück, wenn etwas gelöscht wurde.
 */
export function createWaechter(uid) {
  let vorher = null;       // JSON des zuletzt gespeicherten Stands
  let vorherAnzahl = 0;
  let zuletztAbgelegt = 0;

  return {
    // Der Stand, wie er vom Server kam - der erste Wiederherstellungspunkt.
    start(data) {
      vorher = JSON.stringify(data);
      vorherAnzahl = zaehleDinge(data);
      ablegen(uid, JSON.parse(vorher), 'anmeldung');
      zuletztAbgelegt = Date.now();
    },

    vorSpeichern(data) {
      const jetzt = JSON.stringify(data);
      const anzahl = zaehleDinge(data);
      let geloescht = 0;

      if (vorher !== null && jetzt !== vorher) {
        if (anzahl < vorherAnzahl) {
          geloescht = vorherAnzahl - anzahl;
          ablegen(uid, JSON.parse(vorher), 'vor dem Löschen');
          zuletztAbgelegt = Date.now();
        } else if (Date.now() - zuletztAbgelegt > ABSTAND_MS) {
          ablegen(uid, JSON.parse(vorher), 'zwischenstand');
          zuletztAbgelegt = Date.now();
        }
      }

      vorher = jetzt;
      vorherAnzahl = anzahl;
      return geloescht;
    },

    // Gleich kommen Änderungen eines anderen Geräts herein. Aufheben, wenn
    // dabei etwas verschwindet oder beide Seiten etwas geändert hatten.
    vorFern(data, neu, zusammen) {
      if (zusammen || zaehleDinge(neu) < zaehleDinge(data)) {
        ablegen(uid, JSON.parse(JSON.stringify(data)), 'vor dem Abgleich');
      }
    },

    // Nach einem Wiederherstellen gilt der neue Stand als Ausgangspunkt.
    zuruecksetzen(data) {
      vorher = JSON.stringify(data);
      vorherAnzahl = zaehleDinge(data);
    },
  };
}
