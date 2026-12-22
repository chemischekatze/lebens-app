import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import * as L from '../unfall/js/logic.js';
import { buildPrompt, TOOLS } from '../unfall/js/prompts.js';

test('Röntgen: Unlesbares oder Widersprüchliches ist nie eine Entwarnung', () => {
  assert.equal(L.parseXray('ERGEBNIS: FRAKTURVERDACHT\n## Befund').verdict, 'FRAKTURVERDACHT');
  assert.equal(L.parseXray('**ERGEBNIS: KEIN_NACHWEIS**\nText').verdict, 'KEIN_NACHWEIS');
  for (const t of ['', 'Keine Fraktur', 'ERGEBNIS: KEINE', 'ERGEBNIS: KEIN_NACHWEIS\nERGEBNIS: FRAKTURVERDACHT']) assert.equal(L.parseXray(t).verdict, 'UNKLAR');
  assert.equal(L.parseXray('ERGEBNIS: UNKLAR\nText').body, 'Text');
});
test('Röntgen: Abweichung', () => {
  assert.ok(L.discrepancy('fraktur', 'KEIN_NACHWEIS')); assert.ok(L.discrepancy('keine', 'FRAKTURVERDACHT'));
  assert.ok(!L.discrepancy('fraktur', 'FRAKTURVERDACHT')); assert.ok(!L.discrepancy('unsicher', 'UNKLAR'));
});
test('Personenangaben finden und schwärzen', () => {
  const t = 'Herr Max Müller, geb. 03.04.1951, Hauptstraße 12, 80331 München, Tel. 0171 2345678, A123456789, Fallnr. 12345678, Frau Öztürk, Name: Schmidt';
  const r = L.redact(t, 2026);
  for (const x of ['Müller', '1951', 'Hauptstraße', 'München', '2345678', 'A123456789', '12345678', 'Öztürk', 'Schmidt']) assert.ok(!r.includes(x), `${x}: ${r}`);
  assert.equal(L.findIdentifiers('78 J., Sturz, RR 120/80, HF 90, OP am 12.12.2026, 5000 IE Heparin, Apixaban 2x5 mg, Leukos 12000', 2026).length, 0);
  assert.equal(L.findIdentifiers('Patient kommt nach Sturz, der Patient ist wach', 2026).length, 0);
  assert.equal(L.findIdentifiers('03.04.1951', 2026).length, 1);
});
test('Platzhalter lokal füllen', () => {
  assert.equal(L.fillPlaceholders('[PATIENT], geb. [GEBDATUM]', "A $& B", ''), 'A $& B, geb. [GEBDATUM]');
});
test('Rechner', () => {
  assert.equal(L.cockcroft({ age: 80, weight: 60, krea: '1,2' }), 42);
  assert.equal(L.cockcroft({ age: 80, weight: 60, krea: 1.2, female: true }), 35);
  assert.equal(L.cockcroft({ age: 80, weight: 60, krea: 106.08, unit: 'umol' }), 42);
  assert.equal(L.cockcroft({ age: 80, weight: 60, krea: 106 }), null); // falsche Einheit
  assert.equal(L.cockcroft({ age: 10, weight: 30, krea: 0.5 }), null);
  assert.equal(L.shockIndex(120, 100), 1.2); assert.equal(L.shockIndex(120, 0), null);
});
test('Scores', () => {
  assert.equal(L.evalScore('osg', []).cls, 'good'); assert.equal(L.evalScore('osg', [, , true]).cls, 'warn');
  assert.equal(L.evalScore('cchr', [, , , , true]).cls, 'bad'); assert.equal(L.evalScore('cchr', [, , , , , true]).cls, 'warn');
  const w = Array(10).fill(false); w[0] = w[1] = true; assert.match(L.evalScore('wells', w).text, /^2 Punkte.*TVT wahrscheinlich/);
  w[9] = true; assert.match(L.evalScore('wells', w).text, /^0 Punkte/);
  assert.match(L.evalScore('kocher', [true, true, true, true]).text, /> 99/);
});
test('KI-Text wird sicher angezeigt', () => {
  const h = L.mdToHtml('## A\n- **x** <img src=x onerror=1>\n[q](javascript:alert(1)) [ok](https://a.de/"x)');
  assert.ok(!h.includes('<img') && !h.includes('href="javascript') && h.includes('<b>x</b>') && !h.includes('/"x'));
});
test('Eigener Eindruck, Name und Vorlagen-Trennung im Auftrag', () => {
  const p = buildPrompt('roentgen', { region: 'Hand' }, { briefstil: 'STIL', hausstandard: 'HAUS' });
  assert.ok(p.includes('Hand') && p.includes('HAUS') && !p.includes('STIL') && !p.includes('Eindruck'));
  assert.ok(buildPrompt('text', { art: 'visite', notizen: 'n' }, { briefstil: 'STIL', hausstandard: 'HAUS' }).includes('STIL'));
  assert.equal(Object.keys(TOOLS).length, 4);
});
test('Service Worker: alle Dateien vorhanden, Versionen gleich', () => {
  const sw = readFileSync(new URL('../unfall/sw.js', import.meta.url), 'utf8');
  for (const [, f] of sw.matchAll(/'(\.\/[^']+\.\w+)'/g)) assert.ok(existsSync(new URL('../unfall/' + f, import.meta.url)), f);
  assert.ok(sw.includes(`v${L.APP_VERSION}`));
});
