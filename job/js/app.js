import { store, save, isEncrypted, loadPlain, unlock, enableLock, disableLock, newState, wipeAll, exportBackup, importBackup, requestPersistence } from './store.js';
import * as L from './logic.js';
import { searchJobs, generateApplication, extractCv } from './ai.js';
import { letterPdf } from './pdf.js';
import { freeSearchPrompt, freeAppsPrompt, freeRevisePrompt } from './prompts.js';

const { today, fmtDate, lines, safeUrl, STATUSES, STATUS_LABEL, STATUS_CLS, HO_LABEL } = L;

/* ---------- Helfer ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const S = () => store.state;
const main = () => $('#main');
const opt = (v, label, cur) => `<option value="${esc(v)}"${String(v) === String(cur) ? ' selected' : ''}>${esc(label)}</option>`;
const link = (u, label) => (safeUrl(u) ? `<a href="${esc(safeUrl(u))}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>` : esc(label));
const findJob = (id) => S().jobs.find((j) => j.id === id);

const ui = { busy: {}, progress: null, error: '', useCompanies: true, usePortals: true, appError: '', batchSel: null };

function toast(msg, ms = 2600) {
  document.querySelectorAll('.toast').forEach((x) => x.remove());
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), ms);
}
function commit(rerender = true) { save(); if (rerender) render(); }

function openSheet(html) {
  closeSheet();
  const bg = document.createElement('div'); bg.className = 'sheet-bg'; bg.id = 'sheet';
  bg.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}<button class="secondary block mt" data-act="closeSheet">Schließen</button></div>`;
  bg.addEventListener('click', (e) => { if (e.target === bg) closeSheet(); });
  document.body.appendChild(bg);
}
function closeSheet() { $('#sheet')?.remove(); }

/* ---------- Gratis-Modus: Auftrag → Claude-App → Antwort zurück ---------- */
// Kopiert den Auftrag und öffnet Claude (App bzw. claude.ai) – beides im selben Tipp, damit iOS es erlaubt.
function copyAndOpen(prompt, what) {
  let copied = null;
  try { copied = navigator.clipboard?.writeText(prompt); } catch { copied = null; }
  window.open(L.claudeLink(prompt), '_blank', 'noopener');
  const fail = () => openSheet(`<h2>Auftrag manuell kopieren</h2><p class="small">Kopieren ging nicht automatisch. Text antippen → „Alles auswählen“ → „Kopieren“, dann in Claude einfügen.</p><textarea rows="12" readonly>${esc(prompt)}</textarea>`);
  if (!copied) { fail(); return; }
  copied.then(() => toast(`Auftrag (${what}) kopiert. In Claude ggf. einfügen, Websuche an – senden. Danach Antwort kopieren und hier „Antwort einfügen“.`, 7000)).catch(fail);
}

function answerBox(label = 'Antwort von Claude einfügen') {
  return `<button class="block mt good" data-act="pasteAnswer">📥 ${label}</button>
  <details class="mt"><summary class="small">Einfügen klappt nicht? Hier manuell einfügen</summary>
    <form data-form="answer"><textarea name="text" rows="5" placeholder="Komplette Antwort von Claude hier einfügen" data-noautofocus="1"></textarea><button class="secondary block mt">Einlesen</button></form></details>`;
}

function importAnswer(text) {
  const ctx = route().r === 'job' ? route().id : null;
  const r = L.applyAnswer(S(), text, ctx);
  if (r.error) { toast(r.error, 6000); return false; }
  save();
  if (r.type === 'jobs') { toast(r.added ? `${r.added} neue Stellen übernommen${r.updated ? `, ${r.updated} aktualisiert` : ''}` : 'Keine neuen Stellen (alles schon bekannt)', 4500); S().search.lastRun = today(); save(); location.hash = '#/stellen'; }
  else {
    toast(`${r.done} Bewerbung${r.done > 1 ? 'en' : ''} übernommen – jetzt prüfen${r.missing.length ? ` (${r.missing.length} nicht zugeordnet)` : ''}`, 5000);
    ui.batchSel = {};
    if (!ctx) location.hash = '#/bewerbungen';
  }
  render(); return true;
}

const ICONS = {
  stellen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>',
  bewerbungen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 012-2h4a2 2 0 012 2v2M3 13h18"/></svg>',
  profil: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>',
};
const TABS = [['stellen', 'Stellen'], ['bewerbungen', 'Bewerbungen'], ['profil', 'Profil']];

const pill = (txt, cls = '') => `<span class="pill ${cls}">${esc(txt)}</span>`;
const matchCls = (m) => (m >= 75 ? 'good' : m >= 50 ? 'blue' : 'warn');
const salaryPill = (j) => {
  if (j.gehalt) return pill('💶 ' + j.gehalt, 'good');
  if (j.gehaltSchaetzung) return pill('≈ ' + L.fmtEuro(j.gehaltSchaetzung) + ' (Schätzung)');
  return '';
};

function jobCard(j) {
  return `<a class="card jobcard" href="#/job/${esc(j.id)}">
    <div class="row between"><div class="title grow">${esc(j.titel)}</div>${j.quelle === 'manuell' ? pill('selbst gefunden', 'blue') : pill(j.match + ' %', matchCls(j.match))}</div>
    <div class="small">${esc(j.firma)}${j.ort ? ' · ' + esc(j.ort) : ''}</div>
    <div class="pills">${pill(HO_LABEL[j.homeoffice] || 'HO unklar', ['remote', 'teilweise'].includes(j.homeoffice) ? 'good' : '')}${salaryPill(j)}${facharztPill(j)}${j.status !== 'neu' ? pill(STATUS_LABEL[j.status], STATUS_CLS[j.status]) : ''}${j.found === today() && j.status === 'neu' ? pill('neu heute', 'blue') : ''}</div>
    ${j.begruendung ? `<div class="small muted mt">${esc(j.begruendung)}</div>` : ''}</a>`;
}

