import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../job/js/logic.js';
import { letterPdf, wrap, textWidth } from '../job/js/pdf.js';

const raw = (o = {}) => ({ titel: 'Medical Advisor Orthopädie (m/w/d)', firma: 'Roche', ort: 'Grenzach', homeoffice: 'hybrid, 3 Tage mobil', url: 'https://careers.roche.com/de/job/123?src=x', match: 82, gehaltSchaetzung: '95k', ...o });

test('Stellen normalisieren: ohne URL keine Stelle, Homeoffice & Gehalt erkannt', () => {
  assert.equal(L.normalizeJob(raw({ url: '' })), null);
  assert.equal(L.normalizeJob(raw({ url: 'javascript:alert(1)' })), null);
  const j = L.normalizeJob(raw());
  assert.equal(j.homeoffice, 'teilweise');
  assert.equal(j.gehaltSchaetzung, 95000);
  assert.equal(j.status, 'neu');
  assert.equal(L.normalizeJob(raw({ match: 140 })).match, 100);
  assert.equal(L.normalizeJob(raw({ kontaktEmail: 'kein-mail' })).kontaktEmail, '');
});

test('Gehalt parsen', () => {
  assert.equal(L.parseSalary('100.000 €'), 100000);
  assert.equal(L.parseSalary('85k'), 85000);
  assert.equal(L.parseSalary('ab 92 T€'), 92000);
  assert.equal(L.parseSalary(110), 110000);
  assert.equal(L.parseSalary(''), null);
});

test('Dubletten werden zusammengeführt (gleiche URL oder Firma+Titel)', () => {
  let r = L.mergeJobs([], [raw()], '2026-12-21');
  assert.equal(r.added, 1);
  r = L.mergeJobs(r.items, [raw({ url: 'https://careers.roche.com/de/job/123', gehalt: '100.000 €' })], '2026-12-22');
  assert.equal(r.added, 0); assert.equal(r.updated, 1);
  assert.equal(r.items[0].gehalt, '100.000 €');
  r = L.mergeJobs(r.items, [raw({ titel: 'Medical Advisor Orthopädie (w/m/d)', url: 'https://www.stepstone.de/x' })]);
  assert.equal(r.items.length, 1);
  r = L.mergeJobs(r.items, [raw({ titel: 'MSL Hämostaseologie', url: 'https://www.stepstone.de/y' })]);
  assert.equal(r.items.length, 2);
});

test('Alte unbearbeitete Treffer werden aufgeräumt, Bewerbungen bleiben', () => {
  const a = { ...L.normalizeJob(raw(), '2026-09-01') };
  const b = { ...L.normalizeJob(raw({ titel: 'MSL' }), '2026-09-01'), status: 'beworben' };
  const out = L.prune([a, b], '2026-12-21');
  assert.deepEqual(out.map((x) => x.titel), ['MSL']);
});

test('Filter und Sortierung', () => {
  const items = [
    L.normalizeJob(raw({ titel: 'A', match: 90, homeoffice: 'nein', gehalt: '80.000 €' })),
    L.normalizeJob(raw({ titel: 'B', match: 60, homeoffice: 'remote', gehaltSchaetzung: 105000 })),
    L.normalizeJob(raw({ titel: 'C', match: 40, homeoffice: 'teilweise', firma: 'Sanofi', gehaltSchaetzung: null })),
  ];
  assert.deepEqual(L.filterJobs(items, { minMatch: 50 }).map((j) => j.titel), ['A', 'B']);
  assert.deepEqual(L.filterJobs(items, { hoOnly: true }).map((j) => j.titel), ['B', 'C']);
  assert.deepEqual(L.filterJobs(items, { minSalary: 100000 }).map((j) => j.titel), ['B', 'C']);
  assert.deepEqual(L.filterJobs(items, { q: 'sanofi' }).map((j) => j.titel), ['C']);
  assert.deepEqual(L.filterJobs(items, { sort: 'gehalt' }).map((j) => j.titel)[0], 'B');
  items[0].status = 'verworfen';
  assert.equal(L.filterJobs(items, {}).length, 2);
});

