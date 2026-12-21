// KI-Funktionen über die Claude API (nur online, nur mit eigenem API-Key, nur auf Knopfdruck).
// Direkter HTTPS-Aufruf vom Gerät an api.anthropic.com – kein eigener Server dazwischen.
import { extractJson, today } from './logic.js';

const API_URL = 'https://api.anthropic.com/v1/messages';
const MODEL = 'claude-opus-5-5';

async function post(apiKey, body, withFallback) {
  const headers = {
    'content-type': 'application/json',
    'x-api-key': apiKey,
    'anthropic-version': '2026-10-21',
    'anthropic-dangerous-direct-browser-access': 'true',
  };
  const b = { ...body };
  if (withFallback) { headers['anthropic-beta'] = 'server-side-fallback-2026-07-01'; b.fallbacks = 'default'; }
  let res;
  try {
    res = await fetch(API_URL, { method: 'POST', headers, body: JSON.stringify(b) });
  } catch {
    throw new Error('Keine Verbindung – KI-Funktionen brauchen Internet.');
  }
  let json = null;
  try { json = await res.json(); } catch { /* leer */ }
  if (!res.ok) {
    const msg = json?.error?.message || res.statusText;
    const err = new Error(
      res.status === 401 ? 'API-Key ungültig. Bitte in den Einstellungen prüfen.'
        : res.status === 429 ? 'Zu viele Anfragen oder Guthaben aufgebraucht – bitte später erneut versuchen.'
          : res.status === 529 || res.status === 503 ? 'Der KI-Dienst ist gerade überlastet – bitte gleich nochmal versuchen.'
            : `Fehler ${res.status}: ${msg}`);
    err.status = res.status; err.raw = msg;
    throw err;
  }
  return json;
}

export async function askClaude({ apiKey, system, content, tools, maxTokens = 16000, effort = 'medium' }) {
  if (!apiKey) throw new Error('Kein API-Key hinterlegt (Einstellungen → KI).');
  if (!navigator.onLine) throw new Error('Du bist offline – KI-Funktionen brauchen Internet.');
  const messages = [{ role: 'user', content }];
  const body = { model: MODEL, max_tokens: maxTokens, system, messages, output_config: { effort } };
  if (tools) body.tools = tools;
  let useFallback = true;
  let resp;
  let container = null;
  for (let i = 0; i < 6; i++) {
    const reqBody = { ...body, messages };
    if (container) reqBody.container = container;
    try {
      resp = await post(apiKey, reqBody, useFallback);
    } catch (e) {
      if (useFallback && e.status === 400 && /fallback|beta/i.test(e.raw || '')) { useFallback = false; i--; continue; }
      throw e;
    }
    if (resp.container?.id) container = resp.container.id;
    if (resp.stop_reason !== 'pause_turn') break;
    messages.push({ role: 'assistant', content: resp.content });
  }
  if (resp.stop_reason === 'pause_turn') throw new Error('Die Recherche hat zu lange gedauert – bitte erneut versuchen.');
  if (resp.stop_reason === 'refusal') throw new Error('Die Anfrage wurde von der KI abgelehnt.');
  return (resp.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n');
}

// Bild verkleinern (max. 1024 px), als JPEG-Base64 – das Foto wird nicht gespeichert.
export function imageToBase64(file, maxSide = 1024) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, maxSide / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.82).split(',')[1]);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Bild konnte nicht gelesen werden.')); };
    img.src = url;
  });
}

