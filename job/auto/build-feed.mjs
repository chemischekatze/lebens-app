// Bereitet die Funde der täglichen Claude-Suche für die App auf.
// Aufruf: node job/auto/build-feed.mjs jobs.json funde1.json [funde2.json …]   (jobs.json = bisherige Liste, wird aktualisiert)
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { analyze, isRelevantTitle, stripHtml } from '../js/auto.js';
import { jobKey, safeUrl } from '../js/logic.js';

const KEEP_DAYS = 14; // so lange bleibt eine Stelle gelistet, wenn sie bei späteren Suchen nicht mehr auftaucht
const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
const txt = (v, n) => stripHtml(v).slice(0, n);
const pick = (v, list, alt) => (list.includes(v) ? v : alt);

export function buildFeed(funde, alt, jetzt = new Date().toISOString()) {
  const heute = jetzt.slice(0, 10); const verworfen = []; const out = [];
  const find = (j) => { const k = jobKey(j); return out.findIndex((x) => { const kx = jobKey(x); return kx.urlKey === k.urlKey || kx.tKey === k.tKey; }); };
  const weg = new Set((funde.abgelaufen || []).map((url) => jobKey({ url }).urlKey));
  for (const r of funde.jobs || []) {
    const titel = txt(r.titel, 160); const firma = txt(r.firma, 100); const url = safeUrl(r.url);
    if (!titel || !firma || !url) { verworfen.push(`${titel || '?'}: Titel, Firma oder Link fehlt`); continue; }
    const handverlesen = r.geprueft === true && !r.text; // von Claude an der Anzeige geprüft: Stichwortfilter überspringen
    if (!handverlesen && !isRelevantTitle(titel)) { verworfen.push(`${titel}: Titel passt nicht`); continue; }
    const kern = txt(r.kernpunkte, 1500); const a = analyze(titel, r.text ? stripHtml(r.text) : kern); // voller Text nur zur Auswertung, gespeichert wird der Auszug
    if (!handverlesen && a.klinik) { verworfen.push(`${titel}: Klinikstelle`); continue; }
    const j = {
      titel, firma, ort: txt(r.ort, 120), url, quelle: txt(r.quelle, 60), datum: txt(r.datum, 10), volltext: kern, ...a,
      facharzt: pick(r.facharzt, ['pflicht', 'wunsch', 'nein', 'unbekannt'], a.facharzt === 'nein' ? 'unbekannt' : a.facharzt),
      homeoffice: pick(r.homeoffice, ['remote', 'teilweise', 'nein', 'unbekannt'], a.homeoffice),
      jahre: Number.isFinite(+r.jahre) && +r.jahre > 0 && +r.jahre <= 20 ? +r.jahre : a.jahre,
      gehalt: txt(r.gehalt, 80) || a.gehalt, geprueft: r.geprueft === true, gesehen: heute,
    };
    const i = find(j); if (i >= 0) { if (j.geprueft && !out[i].geprueft) out[i] = j; } else out.push(j);
  }
  const frisch = out.length;
  for (const j of alt?.jobs || []) if (days(j.gesehen || heute, heute) <= KEEP_DAYS && !weg.has(jobKey(j).urlKey) && find(j) < 0) out.push(j);
  return { feed: { v: 1, stand: jetzt, quellen: funde.quellen || [], jobs: out.slice(0, 250) }, frisch, verworfen };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , ziel, ...ein] = process.argv;
  const teile = ein.map((f) => JSON.parse(fs.readFileSync(f, 'utf8')));
  const alle = Object.fromEntries(['quellen', 'abgelaufen', 'jobs'].map((k) => [k, teile.flatMap((t) => t[k] || [])]));
  const alt = fs.existsSync(ziel) ? JSON.parse(fs.readFileSync(ziel, 'utf8')) : null;
  const { feed, frisch, verworfen } = buildFeed(alle, alt);
  if (!frisch) { console.error('Keine gültigen Funde – Liste bleibt unverändert.', verworfen); process.exit(1); }
  fs.writeFileSync(ziel, JSON.stringify(feed, null, 1));
  console.log(`${feed.jobs.length} Stellen (${frisch} heute gefunden, ${feed.jobs.filter((j) => j.geprueft).length} an der Anzeige geprüft)`);
  if (verworfen.length) console.log('Aussortiert:\n- ' + verworfen.join('\n- '));
}