/* ---------- Automatische Suche (Claude sucht täglich, hier nur laden) ---------- */
const FEED = 'https://raw.githubusercontent.com/chemischekatze/lebens-app/job-data/jobs.json';
async function syncAuto(manual = false) {
  const s = S(); if (!s || ui.busy.auto || (!manual && Date.now() - s.auto.geprueft < 30 * 60000)) return;
  ui.busy.auto = true; if (manual) rerenderIf('stellen');
  try {
    const r = await fetch(FEED, { cache: 'no-cache', signal: AbortSignal.timeout?.(20000) });
    if (!r.ok) throw new Error(r.status === 404 ? 'Die erste automatische Suche ist noch nicht gelaufen.' : 'Fehler ' + r.status);
    const feed = await r.json();
    if (S() !== s) return;
    if (feed.stand !== s.auto.stand || manual) {
      const n = L.applyFeed(s, feed);
      if (n) toast(`${n} neue Stellen automatisch gefunden`, 4000); else if (manual) toast('Liste ist aktuell');
    } else s.auto.geprueft = Date.now();
    s.auto.fehler = ''; save();
  } catch (e) { s.auto.fehler = navigator.onLine ? String(e.message || e) : 'offline'; if (manual) toast(s.auto.fehler, 4000); }
  finally { ui.busy.auto = false; }
  // Beim Tippen in Feldern nicht dazwischenfunken
  if (!/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) rerenderIf('stellen');
}
function autoCard(s) {
  const a = s.auto; const bad = a.quellen.filter((q) => !q.ok); const when = a.stand ? new Date(a.stand) : null;
  const alt = when && Date.now() - when > 3 * 86400000;
  return `<div class="card"><h2>🤖 Automatische Suche</h2>
    <p class="small">Claude sucht von selbst nach neuen Stellen. Sie erscheinen beim Öffnen der App.</p>
    ${when ? `<p class="small"><b>Letzter Suchlauf: ${esc(when.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }))} Uhr</b> · ${s.jobs.filter((j) => j.auto && !j.weg).length} Stellen</p>` : ''}
    ${alt ? '<div class="banner warn small">Seit über 3 Tagen kein neuer Suchlauf – bitte in Claude bei den geplanten Aufgaben nachsehen.</div>' : ''}
    ${a.fehler ? `<div class="banner warn small">${esc(a.fehler)}</div>` : ''}
    ${a.quellen.length ? `<details><summary class="small">Quellen (${a.quellen.length - bad.length} von ${a.quellen.length} erreichbar)</summary><p class="small muted">${a.quellen.map((q) => `${q.ok ? '✅' : '⚠️'} ${esc(q.name)}${q.ok ? ': ' + (+q.anzahl || 0) : ' – nicht erreichbar'}`).join('<br>')}</p></details>` : ''}
    <button class="secondary block mt" data-act="syncAuto" ${ui.busy.auto ? 'disabled' : ''}>${ui.busy.auto ? 'Lädt …' : '↻ Jetzt aktualisieren'}</button></div>`;
}
const facharztPill = (j) => (j.facharzt === 'pflicht' ? pill('Facharzt verlangt', 'bad') : j.facharzt === 'wunsch' ? pill('Facharzt erwünscht', 'warn') : '') + (j.auto && j.geprueft === false ? pill('Anzeige nicht geprüft') : '') + (j.weg ? pill('evtl. nicht mehr online', 'warn') : '');

/* ---------- Ansichten ---------- */
const views = {};

views.stellen = () => {
  const s = S(); const f = s.filter; const hasKey = !!s.settings.apiKey;
  const list = L.filterJobs(s.jobs, f);
  const total = s.jobs.filter((j) => j.status !== 'verworfen').length;
  const pr = ui.progress;
  const links = L.searchLinks(s);
  return `<h1>Stellen</h1><p class="sub">Jobportale + Karriereseiten von ${lines(s.search.firmen).length} Unternehmen, passend zu deinem Profil.</p>
  ${!s.profile.cvText ? '<div class="banner warn">Zuerst im Tab <b>Profil</b> deinen Lebenslauf hinterlegen – dann werden Treffer und Bewerbungen viel besser.</div>' : ''}
  ${autoCard(s)}
  <details class="card"><summary>🔎 Zusätzlich mit Claude suchen (StepStone, LinkedIn, alle Firmen)</summary>
    <ol class="steps small"><li>Tippe auf den Knopf: Der komplette Suchauftrag (Profil, Rollen, alle Portale &amp; Firmen) wird kopiert und Claude geöffnet.</li>
      <li>In Claude: falls leer, Text einfügen · <b>Websuche einschalten</b> · senden. Claude sucht ein paar Minuten.</li>
      <li>Claudes Antwort kopieren (Kopieren-Symbol unter der Antwort), zurück in diese App und „Antwort einfügen“.</li></ol>
    <button class="block" data-act="freeSearch">① Suchauftrag kopieren &amp; Claude öffnen</button>
    ${answerBox('② Antwort von Claude einfügen')}
    <p class="small muted">${s.search.lastRun ? 'Letzte Suche: ' + fmtDate(s.search.lastRun) + '. ' : ''}Kostenlos über deinen normalen Claude-Zugang (Gratis-Konto hat ein Tageslimit, mit Abo mehr).</p>
  </details>
  ${hasKey ? `<div class="card"><h2>⚡ Automatisch per API-Key</h2>
      <div class="row wrap small"><label class="chk"><input type="checkbox" data-change="usePortals" ${ui.usePortals ? 'checked' : ''}> Jobportale</label><label class="chk"><input type="checkbox" data-change="useCompanies" ${ui.useCompanies ? 'checked' : ''}> Firmen-Karriereseiten</label></div>
      <button class="secondary block mt" data-act="search" ${ui.busy.search ? 'disabled' : ''}>${ui.busy.search ? `KI sucht … (${pr ? pr.done + '/' + pr.total + ' Suchrunden' : 'startet'})` : 'Mit einem Tipp suchen (kostet ca. 1–3 €)'}</button>
      ${ui.busy.search ? '<p class="small muted">Dauert 1–4 Minuten. Bitte die App so lange geöffnet lassen.</p>' : ''}
      ${ui.error ? `<div class="banner warn mt">${esc(ui.error)}</div>` : ''}
      ${pr?.errors?.length ? `<div class="banner warn mt small">${pr.errors.map(esc).join('<br>')}</div>` : ''}</div>` : ''}
  <div class="card"><details><summary>🔗 Selbst stöbern (Suchlinks) &amp; Stelle von Hand hinzufügen</summary>
    <p class="small muted">Fertige Suchen nach deinen Rollen${s.search.homeoffice === 'egal' ? '' : ' mit Homeoffice'} – einfach antippen.</p>
    <div class="linkgrid">${links.portale.map(([n, u]) => link(u, n)).join('')}</div>
    <details class="mt"><summary class="small">Karriereseiten der ${links.firmen.length} Firmen</summary><div class="linkgrid">${links.firmen.map(([n, u]) => link(u, n)).join('')}</div></details>
    <form data-form="manualJob" class="mt"><label>Gefundene Stelle speichern</label><input name="url" inputmode="url" placeholder="Link zur Anzeige" data-noautofocus="1"><div class="grid2 mt"><input name="titel" placeholder="Stellentitel" data-noautofocus="1"><input name="firma" placeholder="Firma" data-noautofocus="1"></div><button class="secondary block mt">Merken</button></form>
  </details></div>
  <div class="card"><div class="grid2">
    <div><label>Mindest-Match</label><select data-change="filter" data-k="minMatch">${[0, 30, 50, 65, 75, 85].map((x) => opt(x, x ? x + ' %' : 'alle', f.minMatch)).join('')}</select></div>
    <div><label>Sortierung</label><select data-change="filter" data-k="sort">${opt('match', 'beste Passung', f.sort)}${opt('neu', 'neueste', f.sort)}${opt('gehalt', 'Gehalt', f.sort)}</select></div>
    <div><label>Gehalt mindestens</label><select data-change="filter" data-k="minSalary">${[0, 70000, 80000, 90000, 100000, 110000].map((x) => opt(x, x ? L.fmtEuro(x) : 'egal', f.minSalary)).join('')}</select></div>
    <div><label>&nbsp;</label><label class="chk"><input type="checkbox" data-change="filterHo" ${f.hoOnly ? 'checked' : ''}> nur mit Homeoffice</label></div>
  </div>${s.profile.facharzt ? '' : `<label class="chk"><input type="checkbox" data-change="filterFa" ${f.ohneFacharzt ? 'checked' : ''}> Stellen ausblenden, die einen Facharzt verlangen</label>`}<input class="mt" type="search" placeholder="Suchen (Firma, Titel, Ort …)" value="${esc(f.q)}" data-input="filterQ" data-noautofocus="1">
  <p class="small muted">${list.length} von ${total} Stellen angezeigt. Gehälter ohne 💶 sind KI-Schätzungen; Stellen ohne Gehaltsangabe werden beim Gehaltsfilter nicht ausgeblendet.</p></div>
  <div id="jobList">${list.map(jobCard).join('') || `<div class="card muted center">${total ? 'Keine Treffer mit diesen Filtern.' : 'Noch keine Stellen – starte oben die Suche.'}</div>`}</div>`;
};

