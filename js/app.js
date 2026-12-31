// Bootstrap: Login, Tabs, Datenmenü, Chart-Aktualisierung.

import * as vault from './vault.js';
import * as cloud from './cloud.js';
import { Store, createDefaultData, migrate, stillgelegt } from './store.js';
import { schlicht, gleich, dreiWege } from './abgleich.js';
import { computeLayout, renderSankey } from './sankey.js';
import { createFlowEditor } from './sankey-editor.js';
import { createAccountsView, createAccountsEditor, netWorth, monthlyTransferSum } from './accounts.js';
import { createTankenView } from './tanken.js';
import { createStromView } from './strom.js';
import { createFilamentView } from './filament.js';
import { BEREICHE, GRUPPEN } from './bereiche.js';
import { createFreiView, createFreiKopf } from './frei.js';
import { createReiseView } from './reise.js';
import { createAutoView } from './auto.js';
import { VERSION } from './version.js';
import * as versionen from './versionen.js';
import { sichtbarerSankey, alleEinblenden } from './sankey-sicht.js';
import { createSchuldenView } from './schulden.js';
import { createGruppenView } from './gruppen.js';
import { createDashboard } from './dashboard.js';
import { wortmarke, faviconDataUri, symbolSvg } from './logo.js';
import * as theme from './theme.js';
import * as dl from './export.js';
import { el, clear, money } from './util.js';

const $ = sel => document.querySelector(sel);

const store = new Store();
let flowEditor = null;
let accountsView = null;
let accountsEditor = null;
let tankenView = null;
let stromView = null;
let filamentView = null;
let reiseView = null;
let freiView = null;
let freiKopf = null;
let autoView = null;
let schuldenView = null;
let gruppenView = null;
let dashboard = null;
let activeTab = 'start';
let mode = 'login';

/* ----------------------------- Login ----------------------------- */

const loginForm = $('#login-form');
const fUser = $('#f-user');
const fPass = $('#f-pass');
const fPass2 = $('#f-pass2');
const loginMsg = $('#login-msg');
const submitBtn = $('#login-submit');

function showMsg(text, kind = 'is-error') {
  loginMsg.textContent = text;
  loginMsg.className = `msg ${kind}`;
  loginMsg.hidden = false;
}

function hideMsg() {
  loginMsg.hidden = true;
}

// login, register oder neu (neues Passwort über den Link aus der E-Mail).
function setMode(next) {
  mode = next;
  hideMsg();
  const neu = next === 'neu';
  $('#login-wahl').hidden = neu;
  $('#login-vergessen').hidden = neu;
  $('#f-pass-text').textContent = neu ? 'Neues Passwort' : 'Passwort';
  fUser.readOnly = neu;
  for (const btn of document.querySelectorAll('.seg-btn[data-mode]')) {
    btn.classList.toggle('is-active', btn.dataset.mode === next);
  }
  const doppelt = neu || next === 'register';
  $('#f-pass2-wrap').hidden = !doppelt;
  fPass2.required = doppelt;
  fPass.autocomplete = doppelt ? 'new-password' : 'current-password';
  submitBtn.textContent = neu ? 'Passwort speichern' : next === 'register' ? 'Konto anlegen' : 'Anmelden';
}

for (const btn of document.querySelectorAll('.seg-btn[data-mode]')) {
  btn.addEventListener('click', () => setMode(btn.dataset.mode));
}

async function startSession() {
  const fern = await cloud.loadData();
  const backup = cloud.readBackup();

  if (!fern) {
    const data = backup ? migrate(backup.data) : createDefaultData();
    const stand = await cloud.saveData(data, null);
    cloud.clearBackup();
    enterApp(data, { stand });
    return;
  }

  const basis = schlicht(migrate(fern.data));
  const offen = backup ? nachholen(backup, fern, basis) : null;
  if (!offen) {
    cloud.clearBackup();
    enterApp(migrate(fern.data), { stand: fern.stand, basis });
    return;
  }
  versionen.ablegen(cloud.currentUser()?.id, fern.data, 'vor dem Abgleich');
  enterApp(migrate(offen), { stand: fern.stand, basis });
  store.commit({ silent: true });
  zeigeToast('Änderungen, die noch nicht hochgeladen waren, sind wieder da.');
}

// Ein liegengebliebener lokaler Stand heißt: beim letzten Mal scheiterte das
// Hochladen. Liefert den Stand, der jetzt gelten soll, oder null, wenn der
// Server schon alles hat.
function nachholen(backup, fern, basis) {
  const lokal = schlicht(migrate(backup.data));
  let vorher = backup.basis;
  if (backup.stand === fern.stand) vorher = basis;
  if (!vorher) {
    // Sicherung aus einer älteren Fassung, ohne Angabe, worauf sie beruht:
    // sie gilt nur, wenn danach niemand mehr gespeichert hat.
    if (!(backup.at > Date.parse(fern.stand))) {
      versionen.ablegen(cloud.currentUser()?.id, backup.data, 'nicht hochgeladen');
      return null;
    }
    vorher = basis;
  }
  const neu = dreiWege(vorher, lokal, basis);
  return gleich(neu, basis) ? null : neu;
}