export async function analyzeFoodPhoto(apiKey, base64, hint) {
  const system = 'Du bist ein präziser Ernährungswissenschaftler. Du schätzt Portionsgrößen und Nährwerte von Mahlzeiten auf Fotos. Antworte ausschließlich mit einem JSON-Objekt, ohne weiteren Text.';
  const text = `Analysiere das Essen auf dem Foto.${hint ? ' Zusatzinfo vom Nutzer: ' + hint : ''}
Gib dieses JSON zurück (Zahlen ohne Einheiten, KH = verwertbare Kohlenhydrate):
{"items":[{"name":"deutscher Name","grams":0,"kcal":0,"protein":0,"carbs":0,"fat":0,"fiber":0}],
 "confidence":"niedrig|mittel|hoch",
 "longevity":["kurze Hinweise, z. B. Gemüseanteil, Ballaststoffe, Verarbeitungsgrad"],
 "note":"ein Satz zur Mahlzeit im Kontext Ausdauersport"}
Wenn kein Essen erkennbar ist, gib {"items":[],"note":"Kein Essen erkannt"} zurück.`;
  const out = await askClaude({
    apiKey, system, maxTokens: 4000, effort: 'low',
    content: [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: base64 } }, { type: 'text', text }],
  });
  const j = extractJson(out);
  if (!j || !Array.isArray(j.items)) throw new Error('Die KI-Antwort war nicht lesbar – bitte nochmal versuchen.');
  j.items = j.items.map((i) => ({
    name: String(i.name || 'Lebensmittel').slice(0, 80), grams: +i.grams || 0, kcal: Math.round(+i.kcal || 0),
    p: Math.round(+i.protein || 0), c: Math.round(+i.carbs || 0), f: Math.round(+i.fat || 0), fib: Math.round(+i.fiber || 0),
  }));
  return j;
}

export async function fetchNews(apiKey, profile) {
  const d = today();
  const system = 'Du bist ein sorgfältiger Nachrichten- und Wissenschaftsredakteur für einen Arzt (Unfallchirurgie) in Deutschland, der für einen Ironman trainiert und sich für Longevity interessiert. Du recherchierst mit der Websuche, nennst nur echte, überprüfbare Quellen mit URL und erfindest nichts. Bei Studien nennst du Studientyp und Größe und ordnest die Evidenz nüchtern ein. Antworte am Ende ausschließlich mit einem JSON-Objekt.';
  const text = `Heute ist ${d}. Recherchiere und fasse zusammen (auf Deutsch, je Punkt 2–3 Sätze):
1. "welt": die 5 wichtigsten Nachrichten des Tages (Deutschland/Österreich und Welt).
2. "longevity": 3–4 aktuelle Studien/Forschungsnews zu Ernährung und Longevity (letzte ~4 Wochen, bevorzugt peer-reviewed).
3. "unfallchirurgie": 3 aktuelle Forschungs- oder Fachnews zu Unfallchirurgie/Orthopädie/Traumatologie.
4. "ausdauer": 2–3 News oder Studien zu Triathlon/Ausdauertraining/Sporternährung.
Format:
{"datum":"${d}","welt":[{"titel":"","text":"","quelle":"","url":""}],"longevity":[{"titel":"","text":"","evidenz":"z. B. RCT n=200","quelle":"","url":""}],"unfallchirurgie":[...],"ausdauer":[...],"fazit":"ein motivierender Satz für heute"}`;
  const out = await askClaude({
    apiKey, system, maxTokens: 16000, effort: 'medium',
    tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: 10, user_location: { type: 'approximate', country: 'DE', timezone: 'Europe/Berlin' } }],
    content: text,
  });
  const j = extractJson(out);
  if (!j) throw new Error('Die News-Antwort war nicht lesbar – bitte nochmal versuchen.');
  return j;
}

export async function aiRecipe(apiKey, profile, wish, targets) {
  const system = 'Du bist Sporternährungsberater mit Fokus auf Ausdauersport und Longevity. Antworte ausschließlich mit einem JSON-Objekt.';
  const text = `Erstelle EIN Rezept (1 Portion) auf Deutsch.
Wunsch: ${wish || 'gesund, schnell, lecker'}
Ernährungsform: ${profile.diet}. Ausschließen: ${profile.exclude || 'nichts'}. Mag gern: ${profile.likes || '-'}.
Tagesziel heute: ${targets.kcal} kcal, ${targets.protein} g Protein, ${targets.carbs} g KH.
Format: {"name":"","type":["fr"|"mi"|"ab"|"sn"],"min":20,"kcal":0,"protein":0,"carbs":0,"fat":0,"fiber":0,
"ingredients":[{"name":"","qty":"z. B. 150 g"}],"steps":"kurze Anleitung"}`;
  const out = await askClaude({ apiKey, system, content: text, maxTokens: 4000, effort: 'low' });
  const j = extractJson(out);
  if (!j || !j.name) throw new Error('Die KI-Antwort war nicht lesbar – bitte nochmal versuchen.');
  return j;
}