views.bewerbungen = () => {
  const s = S();
  const groups = [['entwurf', 'Entwürfe'], ['gemerkt', 'Gemerkt'], ['beworben', 'Beworben'], ['gespraech', 'Im Gespräch'], ['zusage', 'Zusagen'], ['absage', 'Absagen']];
  const cnt = (k) => s.jobs.filter((j) => j.status === k).length;
  const open = batchCandidates();
  const sel = batchSelection(open);
  return `<h1>Bewerbungen</h1>
  <div class="card"><h2>✨ Mehrere Bewerbungen auf einmal – kostenlos</h2>
    ${open.length ? `<p class="small">Gemerkte Stellen ohne Anschreiben. Häkchen setzen, Auftrag an Claude geben, Antwort einfügen – fertig sind alle Anschreiben (danach einzeln prüfen &amp; anpassen).</p>
      <ul class="list">${open.map((j) => `<li class="item"><input type="checkbox" data-change="batchSel" data-id="${esc(j.id)}" ${sel.includes(j) ? 'checked' : ''} aria-label="Auswählen"><div class="t"><div class="title">${esc(j.titel)}</div><div class="small muted">${esc(j.firma)}${j.match ? ' · ' + j.match + ' %' : ''}</div></div></li>`).join('')}</ul>
      ${sel.length > 5 ? '<div class="banner warn small">Tipp: Höchstens 5 pro Durchgang – sonst wird Claudes Antwort zu lang.</div>' : ''}
      <button class="block mt" data-act="freeApps" ${sel.length ? '' : 'disabled'}>① Auftrag für ${sel.length} Bewerbung${sel.length === 1 ? '' : 'en'} kopieren &amp; Claude öffnen</button>
      ${answerBox('② Antwort von Claude einfügen')}`
    : '<p class="small muted">Merke dir zuerst Stellen (Stelle öffnen → „☆ Merken“) – dann kannst du hier alle Anschreiben in einem Rutsch erstellen lassen.</p>'}
  </div>
  <div class="card"><div class="stats">${[['beworben', 'beworben'], ['gespraech', 'Gespräche'], ['zusage', 'Zusagen'], ['absage', 'Absagen']].map(([k, l]) => `<div><b>${cnt(k)}</b><span>${l}</span></div>`).join('')}</div></div>
  ${groups.map(([k, l]) => { const arr = s.jobs.filter((j) => j.status === k).sort((a, b) => ((b.appliedAt || b.found) > (a.appliedAt || a.found) ? 1 : -1)); return arr.length ? `<h2 class="section">${l}</h2>${arr.map((j) => jobCard(j).replace('</a>', j.appliedAt ? `<div class="small muted">Beworben am ${fmtDate(j.appliedAt)}</div></a>` : '</a>')).join('')}` : ''; }).join('')
  || '<div class="card muted center">Noch nichts gemerkt oder beworben. Öffne eine Stelle und tippe auf „Merken“ oder „Bewerbung erstellen“.</div>'}`;
};

const batchCandidates = () => S().jobs.filter((j) => !j.app && ['gemerkt', 'entwurf'].includes(j.status));
function batchSelection(open) {
  if (!ui.batchSel) ui.batchSel = {};
  return open.filter((j, i) => ui.batchSel[j.id] === true || (ui.batchSel[j.id] === undefined && i < 5));
}

