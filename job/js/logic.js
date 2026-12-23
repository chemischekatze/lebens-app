// Reine Logik der Job-App (ohne DOM) – testbar mit `npm test`.
import { scoreJob } from './auto.js';
export const APP_VERSION = '1.2.1';

export const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => ymd(new Date());
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const fmtDate = (s) => (/^\d{4}-\d{2}-\d{2}/.test(s || '') ? `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(0, 4)}` : String(s || ''));
export const daysBetween = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000);

/* ---------- Voreinstellungen ---------- */
export const DEFAULT_ROLES = [
  'Medical Advisor / Medical Manager (Medical Affairs)',
  'Medical Science Liaison (MSL), gern Ortho/Trauma, Osteologie, Schmerz, Hämostaseologie/Thrombose, Wundversorgung, Infektiologie',
  'Arzneimittelsicherheit / Pharmacovigilance Physician, Drug Safety Physician',
  'Clinical Research Physician / Clinical Development / Medical Monitor (Pharma & CRO)',
  'Medical Affairs / Clinical Affairs bei Medizintechnik (Trauma-Implantate, Orthopädie)',
  'Ärztlicher Gutachter (Medizinischer Dienst, Versicherungen, Berufsgenossenschaft)',
  'Medical Writer, Medical Information, Market Access / HTA mit ärztlichem Profil',
  'Ärztliche Rollen in Digital Health / Telemedizin',
].join('\n');

export const DEFAULT_COMPANIES = [
  'Roche', 'Sanofi', 'Novartis', 'Bayer', 'Boehringer Ingelheim', 'Pfizer', 'MSD', 'AbbVie',
  'AstraZeneca', 'GSK', 'Merck KGaA', 'Novo Nordisk', 'Eli Lilly', 'Bristol Myers Squibb', 'Takeda',
  'Johnson & Johnson Innovative Medicine', 'Amgen', 'Gilead', 'Daiichi Sankyo', 'UCB', 'Grünenthal',
  'Biogen', 'Ipsen', 'Servier', 'Viatris', 'STADA',
  'DePuy Synthes (J&J MedTech)', 'Stryker', 'Zimmer Biomet', 'Smith+Nephew', 'B. Braun / Aesculap', 'Medtronic',
  'IQVIA', 'ICON', 'Parexel', 'Syneos Health', 'Fortrea',
].join('\n');

export const DEFAULT_PORTALS = [
  'StepStone', 'Indeed', 'LinkedIn Jobs', 'XING Jobs', 'Bundesagentur für Arbeit (Jobbörse)',
  'Deutsches Ärzteblatt Stellenmarkt (aerztestellen.de)', 'praktischArzt', 'Medi-Jobs', 'Hogrefe/Pharmajobs (pharmajobs.de)',
  'Glassdoor', 'Medizinischer Dienst (Karriereseiten)', 'jobs.ch / karriere.at (falls DACH gewünscht)',
].join('\n');

export const STATUSES = [
  ['neu', 'Neu', ''], ['gemerkt', 'Gemerkt', 'blue'], ['entwurf', 'Entwurf', 'warn'], ['beworben', 'Beworben', 'good'],
  ['gespraech', 'Gespräch', 'good'], ['zusage', 'Zusage 🎉', 'good'], ['absage', 'Absage', 'bad'], ['verworfen', 'Verworfen', ''],
];
export const STATUS_LABEL = Object.fromEntries(STATUSES.map(([k, l]) => [k, l]));
export const STATUS_CLS = Object.fromEntries(STATUSES.map(([k, , c]) => [k, c]));
export const HO_LABEL = { remote: 'Remote', teilweise: 'Teil-Homeoffice', nein: 'Vor Ort', unbekannt: 'HO unklar' };

export function defaultState() {
  return {
    v: 1,
    createdAt: today(),
    profile: {
      name: '', titel: '', strasse: '', plzOrt: '', telefon: '', email: '',
      erfahrung: '1,5 Jahre Weiterbildung Orthopädie und Unfallchirurgie (Assistenzarzt)', facharzt: false,
      extras: '', cvText: '', cvPdf: null, eintritt: 'nach Absprache unter Berücksichtigung meiner Kündigungsfrist',
    },
    search: {
      wunschgehalt: 100000, homeoffice: 'teilweise', regionen: 'Deutschland (bundesweit), remote',
      rollen: DEFAULT_ROLES, firmen: DEFAULT_COMPANIES, portale: DEFAULT_PORTALS, ausschluss: '',
      lastRun: null,
    },
    filter: { minMatch: 50, hoOnly: false, minSalary: 0, sort: 'match', q: '', ohneFacharzt: true },
    auto: { stand: '', geprueft: 0, quellen: [], neu: 0, fehler: '' },
    settings: { apiKey: '', lockEnabled: false, autoLockMin: 5 },
    jobs: [],
  };
}

