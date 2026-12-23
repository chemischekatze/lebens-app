# Lebens-App

Private, offline-fähige Web-App (PWA) fürs iPhone: Heute · Kalender · Ironman-Training · Ernährung & Einkaufsliste · Wellbeing · Gewohnheiten · Ziele 2027 · Arbeit · Business · News.

## Auf dem iPhone installieren
1. Die veröffentlichte Adresse (z. B. `https://<dein-github-name>.github.io/lebens-app/`) in **Safari** öffnen.
2. Teilen-Symbol → **„Zum Home-Bildschirm“** → Hinzufügen.
3. App einmal mit Internet öffnen – danach funktioniert sie offline.

## Demo
Öffentliche Demo ohne persönlichen Namen: https://ironlife-app.github.io/ironlife/ (Repo `ironlife-app/ironlife`, aktualisieren mit `python3 scripts/build-demo.py ../ironlife`, dann dort committen und pushen).

Mit Beispieldaten ansehen: `…/lebens-app/?demo=1` (eigener Speicher, echte Daten bleiben unberührt; Daten werden täglich neu erzeugt).

## Veröffentlichen (GitHub Pages, kostenlos)
Repository → Settings → Pages → „Deploy from a branch“ → Branch `main`, Ordner `/ (root)` → Save. Nach ~1 Minute ist die App unter der angezeigten Adresse erreichbar.
Hinweis: Im Repository liegt nur Programmcode – deine Daten bleiben ausschließlich auf deinem iPhone.

## Updates
Änderungen mit Claude machen → committen/pushen → beim nächsten Öffnen mit Internet erscheint „Neue Version verfügbar“. Bei jeder Änderung `VERSION` in `sw.js` und `APP_VERSION` in `js/logic.js` erhöhen. Daten bleiben erhalten (`migrate()` ergänzt neue Felder).

## Datenschutz & Sicherheit
- Keine Server, kein Tracking, keine externen Ressourcen (strikte Content-Security-Policy).
- Optionale App-Sperre: AES-GCM-256, Schlüssel per PBKDF2-SHA-256 (310.000 Iterationen) aus deinem Code.
- KI-Funktionen (Essensfoto, News, Rezeptideen) nur mit eigenem Claude-API-Key, nur auf Knopfdruck, direkt an api.anthropic.com.
- Regelmäßig Backup exportieren (Einstellungen → Daten).

## Weitere App: Job
Im Ordner `job/` liegt die separate App **Job** (Stellensuche + Bewerbungen) – siehe `job/README.md`. Adresse: `…/lebens-app/job/`.

## Weitere App: Unfall
Im Ordner `unfall/` liegt der Klinikhelfer für die Unfallchirurgie – siehe `unfall/README.md`. Adresse: `…/lebens-app/unfall/`.

## Entwicklung
- Kein Build-Schritt. Lokal starten: `python3 -m http.server 8765` → http://localhost:8765
- Tests: `npm test` (Logik: Trainingsplan, Ernährung, Import, Einkaufsliste …)
- Struktur: `js/logic.js` (reine Logik), `js/data.js` (Lebensmittel, Rezepte, Texte), `js/store.js` (Speicher/Verschlüsselung), `js/ai.js` (Claude API), `js/app.js` (Oberfläche), `sw.js` (Offline-Cache).