loginForm.addEventListener('submit', async ev => {
  ev.preventDefault();
  hideMsg();

  const email = fUser.value.trim();
  const password = fPass.value;
  if (!email && mode !== 'neu') return showMsg('Bitte eine E-Mail-Adresse eingeben.');
  if (!password) return showMsg('Bitte ein Passwort eingeben.');
  if (mode !== 'login') {
    if (password.length < 6) return showMsg('Das Passwort muss mindestens 6 Zeichen haben.');
    if (password !== fPass2.value) return showMsg('Die beiden Passwörter sind nicht gleich.');
  }

  submitBtn.disabled = true;
  let label = submitBtn.textContent;
  submitBtn.textContent = mode === 'neu' ? 'Speichere …' : mode === 'register' ? 'Lege an …' : 'Melde an …';

  try {
    if (mode === 'neu') {
      await cloud.setzeNeuesPasswort(ruecksetzLink, password);
      // Der Link gilt nur einmal. Hakt es beim Laden, geht es normal weiter.
      ruecksetzLink = null;
      label = 'Anmelden';
      setMode('login');
      await startSession();
      zeigeToast('Dein neues Passwort gilt ab jetzt.');
      return;
    }
    if (mode === 'register') await cloud.signUp(email, password);
    else await cloud.signIn(email, password);
    await startSession();
  } catch (err) {
    // Ein abgelaufener Link hilft nicht weiter: zurück zur Anmeldung, wo
    // „Passwort vergessen“ steht.
    if (mode === 'neu' && /Link ist abgelaufen/.test(err.message)) {
      setMode('login');
      label = 'Anmelden';
    }
    showMsg(err.message || 'Das hat nicht funktioniert.');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = label;
  }
});

$('#btn-forgot').addEventListener('click', async () => {
  const email = fUser.value.trim();
  if (!email) {
    fUser.focus();
    return showMsg('Bitte zuerst deine E-Mail-Adresse eintragen.');
  }
  try {
    await cloud.requestPasswordReset(email);
    showMsg(`Wenn es ein Konto zu ${email} gibt, ist eine E-Mail zum Zurücksetzen unterwegs.`, 'is-info');
  } catch (err) {
    showMsg(err.message);
  }
});

/* ----------------------------- App ----------------------------- */

let waechter = null;

function enterApp(data, cloudStand) {
  store.attach(data, cloudStand);
  store.onStatus(onSaveStatus);
  store.onFern(zeigeFerneAenderung);

  // Jede Sitzung beginnt mit einem Wiederherstellungspunkt, und vor jedem
  // Löschen wird der Stand davor aufgehoben.
  waechter = versionen.createWaechter(cloud.currentUser()?.id);
  waechter.start(data);
  store.setWaechter(waechter, zeigeRueckgaengig);

  $('#login-view').hidden = true;
  $('#app-view').hidden = false;
  fPass.value = '';
  fPass2.value = '';
  renderMigrateBar();

  flowEditor = createFlowEditor({
    incomeHost: $('#income-rows'),
    expenseHost: $('#expense-rows'),
    colorHost: $('#color-rows'),
    store,
    requestChart: refreshFlowChart,
  });

  accountsEditor = createAccountsEditor({
    accountHost: $('#account-rows'),
    transferHost: $('#transfer-rows'),
    store,
    requestChart: refreshAccounts,
  });

  accountsView = createAccountsView({
    host: $('#accounts-host'),
    store,
    requestEditor: opts => {
      accountsEditor.renderAll(opts);
      refreshAccounts();
    },
  });
  // Beim Pinchen soll die Prozentzahl mitlaufen.
  accountsView.aufZoom(zeigeZoom);

  tankenView = createTankenView({
    kpiHost: $('#tank-kpis'),
    chartHost: $('#tank-chart'),
    tabelleHost: $('#tank-tabelle'),
    formHost: $('#tank-form'),
    fixHost: $('#tank-fix'),
    importHost: $('#tank-import'),
    store,
  });

  stromView = createStromView({
    kpiHost: $('#strom-kpis'),
    chartHost: $('#strom-chart'),
    tabelleHost: $('#strom-tabelle'),
    formHost: $('#strom-form'),
    tarifHost: $('#strom-tarif'),
    store,
  });

  filamentView = createFilamentView({ host: $('#filament-host'), store, zeigeToast });

  reiseView = createReiseView({ host: $('#reise-host'), store });

  freiKopf?.stop();
  freiKopf = createFreiKopf({ host: $('#frei-kopf'), store, onOeffne: () => setTab('frei') });
  freiKopf.render();

  freiView = createFreiView({
    host: $('#frei-host'),
    store,
    beiAenderung: () => freiKopf?.render(),
  });

  autoView = createAutoView({
    kpiHost: $('#auto-kpis'),
    wartungHost: $('#auto-wartung'),
    kostenHost: $('#auto-kosten'),
    seiteHost: $('#auto-seite'),
    store,
  });

  gruppenView = createGruppenView({
    kopfHost: $('#gruppen-kopf'),
    listeHost: $('#gruppen-liste'),
    seiteHost: $('#gruppen-seite'),
    store,
  });

  schuldenView = createSchuldenView({
    kopfHost: $('#schuld-kopf'),
    eingabeHost: $('#schuld-eingabe'),
    listeHost: $('#schuld-liste'),
    store,
  });

  dashboard = createDashboard({
    host: $('#panel-start'),
    store,
    onOeffne: setTab,
  });

  $('#sankey-title').value = data.sankey.title;
  $('#sankey-height').value = data.sankey.height;
  markiereAnzeige();

  flowEditor.renderAll();
  accountsEditor.renderAll();
  refreshFlowChart();
  renderSzenarien();
  setTab(tabAusAdresse(), 'ersetzen');
}

function leaveApp() {
  // Ein offenes Fenster würde sonst auch die Anmeldung blockieren.
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  document.querySelector('.dialog-huelle')?.remove();
  if ($('#toast')) $('#toast').hidden = true;
  $('#save-state').textContent = '';
  delete $('#save-state').dataset.stand;
  store.detach();
  cloud.signOut();
  freiKopf?.stop();
  freiKopf = null;
  flowEditor = accountsEditor = accountsView = tankenView = stromView = filamentView = reiseView = freiView = autoView = schuldenView = gruppenView = dashboard = null;
  $('#app-view').hidden = true;
  $('#login-view').hidden = false;
  $('#accounts-host').replaceChildren();
  $('#sankey-host').replaceChildren();
  document.title = 'Finanzy';
  history.replaceState(null, '', location.pathname + location.search);
  setMode('login');
  fUser.focus();
}

