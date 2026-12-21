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
