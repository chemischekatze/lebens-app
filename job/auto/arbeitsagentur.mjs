// Holt aktuelle Stellen aus der Jobsuche der Bundesagentur für Arbeit (Teil der täglichen Suche).
// Aufruf (Cloud-Umgebung mit Proxy): NODE_USE_ENV_PROXY=1 node job/auto/arbeitsagentur.mjs ausgabe.json
import fs from 'node:fs';
import { isRelevantTitle, roleOf, stripHtml } from '../js/auto.js';

const BEGRIFFE = ['Medical Advisor', 'Medical Science Liaison', 'Medical Manager', 'Medical Affairs', 'Drug Safety', 'Patient Safety Physician', 'Pharmakovigilanz', 'Clinical Research Physician', 'Medical Monitor', 'Studienarzt', 'Medical Writer', 'Medical Information', 'Clinical Affairs', 'Ärztlicher Gutachter', 'Arzt Medizinischer Dienst', 'Arzt Homeoffice', 'Arzt Telemedizin', 'Arzt Pharma', 'Arzt Medizintechnik', 'Arzt Versicherung', 'Digital Health Arzt'];
const BASE = 'https://rest.arbeitsagentur.de/jobboerse/jobsuche-service/pc';

async function get(path) {
  const r = await fetch(BASE + path, { headers: { 'X-API-Key': 'jobboerse-jobsuche', accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
async function pool(items, n, fn) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) await fn(items[i++]); })); }

const hits = new Map(); const fehler = [];
await pool(BEGRIFFE, 3, async (was) => {
  try {
    const d = await get(`/v6/jobs?${new URLSearchParams({ was, angebotsart: 1, page: 1, size: 100, veroeffentlichtseit: 60 })}`);
    for (const s of d.ergebnisliste || []) if (s.referenznummer && (s.stellenlokationen || []).some((o) => o.adresse?.land === 'DEUTSCHLAND') && isRelevantTitle(s.stellenangebotsTitel)) hits.set(s.referenznummer, s);
  } catch (e) { fehler.push(`${was}: ${e.message}`); }
});
// Passende Rollen zuerst, Klinikarbeitgeber ohne passende Rolle gar nicht erst abrufen
const KLINIK = /klinik|krankenhaus|hospital|\bmvz\b|praxis|reha|sana |helios|asklepios|ameos|diakon|caritas|bundeswehr/i;
const list = [...hits.values()].filter((s) => roleOf(s.stellenangebotsTitel) || !KLINIK.test(`${s.firma} ${s.stellenangebotsTitel}`))
  .sort((a, b) => !!roleOf(b.stellenangebotsTitel) - !!roleOf(a.stellenangebotsTitel)).slice(0, 220);

const jobs = [];
await pool(list, 4, async (s) => {
  let d;
  try { d = await get(`/v4/jobdetails/${encodeURIComponent(Buffer.from(s.referenznummer).toString('base64'))}`); } catch (e) { fehler.push(`Detail: ${e.message}`); return; }
  const text = stripHtml(d.stellenangebotsBeschreibung).replace(/[#*]{2,}\s?/g, '');
  const ab = text.search(/aufgaben|responsibilities|erwartet (sie|dich)|your role|tätigkeit/i);
  jobs.push({
    titel: s.stellenangebotsTitel, firma: s.firma || 'nicht genannt', ort: [...new Set((s.stellenlokationen || []).map((o) => o.adresse?.ort).filter(Boolean))].slice(0, 4).join(', '),
    url: `https://www.arbeitsagentur.de/jobsuche/jobdetail/${encodeURIComponent(s.referenznummer).replace(/%2F/g, '%252F')}`, quelle: 'Arbeitsagentur', datum: s.datumErsteVeroeffentlichung || '',
    kernpunkte: text.slice(ab > 0 ? ab : 0).slice(0, 1400), text, geprueft: !!text, ...(s.homeofficemoeglich === true ? { homeoffice: 'teilweise' } : {}),
  });
});
fs.writeFileSync(process.argv[2], JSON.stringify({ quellen: [{ name: 'Arbeitsagentur', ok: jobs.length > 0, anzahl: jobs.length }], jobs }));
console.log(`Arbeitsagentur: ${hits.size} Treffer, ${jobs.length} Anzeigen gelesen, ${fehler.length} Fehler`, [...new Set(fehler)].slice(0, 5));
if (!jobs.length) process.exit(1);