function appEditor(j) {
  const a = j.app; const p = S().profile;
  const f = (k, label, val) => `<label>${label}</label><input data-input="appField" data-k="${k}" value="${esc(val)}" data-noautofocus="1">`;
  const way = a.bewerbungsweg === 'email' && a.emailAn ? 'email' : a.bewerbungsweg;
  return `<div class="card"><div class="row between"><h2>Bewerbung</h2><span class="small muted">Stand ${fmtDate((a.updated || '').slice(0, 10))}</span></div>
    <p class="small muted">Alles frei bearbeitbar – Änderungen werden automatisch gespeichert.</p>
    ${f('betreff', 'Betreff', a.betreff)}
    <details class="mt"><summary class="small">Empfänger (Briefkopf)</summary>
      ${f('emp.firma', 'Firma', a.empfaenger?.firma)}${f('emp.person', 'Ansprechpartner:in', a.empfaenger?.person)}
      <label>Adresse (eine Zeile pro Zeile)</label><textarea data-input="appField" data-k="emp.adresse" rows="2">${esc((a.empfaenger?.adresse || []).join('\n'))}</textarea></details>
    ${f('anrede', 'Anrede', a.anrede)}
    <label>Anschreiben</label><textarea class="letter" data-input="appField" data-k="anschreiben">${esc(a.anschreiben)}</textarea>
    <div class="grid2">${'<div>' + f('gruss', 'Grußformel', a.gruss) + '</div><div>' + f('anlagen', 'Anlagen-Zeile', a.anlagen) + '</div>'}</div>
    <p class="small muted" id="wordCount">${wordCount(a.anschreiben)} Wörter (Ziel: 250–350)</p>
    <form data-form="revise" class="mt"><label>Von Claude überarbeiten lassen</label><input name="wish" placeholder="z. B. kürzer, mehr Fokus auf Studienerfahrung, lockerer" data-noautofocus="1">
      <div class="btnrow"><button class="secondary" name="how" value="free">Gratis über Claude-App</button>${S().settings.apiKey ? `<button class="secondary" name="how" value="api" ${ui.busy.app ? 'disabled' : ''}>${ui.busy.app ? 'KI schreibt …' : '⚡ per API'}</button>` : ''}</div></form>
    <details><summary class="small">Überarbeitung von Claude einfügen</summary>${answerBox('Antwort von Claude einfügen')}</details>
    <div class="btnrow"><button class="secondary small" data-act="previewPdf" data-id="${esc(j.id)}">📄 PDF ansehen</button>${S().settings.apiKey ? `<button class="ghost small" data-act="regenerate" data-id="${esc(j.id)}" ${ui.busy.app ? 'disabled' : ''}>Komplett neu (API)</button>` : ''}</div>
  </div>
  ${a.luecken?.length || a.tipps?.length || a.cvTipps?.length || a.gehaltsangabe ? `<div class="card"><h2>Hinweise der KI</h2>
    ${a.luecken?.length ? `<div class="rec warn small"><b>Mögliche Lücken:</b><br>${a.luecken.map(esc).join('<br>')}</div>` : ''}
    ${a.tipps?.length ? `<div class="rec small"><b>Tipps:</b><br>${a.tipps.map(esc).join('<br>')}</div>` : ''}
    ${a.cvTipps?.length ? `<div class="rec good small"><b>Lebenslauf hervorheben:</b><br>${a.cvTipps.map(esc).join('<br>')}</div>` : ''}
    ${a.gehaltsangabe ? `<div class="rec small"><b>Gehaltsvorstellung:</b> ${esc(a.gehaltsangabe)}</div>` : ''}</div>` : ''}
  <div class="card"><h2>Abschicken</h2>
    ${!p.name ? '<div class="banner warn">Bitte zuerst Name und Kontaktdaten im Profil eintragen (für den Briefkopf).</div>' : ''}
    <p class="small">Bewerbungsweg laut Anzeige: <b>${way === 'email' ? 'per E-Mail' : way === 'portal' ? 'über das Bewerbungsportal der Firma' : 'unklar – bitte in der Anzeige prüfen'}</b></p>
    ${f('emailAn', 'E-Mail an', a.emailAn)}${f('emailBetreff', 'E-Mail-Betreff', a.emailBetreff || a.betreff)}
    <label>E-Mail-Text</label><textarea data-input="appField" data-k="emailText" rows="5">${esc(a.emailText)}</textarea>
    <button class="block mt" data-act="sendMail" data-id="${esc(j.id)}">📤 Per E-Mail senden (Anschreiben${p.cvPdf ? ' + Lebenslauf' : ''} als PDF)</button>
    <p class="small muted">Öffnet das Teilen-Menü → „Mail“ wählen. Anhänge und Text sind schon drin; ${a.emailAn ? 'Empfänger einfügen (wird vorher kopiert), ' : ''}prüfen und auf Senden tippen.</p>
    ${a.emailAn ? `<a class="btn secondary block mt" href="${esc(L.mailtoUrl(a.emailAn, a.emailBetreff || a.betreff, a.emailText))}">✉️ Mail-App mit Empfänger öffnen (ohne Anhang)</a>` : ''}
    <div class="btnrow"><a class="btn secondary" href="${esc(safeUrl(a.portalUrl) || safeUrl(j.url))}" target="_blank" rel="noopener noreferrer">🌐 Zum Bewerbungsportal</a><button class="secondary" data-act="copyLetter" data-id="${esc(j.id)}">📋 Anschreiben kopieren</button><button class="secondary" data-act="downloadPdf" data-id="${esc(j.id)}">⬇︎ PDF speichern</button></div>
    <p class="small muted">Bei Portal-Bewerbungen (z. B. Workday bei vielen Pharmafirmen): PDF speichern bzw. Text kopieren und im Portal hochladen/einfügen.</p>
    ${['beworben', 'gespraech', 'zusage', 'absage'].includes(j.status) ? `<div class="banner mt">✅ Beworben am ${fmtDate(j.appliedAt)}</div>` : `<button class="block mt good" data-act="markApplied" data-id="${esc(j.id)}">✅ Als beworben markieren</button>`}
  </div>`;
}
const wordCount = (t) => String(t || '').split(/\s+/).filter(Boolean).length;