export function migrate(s) {
  const d = defaultState();
  if (!s || typeof s !== 'object') return d;
  for (const k of Object.keys(d)) {
    if (s[k] === undefined) s[k] = d[k];
    else if (d[k] && typeof d[k] === 'object' && !Array.isArray(d[k]) && s[k] && typeof s[k] === 'object' && !Array.isArray(s[k])) {
      for (const kk of Object.keys(d[k])) if (s[k][kk] === undefined) s[k][kk] = d[k][kk];
    }
  }
  if (!Array.isArray(s.jobs)) s.jobs = [];
  s.v = 1;
  return s;
}

/* ---------- Hilfen ---------- */
// Repariert typische Fehler beim Kopieren aus der Claude-App: echte Zeilenumbrüche/Tabs in Strings, typografische Anführungszeichen um Keys.
export function repairJson(t) {
  let out = ''; let inStr = false; let esc = false;
  for (const ch of String(t)) {
    if (inStr) {
      if (esc) { out += ch; esc = false; continue; }
      if (ch === '\\') { out += ch; esc = true; continue; }
      if (ch === '"') { inStr = false; out += ch; continue; }
      if (ch === '\n') { out += '\\n'; continue; }
      if (ch === '\r') continue;
      if (ch === '\t') { out += '\\t'; continue; }
      out += ch;
    } else {
      if (ch === '"') inStr = true;
      out += ch;
    }
  }
  return out.replace(/,\s*([}\]])/g, '$1');
}

export function extractJson(text) {
  if (!text) return null;
  const t = String(text).replace(/\u00a0/g, ' ');
  const candidates = [];
  const fences = [...t.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)].map((m) => m[1]);
  candidates.push(...fences.reverse());
  const a = t.indexOf('{'); const b = t.lastIndexOf('}');
  if (a >= 0 && b > a) candidates.push(t.slice(a, b + 1));
  for (const c of candidates) { try { return JSON.parse(c); } catch { /* weiter */ } }
  for (const c of candidates) { try { return JSON.parse(repairJson(c)); } catch { /* weiter */ } }
  return null;
}

export const lines = (txt) => String(txt || '').split(/\n|;/).map((x) => x.trim()).filter(Boolean);
export const safeUrl = (u) => (/^https?:\/\/[^\s]+$/i.test(String(u || '').trim()) ? String(u).trim() : '');
const str = (v, max = 400) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

export function parseSalary(v) {
  if (typeof v === 'number' && isFinite(v)) return v > 0 && v < 1000 ? Math.round(v * 1000) : Math.round(v);
  const s = String(v || '').toLowerCase().replace(/\s/g, '');
  const m = s.match(/(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)(k|tsd|t€)?/);
  if (!m) return null;
  let n = m[1];
  if (/^\d{1,3}([.,]\d{3})+$/.test(n)) n = n.replace(/[.,]/g, ''); else n = n.replace(',', '.');
  let x = parseFloat(n);
  if (!isFinite(x) || x <= 0) return null;
  if (m[2] || x < 1000) x *= 1000;
  return Math.round(x);
}

