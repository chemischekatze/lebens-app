import { store, save, isEncrypted, loadPlain, unlock, enableLock, disableLock, newState, wipeAll } from './store.js';
import * as L from './logic.js';
import { TOOLS, buildPrompt } from './prompts.js';
import { askClaude } from './ai.js';

const { esc } = L;
const $ = (s, r = document) => r.querySelector(s);
const S = () => store.state.settings;

// Falldaten leben nur im Arbeitsspeicher und werden nie gespeichert.
const freshCase = () => ({ form: { text: { art: 'entlassung' } }, result: {}, error: {}, busy: {}, stale: {}, own: '', images: [], name: '', dob: '', scores: {}, calc: {} });
let C = freshCase();

const TABS = [['roentgen', 'Röntgen', '🩻'], ['diagnose', 'Diagnose', '🔎'], ['station', 'Station', '📝'], ['scores', 'Scores', '🧮'], ['mehr', 'Mehr', '⚙️']];
let stationTool = 'text';
const route = () => { const r = location.hash.replace(/^#\/?/, ''); return TABS.some((t) => t[0] === r) ? r : 'roentgen'; };
const toolId = () => (route() === 'station' ? stationTool : route());

function toast(msg, ms = 3000) {
  document.querySelectorAll('.toast').forEach((x) => x.remove());
  const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), ms);
}
function closeSheet() { $('#sheet')?.remove(); }
function openSheet(html) {
  closeSheet();
  const bg = document.createElement('div'); bg.className = 'sheet-bg'; bg.id = 'sheet';
  bg.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
  document.body.appendChild(bg);
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { toast('Kopieren nicht möglich'); return false; }
}

/* ---------- Ansichten ---------- */
function field(tool, f) {
  const v = C.form[tool]?.[f.id] ?? '';
  const id = `f-${tool}-${f.id}`;
  const attrs = `id="${id}" data-f="${f.id}" placeholder="${esc(f.placeholder || '')}" autocomplete="off"`;
  let el;
  if (f.type === 'select') el = `<select ${attrs}>${f.options.map((o) => { const [k, l] = Array.isArray(o) ? o : [o, o || 'keine Angabe']; return `<option value="${esc(k)}"${k === v ? ' selected' : ''}>${esc(l)}</option>`; }).join('')}</select>`;
  else if (f.type === 'textarea') el = `<textarea ${attrs}${f.big ? ' style="min-height:220px"' : ''}>${esc(v)}</textarea>`;
  else el = `<input ${attrs} ${f.type === 'number' ? 'inputmode="decimal"' : ''} value="${esc(v)}">`;
  return `<div><label for="${id}">${esc(f.label)}</label>${el}</div>`;
}

const VERDICT = {
  FRAKTURVERDACHT: ['bad', 'Frakturverdacht', 'Hinweis der KI, kein Befund. Klinisch und am Originalbild bestätigen.'],
  KEIN_NACHWEIS: ['neutral', 'Keine Fraktur erkannt', 'Das schließt eine Fraktur nicht aus. Bei passender Klinik wie eine Fraktur behandeln und weiter abklären.'],
  UNKLAR: ['warn', 'Nicht beurteilbar', 'Aus diesen Bildern lässt sich nichts Verlässliches ableiten. Weitere Ebene oder Schnittbild erwägen.'],
};
const OWN = { fraktur: 'Fraktur', keine: 'Keine Fraktur', unsicher: 'Unsicher' };