views.job = (id) => {
  const j = findJob(id);
  if (!j) return '<h1>Stelle</h1><div class="card">Diese Stelle gibt es nicht mehr. <a href="#/stellen">Zurück</a></div>';
  const hasKey = !!S().settings.apiKey;
  return `<a class="back" href="#/${['neu', 'verworfen'].includes(j.status) ? 'stellen' : 'bewerbungen'}">‹ Zurück</a>
  <h1 class="jobtitle">${esc(j.titel)}</h1><p class="sub">${esc(j.firma)}${j.ort ? ' · ' + esc(j.ort) : ''}</p>
  <div class="card">
    <div class="pills">${j.quelle === 'manuell' ? '' : pill('Passung ' + j.match + ' %', matchCls(j.match))}${pill(HO_LABEL[j.homeoffice] || 'HO unklar', ['remote', 'teilweise'].includes(j.homeoffice) ? 'good' : '')}${salaryPill(j)}${facharztPill(j)}</div>
    ${j.begruendung ? `<p class="small">${esc(j.begruendung)}</p>` : ''}
    ${j.beschreibung ? `<p class="small">${esc(j.beschreibung)}</p>` : ''}
    ${j.volltext ? `<details><summary class="small">Kernpunkte der Anzeige</summary><p class="small pre">${esc(j.volltext)}${j.volltext.length >= 3000 ? ' …' : ''}</p></details>` : ''}
    ${j.anforderungen?.length ? `<details><summary class="small">Anforderungen</summary><ul class="small">${j.anforderungen.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details>` : ''}
    <p class="small muted">Quelle: ${link(j.url, j.quelle || 'Anzeige')}${j.datum ? ' · veröffentlicht ' + esc(/^\d{4}-/.test(j.datum) ? fmtDate(j.datum) : j.datum) : ''} · gefunden ${fmtDate(j.found)}</p>
    <a class="btn secondary block" href="${esc(safeUrl(j.url))}" target="_blank" rel="noopener noreferrer">Originalanzeige öffnen ↗</a>
    <div class="grid2 mt"><div><label>Status</label><select data-change="status" data-id="${esc(j.id)}">${STATUSES.map(([k, l]) => opt(k, l, j.status)).join('')}</select></div>
      <div><label>&nbsp;</label>${j.status === 'neu' ? `<button class="secondary block" data-act="setStatus" data-id="${esc(j.id)}" data-s="gemerkt">☆ Merken</button>` : j.status !== 'verworfen' ? `<button class="secondary block" data-act="setStatus" data-id="${esc(j.id)}" data-s="verworfen">Verwerfen</button>` : ''}</div></div>
    <label>Notizen</label><textarea data-input="jobNotes" data-id="${esc(j.id)}" rows="2" placeholder="z. B. Kontakt, Kennziffer, Gesprächstermin">${esc(j.notes)}</textarea>
    <p class="small muted">Hinweis: Passung und Merkmale werden automatisch erkannt und können falsch liegen. Bitte Details immer in der Originalanzeige prüfen.</p>
  </div>
  ${ui.appError ? `<div class="banner warn">${esc(ui.appError)}</div>` : ''}
  ${j.app ? appEditor(j) : `<div class="card"><h2>Bewerbung</h2>
    <p class="small">Claude liest die Anzeige, gleicht sie mit deinem Lebenslauf ab und schreibt ein individuelles Anschreiben – danach kannst du alles ändern.</p>
    ${!S().profile.cvText ? '<div class="banner warn">Noch kein Lebenslauf hinterlegt (Profil) – das Anschreiben wird dann sehr allgemein.</div>' : ''}
    <button class="block" data-act="freeApp" data-id="${esc(j.id)}">① Auftrag kopieren &amp; Claude öffnen (kostenlos)</button>
    ${answerBox('② Antwort von Claude einfügen')}
    ${hasKey ? `<button class="secondary block mt" data-act="createApp" data-id="${esc(j.id)}" ${ui.busy.app ? 'disabled' : ''}>${ui.busy.app ? 'KI schreibt … (ca. 1 min)' : '⚡ Direkt per API erstellen (ein paar Cent)'}</button>` : ''}
    <p class="small muted">Mehrere Stellen auf einmal: merken und im Tab „Bewerbungen“ gesammelt erstellen.</p></div>`}`;
};

views.profil = () => {
  const s = S(); const p = s.profile; const q = s.search; const st = s.settings;
  const f = (name, label, val, extra = '') => `<div><label>${label}</label><input name="${name}" value="${esc(val)}" ${extra} data-noautofocus="1"></div>`;
  return `<h1>Profil</h1>
  <div class="card"><h2>Lebenslauf</h2>
    <p class="small">Lade deinen Lebenslauf als PDF hoch (wird als Anhang mitgeschickt und von der KI in Text umgewandelt) oder füge den Text direkt ein.</p>
    <div class="btnrow"><label class="btn secondary">📎 Lebenslauf-PDF wählen<input type="file" accept="application/pdf,.pdf" class="hidden" data-change="cvPdf"></label>${p.cvPdf ? `<button class="ghost small" data-act="delCvPdf">PDF entfernen</button>` : ''}</div>
    ${p.cvPdf ? `<p class="small">✅ ${esc(p.cvPdf.name)} (${Math.round((p.cvPdf.b64.length * 0.75) / 1024)} KB) – wird bei E-Mail-Bewerbungen angehängt.</p>` : ''}
    ${ui.busy.cv ? '<p class="small">KI liest den Lebenslauf …</p>' : ''}
    <form data-form="cv"><label>Lebenslauf als Text (Grundlage für Matching und Anschreiben)</label><textarea name="cvText" rows="10" placeholder="Lebenslauf hier einfügen …" data-noautofocus="1">${esc(p.cvText)}</textarea>
    <button class="block mt">Lebenslauf speichern</button></form></div>

  <div class="card"><h2>Persönliche Angaben (Briefkopf)</h2><form data-form="profile"><div class="grid2">
    ${f('titel', 'Titel (z. B. Dr. med.)', p.titel)}${f('name', 'Vor- und Nachname', p.name, 'autocomplete="name"')}
    ${f('strasse', 'Straße, Nr.', p.strasse, 'autocomplete="street-address"')}${f('plzOrt', 'PLZ Ort', p.plzOrt)}
    ${f('telefon', 'Telefon', p.telefon, 'inputmode="tel" autocomplete="tel"')}${f('email', 'E-Mail', p.email, 'inputmode="email" autocomplete="email"')}
    </div>
    <label>Facharzt</label><select name="facharzt">${opt('0', 'Nein, kein Facharzt', p.facharzt ? '1' : '0')}${opt('1', 'Ja, Facharztanerkennung vorhanden', p.facharzt ? '1' : '0')}</select>
    <label>Berufserfahrung (Kurzform)</label><input name="erfahrung" value="${esc(p.erfahrung)}" data-noautofocus="1">
    <label>Weitere Qualifikationen (Sprachen, Promotion, Studien, Kurse …)</label><textarea name="extras" rows="3" data-noautofocus="1">${esc(p.extras)}</textarea>
    <label>Frühester Eintritt / Kündigungsfrist</label><input name="eintritt" value="${esc(p.eintritt)}" data-noautofocus="1">
    <button class="block mt">Speichern</button></form></div>

  <div class="card"><h2>Suchprofil</h2><form data-form="search"><div class="grid2">
    <div><label>Wunschgehalt (brutto/Jahr)</label><input name="wunschgehalt" inputmode="numeric" value="${esc(q.wunschgehalt)}" data-noautofocus="1"></div>
    <div><label>Homeoffice</label><select name="homeoffice">${opt('teilweise', 'mind. teilweise', q.homeoffice)}${opt('voll', 'möglichst remote', q.homeoffice)}${opt('egal', 'egal', q.homeoffice)}</select></div></div>
    <label>Region</label><input name="regionen" value="${esc(q.regionen)}" data-noautofocus="1">
    <label>Gesuchte Rollen (eine pro Zeile)</label><textarea name="rollen" rows="6" data-noautofocus="1">${esc(q.rollen)}</textarea>
    <label>Unternehmen, deren Karriereseiten durchsucht werden (eine pro Zeile)</label><textarea name="firmen" rows="8" data-noautofocus="1">${esc(q.firmen)}</textarea>
    <label>Jobportale (eine pro Zeile)</label><textarea name="portale" rows="5" data-noautofocus="1">${esc(q.portale)}</textarea>
    <label>Ausschließen</label><input name="ausschluss" value="${esc(q.ausschluss)}" placeholder="z. B. Außendienst/Vertrieb, Schichtdienst" data-noautofocus="1">
    <button class="block mt">Speichern</button></form>
    <button class="ghost small mt" data-act="resetLists">Firmen-, Portal- und Rollenlisten zurücksetzen</button></div>

  <div class="card"><h2>Claude-API-Key (optional)</h2>
    <p class="small">Nicht nötig: Suche und Anschreiben gehen kostenlos über deine normale Claude-App (Auftrag kopieren → Antwort einfügen). Mit einem API-Key (console.anthropic.com, Abrechnung nach Verbrauch) geht beides zusätzlich mit einem Tipp, ohne Hin- und Herkopieren.</p>
    <form data-form="apikey" class="row"><input name="key" type="password" autocomplete="off" placeholder="${st.apiKey ? '•••••••• gespeichert' : 'sk-ant-…'}" data-noautofocus="1"><button class="small">Speichern</button></form>
    ${st.apiKey ? '<button class="ghost small mt" data-act="delKey">Key entfernen</button>' : ''}
    <p class="small muted">Tipp: In der Anthropic-Konsole ein monatliches Ausgabenlimit setzen.</p></div>

  <div class="card"><h2>Sicherheit & Daten</h2>
    ${st.lockEnabled ? `<p class="small">🔒 App-Sperre aktiv (AES-256-verschlüsselt).</p><div class="btnrow"><button class="secondary" data-act="lockNow">Jetzt sperren</button><button class="secondary" data-act="disableLock">Sperre deaktivieren</button></div>`
      : `<p class="small">Lebenslauf und Kontaktdaten mit einem Code verschlüsselt speichern (mind. 6 Zeichen). Code vergessen = Daten weg.</p>
      <form data-form="lock"><input name="p1" type="password" placeholder="Code" autocomplete="new-password" data-noautofocus="1"><input class="mt" name="p2" type="password" placeholder="Code wiederholen" autocomplete="new-password" data-noautofocus="1"><button class="block mt">Sperre aktivieren</button></form>`}
    <div class="btnrow"><button class="secondary" data-act="exportData">⬇︎ Backup</button><label class="btn secondary">⬆︎ Backup laden<input type="file" accept=".json,application/json" class="hidden" data-change="importData"></label><button class="danger" data-act="wipe">Alles löschen</button></div></div>

  <div class="card small"><h2>Datenschutz</h2><ul>
    <li>Alle Daten (Lebenslauf, Kontaktdaten, Stellen, Bewerbungen) liegen <b>nur lokal auf deinem Gerät</b>. Kein eigener Server, kein Tracking.</li>
    <li>Die automatische Suche speichert nur Angaben aus öffentlichen Stellenanzeigen auf GitHub – keinen Namen, keinen Lebenslauf. Die Bewertung „passt zu … %“ berechnet dein Gerät.</li>
    <li>Im Gratis-Modus kopierst du den Auftrag (Suchprofil, Lebenslauf, Stelle) selbst in deine Claude-App – dort gelten die Datenschutz-Einstellungen deines Claude-Kontos. Mit API-Key gehen die Daten per HTTPS direkt an Anthropic (USA); API-Daten werden laut Anthropic standardmäßig nicht zum Training verwendet.</li>
    <li>Die Bewerbung selbst verschickst du über deine eigene Mail-App bzw. das Portal der Firma – die App sendet nichts automatisch.</li>
    <li>Keine Patientendaten in den Lebenslauf oder Notizen schreiben.</li></ul>
    <p class="muted">Version ${L.APP_VERSION}</p></div>`;
};

/* ---------- Router ---------- */
function route() { const h = location.hash.replace(/^#\/?/, '') || 'stellen'; const [r, id] = h.split('/'); return { r: views[r] ? r : 'stellen', id }; }
export function render() {
  if (!S()) return;
  const { r, id } = route();
  const key = r + '/' + (id || ''); const y = window.scrollY; const same = render.last === key; render.last = key;
  main().innerHTML = views[r](id);
  const top = r === 'job' ? (['neu', 'verworfen'].includes(findJob(id)?.status) ? 'stellen' : 'bewerbungen') : r;
  document.querySelectorAll('.tabbar a').forEach((a) => a.classList.toggle('active', a.dataset.tab === top));
  document.title = (r === 'job' ? findJob(id)?.titel || 'Stelle' : TABS.find((t) => t[0] === r)?.[1]) + ' · Job';
  window.scrollTo(0, same ? y : 0);
}
const rerenderIf = (r, id) => { const cur = route(); if (cur.r === r && (!id || cur.id === id)) render(); };

/* ---------- Aktionen ---------- */
const A = {};

async function pool(tasks, n) {
  let i = 0;
  const run = async () => { while (i < tasks.length) { const t = tasks[i++]; await t(); } };
  await Promise.all(Array.from({ length: Math.min(n, tasks.length) }, run));
}

A.search = async () => {
  const s = S();
  if (!ui.usePortals && !ui.useCompanies) { toast('Bitte Jobportale und/oder Firmen auswählen.'); return; }
  const rounds = [];
  if (ui.usePortals) { const pl = lines(s.search.portale); for (let i = 0; i < pl.length; i += 6) rounds.push(['portale', pl.slice(i, i + 6)]); }
  if (ui.useCompanies) { const fl = lines(s.search.firmen); for (let i = 0; i < fl.length; i += 7) rounds.push(['firmen', fl.slice(i, i + 7)]); }
  ui.busy.search = true; ui.error = ''; ui.progress = { done: 0, total: rounds.length, errors: [] }; render();
  let added = 0;
  const known = s.jobs.filter((j) => j.status !== 'verworfen').map((j) => `${j.titel} – ${j.firma}`);
  await pool(rounds.map(([kind, names]) => async () => {
    try {
      const res = await searchJobs(s.settings.apiKey, s, kind, names, known);
      const m = L.mergeJobs(S().jobs, res); S().jobs = m.items; added += m.added; save();
    } catch (e) {
      ui.progress.errors.push(`${kind === 'portale' ? 'Portale' : names.slice(0, 3).join(', ') + ' …'}: ${e.message}`);
      if (e.status === 401) ui.error = e.message;
    }
    ui.progress.done++; rerenderIf('stellen');
  }), 3);
  S().search.lastRun = today(); save();
  ui.busy.search = false;
  toast(added ? `${added} neue Stellen gefunden` : 'Keine neuen Stellen gefunden', 4000);
  rerenderIf('stellen');
};

A.syncAuto = () => syncAuto(true);
A.closeSheet = () => closeSheet();
const knownList = () => S().jobs.filter((j) => j.status !== 'verworfen').map((j) => `${j.titel} – ${j.firma}`);
A.freeSearch = () => copyAndOpen(freeSearchPrompt(S(), knownList()), 'Stellensuche');
A.freeApp = (el) => { const j = findJob(el.dataset.id); if (j) copyAndOpen(freeAppsPrompt(S(), [j]), 'Bewerbung'); };
A.freeApps = () => {
  const sel = batchSelection(batchCandidates());
  if (!sel.length) { toast('Bitte mindestens eine Stelle auswählen.'); return; }
  copyAndOpen(freeAppsPrompt(S(), sel), `${sel.length} Bewerbungen`);
};
A.pasteAnswer = async (el) => {
  let text = '';
  try { text = await navigator.clipboard.readText(); } catch { /* nicht erlaubt */ }
  if (!text) { toast('Zwischenablage leer oder nicht lesbar – bitte unten manuell einfügen.', 4500); const d = el.parentElement.querySelector('details'); if (d) d.open = true; return; }
  importAnswer(text);
};
A.setStatus = (el) => { const j = findJob(el.dataset.id); if (!j) return; j.status = el.dataset.s; toast(j.status === 'gemerkt' ? 'Gemerkt' : 'Verworfen'); commit(); };

async function runApp(id, opts = {}) {
  const j = findJob(id); if (!j) return;
  ui.busy.app = true; ui.appError = ''; render();
  try {
    const app = await generateApplication(S().settings.apiKey, S(), j, opts);
    const fresh = findJob(id);
    if (fresh) { fresh.app = app; if (['neu', 'gemerkt'].includes(fresh.status)) fresh.status = 'entwurf'; if (app.emailAn && !fresh.kontaktEmail) fresh.kontaktEmail = app.emailAn; save(); }
    toast(opts.wish ? 'Überarbeitet' : 'Bewerbung erstellt – jetzt prüfen und anpassen', 3500);
  } catch (e) { ui.appError = e.message; }
  ui.busy.app = false; rerenderIf('job', id);
}
A.createApp = (el) => runApp(el.dataset.id);
A.regenerate = (el) => { if (!confirm('Anschreiben komplett neu erstellen? Deine Änderungen gehen verloren.')) return; runApp(el.dataset.id); };

function letterText(j) {
  const a = j.app; const p = S().profile;
  return `${a.anrede}\n\n${a.anschreiben}\n\n${a.gruss}\n${L.fullName(p)}`;
}
function pdfFiles(j) {
  const p = S().profile; const files = [];
  const bytes = letterPdf(p, j.app, today());
  files.push(new File([bytes], `Anschreiben_${L.fileSafe(j.firma)}.pdf`, { type: 'application/pdf' }));
  if (p.cvPdf?.b64) {
    const bin = atob(p.cvPdf.b64); const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    files.push(new File([arr], p.cvPdf.name || 'Lebenslauf.pdf', { type: 'application/pdf' }));
  }
  return files;
}
function openBlob(file, download = false) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a'); a.href = url; a.rel = 'noopener';
  if (download) a.download = file.name; else a.target = '_blank';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
A.previewPdf = (el) => { const j = findJob(el.dataset.id); if (j?.app) openBlob(pdfFiles(j)[0]); };
A.downloadPdf = async (el) => {
  const j = findJob(el.dataset.id); if (!j?.app) return;
  const files = pdfFiles(j);
  try { if (navigator.canShare?.({ files })) { await navigator.share({ files, title: j.app.betreff }); return; } } catch (e) { if (e?.name === 'AbortError') return; }
  files.forEach((f) => openBlob(f, true));
};
A.copyLetter = async (el) => {
  const j = findJob(el.dataset.id); if (!j?.app) return;
  try { await navigator.clipboard.writeText(letterText(j)); toast('Anschreiben kopiert'); } catch { toast('Kopieren nicht möglich – bitte Text manuell markieren.'); }
};
A.sendMail = async (el) => {
  const j = findJob(el.dataset.id); if (!j?.app) return;
  const a = j.app;
  if (a.emailAn) { try { await navigator.clipboard.writeText(a.emailAn); } catch { /* egal */ } }
  const files = pdfFiles(j);
  const text = a.emailText || letterText(j);
  try {
    if (navigator.canShare?.({ files })) {
      await navigator.share({ files, title: a.emailBetreff || a.betreff, text });
    } else {
      files.forEach((f) => openBlob(f, true));
      location.href = L.mailtoUrl(a.emailAn, a.emailBetreff || a.betreff, text + '\n\n(Bitte die heruntergeladenen PDFs anhängen.)');
    }
  } catch (e) { if (e?.name === 'AbortError') return; toast('Teilen fehlgeschlagen: ' + e.message, 4000); return; }
  if (a.emailAn) toast('Empfänger-Adresse wurde kopiert – im Mail-Feld „An“ einfügen.', 4000);
  setTimeout(() => { if (confirm('Wurde die Bewerbung abgeschickt? Dann als „beworben“ markieren.')) A.markApplied({ dataset: { id: j.id } }); }, 800);
};
A.markApplied = (el) => { const j = findJob(el.dataset.id); if (!j) return; j.status = 'beworben'; j.appliedAt = today(); toast('Als beworben markiert – viel Erfolg! 🍀'); commit(); };

A.delCvPdf = () => { if (!confirm('Lebenslauf-PDF entfernen?')) return; S().profile.cvPdf = null; commit(); };
A.resetLists = () => {
  if (!confirm('Rollen-, Firmen- und Portallisten auf die Standardwerte zurücksetzen?')) return;
  const q = S().search; q.rollen = L.DEFAULT_ROLES; q.firmen = L.DEFAULT_COMPANIES; q.portale = L.DEFAULT_PORTALS; commit(); toast('Zurückgesetzt');
};
A.delKey = () => { S().settings.apiKey = ''; commit(); toast('Key entfernt'); };
A.disableLock = async () => { if (!confirm('Sperre deaktivieren? Daten werden dann unverschlüsselt gespeichert.')) return; await disableLock(); toast('Sperre deaktiviert'); render(); };
A.lockNow = async () => { await save(true); location.reload(); };
A.exportData = async () => {
  const { name, text } = await exportBackup();
  const file = new File([text], name, { type: 'application/json' });
  try { if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: 'Job-App Backup' }); return; } } catch (e) { if (e?.name === 'AbortError') return; }
  openBlob(file, true);
};
A.wipe = async () => {
  if (!confirm('Wirklich ALLE Daten der Job-App auf diesem Gerät löschen?')) return;
  if (prompt('Zur Bestätigung LÖSCHEN eintippen') !== 'LÖSCHEN') { toast('Abgebrochen'); return; }
  wipeAll(); location.hash = '#/stellen'; location.reload();
};

