// Anmeldung und Datenablage über Supabase, direkt per fetch.
// Bewusst ohne SDK, damit die App weiterhin ohne Build-Schritt auskommt.

const BASE = 'https://vgzztystyczebvoytdqf.supabase.co';
// Publishable Key: gehört in den Client und darf öffentlich sein. Den Schutz
// leisten die Row-Level-Security-Regeln der Tabelle, nicht dieser Schlüssel.
const KEY = 'sb_publishable_PjU5xYAL6ux764K8tGJ53A_rRtXR63C';
const TABLE = 'finanzen';
const SESSION_KEY = 'finanzsankey.session';

export class AuthError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AuthError';
  }
}

export class OfflineError extends Error {
  constructor() {
    super('Keine Verbindung zum Server.');
    this.name = 'OfflineError';
  }
}

/** Der Stand in der Cloud ist neuer als der, auf dem die Änderung beruht. */
export class KonfliktError extends Error {
  constructor() {
    super('Die Daten wurden inzwischen auf einem anderen Gerät geändert.');
    this.name = 'KonfliktError';
  }
}

let session = null;

export function restoreSession() {
  try {
    session = JSON.parse(localStorage.getItem(SESSION_KEY));
  } catch {
    session = null;
  }
  return session;
}

function keepSession(next) {
  session = next;
  if (next) localStorage.setItem(SESSION_KEY, JSON.stringify(next));
  else localStorage.removeItem(SESSION_KEY);
}

export function currentUser() {
  return session?.user ?? null;
}

function toSession(json) {
  if (!json?.access_token) return null;
  return {
    access_token: json.access_token,
    refresh_token: json.refresh_token,
    expires_at: json.expires_at ?? Math.floor(Date.now() / 1000) + (json.expires_in ?? 3600),
    user: { id: json.user?.id, email: json.user?.email },
  };
}

// Supabase meldet Fehler englisch und teils kryptisch - hier das, was wirklich
// vorkommt, auf verständliche Sätze abbilden.
function authMessage(json, status) {
  const code = json?.error_code ?? json?.code ?? '';
  const raw = String(json?.msg ?? json?.error_description ?? json?.message ?? '');
  const map = {
    invalid_credentials: 'E-Mail oder Passwort stimmt nicht.',
    user_already_exists: 'Für diese E-Mail gibt es schon ein Konto. Wechsle zu „Anmelden“.',
    email_exists: 'Für diese E-Mail gibt es schon ein Konto. Wechsle zu „Anmelden“.',
    weak_password: 'Das Passwort ist zu kurz – mindestens 6 Zeichen.',
    email_address_invalid: 'Diese E-Mail-Adresse sieht nicht gültig aus.',
    validation_failed: 'Bitte E-Mail und Passwort ausfüllen.',
    over_request_rate_limit: 'Zu viele Versuche. Bitte eine Minute warten.',
    over_email_send_rate_limit: 'Zu viele E-Mails angefordert. Bitte später erneut versuchen.',
    same_password: 'Das ist dein bisheriges Passwort. Bitte ein anderes wählen.',
    email_not_confirmed: 'Die E-Mail-Adresse ist noch nicht bestätigt.',
  };
  if (map[code]) return map[code];
  if (/invalid login credentials/i.test(raw)) return map.invalid_credentials;
  if (/already registered/i.test(raw)) return map.user_already_exists;
  if (/password should be at least/i.test(raw)) return map.weak_password;
  if (status === 404) return 'Die Datentabelle fehlt im Supabase-Projekt. Das SQL aus der Einrichtung wurde noch nicht ausgeführt.';
  return raw || `Unerwarteter Fehler (${status}).`;
}