const normKey = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/\(m\/w\/d\)|\(w\/m\/d\)|\(all genders?\)|\(d\/f\/m\)|\(m\/f\/d\)/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
export function jobKey(j) {
  const u = safeUrl(j.url);
  const urlKey = u ? u.replace(/^https?:\/\/(www\.)?/i, '').replace(/[?#].*$/, '').replace(/\/$/, '').toLowerCase() : '';
  return { urlKey, tKey: normKey(j.firma) + '|' + normKey(j.titel) };
}

const HO = ['remote', 'teilweise', 'nein', 'unbekannt'];
export function normalizeJob(r, date = today()) {
  if (!r || typeof r !== 'object') return null;
  const titel = str(r.titel || r.title, 160); const firma = str(r.firma || r.company, 100);
  const url = safeUrl(r.url);
  if (!titel || !firma || !url) return null; // ohne echte Quelle keine Stelle
  let ho = String(r.homeoffice || '').toLowerCase();
  if (!HO.includes(ho)) ho = /remote|vollst/.test(ho) ? 'remote' : /teil|hybrid|mobil/.test(ho) ? 'teilweise' : 'unbekannt';
  const est = parseSalary(r.gehaltSchaetzung);
  return {
    id: uid(), titel, firma, ort: str(r.ort || r.location, 120), homeoffice: ho,
    gehalt: str(r.gehalt, 120), gehaltSchaetzung: est, url, quelle: str(r.quelle, 60),
    datum: str(r.datum, 30), beschreibung: str(r.beschreibung, 900),
    anforderungen: (Array.isArray(r.anforderungen) ? r.anforderungen : []).map((x) => str(x, 200)).filter(Boolean).slice(0, 10),
    match: Math.max(0, Math.min(100, Math.round(+r.match || 0))), begruendung: str(r.begruendung, 500),
    bewerbungsweg: ['portal', 'email'].includes(r.bewerbungsweg) ? r.bewerbungsweg : 'unbekannt',
    kontaktEmail: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(r.kontaktEmail || '').trim()) ? String(r.kontaktEmail).trim() : '',
    facharzt: ['pflicht', 'wunsch', 'nein'].includes(r.facharzt) ? r.facharzt : 'unbekannt',
    volltext: String(r.volltext || '').slice(0, 3000), auto: !!r.auto, geprueft: r.geprueft === true,
    fakten: r.auto ? { rolle: r.rolle || '', arzt: !!r.arzt, ortho: !!r.ortho, klinik: !!r.klinik, jahre: +r.jahre || 0 } : null,
    found: date, status: 'neu', app: null, appliedAt: null, notes: '',
  };
}

// Neue Treffer einsortieren; Dubletten (gleiche URL oder gleiche Firma+Titel) werden aktualisiert statt doppelt angelegt.
export function mergeJobs(existing, incoming, date = today()) {
  const items = existing.slice(); let added = 0; let updated = 0;
  for (const raw of incoming) {
    const j = normalizeJob(raw, date); if (!j) continue;
    const k = jobKey(j);
    const hit = items.find((x) => { const kx = jobKey(x); return (k.urlKey && kx.urlKey === k.urlKey) || kx.tKey === k.tKey; });
    if (hit) {
      for (const f of ['ort', 'gehalt', 'beschreibung', 'begruendung', 'datum', 'kontaktEmail']) if (!hit[f] && j[f]) hit[f] = j[f];
      if (hit.homeoffice === 'unbekannt' && j.homeoffice !== 'unbekannt') hit.homeoffice = j.homeoffice;
      if (!hit.gehaltSchaetzung && j.gehaltSchaetzung) hit.gehaltSchaetzung = j.gehaltSchaetzung;
      if (!hit.anforderungen?.length && j.anforderungen.length) hit.anforderungen = j.anforderungen;
      if (j.facharzt !== 'unbekannt') hit.facharzt = j.facharzt;
      if (j.auto) hit.geprueft = j.geprueft;
      if (j.volltext) hit.volltext = j.volltext;
      if (hit.auto && j.auto) { hit.match = j.match; hit.begruendung = j.begruendung; }
      hit.lastSeen = date; updated++;
    } else { items.unshift(j); added++; }
  }
  return { items: prune(items, date), added, updated };
}

// Alte, nie angefasste Treffer aufräumen, damit der Gerätespeicher nicht vollläuft.
export function prune(items, date = today(), max = 300) {
  let out = items.filter((j) => !(['neu', 'verworfen'].includes(j.status) && daysBetween(j.lastSeen || j.found, date) > 60));
  if (out.length > max) {
    const keep = out.filter((j) => !['neu', 'verworfen'].includes(j.status));
    const rest = out.filter((j) => ['neu', 'verworfen'].includes(j.status)).slice(0, Math.max(0, max - keep.length));
    out = out.filter((j) => keep.includes(j) || rest.includes(j));
  }
  return out;
}

export const salaryOf = (j) => parseSalary(j.gehalt) || j.gehaltSchaetzung || null;

export function filterJobs(items, f = {}) {
  const q = normKey(f.q || '');
  let out = items.filter((j) => {
    if (j.status === 'verworfen' && f.status !== 'verworfen') return false;
    if (f.status && j.status !== f.status) return false;
    if (j.quelle !== 'manuell' && (+f.minMatch || 0) > j.match) return false;
    if (f.ohneFacharzt && j.facharzt === 'pflicht' && j.status === 'neu') return false;
    if (f.hoOnly && !['remote', 'teilweise'].includes(j.homeoffice)) return false;
    if (+f.minSalary) { const s = salaryOf(j); if (s && s < +f.minSalary) return false; }
    if (q && !normKey(`${j.titel} ${j.firma} ${j.ort} ${j.beschreibung}`).includes(q)) return false;
    return true;
  });
  const by = { match: (a, b) => b.match - a.match, neu: (a, b) => (a.found < b.found ? 1 : a.found > b.found ? -1 : b.match - a.match), gehalt: (a, b) => (salaryOf(b) || 0) - (salaryOf(a) || 0) }[f.sort || 'match'];
  return out.sort(by);
}

export const fmtEuro = (n) => (n ? Math.round(n / 1000) + ' T€' : '');

/* ---------- Bewerbung ---------- */
export function mailtoUrl(to, subject, body) {
  const q = [];
  if (subject) q.push('subject=' + encodeURIComponent(subject));
  if (body) q.push('body=' + encodeURIComponent(body));
  return 'mailto:' + encodeURIComponent(String(to || '').trim()).replace(/%40/g, '@') + (q.length ? '?' + q.join('&') : '');
}

export const fileSafe = (s) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'Bewerbung';

export function letterDate(date = today(), ort = '') {
  const place = String(ort || '').replace(/^\d{4,5}\s*/, '').trim();
  return (place ? place + ', ' : '') + fmtDate(date);
}

export function fullName(p) { return [p.titel, p.name].map((x) => String(x || '').trim()).filter(Boolean).join(' '); }

// Bausteine für das PDF-Anschreiben (DIN-5008-nah)
export function letterParts(profile, app, date = today()) {
  const sender = [fullName(profile), profile.strasse, profile.plzOrt, [profile.telefon, profile.email].filter(Boolean).join(' · ')].map((x) => String(x || '').trim()).filter(Boolean);
  const e = app.empfaenger || {};
  const recipient = [e.firma, e.person, ...(Array.isArray(e.adresse) ? e.adresse : lines(e.adresse))].map((x) => String(x || '').trim()).filter(Boolean);
  return {
    sender, recipient, date: letterDate(date, profile.plzOrt), subject: app.betreff || '',
    salutation: app.anrede || 'Sehr geehrte Damen und Herren,',
    body: String(app.anschreiben || '').split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean),
    closing: app.gruss || 'Mit freundlichen Grüßen', name: fullName(profile),
    enclosure: app.anlagen || 'Anlagen: Lebenslauf, Zeugnisse',
  };
}

