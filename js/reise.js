// Reise-Inspo: Weltkarte mit Orten aus Reels und Beiträgen.
//
// Die Orte stehen in daten/reiseziele.json, im Konto liegt nur, was gemerkt
// oder schon besucht ist. Kartenbilder kommen von OpenStreetMap, Fotos von
// Wikimedia Commons - beides erst, wenn man den Bereich wirklich öffnet.

import { el, clear } from './util.js';
import {
  KACHEL, begrenzeSicht, einpassen, zoomeUm, aufSchirm, buendeln, weltgroesse, saubereOrte, projiziere,
} from './reise-logik.js';

const QUELLE = 'daten/reiseziele.json';
const FILTER = [
  ['alle', 'Alle'], ['gemerkt', 'Gemerkt'], ['offen', 'Noch nicht besucht'], ['besucht', 'Besucht'],
];
const schmal = () => window.matchMedia('(max-width: 760px)').matches;

export function createReiseView({ host, store }) {
  let orte = null;
  let laedt = false;
  let filter = 'alle';
  let sicht = null;
  let offen = null;      // Ort, dessen Karte gerade zu sehen ist
  let fest = false;      // angeklickt statt nur überfahren
  let zuTimer = null;
  let geplant = false;
  const kacheln = new Map();

  /* ---------------------------- Gerüst ---------------------------- */

  const titel = el('p', { class: 'feld-hinweis' });
  const filterLeiste = el('div', { class: 'reise-filter' });
  const flaeche = el('div', { class: 'reise-flaeche' });
  const kachelEbene = el('div', { class: 'reise-kacheln', 'aria-hidden': 'true' });
  const pinEbene = el('div', { class: 'reise-pins' });
  const karte = el('article', { class: 'reise-karte', hidden: true });
  const liste = el('div', { class: 'reise-liste' });

  const kopf = el('div', { class: 'reise-kopf' });
  const worte = el('div');
  worte.append(el('h2', {}, 'Reise-Inspo'), titel);
  kopf.append(worte, filterLeiste);

  const steuerung = el('div', { class: 'reise-steuerung' });
  const steuerknopf = (zeichen, name, tun) => {
    const k = el('button', { type: 'button', class: 'btn', 'aria-label': name, title: name }, zeichen);
    k.addEventListener('click', tun);
    steuerung.appendChild(k);
  };
  steuerknopf('+', 'Näher heran', () => zoome(1));
  steuerknopf('−', 'Weiter weg', () => zoome(-1));
  steuerknopf('Alle Orte', 'Alle Orte zeigen', () => zeigeAlle());
  steuerknopf('Welt', 'Ganze Welt zeigen', () => { schliesse(); setzeSicht({ zoom: 0, x: 0.5, y: 0.35 }); });

  const nachweis = el('div', { class: 'reise-nachweis' });
  nachweis.append('© ', el('a', {
    href: 'https://www.openstreetmap.org/copyright', target: '_blank', rel: 'noopener',
  }, 'OpenStreetMap-Mitwirkende'));

  flaeche.append(kachelEbene, pinEbene, steuerung, nachweis);
  const koerper = el('div', { class: 'reise-koerper' });
  // Die Ortskarte liegt über der Landkarte, darf aber nicht von ihr
  // abgeschnitten werden - deshalb Geschwister statt Kind.
  const buehne = el('div', { class: 'reise-buehne' });
  buehne.append(flaeche, karte);
  koerper.append(buehne, liste);

  const breite = () => flaeche.clientWidth;
  const hoehe = () => flaeche.clientHeight;

  /* ---------------------------- Marken ---------------------------- */

  const marke = id => store.data.reise.marken.find(m => m.id === id);

  function schalte(id, feld) {
    let m = marke(id);
    if (!m) {
      m = { id, gemerkt: false, besucht: false };
      store.data.reise.marken.push(m);
    }
    m[feld] = !m[feld];
    store.commit({ silent: true });
    zeichneKopf();
    zeichneListe();
    plane();
  }

  const passt = o => {
    const m = marke(o.id);
    if (filter === 'gemerkt') return Boolean(m?.gemerkt);
    if (filter === 'besucht') return Boolean(m?.besucht);
    if (filter === 'offen') return !m?.besucht;
    return true;
  };
  const sichtbare = () => (orte ?? []).filter(passt);

  /* ---------------------------- Landkarte ---------------------------- */

  function setzeSicht(neu) {
    if (!breite()) return;
    sicht = begrenzeSicht(neu, breite(), hoehe());
    plane();
  }

  function zoome(schritt, px = breite() / 2, py = hoehe() / 2) {
    if (!sicht) return;
    sicht = zoomeUm(sicht, sicht.zoom + schritt, px, py, breite(), hoehe());
    plane();
  }

  function zeigeAlle() {
    schliesse();
    const s = sichtbare();
    setzeSicht(einpassen(s.length ? s : orte ?? [], breite(), hoehe()));
  }

  function plane() {
    if (geplant) return;
    geplant = true;
    requestAnimationFrame(() => {
      geplant = false;
      if (!sicht || !store.data || !breite()) return;
      zeichneKacheln();
      zeichnePins();
      setzeKarte();
    });
  }

  function zeichneKacheln() {
    const stufe = Math.max(0, Math.round(sicht.zoom));
    const anzahl = 2 ** stufe;
    const welt = weltgroesse(sicht.zoom);
    const kante = welt / anzahl;
    const links = sicht.x * welt - breite() / 2;
    const oben = sicht.y * welt - hoehe() / 2;
    const noetig = new Set();
    const lege = (bild, z, x, y) => {
      const k = welt / 2 ** z;
      // Ein Hauch größer, sonst blitzen zwischen den Kacheln feine Linien auf.
      bild.style.transform = `translate(${x * k - links}px, ${y * k - oben}px) scale(${k / KACHEL + 0.002})`;
    };
    const von = v => Math.max(0, Math.floor(v / kante));
    const bis = v => Math.min(anzahl - 1, Math.floor(v / kante));
    for (let x = von(links); x <= bis(links + breite()); x++) {
      for (let y = von(oben); y <= bis(oben + hoehe()); y++) {
        const name = `${stufe}/${x}/${y}`;
        noetig.add(name);
        let bild = kacheln.get(name);
        if (!bild) {
          bild = el('img', { alt: '', draggable: 'false', width: KACHEL, height: KACHEL });
          bild.addEventListener('load', () => { bild.classList.add('ist-da'); plane(); });
          bild.addEventListener('error', () => { bild.classList.add('ist-da'); bild.style.visibility = 'hidden'; plane(); });
          bild.src = `https://tile.openstreetmap.org/${name}.png`;
          kacheln.set(name, bild);
          kachelEbene.appendChild(bild);
        }
        lege(bild, stufe, x, y);
      }
    }
    // Alte Kacheln bleiben liegen, bis die neuen geladen sind. Sonst blitzt
    // die Karte bei jedem Zoomschritt leer auf.
    const fertig = [...noetig].every(name => kacheln.get(name).classList.contains('ist-da'));
    for (const [name, bild] of kacheln) {
      if (noetig.has(name)) continue;
      if (!fertig && kacheln.size < 120 && bild.classList.contains('ist-da')) {
        lege(bild, ...name.split('/').map(Number));
        continue;
      }
      bild.remove();
      kacheln.delete(name);
    }
  }

  // Pins bleiben beim Schieben dieselben Elemente, sonst verlöre der Pin unter
  // der Maus bei jeder Bewegung Fokus und Hover.
  const pins = new Map();
  function zeichnePins() {
    const welt = weltgroesse(sicht.zoom);
    const da = new Set();
    for (const b of buendeln(sichtbare(), sicht.zoom)) {
      const name = b.orte.map(o => o.id).join('+');
      da.add(name);
      let pin = pins.get(name);
      if (!pin) {
        pin = b.orte.length > 1 ? baueBuendel(b.orte) : bauePin(b.orte[0]);
        pins.set(name, pin);
        pinEbene.appendChild(pin);
      }
      if (b.orte.length === 1) {
        const m = marke(b.orte[0].id);
        pin.classList.toggle('ist-gemerkt', Boolean(m?.gemerkt));
        pin.classList.toggle('ist-besucht', Boolean(m?.besucht));
        pin.classList.toggle('ist-offen', offen?.id === b.orte[0].id);
      }
      pin.style.transform = `translate(${(b.x - sicht.x) * welt + breite() / 2}px, ${(b.y - sicht.y) * welt + hoehe() / 2}px)`;
    }
    for (const [name, pin] of pins) {
      if (da.has(name)) continue;
      pin.remove();
      pins.delete(name);
    }
  }

  function bauePin(ort) {
    const pin = el('button', { type: 'button', class: 'reise-pin', 'aria-label': ort.name });
    pin.appendChild(el('span', { class: 'reise-tropfen' }));
    pin.addEventListener('pointerenter', ev => { if (ev.pointerType === 'mouse' && !fest && !zieht) oeffne(ort); });
    pin.addEventListener('pointerleave', ev => { if (ev.pointerType === 'mouse') schliesseGleich(); });
    pin.addEventListener('click', () => oeffne(ort, true));
    return pin;
  }

  function baueBuendel(gruppe) {
    const namen = gruppe.map(o => o.name).join(', ');
    const pin = el('button', {
      type: 'button', class: 'reise-pin reise-buendel', title: namen,
      'aria-label': `${gruppe.length} Orte: ${namen}`,
    }, String(gruppe.length));
    pin.addEventListener('click', () => {
      const ziel = einpassen(gruppe, breite(), hoehe(), { rand: 90, hoechstens: 15 });
      setzeSicht({ ...ziel, zoom: Math.max(ziel.zoom, sicht.zoom + 1) });
    });
    return pin;
  }

  /* ---------------------------- Ortskarte ---------------------------- */

  function oeffne(ort, bleibt = false) {
    clearTimeout(zuTimer);
    fest = bleibt || (fest && offen?.id === ort.id);
    karte.classList.toggle('ist-fest', fest);
    if (offen?.id !== ort.id) {
      offen = ort;
      baueKarte(ort);
      karte.hidden = false;
      // Bewegung jedes Mal neu starten.
      karte.classList.remove('geht-auf');
      void karte.offsetWidth;
      karte.classList.add('geht-auf');
    }
    zeichneListe();
    plane();
  }

  function schliesse() {
    clearTimeout(zuTimer);
    if (!offen) return;
    offen = null;
    fest = false;
    karte.hidden = true;
    clear(karte);
    zeichneListe();
    plane();
  }

  // Kurz warten, damit man vom Pin in die Karte hinüberfahren kann.
  function schliesseGleich() {
    clearTimeout(zuTimer);
    if (!fest) zuTimer = setTimeout(schliesse, 260);
  }
  karte.addEventListener('pointerenter', () => clearTimeout(zuTimer));
  karte.addEventListener('pointerleave', ev => { if (ev.pointerType === 'mouse') schliesseGleich(); });
  // Wer in der Karte etwas anklickt, will sie behalten.
  karte.addEventListener('click', () => { if (offen) { fest = true; karte.classList.add('ist-fest'); } });

  function setzeKarte() {
    if (!offen) return;
    if (schmal()) { karte.style.transform = ''; return; }
    const { px, py } = aufSchirm(offen, sicht, breite(), hoehe());
    const b = karte.offsetWidth;
    const h = karte.offsetHeight;
    // Neben den Pin statt darüber: so bleibt er sichtbar und die Karte passt
    // auch bei flachem Fenster.
    const rechts = px + 22 + b <= breite() - 8;
    const x = Math.max(8, Math.min(rechts ? px + 22 : px - 22 - b, breite() - b - 8));
    const y = Math.max(8, Math.min(py - h / 2 - 16, hoehe() - h - 8));
    karte.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  function galerie(ort) {
    const rahmen = el('div', { class: 'reise-galerie' });
    const reihe = el('div', { class: 'reise-bilder', tabindex: '0', 'aria-label': `Fotos: ${ort.name}` });
    const foto = el('p', { class: 'reise-foto' });
    ort.bilder.forEach((b, i) => {
      const bild = el('img', {
        src: b.src, alt: b.zeigt || `${ort.name}, Foto ${i + 1}`, loading: i ? 'lazy' : 'eager', draggable: 'false',
      });
      bild.addEventListener('error', () => bild.classList.add('fehlt'));
      reihe.appendChild(bild);
    });
    rahmen.appendChild(reihe);

    const punkte = el('div', { class: 'reise-punkte', 'aria-hidden': 'true' });
    for (const _ of ort.bilder) punkte.appendChild(el('span'));
    const stelle = () => Math.max(0, Math.min(ort.bilder.length - 1, Math.round(reihe.scrollLeft / (reihe.clientWidth || 1))));
    const zeige = () => {
      const i = stelle();
      [...punkte.children].forEach((p, n) => p.classList.toggle('ist-an', n === i));
      const b = ort.bilder[i];
      clear(foto);
      const angabe = [b.urheber, b.lizenz].filter(Boolean).join(', ');
      foto.append(b.zeigt ? `${b.zeigt}. Foto: ` : 'Foto: ', b.seite ? el('a', { href: b.seite, target: '_blank', rel: 'noopener' }, angabe) : angabe);
    };
    reihe.addEventListener('scroll', zeige, { passive: true });
    zeige();

    if (ort.bilder.length > 1) {
      for (const [r, zeichen, name] of [[-1, '‹', 'Voriges Foto'], [1, '›', 'Nächstes Foto']]) {
        const k = el('button', { type: 'button', class: `reise-pfeil ${r < 0 ? 'ist-links' : 'ist-rechts'}`, 'aria-label': name }, zeichen);
        k.addEventListener('click', () => {
          const n = ort.bilder.length;
          reihe.scrollTo({ left: ((stelle() + r + n) % n) * reihe.clientWidth, behavior: 'smooth' });
        });
        rahmen.appendChild(k);
      }
      rahmen.appendChild(punkte);
    }
    return [rahmen, foto];
  }

  function baueKarte(ort) {
    clear(karte);
    karte.setAttribute('aria-label', ort.name);
    const zu = el('button', { type: 'button', class: 'reise-zu', 'aria-label': 'Schließen' }, '×');
    zu.addEventListener('click', ev => { ev.stopPropagation(); schliesse(); });

    const inhalt = el('div', { class: 'reise-inhalt' });
    if (ort.bilder.length) {
      const [bilder, foto] = galerie(ort);
      karte.appendChild(bilder);
      inhalt.appendChild(foto);
    }
    inhalt.append(
      el('h3', {}, ort.name),
      el('p', { class: 'reise-gegend' }, [ort.region, ort.land].filter(Boolean).join(', ')),
      el('p', {}, ort.text),
    );
    if (ort.tipp) {
      const t = el('p', { class: 'reise-tipp' });
      t.append(el('strong', {}, 'Tipp: '), ort.tipp);
      inhalt.appendChild(t);
    }

    const knoepfe = el('div', { class: 'reise-knoepfe' });
    for (const [feld, aus, an] of [['gemerkt', 'Merken', 'Gemerkt'], ['besucht', 'War ich schon', 'Besucht']]) {
      const k = el('button', { type: 'button', class: 'btn btn-sm' });
      const zeige = () => {
        const ist = Boolean(marke(ort.id)?.[feld]);
        k.textContent = ist ? `✓ ${an}` : aus;
        k.classList.toggle('is-active', ist);
        k.setAttribute('aria-pressed', String(ist));
      };
      k.addEventListener('click', () => { schalte(ort.id, feld); zeige(); });
      zeige();
      knoepfe.appendChild(k);
    }
    const links = el('div', { class: 'reise-links' });
    links.appendChild(el('a', {
      href: `https://www.google.com/maps/dir/?api=1&destination=${ort.lat},${ort.lon}`, target: '_blank', rel: 'noopener',
    }, 'Route'));
    if (ort.quelle) {
      links.appendChild(el('a', { href: ort.quelle.url, target: '_blank', rel: 'noopener' },
        ort.quelle.name ? `Beitrag von ${ort.quelle.name}` : 'Beitrag ansehen'));
    }
    inhalt.append(knoepfe, links);
    karte.append(zu, inhalt);
  }

  /* ------------------------- Bedienung der Karte ------------------------- */

  let zieht = false;
  const finger = new Map();
  flaeche.addEventListener('pointerdown', ev => {
    if (ev.button || ev.target.closest('.reise-steuerung, .reise-nachweis, .reise-pin')) return;
    finger.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, weg: 0 });
    flaeche.setPointerCapture(ev.pointerId);
  });
  flaeche.addEventListener('pointermove', ev => {
    const f = finger.get(ev.pointerId);
    if (!f || !sicht) return;
    const andere = [...finger.entries()].find(([id]) => id !== ev.pointerId)?.[1];
    const welt = weltgroesse(sicht.zoom);
    if (andere) {
      const r = flaeche.getBoundingClientRect();
      const vorher = Math.hypot(f.x - andere.x, f.y - andere.y) || 1;
      const nachher = Math.hypot(ev.clientX - andere.x, ev.clientY - andere.y) || 1;
      zoome(Math.log2(nachher / vorher), (ev.clientX + andere.x) / 2 - r.left, (ev.clientY + andere.y) / 2 - r.top);
      andere.weg = 99;
    } else {
      setzeSicht({ ...sicht, x: sicht.x - (ev.clientX - f.x) / welt, y: sicht.y - (ev.clientY - f.y) / welt });
    }
    f.weg += Math.hypot(ev.clientX - f.x, ev.clientY - f.y);
    f.x = ev.clientX;
    f.y = ev.clientY;
    if (f.weg > 4) { zieht = true; flaeche.classList.add('ist-gezogen'); }
  });
  const losgelassen = ev => {
    const f = finger.get(ev.pointerId);
    if (!f) return;
    finger.delete(ev.pointerId);
    // Ein Tippen neben die Pins schließt die Ortskarte, Schieben nicht.
    if (ev.type === 'pointerup' && f.weg <= 4) schliesse();
    if (!finger.size) { zieht = false; flaeche.classList.remove('ist-gezogen'); }
  };
  flaeche.addEventListener('pointerup', losgelassen);
  flaeche.addEventListener('pointercancel', losgelassen);
  flaeche.addEventListener('wheel', ev => {
    ev.preventDefault();
    const r = flaeche.getBoundingClientRect();
    const weg = ev.deltaMode ? ev.deltaY * 30 : ev.deltaY;
    zoome(Math.max(-1, Math.min(1, -weg / (ev.ctrlKey ? 80 : 260))), ev.clientX - r.left, ev.clientY - r.top);
  }, { passive: false });
  flaeche.addEventListener('dblclick', ev => {
    if (ev.target.closest('.reise-steuerung, .reise-pin')) return;
    const r = flaeche.getBoundingClientRect();
    zoome(1, ev.clientX - r.left, ev.clientY - r.top);
  });
  host.addEventListener('keydown', ev => { if (ev.key === 'Escape') schliesse(); });

  new ResizeObserver(() => {
    if (!orte || !breite()) return;
    if (sicht) setzeSicht(sicht);
    else zeigeAlle();
  }).observe(flaeche);

  /* ------------------------- Kopf und Liste ------------------------- */

  function zeichneKopf() {
    const n = orte?.length ?? 0;
    const besucht = (orte ?? []).filter(o => marke(o.id)?.besucht).length;
    titel.textContent = orte
      ? `${n} ${n === 1 ? 'Ort' : 'Orte'}${besucht ? `, ${besucht} davon besucht` : ''}`
      : 'Orte werden geladen …';
    clear(filterLeiste);
    for (const [id, name] of FILTER) {
      const k = el('button', {
        type: 'button', class: 'pill' + (filter === id ? ' is-active' : ''), 'aria-pressed': String(filter === id),
      }, name);
      k.addEventListener('click', () => {
        filter = id;
        zeichneKopf();
        zeigeAlle();
        zeichneListe();
      });
      filterLeiste.appendChild(k);
    }
  }

  function zeichneListe() {
    const oben = liste.scrollTop;
    clear(liste);
    if (!orte) return;
    const s = sichtbare();
    if (!s.length) {
      liste.appendChild(el('p', { class: 'empty' }, orte.length ? 'Hier ist noch nichts dabei.' : 'Noch keine Orte eingetragen.'));
      return;
    }
    const gruppen = new Map();
    for (const o of s) {
      const g = [o.region.split(', ').at(-1), o.land].filter(Boolean).join(', ') || 'Weitere';
      if (!gruppen.has(g)) gruppen.set(g, []);
      gruppen.get(g).push(o);
    }
    for (const [name, eintraege] of gruppen) {
      liste.appendChild(el('h3', {}, name));
      for (const o of eintraege) {
        const m = marke(o.id);
        const zeile = el('button', { type: 'button', class: 'reise-zeile' + (offen?.id === o.id ? ' ist-offen' : '') });
        zeile.append(
          el('span', {}, o.name),
          el('span', { class: 'reise-stand' }, [m?.gemerkt && 'gemerkt', m?.besucht && 'besucht'].filter(Boolean).join(', ')),
        );
        zeile.addEventListener('click', () => {
          const p = projiziere(o.lat, o.lon);
          // So nah heran, dass der Ort nicht mehr in einem Bündel steckt.
          let zoom = Math.max(sicht.zoom, 8);
          while (zoom < 15 && buendeln(sichtbare(), zoom).some(b => b.orte.length > 1 && b.orte.includes(o))) zoom += 1;
          setzeSicht({ zoom, ...p });
          oeffne(o, true);
          if (schmal()) buehne.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        });
        liste.appendChild(zeile);
      }
    }
    liste.scrollTop = oben;
  }

  async function lade() {
    if (laedt) return;
    laedt = true;
    try {
      const antwort = await fetch(QUELLE, { cache: 'no-cache' });
      if (!antwort.ok) throw new Error(String(antwort.status));
      orte = saubereOrte(await antwort.json());
    } catch {
      titel.textContent = 'Die Orte konnten nicht geladen werden. Prüfe die Verbindung und öffne den Bereich noch einmal.';
      return;
    } finally {
      laedt = false;
    }
    if (store.data) renderAll();
  }

  function renderAll() {
    if (!store.data) return;
    if (!host.contains(kopf)) host.replaceChildren(kopf, koerper);
    if (!orte) {
      zeichneKopf();
      // Erst laden, wenn der Bereich offen ist, nicht schon bei jedem Abgleich.
      if (!host.closest('.panel')?.hidden) lade();
      return;
    }
    zeichneKopf();
    zeichneListe();
    if (offen) baueKarte(offen);
    if (sicht) plane();
    else if (breite()) zeigeAlle();
  }

  return { renderAll };
}