test('mailto und Dateinamen', () => {
  const u = L.mailtoUrl('jobs@firma.de', 'Bewerbung als MSL', 'Hallo & Grüße');
  assert.equal(u, 'mailto:jobs@firma.de?subject=Bewerbung%20als%20MSL&body=Hallo%20%26%20Gr%C3%BC%C3%9Fe');
  assert.equal(L.fileSafe('Boehringer Ingelheim / Pharma GmbH'), 'Boehringer_Ingelheim_Pharma_GmbH');
  assert.equal(L.fileSafe('Grünenthal'), 'Grunenthal');
});

test('JSON aus KI-Antwort extrahieren (letzter Codeblock gewinnt)', () => {
  assert.deepEqual(L.extractJson('Ich suche …\n```json\n{"jobs":[]}\n```'), { jobs: [] });
  assert.deepEqual(L.extractJson('```\n{"a":1}\n``` und final ```json\n{"jobs":[1]}\n```'), { jobs: [1] });
  assert.equal(L.extractJson('kein json'), null);
});

test('Migration ergänzt fehlende Felder', () => {
  const s = L.migrate({ profile: { name: 'X' }, jobs: 'kaputt' });
  assert.equal(s.profile.name, 'X');
  assert.equal(s.search.wunschgehalt, 100000);
  assert.deepEqual(s.jobs, []);
});

test('PDF-Anschreiben: gültige Struktur, Umlaute, korrekte xref-Offsets, Seitenumbruch', () => {
  const profile = { titel: '', name: 'Max Mustermann', strasse: 'Teststr. 1', plzOrt: '80331 München', telefon: '0170 123', email: 'max@example.org' };
  const app = { betreff: 'Bewerbung als Medical Advisor (m/w/d) – Kennziffer 4711', anrede: 'Sehr geehrte Frau Dr. Müller,', anschreiben: 'Erster Absatz mit Umlauten äöüß und (Klammern) sowie Backslash \\.\n\nZweiter Absatz „Anführungszeichen“ und 100 €.', gruss: 'Mit freundlichen Grüßen', empfaenger: { firma: 'Roche Pharma AG', person: 'Frau Dr. Müller', adresse: ['Emil-Barell-Str. 1', '79639 Grenzach-Wyhlen'] } };
  const bytes = letterPdf(profile, app, '2026-12-21');
  const s = Array.from(bytes, (b) => String.fromCharCode(b)).join('');
  assert.ok(s.startsWith('%PDF-1.4'));
  assert.ok(s.trimEnd().endsWith('%%EOF'));
  assert.ok(s.includes('M\xfcller'));
  assert.ok(s.includes('\\(Klammern\\)'));
  assert.ok(s.includes('M\xfcnchen, 21.12.2026'));
  // xref-Offsets zeigen auf "n 0 obj"
  const xref = +s.match(/startxref\n(\d+)/)[1];
  assert.ok(s.slice(xref).startsWith('xref'));
  const offs = [...s.slice(xref).matchAll(/(\d{10}) 00000 n/g)].map((m) => +m[1]);
  offs.forEach((o, i) => assert.ok(s.slice(o).startsWith(`${i + 1} 0 obj`), 'Objekt ' + (i + 1)));
  // langer Text → mehrere Seiten
  const long = letterPdf(profile, { ...app, anschreiben: Array(14).fill('Dies ist ein langer Absatz, der den Seitenumbruch testen soll. '.repeat(6)).join('\n\n') });
  const ls = Array.from(long, (b) => String.fromCharCode(b)).join('');
  assert.ok(+ls.match(/\/Count (\d+)/)[1] >= 2);
});

test('Zeilenumbruch hält die Breite ein', () => {
  const lines = wrap('Sehr geehrte Damen und Herren, das ist ein Test mit mehreren Wörtern für den Umbruch.', 11, 150);
  assert.ok(lines.length > 1);
  lines.forEach((l) => assert.ok(textWidth(l, 11) <= 150 || !l.includes(' ')));
});