/* ---------- Formulare ---------- */
const F = {};
const val = (fd, k) => String(fd.get(k) ?? '').trim();
F.profile = (fd) => { const p = S().profile; for (const k of ['titel', 'name', 'strasse', 'plzOrt', 'telefon', 'email', 'erfahrung', 'extras', 'eintritt']) p[k] = val(fd, k); p.facharzt = val(fd, 'facharzt') === '1'; L.rescore(S()); toast('Gespeichert'); commit(); };
F.cv = (fd) => { S().profile.cvText = val(fd, 'cvText'); toast('Lebenslauf gespeichert'); commit(); };
F.search = (fd) => {
  const q = S().search;
  q.wunschgehalt = L.parseSalary(val(fd, 'wunschgehalt')) || 100000;
  for (const k of ['homeoffice', 'regionen', 'rollen', 'firmen', 'portale', 'ausschluss']) q[k] = val(fd, k);
  S().filter.hoOnly = q.homeoffice !== 'egal' && S().filter.hoOnly;
  L.rescore(S()); toast('Suchprofil gespeichert'); commit();
};
F.revise = (fd, form, submitter) => {
  const id = route().id; const j = findJob(id); if (!j?.app) return;
  const wish = val(fd, 'wish') || 'insgesamt verbessern';
  if (submitter?.value === 'api') runApp(id, { current: j.app, wish });
  else copyAndOpen(freeRevisePrompt(S(), j, wish), 'Überarbeitung');
};
F.answer = (fd, form) => { if (importAnswer(val(fd, 'text'))) form.reset(); };
F.manualJob = (fd, form) => {
  const url = L.safeUrl(val(fd, 'url')); const titel = val(fd, 'titel'); const firma = val(fd, 'firma');
  if (!url || !titel || !firma) { toast('Bitte Link (https://…), Titel und Firma angeben.'); return; }
  const j = L.manualJob(S(), { titel, firma, url });
  form.reset(); save();
  if (j) { toast('Gemerkt'); location.hash = '#/job/' + j.id; } else toast('Diese Stelle ist schon gespeichert.');
};
F.apikey = (fd, form) => { const k = val(fd, 'key'); if (!k) return; if (!/^sk-ant-/.test(k)) { toast('Das sieht nicht wie ein Claude-API-Key aus (beginnt mit sk-ant-).', 4000); return; } S().settings.apiKey = k; form.reset(); toast('Key gespeichert'); commit(); };
F.lock = async (fd) => {
  const a = val(fd, 'p1'); const b = val(fd, 'p2');
  if (a.length < 6) { toast('Mindestens 6 Zeichen.'); return; } if (a !== b) { toast('Codes stimmen nicht überein.'); return; }
  await enableLock(a); toast('Sperre aktiviert – Daten verschlüsselt'); render();
};
F.unlock = async (fd, form) => {
  try { await unlock(val(fd, 'pass')); start(); } catch { $('#lockMsg').textContent = 'Falscher Code.'; form.reset(); }
};