async function post(path, body, { method = 'POST', token = null } = {}) {
  let res;
  try {
    res = await fetch(`${BASE}/auth/v1/${path}`, {
      method,
      headers: {
        apikey: KEY,
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new OfflineError();
  }
  const json = await res.json().catch(() => ({}));
  // Ein Aussetzer des Servers sagt nichts über die Anmeldung aus.
  if (res.status >= 500) throw new OfflineError();
  if (!res.ok) {
    const fehler = new AuthError(authMessage(json, res.status));
    fehler.status = res.status;
    throw fehler;
  }
  return json;
}

export async function signUp(email, password) {
  const json = await post('signup', { email, password });
  const next = toSession(json);
  if (!next) {
    throw new AuthError(
      'Das Konto wurde angelegt, muss aber erst per E-Mail bestätigt werden. '
      + 'Schau in dein Postfach – oder schalte in Supabase unter Authentication → Email die Bestätigung ab.');
  }
  keepSession(next);
  return next;
}

export async function signIn(email, password) {
  const json = await post('token?grant_type=password', { email, password });
  const next = toSession(json);
  if (!next) throw new AuthError('Anmeldung fehlgeschlagen.');
  keepSession(next);
  return next;
}

// Der Link in der E-Mail soll wieder hierher führen. Supabase hält sich nur
// daran, wenn die Adresse dort unter „Redirect URLs“ freigegeben ist.
export async function requestPasswordReset(email) {
  const zurueck = encodeURIComponent(window.location.origin + window.location.pathname);
  await post(`recover?redirect_to=${zurueck}`, { email });
}

/**
 * Wertet aus, was der Link aus der Passwort-E-Mail an die Adresse hängt.
 * Liefert null, wenn es kein solcher Link ist, sonst { fehler } oder { link }.
 */
export function leseRuecksetzLink(hash) {
  const p = new URLSearchParams(String(hash).replace(/^#/, ''));
  if (p.get('error') || p.get('error_code')) {
    return { fehler: 'Der Link ist abgelaufen oder wurde schon benutzt. Fordere unten einen neuen an.' };
  }
  if (p.get('type') !== 'recovery' || !p.get('access_token')) return null;
  let email = '';
  try {
    const teil = p.get('access_token').split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    email = JSON.parse(atob(teil)).email ?? '';
  } catch { /* nur zur Anzeige, geht auch ohne */ }
  return {
    link: {
      email,
      access_token: p.get('access_token'),
      refresh_token: p.get('refresh_token'),
      expires_in: Number(p.get('expires_in')) || 3600,
    },
  };
}

/** Neues Passwort setzen. Danach ist man damit auch gleich angemeldet. */
export async function setzeNeuesPasswort(link, password) {
  let user;
  try {
    user = await post('user', { password }, { method: 'PUT', token: link.access_token });
  } catch (err) {
    if (err.status === 401 || err.status === 403) {
      throw new AuthError('Der Link ist abgelaufen. Fordere bitte einen neuen an.');
    }
    throw err;
  }
  keepSession(toSession({ ...link, user }));
}

export function signOut() {
  const token = session?.access_token;
  keepSession(null);
  if (token) {
    fetch(`${BASE}/auth/v1/logout`, {
      method: 'POST',
      headers: { apikey: KEY, Authorization: `Bearer ${token}` },
    }).catch(() => {});
  }
}

// Zugriffstoken laufen nach einer Stunde ab; rechtzeitig erneuern, sonst
// scheitert mitten im Tippen der nächste Speichervorgang.
const laeuftAb = s => Math.floor(Date.now() / 1000) >= s.expires_at - 60;
let erneuerung = null;

async function freshToken() {
  if (!session) throw new AuthError('Nicht angemeldet.');
  if (!laeuftAb(session)) return session.access_token;

  // Ein zweiter offener Tab hat vielleicht schon erneuert. Jeder
  // Erneuerungsschlüssel gilt nur einmal, der alte würde beide abmelden.
  try {
    const andere = JSON.parse(localStorage.getItem(SESSION_KEY));
    if (andere?.user?.id === session.user.id && !laeuftAb(andere)) {
      session = andere;
      return session.access_token;
    }
  } catch { /* dann eben selbst erneuern */ }

  erneuerung ??= erneuere().finally(() => { erneuerung = null; });
  return erneuerung;
}

async function erneuere() {
  let json;
  try {
    json = await post('token?grant_type=refresh_token', { refresh_token: session.refresh_token });
  } catch (err) {
    if (err instanceof OfflineError || err.status === 429) throw new OfflineError();
    keepSession(null);
    throw new AuthError('Die Sitzung ist abgelaufen. Bitte neu anmelden.');
  }
  const next = toSession(json);
  if (!next) {
    keepSession(null);
    throw new AuthError('Die Sitzung ist abgelaufen. Bitte neu anmelden.');
  }
  keepSession(next);
  return next.access_token;
}

async function rest(path, { method = 'GET', body, headers } = {}) {
  const inhalt = body === undefined ? undefined : JSON.stringify(body);
  const token = await freshToken();
  let res;
  try {
    res = await fetch(`${BASE}/rest/v1/${path}`, {
      method,
      headers: {
        apikey: KEY,
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...headers,
      },
      body: inhalt,
      // Wird die Seite gerade verlassen, soll das Speichern trotzdem noch
      // ankommen. Browser erlauben das nur bis 64 KB.
      keepalive: document.visibilityState === 'hidden' && (inhalt?.length ?? 0) < 50000,
    });
  } catch {
    throw new OfflineError();
  }
  if (res.status === 401) {
    keepSession(null);
    throw new AuthError('Die Sitzung ist abgelaufen. Bitte neu anmelden.');
  }
  if (!res.ok) {
    const json = await res.json().catch(() => ({}));
    const fehler = new Error(authMessage(json, res.status));
    fehler.status = res.status;
    throw fehler;
  }
  if (res.status === 204) return null;
  return res.json().catch(() => null);
}

/** Daten samt Zeitstempel, oder null für ein neues Konto. */
export async function loadData() {
  const rows = await rest(`${TABLE}?select=data,updated_at`);
  const zeile = rows?.[0];
  return zeile?.data ? { data: zeile.data, stand: zeile.updated_at } : null;
}

/** Nur der Zeitstempel - billig genug, um regelmäßig nachzusehen. */
export async function loadStand() {
  const rows = await rest(`${TABLE}?select=updated_at`);
  return rows?.[0]?.updated_at ?? null;
}

/**
 * Speichert nur, wenn in der Cloud noch der Stand liegt, den wir kennen.
 * Sonst KonfliktError, statt fremde Änderungen zu überschreiben.
 * Gibt den neuen Zeitstempel zurück.
 */
export async function saveData(data, stand) {
  const zeile = { data, updated_at: new Date().toISOString() };
  const headers = { Prefer: 'return=representation' };
  const id = session?.user?.id;
  let rows;
  if (stand === null) {
    try {
      rows = await rest(`${TABLE}?select=updated_at`, {
        method: 'POST', headers, body: { user_id: id, ...zeile },
      });
    } catch (err) {
      if (err.status === 409) throw new KonfliktError();
      throw err;
    }
  } else {
    rows = await rest(
      `${TABLE}?user_id=eq.${id}&updated_at=eq.${encodeURIComponent(stand)}&select=updated_at`,
      { method: 'PATCH', headers, body: zeile });
  }
  if (!rows?.length) throw new KonfliktError();
  return rows[0].updated_at;
}

// Letzter Stand lokal, damit ein Serverausfall mitten im Tippen keine
// Eingaben kostet. Wird beim nächsten erfolgreichen Speichern überflüssig.
const backupKey = () => `finanzsankey.backup.${session?.user?.id}`;

// `basis` und `stand` sagen, worauf die Änderungen beruhen. Damit lassen sie
// sich beim nächsten Start sauber mit der Cloud zusammenführen.
export function writeBackup(data, { basis = null, stand = null } = {}) {
  if (!session) return;
  try {
    localStorage.setItem(backupKey(), JSON.stringify({ data, basis, stand, at: Date.now() }));
  } catch { /* Speicher voll oder gesperrt - kein Grund abzubrechen */ }
}

export function readBackup() {
  try {
    const b = JSON.parse(localStorage.getItem(backupKey()));
    return b?.data ? b : null;
  } catch {
    return null;
  }
}

export function clearBackup() {
  try {
    localStorage.removeItem(backupKey());
  } catch { /* egal */ }
}