function resultView(id) {
  if (C.busy[id]) return `<div class="card" role="status"><b>KI arbeitet …</b><p class="muted small">Das kann ein bis zwei Minuten dauern. App offen lassen.</p><button class="secondary small" data-a="cancel">Abbrechen</button></div>`;
  if (C.error[id]) return `<div class="banner warn" role="alert">${esc(C.error[id])}</div>`;
  const text = C.result[id];
  if (!text) return '';
  const stale = `<div class="banner warn" id="stale"${C.stale[id] ? '' : ' hidden'}>Eingaben wurden danach geändert. Dieses Ergebnis passt nicht mehr dazu.</div>`;
  if (TOOLS[id].doc) {
    return `<div class="card" id="result"><h2>Entwurf</h2>${stale}<div class="grid2">
      <div><label for="p-name">Name (bleibt auf dem Gerät)</label><input id="p-name" data-p="name" value="${esc(C.name)}" autocomplete="off"></div>
      <div><label for="p-dob">Geburtsdatum (bleibt hier)</label><input id="p-dob" data-p="dob" value="${esc(C.dob)}" autocomplete="off"></div></div>
      <label for="doc">Text (bearbeitbar)</label><textarea id="doc" class="doc">${esc(text)}</textarea>
      <p class="muted small">Name und Geburtsdatum werden erst beim Kopieren eingesetzt. Vor dem Unterschreiben Seite, Medikation und alle Stellen in [Klammern] prüfen.</p>
      <div class="btnrow"><button data-a="copydoc">Text kopieren</button></div></div>`;
  }
  let head = ''; let body = text;
  if (id === 'roentgen') {
    const x = L.parseXray(text); body = x.body;
    const [cls, title, note] = VERDICT[x.verdict];
    const own = OWN[C.own];
    head = `<div class="card verdict ${cls}"><h2>${title}</h2><p>${note}</p>${own ? `<p class="small muted">Dein Eindruck: ${own}</p>` : ''}</div>
      ${L.discrepancy(C.own, x.verdict) ? '<div class="banner warn"><b>Abweichung zu deinem Eindruck.</b> Bild nochmals gezielt ansehen und Oberarzt oder Radiologie dazuholen.</div>' : ''}`;
  }
  return `<div id="result">${stale}${head}<div class="card out">${L.mdToHtml(body)}
    <p class="muted small">KI-Vorschlag, kann falsch sein. Dosierungen und Vorgehen vor der Anwendung prüfen.</p>
    <div class="btnrow"><button class="secondary" data-a="copyres">Kopieren</button></div></div></div>`;
}

function toolView(id) {
  const t = TOOLS[id];
  const img = t.images ? `<div class="card"><h2>Bilder</h2>
      <p class="small muted">Am besten zwei Ebenen als JPG/PNG aus dem PACS. Fotos vom Monitor sind deutlich schlechter. <b>Namen im Bild mit dem Finger übermalen</b> (Rechteck ziehen).</p>
      <div id="imgs"></div>
      <label class="btn secondary" style="color:var(--text);font-size:16px">Bild hinzufügen<input type="file" id="file" accept="image/*" multiple hidden></label></div>
    <div class="card"><h2>Dein Eindruck zuerst *</h2><p class="small muted">Wird nicht an die KI geschickt, sondern nur verglichen.</p>
      <div class="seg" style="margin:0">${Object.entries(OWN).map(([k, l]) => `<button data-own="${k}" aria-pressed="${C.own === k}" class="${C.own === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>` : '';
  const go = S().apiKey
    ? `<button class="block" data-a="run"${C.busy[id] ? ' disabled' : ''}>${t.doc ? 'Text erstellen' : 'Auswerten'}</button>`
    : `<button class="block" data-a="copyprompt">Auftrag für Claude kopieren</button>
       <button class="block secondary mt" data-a="paste">Antwort einfügen</button>
       <p class="muted small">Ohne API-Key: Auftrag in Claude einfügen${t.images ? ', geschwärzte Bilder anhängen' : ''}, Antwort zurückkopieren. Mit Key (unter „Mehr“) geht es mit einem Tipp.</p>
       ${t.images ? '<button class="block secondary" data-a="shareimg">Geschwärzte Bilder speichern/teilen</button>' : ''}`;
  return `${img}<div class="card">${t.fields.map((f) => field(id, f)).join('')}<div class="mt">${go}</div></div>${resultView(id)}`;
}