/* ---------- Bewerbung aus KI-Antwort ---------- */
const arr = (v) => (Array.isArray(v) ? v.map((x) => String(x)).filter(Boolean).slice(0, 10) : []);
const isMail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || '').trim());
export function normalizeApp(j, job) {
  if (!j || typeof j !== 'object' || !j.anschreiben) return null;
  return {
    betreff: String(j.betreff || `Bewerbung als ${job.titel}`), anrede: String(j.anrede || 'Sehr geehrte Damen und Herren,'),
    anschreiben: String(j.anschreiben).replace(/\r/g, ''), gruss: String(j.gruss || 'Mit freundlichen Grüßen'), anlagen: String(j.anlagen || 'Anlagen: Lebenslauf, Zeugnisse'),
    empfaenger: { firma: String(j.empfaenger?.firma || job.firma), person: String(j.empfaenger?.person || ''), adresse: arr(j.empfaenger?.adresse) },
    emailAn: isMail(j.emailAn) ? String(j.emailAn).trim() : (job.kontaktEmail || ''),
    emailBetreff: String(j.emailBetreff || j.betreff || ''), emailText: String(j.emailText || ''),
    bewerbungsweg: ['portal', 'email'].includes(j.bewerbungsweg) ? j.bewerbungsweg : job.bewerbungsweg,
    portalUrl: safeUrl(j.portalUrl),
    gehaltsangabe: String(j.gehaltsangabe || ''), tipps: arr(j.tipps), luecken: arr(j.luecken), cvTipps: arr(j.cvTipps),
    updated: new Date().toISOString(),
  };
}

export function attachApp(job, app) {
  job.app = app;
  if (['neu', 'gemerkt'].includes(job.status)) job.status = 'entwurf';
  if (app.emailAn && !job.kontaktEmail) job.kontaktEmail = app.emailAn;
}