function onSaveStatus(state, err) {
  const node = $('#save-state');
  node.dataset.stand = state === 'dirty' || state === 'saved' ? state : 'fehler';
  if (state === 'dirty') {
    node.textContent = 'Speichere …';
    node.title = '';
  } else if (state === 'saved') {
    node.textContent = 'Gespeichert';
    node.title = '';
  } else {
    node.textContent = err instanceof cloud.OfflineError ? 'Offline' : 'Nicht gespeichert';
    node.title = err?.message ?? '';
    if (err instanceof cloud.AuthError) {
      window.alert(`${err.message}\n\nDein letzter Stand bleibt in diesem Browser erhalten und wird nach dem Anmelden hochgeladen.`);
      leaveApp();
    }
  }
}

/* ------------- Übernahme aus der lokalen Version ------------- */

function renderMigrateBar() {
  const bar = $('#migrate-bar');
  const profiles = vault.listProfiles();
  if (!profiles.length) {
    bar.hidden = true;
    return;
  }
  const select = $('#migrate-profile');
  clear(select);
  for (const id of profiles) select.appendChild(el('option', { value: id }, id));
  bar.hidden = false;
}

$('#migrate-form').addEventListener('submit', async ev => {
  ev.preventDefault();
  const msg = $('#migrate-msg');
  const userId = $('#migrate-profile').value;
  const password = $('#migrate-pass').value;
  msg.hidden = true;

  try {
    const { data } = await vault.unlock(userId, password);
    if (!window.confirm('Die übernommenen Daten ersetzen den aktuellen Stand in deinem Konto. Fortfahren?')) return;
    store.data = migrate(data);
    store.commit({ silent: true });
    await store.flushNow();
    vault.removeProfile(userId);
    $('#migrate-pass').value = '';
    rebuildAll();
    renderMigrateBar();
  } catch (err) {
    msg.textContent = err instanceof vault.WrongPasswordError
      ? 'Passwort falsch.'
      : err.message || 'Das hat nicht funktioniert.';
    msg.className = 'msg is-error';
    msg.hidden = false;
  }
});

$('#migrate-dismiss').addEventListener('click', () => {
  if (!window.confirm('Die lokalen Daten dieses Browsers werden gelöscht. Fortfahren?')) return;
  for (const id of vault.listProfiles()) vault.removeProfile(id);
  renderMigrateBar();
});

function rebuildAll() {
  $('#sankey-title').value = store.data.sankey.title;
  $('#sankey-height').value = store.data.sankey.height;
  markiereAnzeige();
  renderSzenarien();
  flowEditor.renderAll();
  accountsEditor.renderAll();
  tankenView.renderAll();
  stromView.renderAll();
  filamentView.renderAll();
  reiseView.renderAll();
  freiView.renderAll();
  freiKopf.render();
  autoView.renderAll();
  schuldenView.renderAll();
  gruppenView.renderAll();
  dashboard.renderAll();
  refreshFlowChart();
  refreshAccounts();
}

// Der Bereich steht in der Adresse (#tanken). So führt die Zurück-Taste durch
// Finanzy statt hinaus, und nach dem Neuladen ist man wieder da, wo man war.
function tabAusAdresse() {
  const tab = location.hash.slice(1);
  return BEREICHE.some(b => b.tab === tab) ? tab : 'start';
}

function setTab(tab, verlauf = 'neu') {
  const gewechselt = tab !== activeTab;
  activeTab = tab;
  const titel = BEREICHE.find(b => b.tab === tab)?.titel;
  document.title = titel ? `${titel} – Finanzy` : 'Finanzy';
  const adresse = location.pathname + location.search + (tab === 'start' ? '' : `#${tab}`);
  if (verlauf === 'ersetzen') history.replaceState(null, '', adresse);
  else if (verlauf === 'neu' && gewechselt) history.pushState(null, '', adresse);
  renderSeitenleiste();
  for (const b of BEREICHE) $(`#${b.panel}`).hidden = tab !== b.tab;
  $('#panel-start').hidden = tab !== 'start';
  if (tab === 'flow') refreshFlowChart();
  else if (tab === 'accounts') refreshAccounts();
  else if (tab === 'tanken') tankenView?.renderAll();
  else if (tab === 'strom') stromView?.renderAll();
  else if (tab === 'filament') filamentView?.renderAll();
  else if (tab === 'reise') reiseView?.renderAll();
  else if (tab === 'frei') freiView?.renderAll();
  else if (tab === 'auto') autoView?.renderAll();
  else if (tab === 'schulden') schuldenView?.renderAll();
  else if (tab === 'gruppen') gruppenView?.renderAll();
  else dashboard?.renderAll();
  if (gewechselt) window.scrollTo(0, 0);
}

window.addEventListener('popstate', () => {
  // Der Link aus der Passwort-E-Mail kann auch in einem offenen Tab landen.
  if (cloud.leseRuecksetzLink(location.hash)) { location.reload(); return; }
  if (!store.data) return;
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  document.querySelector('.dialog-huelle')?.remove();
  setTab(tabAusAdresse(), 'nicht');
});

// Auf schmalen Bildschirmen stehen die Eingabefelder weit unter der Tabelle.
document.addEventListener('click', ev => {
  const ziel = ev.target.closest?.('[data-sprung]')?.dataset.sprung;
  if (!ziel) return;
  const form = document.getElementById(ziel);
  form.closest('.editor').scrollIntoView({ block: 'start' });
  form.querySelector('input[type="number"]')?.focus({ preventScroll: true });
});

/* ------------------------- Geldfluss ------------------------- */