import { freeSearchPrompt, freeAppsPrompt, freeRevisePrompt } from '../job/js/prompts.js';

const state = () => { const s = L.defaultState(); s.profile.name = 'Max'; s.profile.cvText = 'CV-TEXT-123'; return s; };

test('JSON-Reparatur: echte Zeilenumbrüche in Strings und Komma am Ende', () => {
  const t = '```json\n{"bewerbungen":[{"id":"a","anschreiben":"Absatz 1.\n\nAbsatz 2.",}]}\n```';
  const j = L.extractJson(t);
  assert.equal(j.bewerbungen[0].anschreiben, 'Absatz 1.\n\nAbsatz 2.');
});

test('Gratis-Aufträge enthalten Profil, Lebenslauf, alle Firmen bzw. die Stellen-IDs', () => {
  const s = state();
  const p = freeSearchPrompt(s, ['Alt – Roche']);
  assert.ok(p.includes('CV-TEXT-123') && p.includes('Sanofi') && p.includes('StepStone') && p.includes('Alt – Roche') && p.includes('```json'));
  const r = L.mergeJobs(s.jobs, [raw(), raw({ titel: 'MSL', firma: 'Bayer', url: 'https://x.de/2' })]); s.jobs = r.items;
  const ap = freeAppsPrompt(s, s.jobs);
  s.jobs.forEach((j) => assert.ok(ap.includes(`id: ${j.id}`)));
  s.jobs[0].app = { betreff: 'B', anrede: 'Hallo,', anschreiben: 'Text' };
  assert.ok(freeRevisePrompt(s, s.jobs[0], 'kürzer').includes(`"id":"${s.jobs[0].id}"`));
});

test('Antwort aus Claude einlesen: Stellen, mehrere Bewerbungen, einzelne Bewerbung', () => {
  const s = state();
  let r = L.applyAnswer(s, 'Hier:\n```json\n' + JSON.stringify({ jobs: [raw(), raw({ titel: 'MSL', url: 'https://x.de/2' }), { titel: 'ohne url', firma: 'X' }] }) + '\n```');
  assert.equal(r.type, 'jobs'); assert.equal(r.added, 2);
  const [a, b] = s.jobs;
  r = L.applyAnswer(s, JSON.stringify({ bewerbungen: [{ id: a.id, betreff: 'B1', anschreiben: 'T1', emailAn: 'hr@firma.de' }, { id: b.id, anschreiben: 'T2' }, { id: 'gibtsnicht', anschreiben: 'x' }] }));
  assert.equal(r.done, 2); assert.deepEqual(r.missing, ['gibtsnicht']);
  assert.equal(a.app.anschreiben, 'T1'); assert.equal(a.status, 'entwurf'); assert.equal(a.app.emailAn, 'hr@firma.de');
  r = L.applyAnswer(s, JSON.stringify({ anschreiben: 'Neu' }), b.id);
  assert.equal(r.done, 1); assert.equal(b.app.anschreiben, 'Neu');
  assert.ok(L.applyAnswer(s, 'nur Text').error);
});

test('Suchlinks, Claude-Link, manuelle Stelle', () => {
  const s = state();
  const l = L.searchLinks(s);
  assert.ok(l.portale.length >= 5 && l.firmen.length === L.lines(s.search.firmen).length);
  assert.ok(l.portale[0][1].startsWith('https://www.google.com/search?q=site%3Astepstone.de'));
  assert.ok(L.claudeLink('kurz').startsWith('https://claude.ai/new?q=kurz'));
  assert.equal(L.claudeLink('x'.repeat(9000)), 'https://claude.ai/new');
  const j = L.manualJob(s, { titel: 'MSL', firma: 'Novartis', url: 'https://novartis.com/job/1' });
  assert.equal(j.status, 'gemerkt');
  assert.equal(L.manualJob(s, { titel: 'MSL', firma: 'Novartis', url: 'https://novartis.com/job/1' }), null);
  assert.equal(L.filterJobs(s.jobs, { minMatch: 75 }).length, 1);
});
