// Täglicher Suchlauf (GitHub Actions): Arbeitsagentur + Karriereseiten → jobs.json. Keine KI, keine persönlichen Daten.
import fs from 'node:fs';
import { analyze, stripHtml, isRelevantTitle } from '../js/auto.js';

const cfg = JSON.parse(fs.readFileSync(new URL('./suche.json', import.meta.url), 'utf8'));
const out = process.argv[2] || 'jobs.json';
const MAX_AGE = 90;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const today = new Date().toISOString().slice(0, 10);
const jobs = new Map(); const quellen = [];

async function getJson(url, opts = {}, versuche = 2) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(25000), headers: { accept: 'application/json', ...opts.headers } });
      if (!r.ok) {
        const e = new Error(`HTTP ${r.status} ${stripHtml(await r.text()).replace(/\s+/g, ' ').slice(0, 80)}`.trim()); e.status = r.status; e.wait = Math.min(15, +r.headers.get('retry-after') || 0) * 1000; throw e;
      }
      return await r.json();
    } catch (e) {
      if (i >= versuche - 1 || (e.status >= 400 && e.status < 500 && e.status !== 429)) throw e;
      await sleep(e.wait || (e.status === 429 ? 5000 : 1500) * (i + 1)); // Bremsen der Seiten respektieren
    }
  }
}
function add(j, text) {
  const volltext = stripHtml(text);
  jobs.set(j.url, { ...j, ...analyze(j.titel, volltext), volltext: volltext.slice(0, 3000) });
}

/* Bundesagentur für Arbeit */
const BA = 'https://rest.arbeitsagentur.de/jobboerse/jobsuche-service/pc/v4';
const BAH = { headers: { 'X-API-Key': 'jobboerse-jobsuche' } };
async function arbeitsagentur() {
  const found = new Map(); let fehler = '';
  for (const was of cfg.begriffe) {
    try {
      const r = await getJson(`${BA}/app/jobs?${new URLSearchParams({ was, angebotsart: 1, page: 1, size: 100, veroeffentlichtseit: MAX_AGE })}`, BAH);
      for (const s of r.stellenangebote || []) if (s.refnr && isRelevantTitle(s.titel || s.beruf)) found.set(s.refnr, s);
    } catch (e) { fehler = e.message; }
    await sleep(250);
  }
  let details = 0;
  for (const s of [...found.values()].slice(0, 400)) {
    let text = '';
    try {
      const d = await getJson(`${BA}/jobdetails/${encodeURIComponent(Buffer.from(s.refnr).toString('base64'))}`, BAH);
      text = d.stellenangebotsBeschreibung || d.stellenbeschreibung || ''; if (text) details++;
    } catch { /* ohne Volltext aufnehmen */ }
    add({ titel: s.titel || s.beruf, firma: s.arbeitgeber || 'unbekannt', ort: s.arbeitsort?.ort || '', url: `https://www.arbeitsagentur.de/jobsuche/jobdetail/${encodeURIComponent(s.refnr)}`, quelle: 'Arbeitsagentur', datum: s.aktuelleVeroeffentlichungsdatum || '' }, text);
    await sleep(120);
  }
  quellen.push({ name: 'Arbeitsagentur', ok: found.size > 0 || !fehler, anzahl: found.size, details, fehler });
}

/* Karriereseiten auf Workday-Basis */
async function workday([firma, tenant, wd, site]) {
  const host = `https://${tenant}.${wd}.myworkdayjobs.com`; const api = `${host}/wday/cxs/${tenant}/${site}`;
  const hits = new Map(); let n = 0;
  try {
    for (const searchText of cfg.workdayBegriffe) {
      const r = await getJson(`${api}/jobs`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ appliedFacets: {}, limit: 20, offset: 0, searchText }) });
      for (const p of r.jobPostings || []) if (p.externalPath && isRelevantTitle(p.title)) hits.set(p.externalPath, p);
      await sleep(1200);
    }
    for (const p of [...hits.values()].slice(0, 60)) {
      try {
        const i = (await getJson(api + p.externalPath)).jobPostingInfo || {};
        const orte = [i.location, ...(i.additionalLocations || [])].filter(Boolean).join(', ');
        if (!/germany|deutschland/i.test(`${i.country?.descriptor || ''} ${orte}`)) continue;
        add({ titel: i.title || p.title, firma, ort: orte.slice(0, 120), url: i.externalUrl || `${host}/${site}${p.externalPath}`, quelle: 'Karriereseite ' + firma, datum: i.startDate || '' }, i.jobDescription); n++;
      } catch { /* einzelne Anzeige überspringen */ }
      await sleep(700);
    }
    quellen.push({ name: firma, ok: true, anzahl: n });
  } catch (e) { quellen.push({ name: firma, ok: false, anzahl: n, fehler: e.message }); }
}

// Karriereseiten nacheinander: höflich und ohne die gemeinsame Bremse des Anbieters auszulösen
await Promise.all([arbeitsagentur(), (async () => { let gebremst = 0; for (const w of cfg.workday) {
  // Drei Firmen in Folge abgelehnt: Anbieter sperrt gerade – nicht weiter anklopfen, morgen neuer Versuch
  if (gebremst >= 3) { quellen.push({ name: w[0], ok: false, anzahl: 0, fehler: 'übersprungen (Anbieter bremst)' }); continue; }
  await workday(w); gebremst = /HTTP 429/.test(quellen.findLast((q) => q.name === w[0])?.fehler || '') ? gebremst + 1 : 0; await sleep(800);
} })()]);

// Bestes zuerst, reine Klinikstellen und irrelevante Treffer raus
const rang = (j) => (j.rolle ? 4 : 0) + (j.homeoffice !== 'unbekannt' ? 2 : 0) + (j.arzt ? 1 : 0) + (j.ortho ? 1 : 0) - (j.facharzt === 'pflicht' ? 4 : 0);
const list = [...jobs.values()].filter((j) => !j.klinik && (j.arzt || j.rolle)).sort((a, b) => rang(b) - rang(a) || (a.datum < b.datum ? 1 : -1)).slice(0, 250);
const ok = quellen.filter((q) => q.ok).length;
fs.writeFileSync(out, JSON.stringify({ v: 1, stand: new Date().toISOString(), quellen, jobs: list }));
const zahl = (f) => list.filter(f).length;
console.log(`::notice title=Ergebnis::${list.length} Stellen (${jobs.size} roh), Homeoffice ${zahl((j) => ['remote', 'teilweise'].includes(j.homeoffice))}, Facharzt Pflicht ${zahl((j) => j.facharzt === 'pflicht')}, mit Volltext ${zahl((j) => j.volltext)}, mit Gehalt ${zahl((j) => j.gehalt)}`);
console.log(`::notice title=Quellen::${quellen.map((q) => `${q.name}: ${q.ok ? q.anzahl : 'FEHLER ' + q.fehler}${q.details !== undefined ? ` (${q.details} Details${q.fehler ? ', ' + q.fehler : ''})` : ''}`).join(' | ')}`);
console.log(`::notice title=Beispiele::${list.slice(0, 25).map((j) => `${j.titel} – ${j.firma} [${j.facharzt}/${j.homeoffice}/${j.jahre}J]`).join(' | ').slice(0, 3500)}`);
if (!list.length) { console.log('::error::Keine Stellen gefunden – alte Liste bleibt bestehen.'); process.exit(1); }