function refreshFlowChart() {
  if (!store.data) return;
  const host = $('#sankey-host');
  const width = Math.max(560, host.clientWidth - 2);
  // Gezeichnet wird ohne die probeweise ausgeblendeten Posten.
  const sicht = sichtbarerSankey(store.data.sankey);
  const layout = computeLayout(sicht.sankey, { width, height: store.data.sankey.height });
  store.lastLayout = layout;
  renderSankey(host, sicht.sankey, layout);
  renderSicht(sicht);
  renderFlowNotes(layout);
  // Der Vergleich der Szenarien soll beim Tippen mitlaufen.
  renderSzenarien();
}

// Was sich ändert, wenn die ausgeblendeten Posten wegfallen. Steht über dem
// Diagramm, damit man nie vergisst, dass gerade etwas rausgerechnet ist.
function renderSicht(sicht) {
  const host = $('#sankey-sicht');
  clear(host);
  host.hidden = !sicht.ausgeblendet.length;
  if (host.hidden) return;

  const { vorher, nachher } = sicht;
  const kopf = el('div', { class: 'sicht-kopf' });
  kopf.append(
    el('strong', {}, 'Was wäre, wenn das wegfällt'),
    el('span', { class: 'sicht-namen' }, `Rausgerechnet: ${sicht.ausgeblendet.join(', ')}`),
  );
  host.appendChild(kopf);

  const zahlen = el('div', { class: 'sicht-zahlen' });
  const spalte = (label, jetzt, sonst, gutWennMehr) => {
    const diff = jetzt - sonst;
    const box = el('div', { class: 'sicht-zahl' });
    box.append(
      el('span', { class: 'kpi-label' }, label),
      el('strong', {}, money(Math.round(jetzt))),
    );
    if (Math.round(diff) !== 0) {
      const gut = gutWennMehr ? diff > 0 : diff < 0;
      box.appendChild(el('span', { class: `sicht-diff ${gut ? 'ist-gut' : 'ist-schlecht'}` },
        `${diff > 0 ? '+' : '−'}${money(Math.abs(Math.round(diff)))} · statt ${money(Math.round(sonst))}`));
    } else {
      box.appendChild(el('span', { class: 'sicht-diff' }, 'unverändert'));
    }
    return box;
  };
  zahlen.append(
    spalte('Einnahmen', nachher.ein, vorher.ein, true),
    spalte('Ausgaben', nachher.aus, vorher.aus, false),
    spalte(nachher.rest >= 0 ? 'Übrig im Monat' : 'Fehlt im Monat', nachher.rest, vorher.rest, true),
  );
  host.appendChild(zahlen);

  const knopf = el('button', { class: 'btn btn-ghost btn-sm', type: 'button' }, 'Alle wieder einrechnen');
  knopf.addEventListener('click', () => {
    alleEinblenden(store.data.sankey);
    store.commit({ silent: true });
    flowEditor.renderAll();
    refreshFlowChart();
  });
  host.appendChild(knopf);
}

function renderFlowNotes(layout) {
  const host = $('#sankey-notes');
  clear(host);

  if (layout.error?.kind === 'cycle') {
    host.appendChild(el('p', { class: 'note note-err' },
      `Diese Posten bilden einen Kreislauf: ${layout.error.names.join(', ')}. `
      + 'Ein Sankey kann nur in eine Richtung fließen – einen der Flüsse umdrehen oder löschen.'));
  }
  if (layout.error?.kind === 'too-tall') {
    host.appendChild(el('p', { class: 'note note-err' },
      `Eine Spalte enthält ${layout.error.count} Posten – dafür ist die Diagrammhöhe zu klein. `
      + 'Höhe oben erhöhen oder Posten zusammenfassen.'));
  }

  const shown = layout.warnings.slice(0, 6);
  for (const w of shown) {
    const diff = Math.abs(w.diff);
    const verb = w.diff > 0 ? 'nicht zugeordnet' : 'mehr verteilt als vorhanden';
    host.appendChild(el('p', { class: 'note note-warn' },
      `${w.node}: ${money(w.inSum)} rein, ${money(w.outSum)} raus → ${money(diff)} ${verb}.`));
  }
  if (layout.warnings.length > shown.length) {
    host.appendChild(el('p', { class: 'note note-warn' },
      `… und ${layout.warnings.length - shown.length} weitere Posten stimmen nicht überein.`));
  }
  const ohneBetrag = layout.unused ?? [];
  if (ohneBetrag.length) {
    const namen = ohneBetrag.slice(0, 5).join(', ')
      + (ohneBetrag.length > 5 ? ` und ${ohneBetrag.length - 5} weitere` : '');
    host.appendChild(el('p', { class: 'note note-info' },
      `Noch ohne Betrag und deshalb nicht im Diagramm: ${namen}.`));
  }
}

$('#btn-add-income').addEventListener('click', () => flowEditor?.addIncome());
$('#btn-add-expense').addEventListener('click', () => flowEditor?.addExpense());

$('#sankey-title').addEventListener('input', ev => {
  if (!store.data) return;
  store.data.sankey.title = ev.target.value;
  store.commit({ silent: true });
  // Der Titel ist zugleich der Name des Szenarios oben in der Leiste.
  renderSzenarien();
});

$('#sankey-anzeige').addEventListener('click', ev => {
  const wahl = ev.target.dataset?.anzeige;
  if (!wahl || !store.data) return;
  store.data.sankey.anzeige = wahl;
  store.commit({ silent: true });
  markiereAnzeige();
  refreshFlowChart();
});

function markiereAnzeige() {
  for (const btn of document.querySelectorAll('#sankey-anzeige .seg-btn')) {
    btn.classList.toggle('is-active', btn.dataset.anzeige === store.data?.sankey.anzeige);
  }
}

$('#sankey-height').addEventListener('input', ev => {
  if (!store.data) return;
  store.data.sankey.height = Number(ev.target.value);
  store.commit({ silent: true });
  refreshFlowChart();
});

/* ------------------------- Szenarien ------------------------- */

const szenarioName = sz => sz.sankey.title?.trim() || 'Ohne Namen';