// Antwort aus der Claude-App einlesen: Stellenliste, mehrere Bewerbungen oder eine einzelne Bewerbung.
// contextId: aktuell geöffnete Stelle (für Antworten ohne id).
export function applyAnswer(state, text, contextId = null, date = today()) {
  const j = extractJson(text);
  if (!j) return { error: 'Kein lesbares JSON gefunden. Bitte die komplette Antwort von Claude (inkl. ```json-Block) kopieren.' };
  if (Array.isArray(j.jobs)) {
    const m = mergeJobs(state.jobs, j.jobs, date); state.jobs = m.items;
    return { type: 'jobs', added: m.added, updated: m.updated };
  }
  const list = Array.isArray(j.bewerbungen) ? j.bewerbungen : Array.isArray(j) ? j : j.anschreiben ? [j] : null;
  if (!list) return { error: 'Die Antwort enthält weder Stellen noch Bewerbungen.' };
  let done = 0; const missing = [];
  for (const a of list) {
    const job = state.jobs.find((x) => x.id === a?.id) || (list.length === 1 && contextId ? state.jobs.find((x) => x.id === contextId) : null);
    if (!job) { missing.push(a?.id || '?'); continue; }
    const app = normalizeApp(a, job); if (!app) { missing.push(job.titel); continue; }
    attachApp(job, app); done++;
  }
  return done ? { type: 'apps', done, missing } : { error: 'Keine Bewerbung konnte einer Stelle zugeordnet werden.' };
}

/* ---------- Gratis-Suchlinks (ohne KI) ---------- */
const PORTAL_SITES = [['StepStone', 'stepstone.de'], ['Indeed', 'de.indeed.com'], ['LinkedIn', 'linkedin.com/jobs'], ['XING', 'xing.com/jobs'], ['Arbeitsagentur', 'arbeitsagentur.de/jobsuche'], ['Ärzteblatt', 'aerztestellen.aerzteblatt.de'], ['praktischArzt', 'praktischarzt.de']];
const gsearch = (q) => 'https://www.google.com/search?q=' + encodeURIComponent(q);
export function searchLinks(s) {
  const roles = ['"Medical Advisor"', '"Medical Science Liaison"', '"Drug Safety" Arzt', '"Medical Manager"', '"Clinical Research Physician"'];
  const ho = s.search.homeoffice === 'egal' ? '' : ' (Homeoffice OR remote OR hybrid)';
  const roleQ = '(' + roles.join(' OR ') + ')';
  return {
    portale: PORTAL_SITES.map(([n, site]) => [n, gsearch(`site:${site} ${roleQ}${ho}`)]),
    firmen: lines(s.search.firmen).map((f) => [f, gsearch(`${f} Karriere Stellenangebot ${roleQ} Deutschland`)]),
  };
}

// Link, der die Claude-App/claude.ai mit vorausgefülltem Auftrag öffnet (bei sehr langen Aufträgen nur ohne Text – dann einfügen).
export function claudeLink(prompt, max = 7000) {
  const q = encodeURIComponent(prompt);
  return q.length <= max ? 'https://claude.ai/new?q=' + q : 'https://claude.ai/new';
}

// Stelle manuell anlegen (z. B. Link aus StepStone kopiert)
export function manualJob(state, { titel, firma, url, ort = '' }, date = today()) {
  const m = mergeJobs(state.jobs, [{ titel, firma, url, ort, homeoffice: 'unbekannt', match: 0, quelle: 'manuell' }], date);
  state.jobs = m.items;
  const j = state.jobs.find((x) => x.url === safeUrl(url));
  if (j && j.status === 'neu') j.status = 'gemerkt';
  return m.added ? j : null;
}

/* ---------- Automatische Suche: Tagesliste übernehmen ---------- */
export function applyFeed(state, feed, date = today()) {
  if (!feed || !Array.isArray(feed.jobs)) throw new Error('Liste nicht lesbar');
  const incoming = feed.jobs.map((j) => ({ ...j, ...scoreJob(j, state), auto: true, bewerbungsweg: 'unbekannt', beschreibung: '' }));
  const m = mergeJobs(state.jobs, incoming, date);
  // Nicht mehr gelistete automatische Treffer: unbearbeitete entfernen, bearbeitete nur markieren.
  const urls = new Set(incoming.map((j) => jobKey(j).urlKey)); const keys = new Set(incoming.map((j) => jobKey(j).tKey));
  state.jobs = m.items.filter((j) => {
    if (!j.auto) return true;
    const k = jobKey(j); j.weg = !urls.has(k.urlKey) && !keys.has(k.tKey);
    return !(j.weg && j.status === 'neu');
  });
  state.auto = { stand: feed.stand || '', geprueft: Date.now(), quellen: Array.isArray(feed.quellen) ? feed.quellen : [], neu: m.added, fehler: '' };
  return m.added;
}

// Nach Profiländerung (z. B. Homeoffice-Wunsch) automatische Treffer neu bewerten
export function rescore(state) {
  for (const j of state.jobs) if (j.auto) Object.assign(j, scoreJob({ ...j, ...j.fakten }, state));
}