/* ---------- Change/Input ---------- */
const C = {};
C.usePortals = (el) => { ui.usePortals = el.checked; };
C.useCompanies = (el) => { ui.useCompanies = el.checked; };
C.filter = (el) => { const f = S().filter; f[el.dataset.k] = el.dataset.k === 'sort' ? el.value : +el.value; commit(); };
C.batchSel = (el) => { ui.batchSel[el.dataset.id] = el.checked; render(); };
C.filterFa = (el) => { S().filter.ohneFacharzt = el.checked; commit(); };
C.filterHo = (el) => { S().filter.hoOnly = el.checked; commit(); };
C.status = (el) => { const j = findJob(el.dataset.id); if (!j) return; j.status = el.value; if (j.status === 'beworben' && !j.appliedAt) j.appliedAt = today(); commit(); };
C.cvPdf = async (el) => {
  const file = el.files?.[0]; el.value = ''; if (!file) return;
  if (file.size > 3 * 1024 * 1024) { toast('Die PDF ist größer als 3 MB – bitte verkleinern.', 4000); return; }
  const buf = new Uint8Array(await file.arrayBuffer());
  let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  const b64 = btoa(bin); const s = S();
  s.profile.cvPdf = { name: file.name.replace(/[^\w.\- äöüÄÖÜß]/g, '_') || 'Lebenslauf.pdf', b64 }; commit();
  if (!s.settings.apiKey) { toast('PDF gespeichert. Ohne API-Key bitte den Text zusätzlich unten einfügen.', 4500); return; }
  if (s.profile.cvText && !confirm('Lebenslauf-Text aus der PDF neu einlesen und den bisherigen Text ersetzen?')) return;
  ui.busy.cv = true; render();
  try { s.profile.cvText = (await extractCv(s.settings.apiKey, b64)).trim(); toast('Lebenslauf eingelesen – bitte kurz prüfen'); } catch (e) { toast(e.message, 5000); }
  ui.busy.cv = false; commit();
};
C.importData = async (el) => {
  const file = el.files?.[0]; if (!file) return;
  try {
    const text = await file.text(); let pass = null;
    if (JSON.parse(text).ct) pass = prompt('Code des verschlüsselten Backups');
    const data = await importBackup(text, pass);
    if (!confirm('Backup laden? Die aktuellen Daten werden ersetzt.')) return;
    store.state = data; await save(true); toast('Backup geladen'); render();
  } catch (e) { toast('Backup konnte nicht geladen werden: ' + (e.message || 'falscher Code?'), 5000); }
  el.value = '';
};