// Alles, was am gewählten Szenario hängt, neu anzeigen.
function zeigeSzenario() {
  $('#sankey-title').value = store.data.sankey.title;
  $('#sankey-height').value = store.data.sankey.height;
  markiereAnzeige();
  flowEditor.renderAll();
  refreshFlowChart();
  renderSzenarien();
}

function renderSzenarien() {
  const host = $('#szenario-leiste');
  if (!host || !store.data) return;
  clear(host);
  const liste = store.data.szenarien;

  const leiste = el('div', { class: 'szenario-reihe' });
  for (const sz of liste) {
    const knopf = el('button', {
      type: 'button',
      class: 'pill' + (sz.id === store.data.szenarioId ? ' is-active' : ''),
      'aria-pressed': String(sz.id === store.data.szenarioId),
    }, szenarioName(sz));
    knopf.addEventListener('click', () => {
      if (sz.id === store.data.szenarioId) return;
      store.data.szenarioId = sz.id;
      store.commit({ silent: true });
      zeigeSzenario();
    });
    leiste.appendChild(knopf);
  }

  // Kopieren ist der eigentliche Weg zum neuen Szenario: man fängt mit dem an,
  // was man hat, und ändert nur, was beim neuen Job anders wäre.
  const kopie = el('button', { type: 'button', class: 'btn btn-ghost btn-sm' }, '+ Kopie');
  kopie.title = 'Das gewählte Szenario kopieren und dann darin ändern';
  kopie.addEventListener('click', () => {
    const quelle = store.data.sankey;
    const neu = { id: `sz-${Date.now().toString(36)}`, sankey: JSON.parse(JSON.stringify(quelle)) };
    neu.sankey.title = `${quelle.title?.trim() || 'Szenario'} (Kopie)`;
    store.data.szenarien.push(neu);
    store.data.szenarioId = neu.id;
    store.commit({ silent: true });
    zeigeSzenario();
    // Gleich den Namen ändern lassen - "Kopie" will niemand behalten.
    const titel = $('#sankey-title');
    titel.focus();
    titel.select();
  });
  leiste.appendChild(kopie);

  if (liste.length > 1) {
    const weg = el('button', { type: 'button', class: 'link-btn' }, 'Szenario löschen');
    weg.addEventListener('click', () => {
      const aktiv = liste.find(x => x.id === store.data.szenarioId);
      if (!window.confirm(`Szenario „${szenarioName(aktiv)}" löschen? Die anderen bleiben.`)) return;
      store.data.szenarien = liste.filter(x => x.id !== aktiv.id);
      store.data.szenarioId = store.data.szenarien[0].id;
      store.commit({ silent: true });
      zeigeSzenario();
    });
    leiste.appendChild(weg);
  }
  host.appendChild(leiste);

  if (liste.length > 1) host.appendChild(szenarienVergleich(liste));
}

// Alle Szenarien nebeneinander, gemessen am ersten - das ist in aller Regel
// der heutige Stand, von dem aus man die Kopien angelegt hat.
function szenarienVergleich(liste) {
  const box = el('div', { class: 'szenario-vergleich' });
  const basis = sichtbarerSankey(liste[0].sankey).nachher;
  box.appendChild(el('p', { class: 'szenario-hinweis' },
    `Verglichen mit „${szenarioName(liste[0])}" – ausgeblendete Posten sind schon rausgerechnet.`));

  const tabelle = el('table', { class: 'tank-tabelle szenario-tabelle' });
  const kopf = el('tr');
  for (const [t, c] of [['Szenario', ''], ['Einnahmen', 'num'], ['Ausgaben', 'num'], ['Übrig', 'num'], ['Unterschied', 'num']]) {
    kopf.appendChild(el('th', { class: c }, t));
  }
  const thead = el('thead');
  thead.appendChild(kopf);
  tabelle.appendChild(thead);

  const body = el('tbody');
  liste.forEach((sz, i) => {
    const z = sichtbarerSankey(sz.sankey).nachher;
    const diff = z.rest - basis.rest;
    const tr = el('tr', sz.id === store.data.szenarioId ? { class: 'ist-aktiv' } : {});
    tr.append(
      el('td', {}, szenarioName(sz)),
      el('td', { class: 'num' }, money(Math.round(z.ein))),
      el('td', { class: 'num' }, money(Math.round(z.aus))),
      el('td', { class: 'num stark' + (z.rest < 0 ? ' ist-minus' : '') }, money(Math.round(z.rest))),
      el('td', { class: 'num ' + (i === 0 || Math.round(diff) === 0 ? '' : diff > 0 ? 'ist-plus' : 'ist-minus') },
        i === 0 ? 'Ausgangslage' : Math.round(diff) === 0 ? '±0 €'
          : `${diff > 0 ? '+' : '−'}${money(Math.abs(Math.round(diff)))} im Monat`),
    );
    body.appendChild(tr);
  });
  tabelle.appendChild(body);
  box.appendChild(tabelle);
  return box;
}

/* -------------------------- Konten -------------------------- */

function refreshAccounts() {
  if (!store.data || !accountsView) return;
  accountsView.draw();
  accountsView.renderNotes($('#accounts-notes'));
  zeigeZoom(accountsView.zoomWert());
  $('#btn-edge-style').textContent =
    accountsView.edgeStyle() === 'knick' ? 'Pfeile: abgeknickt' : 'Pfeile: gebogen';
  $('#stat-networth').textContent = money(netWorth(store.data.accounts));
  $('#stat-transfers').textContent = money(Math.round(monthlyTransferSum(store.data.accounts) * 100) / 100);
}

$('#btn-add-account').addEventListener('click', () => accountsEditor?.addAccount());
$('#btn-add-transfer').addEventListener('click', () => accountsEditor?.addTransfer());
// Der Zoomwert steht auf dem Knopf, der ihn zurücksetzt.
function zeigeZoom(z) {
  $('#btn-zoom-wert').textContent = `${Math.round(z * 100)} %`;
}