function scoresView() {
  const c = C.calc;
  const inp = (k, l) => `<div><label for="c-${k}">${l}</label><input id="c-${k}" data-c="${k}" inputmode="decimal" value="${esc(c[k] ?? '')}" autocomplete="off"></div>`;
  return `<div class="card"><h2>Nierenfunktion (Cockcroft-Gault)</h2><div class="grid2">${inp('age', 'Alter')}${inp('weight', 'Gewicht (kg)')}${inp('krea', 'Kreatinin')}
      <div><label for="c-unit">Einheit</label><select id="c-unit" data-c="unit"><option value="mg">mg/dl</option><option value="umol"${c.unit === 'umol' ? ' selected' : ''}>µmol/l</option></select></div></div>
      <label class="chk"><input type="checkbox" data-c="female"${c.female ? ' checked' : ''}> weiblich</label><p id="crcl"></p></div>
    <div class="card"><h2>Schockindex</h2><div class="grid2">${inp('hf', 'Herzfrequenz')}${inp('rr', 'RR systolisch')}</div><p id="si"></p></div>
    <h2 class="section">Entscheidungsregeln</h2>
    ${L.SCORES.map((s) => `<details class="card score"${C.scores[s.id] ? ' open' : ''}><summary>${esc(s.name)}</summary><p class="small muted">${esc(s.who)}</p>
      ${s.items.map((it, i) => `<label class="chk"><input type="checkbox" data-s="${s.id}" data-i="${i}"${C.scores[s.id]?.[i] ? ' checked' : ''}> ${esc(it)}</label>`).join('')}<div id="sc-${s.id}"></div></details>`).join('')}
    <h2 class="section">Leicht zu übersehen</h2>
    ${L.PITFALLS.map(([n, l]) => `<details class="card out"><summary>${esc(n)}</summary><ul>${l.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details>`).join('')}
    <p class="muted small">Funktioniert offline und ohne KI. Regeln ersetzen nicht das klinische Urteil.</p>`;
}
function updateScores() {
  const g = L.cockcroft(C.calc);
  $('#crcl').innerHTML = g == null ? '<span class="muted">Werte eingeben (nur Erwachsene; Einheit beachten).</span>' : `<b class="big">${g}</b> ml/min <span class="muted small">Bei akutem Nierenversagen nicht verwertbar.</span>`;
  const s = L.shockIndex(C.calc.hf, C.calc.rr);
  $('#si').innerHTML = s == null ? '<span class="muted">Werte eingeben.</span>' : `<b class="big">${String(s).replace('.', ',')}</b> ${s >= 0.9 ? '<span class="pill bad">erhöht – an Blutung denken</span>' : '<span class="muted small">Unter Betablocker oder im Alter falsch niedrig möglich.</span>'}`;
  for (const x of L.SCORES) {
    const el = $(`#sc-${x.id}`);
    // Ohne Eingabe kein Ergebnis: ein leeres Formular ist keine Entwarnung.
    if (!C.scores[x.id]) { el.innerHTML = `<button class="secondary small mt" data-none="${x.id}">Geprüft: nichts trifft zu</button>`; continue; }
    const r = L.evalScore(x.id, C.scores[x.id]);
    el.innerHTML = `<p class="rec ${r.cls === 'good' ? 'good' : 'warn'}" role="status"><b>${esc(r.text)}</b></p>`;
  }
}

function moreView() {
  const s = S();
  return `<div class="card"><h2>Claude-API-Key</h2><p class="small muted">Optional. Erstellen unter platform.claude.com, Abrechnung nach Verbrauch. Der Key bleibt auf diesem Gerät.</p>
      <label for="key">API-Key</label><input id="key" type="password" autocomplete="off" value="${esc(s.apiKey)}"></div>
    <div class="card"><h2>Deine Vorlagen</h2>
      <label for="stil">Briefstil: ein anonymisierter Beispielbrief</label><textarea id="stil">${esc(s.briefstil)}</textarea>
      <label for="haus">Hausstandards (z. B. Antibiose, Thromboseprophylaxe, Schmerzschema)</label><textarea id="haus">${esc(s.hausstandard)}</textarea>
      <div class="btnrow"><button data-a="savesettings">Speichern</button></div></div>
    <div class="card"><h2>App-Sperre</h2><p class="small muted">Verschlüsselt Key und Vorlagen mit deinem Code. Vergessener Code = Daten weg.</p>
      ${s.lockEnabled ? '<button class="secondary" data-a="unlockoff">Sperre ausschalten</button>' : '<label for="code">Code (mind. 6 Zeichen)</label><input id="code" type="password" autocomplete="new-password"><div class="btnrow"><button class="secondary" data-a="lockon">Sperre einschalten</button></div>'}</div>
    <div class="card"><h2>Grenzen und Datenschutz</h2>${limits()}</div>
    <button class="danger block" data-a="wipe">Alle Daten dieser App löschen</button><p class="muted small center">Version ${L.APP_VERSION}</p>`;
}
const limits = () => `<ul class="small">
  <li>Kein Medizinprodukt und nicht für Diagnosen validiert. Auf Röntgenbildern kann die KI Frakturen übersehen oder erfinden.</li>
  <li>Nur anonymisiert nutzen. Bilder und Texte gehen beim Auswerten an Anthropic (USA). Auch ohne Namen kann ein Fall erkennbar sein: vorher mit Klinik und Datenschutz klären (Schweigepflicht, DSGVO).</li>
  <li>Die Namenserkennung ist eine Hilfe und findet nicht alles.</li>
  <li>Falldaten werden nicht gespeichert und sind nach dem Schließen der App weg.</li></ul>`;

function render() {
  const r = route();
  const id = toolId(); const t = TOOLS[id];
  const title = r === 'station' ? ['Station', t.sub] : t ? [t.title, t.sub] : r === 'scores' ? ['Scores & Regeln', 'Rechner und Merkhilfen, auch offline.'] : ['Mehr', 'Key, Vorlagen, Datenschutz.'];
  $('#main').innerHTML = `<div class="row between"><h1>${title[0]}</h1>${r === 'mehr' ? '' : '<button class="secondary small" data-a="new">Neuer Fall</button>'}</div><p class="sub">${esc(title[1])}</p>
    ${r === 'station' ? `<div class="seg">${['text', 'medikation'].map((k) => `<button data-st="${k}" aria-pressed="${k === stationTool}" class="${k === stationTool ? 'on' : ''}">${TOOLS[k].title}</button>`).join('')}</div>` : ''}
    ${t ? toolView(id) : r === 'scores' ? scoresView() : moreView()}`;
  let nav = $('.tabbar');
  if (!nav) { nav = document.createElement('nav'); nav.className = 'tabbar'; document.body.appendChild(nav); }
  nav.innerHTML = TABS.map(([k, l, i]) => `<a href="#/${k}" class="${k === r ? 'active' : ''}"${k === r ? ' aria-current="page"' : ''}><span aria-hidden="true" style="font-size:22px">${i}</span>${l}</a>`).join('');
  if (r === 'roentgen') drawImages();
  if (r === 'scores') updateScores();
}

/* ---------- Bilder: verkleinern, Metadaten entfernen, schwärzen ---------- */
const MAX_EDGE = 2400;
async function addFiles(files) {
  const target = C;
  for (const file of files) {
    if (target.images.length >= 4) { toast('Höchstens 4 Bilder'); break; }
    const url = URL.createObjectURL(file);
    try {
      const im = new Image(); im.src = url; await im.decode();
      const k = Math.min(1, MAX_EDGE / Math.max(im.naturalWidth, im.naturalHeight));
      const base = document.createElement('canvas');
      base.width = Math.round(im.naturalWidth * k); base.height = Math.round(im.naturalHeight * k);
      base.getContext('2d').drawImage(im, 0, 0, base.width, base.height);
      target.images.push({ base, boxes: [] });
    } catch { toast('Datei nicht lesbar. DICOM bitte vorher als JPG/PNG exportieren.', 5000); } finally { URL.revokeObjectURL(url); }
  }
  if (target !== C) return;
  markStale('roentgen'); render();
}
function paint(cv, img, extra) {
  cv.width = img.base.width; cv.height = img.base.height;
  const g = cv.getContext('2d'); g.drawImage(img.base, 0, 0); g.fillStyle = '#000';
  for (const b of extra ? [...img.boxes, extra] : img.boxes) g.fillRect(...b);
  if (extra) { g.strokeStyle = '#ff6b2c'; g.lineWidth = Math.max(2, cv.width / 300); g.strokeRect(...extra); }
}
const exportCanvas = (img) => { const cv = document.createElement('canvas'); paint(cv, img); return cv; };
function drawImages() {
  const host = $('#imgs'); host.innerHTML = '';
  C.images.forEach((img, i) => {
    const d = document.createElement('div'); d.className = 'xr';
    d.innerHTML = `<canvas aria-label="Röntgenbild ${i + 1}, zum Schwärzen Rechteck ziehen"></canvas><div class="btnrow"><button class="secondary small" data-undo="${i}">Schwärzung zurück</button><button class="secondary small" data-del="${i}">Bild entfernen</button></div>`;
    host.appendChild(d);
    const cv = $('canvas', d); paint(cv, img);
    let start = null;
    const pos = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
    const box = (e) => { const p = pos(e); return [Math.min(start[0], p[0]), Math.min(start[1], p[1]), Math.abs(p[0] - start[0]), Math.abs(p[1] - start[1])]; };
    cv.onpointerdown = (e) => { start = pos(e); cv.setPointerCapture(e.pointerId); };
    cv.onpointermove = (e) => { if (start) paint(cv, img, box(e)); };
    cv.onpointerup = (e) => { if (!start) return; const b = box(e); start = null; if (b[2] > 6 && b[3] > 6) { img.boxes.push(b); markStale('roentgen'); } paint(cv, img); };
    cv.onpointercancel = () => { start = null; paint(cv, img); };
  });
}

/* ---------- Ablauf ---------- */
function markStale(id) { if (C.result[id]) { C.stale[id] = true; $('#stale')?.removeAttribute('hidden'); } }

// Prüft Pflichtfelder, Hinweise und Personenangaben; ruft danach next() auf.
function guard(id, next) {
  const t = TOOLS[id]; const form = C.form[id] || {};
  const miss = t.fields.find((f) => f.required && !String(form[f.id] || '').trim());
  if (t.images && !C.images.length) return toast('Bitte zuerst ein Bild hinzufügen');
  if (t.images && !C.own) return toast('Bitte zuerst deinen eigenen Eindruck wählen');
  if (miss) return toast(`Bitte ausfüllen: ${miss.label.replace(' *', '')}`);
  if (!S().ack) {
    openSheet(`<h2>Bevor du loslegst</h2>${limits()}<button class="block" id="ok">Verstanden</button><button class="block secondary mt" id="no">Abbrechen</button>`);
    $('#ok').onclick = () => { S().ack = true; save(); closeSheet(); guard(id, next); };
    $('#no').onclick = closeSheet;
    return undefined;
  }
  const hits = t.fields.flatMap((f) => L.findIdentifiers(form[f.id]));
  if (hits.length || t.images) {
    openSheet(`<h2>Anonym?</h2>${hits.length ? `<p>Mögliche Personenangaben im Text:</p><ul>${hits.map((h) => `<li>${esc(h.kind)}: <b>${esc(h.text)}</b></li>`).join('')}</ul>` : ''}
      ${t.images ? `<p>Sind Name, Geburtsdatum und Fallnummer auf ${C.images.length > 1 ? `allen ${C.images.length} Bildern` : 'dem Bild'} geschwärzt?</p>` : ''}
      ${hits.length ? '<button class="block" id="red">Im Text schwärzen und weiter</button><button class="block secondary mt" id="go">Ist unkritisch, weiter</button>' : '<button class="block" id="go">Ja, weiter</button>'}
      <button class="block secondary mt" id="no">Zurück</button>`);
    $('#no').onclick = closeSheet;
    $('#go').onclick = () => { closeSheet(); next(); };
    if ($('#red')) $('#red').onclick = () => {
      for (const f of t.fields) if (form[f.id] && f.type !== 'select') form[f.id] = L.redact(form[f.id]);
      closeSheet(); render(); next();
    };
    return undefined;
  }
  return next();
}

async function run(id) {
  const c = C; const t = TOOLS[id]; // Fall festhalten: eine späte Antwort darf nie beim nächsten Fall landen
  if (c.busy[id]) return;
  const ctl = new AbortController();
  c.busy[id] = ctl; delete c.error[id]; delete c.result[id]; delete c.stale[id];
  const args = { apiKey: S().apiKey, system: t.system, prompt: buildPrompt(id, c.form[id] || {}, S()), web: t.web, effort: t.effort, signal: ctl.signal,
    images: t.images ? c.images.map((im) => exportCanvas(im).toDataURL('image/jpeg', 0.92).split(',')[1]) : [] };
  c.dirty = { ...c.dirty, [id]: false };
  render();
  try { c.result[id] = await askClaude(args); c.stale[id] = !!c.dirty[id]; } catch (e) { if (e.name !== 'AbortError') c.error[id] = e.message; }
  delete c.busy[id];
  if (c !== C) return;
  if (toolId() === id) { render(); $('#result')?.scrollIntoView({ behavior: 'smooth' }); } else toast(`${t.title}: fertig`);
}

const ACTIONS = {
  new() {
    if (!confirm('Neuer Fall? Alle Eingaben, Bilder und Ergebnisse werden verworfen.')) return;
    Object.values(C.busy).forEach((x) => x.abort());
    C = freshCase(); render(); scrollTo(0, 0);
  },
  run: () => { const id = toolId(); guard(id, () => run(id)); },
  cancel: () => C.busy[toolId()]?.abort(),
  copyprompt() {
    const id = toolId();
    guard(id, () => {
      // Eigener Tipp zum Kopieren: iOS erlaubt die Zwischenablage nur direkt nach einer Berührung.
      openSheet(`<h2>Auftrag bereit</h2><p>Kopieren, in Claude einfügen${TOOLS[id].images ? ' und die geschwärzten Bilder anhängen' : ''}.</p><button class="block" id="cp">Kopieren</button><a class="btn secondary block mt" style="width:100%" href="https://claude.ai/new" target="_blank" rel="noopener noreferrer">Claude öffnen</a><button class="block secondary mt" id="no">Schließen</button>`);
      $('#cp').onclick = async () => { if (await copy(`${TOOLS[id].system}\n\n---\n\n${buildPrompt(id, C.form[id] || {}, S())}`)) toast('Kopiert'); };
      $('#no').onclick = closeSheet;
    });
  },
  paste() {
    const id = toolId();
    openSheet('<h2>Antwort einfügen</h2><textarea id="ans" style="min-height:220px" aria-label="Antwort von Claude"></textarea><button class="block mt" id="ok">Übernehmen</button><button class="block secondary mt" id="no">Abbrechen</button>');
    $('#no').onclick = closeSheet;
    $('#ok').onclick = () => { const v = $('#ans').value.trim(); if (!v) return; C.result[id] = v; delete C.stale[id]; delete C.error[id]; closeSheet(); render(); $('#result')?.scrollIntoView(); };
  },
  shareimg() {
    if (!C.images.length) return toast('Bitte zuerst ein Bild hinzufügen');
    // Synchron erzeugen, damit das Teilen-Menü noch zur Berührung gehört.
    const files = C.images.map((im, i) => { const bin = atob(exportCanvas(im).toDataURL('image/jpeg', 0.92).split(',')[1]); return new File([Uint8Array.from(bin, (ch) => ch.charCodeAt(0))], `roentgen-${i + 1}.jpg`, { type: 'image/jpeg' }); });
    if (navigator.canShare?.({ files })) return navigator.share({ files }).catch(() => {});
    for (const f of files) { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
    return undefined;
  },
  async copyres() { if (await copy(C.result[toolId()])) toast('Kopiert'); },
  async copydoc() {
    const t = L.fillPlaceholders(C.result.text, C.name, C.dob);
    const open = (t.match(/\[[^\]\n]+\]/g) || []).length;
    if (await copy(t)) toast(open ? `Kopiert – noch ${open} offene Stelle(n) in [Klammern]` : 'Kopiert', 4500);
  },
  savesettings() {
    S().briefstil = $('#stil').value; S().hausstandard = $('#haus').value; save();
    const h = L.findIdentifiers(S().briefstil);
    toast(h.length ? `Gespeichert. Achtung, Personenangabe in der Vorlage? „${h[0].text}“` : 'Gespeichert', 5000);
  },
  async lockon() { const c = $('#code').value; if (c.length < 6) return toast('Mindestens 6 Zeichen'); await enableLock(c); toast('Sperre aktiv'); return render(); },
  async unlockoff() { await disableLock(); render(); },
  wipe() { if (confirm('Key, Vorlagen und Einstellungen wirklich löschen?')) { wipeAll(); newState(); C = freshCase(); render(); } },
};

document.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b || !store.state) return;
  const d = b.dataset;
  if (d.a) ACTIONS[d.a]?.();
  else if (d.own) { C.own = d.own; render(); }
  else if (d.st) { stationTool = d.st; render(); }
  else if (d.undo) { C.images[d.undo].boxes.pop(); markStale('roentgen'); render(); }
  else if (d.del) { C.images.splice(d.del, 1); markStale('roentgen'); render(); }
  else if (d.none) { C.scores[d.none] = []; updateScores(); }
});
document.addEventListener('input', (e) => {
  const el = e.target; const d = el.dataset;
  if (d.f) { const id = toolId(); (C.form[id] ??= {})[d.f] = el.value; if (C.dirty) C.dirty[id] = true; markStale(id); }
  else if (d.p) C[d.p] = el.value;
  else if (d.c) { C.calc[d.c] = el.type === 'checkbox' ? el.checked : el.value; updateScores(); }
  else if (d.s) { (C.scores[d.s] ??= [])[d.i] = el.checked; updateScores(); }
  else if (el.id === 'doc') C.result.text = el.value;
  else if (el.id === 'key') { S().apiKey = el.value.trim(); save(); }
});
document.addEventListener('change', (e) => { if (e.target.id === 'file') addFiles([...e.target.files]); });
window.addEventListener('hashchange', () => { if (store.state) { closeSheet(); render(); scrollTo(0, 0); } });
window.addEventListener('save-error', () => toast('Speichern fehlgeschlagen'));

function lockScreen() {
  $('#main').innerHTML = '<form class="lock"><h1>Unfall</h1><label for="pw">Code eingeben</label><input id="pw" type="password" autocomplete="current-password"><button>Entsperren</button></form>';
  $('form').onsubmit = async (e) => { e.preventDefault(); try { await unlock($('#pw').value); render(); } catch { toast('Falscher Code'); } };
}

if (isEncrypted()) lockScreen();
else { store.state = loadPlain() || newState(); render(); }

if ('serviceWorker' in navigator) {
  // Neue Version nie ungefragt laden: das würde den aktuellen Fall löschen.
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    const offer = () => {
      if (!reg.waiting || !navigator.serviceWorker.controller || $('.update')) return;
      const u = document.createElement('div'); u.className = 'update'; u.innerHTML = 'Neue Version (verwirft den Fall) <button>Laden</button>';
      $('button', u).onclick = () => { navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true }); reg.waiting.postMessage('skipWaiting'); };
      document.body.appendChild(u);
    };
    offer();
    reg.addEventListener('updatefound', () => reg.installing?.addEventListener('statechange', offer));
  }).catch(() => {});
}
