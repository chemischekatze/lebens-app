// Wetter über Open-Meteo (kostenlos, ohne Konto/Key). Es wird nur der gerundete Ort gesendet.
const WMO = {
  0: ['☀️', 'Klar'], 1: ['🌤️', 'Überwiegend klar'], 2: ['⛅', 'Teils bewölkt'], 3: ['☁️', 'Bedeckt'],
  45: ['🌫️', 'Nebel'], 48: ['🌫️', 'Reifnebel'], 51: ['🌦️', 'Leichter Niesel'], 53: ['🌦️', 'Niesel'], 55: ['🌧️', 'Starker Niesel'],
  56: ['🌧️', 'Gefrierender Niesel'], 57: ['🌧️', 'Gefrierender Niesel'], 61: ['🌦️', 'Leichter Regen'], 63: ['🌧️', 'Regen'], 65: ['🌧️', 'Starker Regen'],
  66: ['🌧️', 'Gefrierender Regen'], 67: ['🌧️', 'Gefrierender Regen'], 71: ['🌨️', 'Leichter Schnee'], 73: ['🌨️', 'Schnee'], 75: ['❄️', 'Starker Schnee'],
  77: ['🌨️', 'Schneegriesel'], 80: ['🌦️', 'Regenschauer'], 81: ['🌧️', 'Regenschauer'], 82: ['⛈️', 'Heftige Schauer'], 85: ['🌨️', 'Schneeschauer'], 86: ['🌨️', 'Schneeschauer'],
  95: ['⛈️', 'Gewitter'], 96: ['⛈️', 'Gewitter mit Hagel'], 99: ['⛈️', 'Gewitter mit Hagel'],
};
export const wmo = (c) => WMO[c] || ['🌡️', 'Wetter'];
const r2 = (x) => Math.round(+x * 100) / 100; // ≈ 1 km genau – reicht fürs Wetter, schützt den genauen Ort

export async function geocode(name) {
  const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(String(name).slice(0, 80))}&count=1&language=de&format=json`);
  if (!res.ok) throw new Error('Ortssuche fehlgeschlagen (' + res.status + ')');
  const j = await res.json(); const g = j.results?.[0];
  if (!g) throw new Error('Ort nicht gefunden.');
  return { name: g.name + (g.admin1 && g.admin1 !== g.name ? ', ' + g.admin1 : ''), lat: r2(g.latitude), lon: r2(g.longitude) };
}

export async function fetchWeather(loc) {
  const q = new URLSearchParams({
    latitude: r2(loc.lat), longitude: r2(loc.lon), timezone: 'auto', forecast_days: '4', wind_speed_unit: 'kmh',
    current: 'temperature_2m,apparent_temperature,weather_code,wind_speed_10m,precipitation,relative_humidity_2m',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,sunrise,sunset,uv_index_max,wind_speed_10m_max',
  });
  const res = await fetch('https://api.open-meteo.com/v1/forecast?' + q);
  if (!res.ok) throw new Error('Wetter nicht verfügbar (' + res.status + ')');
  return parseWeather(await res.json());
}

export function parseWeather(j) {
  const c = j?.current; const d = j?.daily;
  if (!c || !d || !Array.isArray(d.time)) throw new Error('Unerwartete Wetterdaten.');
  const num = (v) => (v === null || v === undefined || isNaN(+v) ? null : Math.round(+v * 10) / 10);
  return {
    now: { temp: num(c.temperature_2m), feels: num(c.apparent_temperature), code: +c.weather_code || 0, wind: num(c.wind_speed_10m), rain: num(c.precipitation), hum: num(c.relative_humidity_2m) },
    days: d.time.slice(0, 4).map((t, i) => ({
      date: String(t).slice(0, 10), code: +d.weather_code?.[i] || 0, max: num(d.temperature_2m_max?.[i]), min: num(d.temperature_2m_min?.[i]),
      pop: num(d.precipitation_probability_max?.[i]), rain: num(d.precipitation_sum?.[i]), uv: num(d.uv_index_max?.[i]), wind: num(d.wind_speed_10m_max?.[i]),
      sunrise: String(d.sunrise?.[i] || '').slice(11, 16), sunset: String(d.sunset?.[i] || '').slice(11, 16),
    })),
  };
}

// Trainingstipps passend zum Wetter und zum heutigen Plan
export function weatherTips(w, sessions = []) {
  if (!w?.days?.[0]) return [];
  const d = w.days[0]; const tips = [];
  const has = (sp) => sessions.some((x) => x.sport === sp);
  if ((d.pop ?? 0) >= 60 && has('bike')) tips.push('Regen wahrscheinlich: Radeinheit auf die Rolle legen (Zwift/ERG) – gleicher Trainingsreiz, kein Sturzrisiko.');
  if ((d.min ?? 10) <= 0) tips.push('Frost: Glättegefahr. Laufen auf geräumten Wegen oder Laufband, Rad drinnen. Mehrere dünne Schichten, Mütze, Handschuhe.');
  else if ((d.max ?? 10) <= 5 && (has('run') || has('bike'))) tips.push('Kalt: länger aufwärmen, Wind- und Regenschutz, nach dem Training schnell trocken anziehen.');
  if ((d.max ?? 0) >= 28) tips.push('Hitze: Training früh morgens, 500–750 ml/h trinken plus Salz (300–600 mg Natrium/h). Gutes Hitzetraining für Klagenfurt im Juni.');
  if ((d.wind ?? 0) >= 35 && has('bike')) tips.push('Starker Wind: Rad im Zeitfahr-Modus nur mit Vorsicht, Seitenwind bei hohen Felgen beachten – oder drinnen fahren.');
  if ((d.uv ?? 0) >= 6) tips.push('Hoher UV-Index: Sonnencreme LSF 50, Kappe, Sonnenbrille.');
  if (!tips.length && (has('run') || has('bike'))) tips.push('Gutes Trainingswetter – raus damit!');
  return tips;
}