$('#btn-zoom-rein').addEventListener('click', () => accountsView?.zoomBy(1.2));
$('#btn-zoom-raus').addEventListener('click', () => accountsView?.zoomBy(1 / 1.2));
$('#btn-zoom-wert').addEventListener('click', () => accountsView?.zoomZuruecksetzen());
$('#btn-zoom-passend').addEventListener('click', () => accountsView?.zoomPassend());

$('#btn-connect').addEventListener('click', () => {
  accountsView?.toggleConnectMode();
  refreshAccounts();
});
$('#btn-edge-style').addEventListener('click', () => {
  accountsView?.toggleEdgeStyle();
  refreshAccounts();
});
$('#btn-tidy').addEventListener('click', () => {
  accountsView?.tidy();
  refreshAccounts();
});

/* --------------------------- Seitenleiste --------------------------- */

// Alle Bereiche stehen dauerhaft links (auf dem Handy als Leiste oben) - ein
// Klick, und man ist da. Kein Menü mehr, das man erst aufklappen muss.
function renderSeitenleiste() {
  const leiste = $('#seitenleiste');
  if (!leiste) return;
  const hatteFokus = leiste.contains(document.activeElement);
  leiste.textContent = '';

  const eintrag = (tab, titel, symbol) => {
    const knopf = el('button', { type: 'button', class: 'leiste-eintrag' });
    knopf.dataset.tab = tab;
    if (tab === activeTab) {
      knopf.classList.add('ist-aktiv');
      knopf.setAttribute('aria-current', 'page');
    }
    const zeichen = el('span', { class: `leiste-symbol dash-symbol dash-${tab}` });
    zeichen.appendChild(symbolSvg(symbol, { size: 17 }));
    knopf.append(zeichen, el('span', { class: 'leiste-name' }, titel));
    knopf.addEventListener('click', () => setTab(tab));
    return knopf;
  };

  leiste.appendChild(eintrag('start', 'Start', 'start'));

  for (const gruppe of GRUPPEN) {
    const liste = BEREICHE.filter(b => b.gruppe === gruppe);
    if (!liste.length) continue;
    const block = el('div', { class: 'leiste-gruppe' });
    block.appendChild(el('h4', { class: 'leiste-titel' }, gruppe));
    for (const b of liste) block.appendChild(eintrag(b.tab, b.titel, b.symbol));
    leiste.appendChild(block);
  }

  // Auf dem Handy liegt die Leiste quer: den aktiven Bereich in die Mitte
  // holen. Nur die Leiste scrollt, die Seite selbst bleibt, wo sie ist.
  const aktiv = leiste.querySelector('.ist-aktiv');
  if (hatteFokus) aktiv?.focus({ preventScroll: true });
  if (aktiv && leiste.scrollWidth > leiste.clientWidth) {
    leiste.scrollLeft = aktiv.offsetLeft - (leiste.clientWidth - aktiv.offsetWidth) / 2;
  }
}

/* --------------------------- Menü --------------------------- */

const menuPop = $('#menu-pop');
const menuBtn = $('#btn-menu');

function closeMenu() {
  menuPop.hidden = true;
  menuBtn.setAttribute('aria-expanded', 'false');
}

menuBtn.addEventListener('click', ev => {
  ev.stopPropagation();
  menuPop.hidden = !menuPop.hidden;
  menuBtn.setAttribute('aria-expanded', String(!menuPop.hidden));
  // Bild-Export nur anbieten, wo gerade ein Diagramm zu sehen ist.
  const hatDiagramm = Boolean(activeSvg());
  for (const knopf of menuPop.querySelectorAll('[data-act="export-svg"], [data-act="export-png"], [data-export-trenner]')) {
    knopf.hidden = !hatDiagramm;
  }
});
document.addEventListener('click', ev => {
  if (!menuPop.hidden && !menuPop.contains(ev.target)) closeMenu();
});

function activeSvg() {
  if (activeTab === 'flow') return $('#sankey-host svg');
  if (activeTab === 'accounts') return $('#accounts-host svg');
  if (activeTab === 'strom') return $('#strom-chart svg');
  if (activeTab === 'tanken') return $('#tank-chart svg');
  return null;
}

function activeName() {
  if (activeTab === 'flow') return store.data.sankey.title || 'geldfluss';
  if (activeTab === 'accounts') return 'kontomodell';
  if (activeTab === 'strom') return 'stromverbrauch';
  if (activeTab === 'tanken') return 'verbrauch';
  return 'diagramm';
}

menuPop.addEventListener('click', async ev => {
  const act = ev.target.dataset?.act;
  if (!act) return;
  closeMenu();

  try {
    if (act === 'export-svg') {
      const node = activeSvg();
      if (!node) return;
      dl.downloadSvg(node, dl.slugFilename(activeName(), 'svg'));
    } else if (act === 'export-png') {
      const node = activeSvg();
      if (!node) return;
      await dl.downloadPng(node, dl.slugFilename(activeName(), 'png'));
    } else if (act === 'export-json') {
      dl.downloadJson(store.data, dl.slugFilename('finanzy-sicherung', 'json'));
    } else if (act === 'import-json') {
      pickFile(async file => {
        const raw = await dl.readJsonFile(file);
        if (!raw?.sankey || !raw?.accounts) {
          window.alert('Das ist keine Sicherungsdatei dieser App.');
          return;
        }
        if (!window.confirm('Die Sicherung ersetzt deinen aktuellen Stand. Fortfahren?')) return;
        versionen.ablegen(cloud.currentUser()?.id, store.data, 'vor dem Einspielen');
        store.data = migrate(raw);
        waechter?.zuruecksetzen(store.data);
        store.commit({ silent: true });
        rebuildAll();
      });
    } else if (act === 'logout') {
      await abmelden();
    } else if (act === 'versionen') {
      zeigeVersionen();
    } else if (act === 'reset') {
      if (!window.confirm('Wirklich ALLES in Finanzy auf die Startwerte zurücksetzen? Das betrifft jeden Bereich, auch Tanken, Auto, Strom, Schulden und Filament. Der jetzige Stand bleibt auf diesem Gerät unter „Frühere Stände“.')) return;
      versionen.ablegen(cloud.currentUser()?.id, store.data, 'vor dem Zurücksetzen');
      // Daten stillgelegter Bereiche sieht man nicht, also auch nicht still löschen.
      store.data = Object.assign(createDefaultData(), stillgelegt(store.data));
      waechter?.zuruecksetzen(store.data);
      store.commit({ silent: true });
      rebuildAll();
    }
  } catch (err) {
    window.alert(err.message || 'Das hat nicht funktioniert.');
  }
});