const I = {};
let qTimer = null;
I.filterQ = (el) => { S().filter.q = el.value; clearTimeout(qTimer); qTimer = setTimeout(() => { save(); const l = $('#jobList'); if (l) { const list = L.filterJobs(S().jobs, S().filter); l.innerHTML = list.map(jobCard).join('') || '<div class="card muted center">Keine Treffer.</div>'; } }, 200); };
I.jobNotes = (el) => { const j = findJob(el.dataset.id); if (j) { j.notes = el.value; save(); } };
I.appField = (el) => {
  const j = findJob(route().id); if (!j?.app) return;
  const k = el.dataset.k; const a = j.app;
  if (k.startsWith('emp.')) { a.empfaenger = a.empfaenger || { firma: '', person: '', adresse: [] }; const kk = k.slice(4); a.empfaenger[kk] = kk === 'adresse' ? lines(el.value) : el.value; } else a[k] = el.value;
  if (k === 'anschreiben') { const w = $('#wordCount'); if (w) w.textContent = `${wordCount(el.value)} Wörter (Ziel: 250–350)`; }
  a.updated = new Date().toISOString(); save();
};

/* ---------- Events & Start ---------- */
function bindEvents() {
  document.addEventListener('click', (e) => { const el = e.target.closest('[data-act]'); if (!el) return; const fn = A[el.dataset.act]; if (!fn) return; e.preventDefault(); fn(el, e); });
  document.addEventListener('change', (e) => { const el = e.target.closest('[data-change]'); if (el && C[el.dataset.change]) C[el.dataset.change](el, e); });
  document.addEventListener('input', (e) => { const el = e.target.closest('[data-input]'); if (el && I[el.dataset.input]) I[el.dataset.input](el, e); });
  document.addEventListener('submit', (e) => { const form = e.target.closest('form[data-form]'); if (!form) return; e.preventDefault(); const fn = F[form.dataset.form]; if (fn) fn(new FormData(form), form, e.submitter); });
  window.addEventListener('hashchange', () => { ui.appError = ''; closeSheet(); render(); });
  window.addEventListener('save-error', (e) => toast('Speichern fehlgeschlagen: ' + e.detail, 5000));
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden) { hiddenAt = Date.now(); if (S()) await save(true); return; }
    const st = S()?.settings;
    if (st?.lockEnabled && hiddenAt && Date.now() - hiddenAt > (st.autoLockMin || 5) * 60000 && !ui.busy.search && !ui.busy.app) { location.reload(); return; }
    syncAuto();
  });
  window.addEventListener('pagehide', () => { if (S()) save(true); });
}

function shell() {
  document.body.innerHTML = `<main id="main"></main>
  <nav class="tabbar">${TABS.map(([k, l]) => `<a href="#/${k}" data-tab="${k}">${ICONS[k]}<span>${l}</span></a>`).join('')}</nav>`;
}
function lockScreen() {
  document.body.innerHTML = `<div class="lock"><div style="font-size:54px">🔒</div><h1>Job</h1><p class="muted">Deine Daten sind verschlüsselt.</p>
  <form data-form="unlock" style="width:100%;display:flex;flex-direction:column;align-items:center;gap:10px"><input name="pass" type="password" autocomplete="current-password" placeholder="Code" autofocus><button style="min-width:200px">Entsperren</button></form>
  <p id="lockMsg" style="color:var(--bad)"></p>
  <details class="small muted" style="max-width:320px"><summary>Code vergessen?</summary><p>Ohne Code können die Daten nicht entschlüsselt werden. Du kannst alles löschen und neu starten.</p><button class="danger small" data-act="wipe">Alles löschen</button></details></div>`;
}
function start() { shell(); render(); requestPersistence(); syncAuto(); }

function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('./sw.js', { scope: './' }).then((reg) => {
    const show = (w) => {
      if (document.querySelector('.update')) return;
      const b = document.createElement('div'); b.className = 'update';
      b.innerHTML = '<span>Neue Version verfügbar</span><button>Aktualisieren</button>';
      b.querySelector('button').onclick = async () => { if (S()) await save(true); w.postMessage('skipWaiting'); };
      document.body.appendChild(b);
    };
    if (reg.waiting && navigator.serviceWorker.controller) show(reg.waiting);
    reg.addEventListener('updatefound', () => { const w = reg.installing; if (!w) return; w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) show(w); }); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch((e) => console.warn('SW-Registrierung fehlgeschlagen', e));
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (reloading) return; reloading = true; location.reload(); });
}

bindEvents();
registerSW();
if (isEncrypted()) lockScreen();
else {
  store.state = loadPlain();
  if (!store.state) { newState(); save(true); setTimeout(() => toast('Willkommen! Lege zuerst im Profil deinen Lebenslauf und deine Kontaktdaten an.', 4500), 400); }
  start();
}
window.__job = { store, L, render };
