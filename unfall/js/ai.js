// Claude API – direkt vom Gerät, nur mit eigenem Key, nur auf Knopfdruck.
const API_URL = 'https://api.anthropic.com/v1/messages';
const MODEL = 'claude-opus-5-6';

async function post(apiKey, body, signal) {
  let res;
  try {
    res = await fetch(API_URL, {
      method: 'POST', signal, body: JSON.stringify(body),
      headers: {
        'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2026-10-21',
        'anthropic-beta': 'server-side-fallback-2026-07-01', 'anthropic-dangerous-direct-browser-access': 'true',
      },
    });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new Error('Keine Verbindung – die KI braucht Internet. Klinik-WLAN blockiert den Zugriff manchmal.');
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(res.status === 401 ? 'API-Key ungültig. Bitte unter „Mehr“ prüfen.'
      : res.status === 429 ? 'Zu viele Anfragen oder Guthaben aufgebraucht – bitte später erneut versuchen.'
        : res.status === 529 || res.status === 503 ? 'Der KI-Dienst ist gerade überlastet – bitte gleich nochmal versuchen.'
          : `Fehler ${res.status}: ${json?.error?.message || res.statusText}`);
  }
  return json;
}

export async function askClaude({ apiKey, system, prompt, images = [], web = false, effort = 'high', signal }) {
  const content = [
    ...images.map((data) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } })),
    { type: 'text', text: prompt },
  ];
  const messages = [{ role: 'user', content }];
  const body = { model: MODEL, max_tokens: 16000, system, messages, output_config: { effort }, fallbacks: 'default' };
  if (web) body.tools = [
    { type: 'web_search_20260318', name: 'web_search', max_uses: 6, user_location: { type: 'approximate', country: 'DE' } },
    { type: 'web_fetch_20260318', name: 'web_fetch', max_uses: 4 },
  ];
  const texts = [];
  let resp;
  for (let i = 0; i < 6; i++) {
    resp = await post(apiKey, body, signal);
    texts.push(...(resp.content || []).filter((b) => b.type === 'text').map((b) => b.text));
    if (resp.stop_reason !== 'pause_turn') break;
    if (resp.container?.id) body.container = resp.container.id;
    messages.push({ role: 'assistant', content: resp.content });
  }
  if (resp.stop_reason === 'refusal') throw new Error('Die KI hat diese Anfrage abgelehnt.');
  // Halbe Antworten nie anzeigen: es könnte gerade die Warnung fehlen.
  if (resp.stop_reason !== 'end_turn') throw new Error('Die Antwort war unvollständig und wird deshalb nicht angezeigt – bitte nochmal versuchen.');
  const out = texts.join('').trim();
  if (!out) throw new Error('Die KI hat keine Antwort geliefert – bitte nochmal versuchen.');
  return out;
}