async function abmelden() {
  await store.flushNow();
  leaveApp();
}
$('#btn-logout').addEventListener('click', abmelden);

/* --------------------------- Datei-Auswahl --------------------------- */

const fileInput = $('#file-input');
let fileHandler = null;

function pickFile(handler) {
  fileHandler = handler;
  fileInput.value = '';
  fileInput.click();
}

fileInput.addEventListener('change', async () => {
  const file = fileInput.files?.[0];
  const handler = fileHandler;
  fileHandler = null;
  if (!file || !handler) return;
  try {
    await handler(file);
  } catch (err) {
    window.alert(err.message || 'Die Datei konnte nicht verarbeitet werden.');
  }
});

/* --------------------------- Sonstiges --------------------------- */

let resizeTimer = null;
let letzteBreite = window.innerWidth;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (!store.data) return;
    // Die Bildschirmtastatur ändert nur die Höhe - dabei nichts neu zeichnen.
    const breiter = window.innerWidth !== letzteBreite;
    letzteBreite = window.innerWidth;
    if (activeTab === 'flow') refreshFlowChart();
    else if (activeTab === 'accounts') refreshAccounts();
    else if (breiter && !beschaeftigt() && activeTab === 'tanken') tankenView?.renderAll();
    else if (breiter && !beschaeftigt() && activeTab === 'strom') stromView?.renderAll();
  }, 150);
});

// Letzte Änderungen noch wegschreiben, wenn der Tab in den Hintergrund geht.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') store.flushNow();
});
window.addEventListener('beforeunload', () => { store.flushNow(); });

/* ------------------- Änderungen anderer Geräte ------------------- */

const NACHSEHEN_MS = 60000;
let neuBauen = false;

// Wer gerade tippt, zieht oder ein Fenster offen hat, dem wird nichts
// unter der Hand neu gezeichnet.
const beschaeftigt = () => Boolean(
  document.activeElement?.matches('input, textarea, select')
  || document.querySelector('dialog[open], .dialog-huelle')
  || document.body.classList.contains('fl-zieht'));

function nachsehen() {
  if (!store.data || document.visibilityState !== 'visible') return;
  store.aktualisieren(() => !beschaeftigt());
}

function zeigeFerneAenderung({ zusammen }) {
  neuBauen = true;
  versucheNeubau();
  zeigeToast(zusammen
    ? 'Auf einem anderen Gerät wurde auch etwas geändert. Beides ist jetzt zusammengeführt.'
    : 'Neue Daten von einem anderen Gerät geladen.');
}

function versucheNeubau() {
  if (!neuBauen || !store.data || beschaeftigt()) return;
  neuBauen = false;
  rebuildAll();
}

document.addEventListener('visibilitychange', nachsehen);
window.addEventListener('online', nachsehen);
setInterval(nachsehen, NACHSEHEN_MS);
// `close` steigt nicht auf, lässt sich aber abfangen.
for (const art of ['focusout', 'close']) {
  document.addEventListener(art, () => setTimeout(versucheNeubau, 0), true);
}

function zeigeTheme() {
  const modus = theme.aktuellerModus();
  const knopf = $('#btn-theme');
  clear(knopf);
  knopf.appendChild(symbolSvg(theme.MODI[modus].symbol, { size: 18 }));
  knopf.title = `Darstellung: ${theme.MODI[modus].label} – klicken zum Wechseln`;
  knopf.setAttribute('aria-label', knopf.title);
}

$('#btn-theme').addEventListener('click', () => {
  theme.setzeModus(theme.naechsterModus());
  zeigeTheme();
  // Die Diagramme holen ihre Farben aus den Variablen, zeichnen aber nicht von
  // selbst neu - sichtbar wäre sonst erst die nächste Änderung.
  if (activeTab === 'flow') refreshFlowChart();
  else if (activeTab === 'accounts') refreshAccounts();
  else if (activeTab === 'tanken') tankenView?.renderAll();
  else if (activeTab === 'strom') stromView?.renderAll();
});

theme.anwenden();
zeigeTheme();

// Die Seitenleiste klebt direkt unter der Kopfzeile. Deren Höhe ändert sich
// mit der Fensterbreite, deshalb wird sie gemessen statt geraten.
const kopfzeile = document.querySelector('.topbar');
if (kopfzeile && 'ResizeObserver' in window) {
  new ResizeObserver(() => {
    document.documentElement.style.setProperty('--kopf-h', `${kopfzeile.offsetHeight}px`);
  }).observe(kopfzeile);
}
$('#favicon').href = faviconDataUri();
$('#login-marke').appendChild(wortmarke({ size: 56 }));
$('#btn-brand').appendChild(wortmarke({ size: 24 }));
$('#version').textContent = `v${VERSION}`;
$('#btn-brand').addEventListener('click', () => setTab('start'));

setMode('login');

// Kommt man über den Link aus der Passwort-E-Mail, geht das vor. Die Schlüssel
// darin gehören nicht in den Verlauf, deshalb sofort aus der Adresse nehmen.
const vomLink = cloud.leseRuecksetzLink(location.hash);
let ruecksetzLink = vomLink?.link ?? null;
if (vomLink) history.replaceState(null, '', location.pathname + location.search);

if (ruecksetzLink) {
  setMode('neu');
  fUser.value = ruecksetzLink.email;
  fPass.focus();
} else if (vomLink?.fehler) {
  showMsg(vomLink.fehler);
// Eine gespeicherte Sitzung überspringt den Login-Bildschirm.
} else if (cloud.restoreSession()) {
  submitBtn.disabled = true;
  showMsg('Lade deine Daten …', 'is-info');
  startSession()
    .then(hideMsg)
    .catch(err => {
      showMsg(err instanceof cloud.OfflineError
        ? 'Keine Verbindung zum Server. Bitte später erneut versuchen.'
        : err.message);
      fUser.value = cloud.currentUser()?.email ?? '';
    })
    .finally(() => { submitBtn.disabled = false; });
} else {
  fUser.focus();
}


/* ------------------------- Rückgängig und Verlauf ------------------------- */

// Einen früheren Stand zurückholen. Der aktuelle wird vorher selbst
// aufgehoben - so ist auch das Wiederherstellen wieder rückgängig zu machen.
function standZurueckholen(eintrag) {
  const uid = cloud.currentUser()?.id;
  versionen.ablegen(uid, store.data, 'vor dem Wiederherstellen');
  store.data = migrate(eintrag.data);
  waechter?.zuruecksetzen(store.data);
  store.commit({ silent: true });
  rebuildAll();
}

let toastTimer = null;

function zeigeRueckgaengig(anzahl) {
  const uid = cloud.currentUser()?.id;
  const liste = versionen.lesen(uid);
  const vorher = liste[liste.length - 1];
  if (!vorher) return;
  zeigeToast(anzahl === 1 ? '1 Eintrag gelöscht.' : `${anzahl} Einträge gelöscht.`,
    { text: 'Rückgängig', tun: () => standZurueckholen(vorher) }, 15000);
}

function zeigeToast(text, aktion = null, dauer = 6000) {
  let toast = $('#toast');
  if (!toast) {
    toast = el('div', { id: 'toast', class: 'toast', role: 'status' });
    document.body.appendChild(toast);
  }
  clear(toast);
  toast.appendChild(el('span', {}, text));

  if (aktion) {
    const knopf = el('button', { type: 'button', class: 'toast-knopf' }, aktion.text);
    knopf.addEventListener('click', () => {
      toast.hidden = true;
      aktion.tun();
    });
    toast.appendChild(knopf);
  }

  const zu = el('button', { type: 'button', class: 'toast-zu', 'aria-label': 'Schließen' }, '×');
  zu.addEventListener('click', () => { toast.hidden = true; });
  toast.appendChild(zu);

  toast.hidden = false;
  // Lang genug stehen lassen, um den Schreck zu verdauen und zu reagieren.
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, dauer);
}

const GRUENDE = {
  anmeldung: 'beim Anmelden',
  'vor dem Löschen': 'vor dem Löschen',
  zwischenstand: 'Zwischenstand',
  'vor dem Einspielen': 'vor dem Einspielen einer Sicherung',
  'vor dem Zurücksetzen': 'vor dem Zurücksetzen',
  'vor dem Wiederherstellen': 'vor dem Wiederherstellen',
  'vor dem Abgleich': 'vor dem Abgleich mit einem anderen Gerät',
  'nicht hochgeladen': 'war nicht hochgeladen worden',
};

function zeigeVersionen() {
  const uid = cloud.currentUser()?.id;
  const liste = versionen.lesen(uid).slice().reverse();

  const huelle = el('div', { class: 'dialog-huelle', role: 'dialog', 'aria-modal': 'true' });
  const box = el('div', { class: 'dialog versionen' });
  huelle.appendChild(box);

  const kopf = el('div', { class: 'dialog-kopf' });
  kopf.appendChild(el('h2', {}, 'Frühere Stände'));
  const zu = el('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Schließen' }, '×');
  zu.addEventListener('click', () => huelle.remove());
  kopf.appendChild(zu);
  box.appendChild(kopf);

  box.appendChild(el('p', { class: 'feld-hinweis' },
    'Vor jedem Löschen und bei jeder Anmeldung hebt dieses Gerät den Stand auf, '
    + 'dazu höchstens alle zehn Minuten einen Zwischenstand. Wiederherstellen '
    + 'lässt sich selbst wieder rückgängig machen.'));
  box.appendChild(el('p', { class: 'feld-hinweis' },
    `Jetzt: ${versionen.zusammenfassung(store.data)}`));

  if (!liste.length) {
    box.appendChild(el('p', { class: 'empty' }, 'Auf diesem Gerät gibt es noch keine früheren Stände.'));
  }

  const zeilen = el('div', { class: 'versionen-liste' });
  for (const eintrag of liste) {
    const zeile = el('div', { class: 'versionen-zeile' });
    const text = el('div', { class: 'versionen-text' });
    text.append(
      el('strong', {}, new Date(eintrag.at).toLocaleString('de-DE', {
        weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
      })),
      el('span', { class: 'versionen-grund' }, GRUENDE[eintrag.grund] ?? eintrag.grund),
      el('span', { class: 'versionen-inhalt' }, versionen.zusammenfassung(eintrag.data)),
    );
    const knopf = el('button', { type: 'button', class: 'btn btn-ghost btn-sm' }, 'Wiederherstellen');
    knopf.addEventListener('click', () => {
      if (!window.confirm('Diesen Stand wiederherstellen? Der jetzige wird vorher aufgehoben.')) return;
      standZurueckholen(eintrag);
      huelle.remove();
    });
    zeile.append(text, knopf);
    zeilen.appendChild(zeile);
  }
  box.appendChild(zeilen);

  huelle.addEventListener('click', ev => { if (ev.target === huelle) huelle.remove(); });
  document.body.appendChild(huelle);
}
