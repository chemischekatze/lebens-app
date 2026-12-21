# Job – Stellensuche & Bewerbungen

Eigenständige iPhone-Web-App (PWA), getrennt von der Lebens-App (eigenes Icon, eigener Speicher, eigene Installation).

## Kostenlos nutzbar (Standard)
Kein API-Key nötig: Die App schreibt den kompletten Auftrag, kopiert ihn und öffnet Claude. Dort Websuche an, senden, Antwort kopieren, in der App „Antwort einfügen“ – fertig.
- **Stellensuche:** ein Auftrag für alle Portale + Firmen auf einmal.
- **Bewerbungen:** mehrere gemerkte Stellen auf einmal (empfohlen ≤ 5 pro Durchgang), Überarbeiten ebenso.
- **Ohne KI:** fertige Suchlinks je Portal/Firma und Stellen per Link von Hand speichern.
Optional: Mit eigenem Claude-API-Key geht alles zusätzlich mit einem Tipp (kostet nach Verbrauch).

## Automatische Suche
Claude sucht als geplante Aufgabe (Ablauf: `auto/ANLEITUNG.md`) und legt öffentliche Stellendaten als `jobs.json` im Branch `job-data` ab. Die App lädt sie beim Öffnen und bewertet sie auf dem Gerät; Stellen mit Facharztpflicht sind standardmäßig ausgeblendet. Die Suche verbraucht Kontingent des Claude-Abos.

## Was sie kann
- **Stellensuche per KI-Websuche** über Jobportale (StepStone, Indeed, LinkedIn, XING, Arbeitsagentur, Ärzteblatt, praktischArzt …) und die Karriereseiten von ~37 Pharma-, Medtech- und CRO-Firmen (Roche, Sanofi, Novartis, Bayer, Boehringer, Pfizer, MSD, AbbVie, AstraZeneca, GSK, DePuy Synthes, Stryker, IQVIA …). Listen sind im Profil frei editierbar.
- Jede Stelle bekommt **Passung (%)**, Homeoffice-Info, Gehalt (aus der Anzeige oder als markierte Schätzung) und eine ehrliche Begründung. Filter: Mindest-Match, nur Homeoffice, Mindestgehalt, Freitext.
- **Lebenslauf** als PDF hochladen (wird in Text umgewandelt und bei E-Mail-Bewerbungen angehängt) oder als Text einfügen.
- **Bewerbung erstellen**: Die KI liest die Anzeige, schreibt Betreff, Anschreiben, E-Mail-Text und gibt Tipps/Lücken an. Alles frei bearbeitbar, „mit KI überarbeiten“ per Wunsch (z. B. „kürzer“).
- **Abschicken**: Anschreiben als PDF (DIN-5008-Layout) + Lebenslauf über das Teilen-Menü direkt in die Mail-App; alternativ PDF speichern / Text kopieren fürs Bewerbungsportal. Status-Tracking (gemerkt → Entwurf → beworben → Gespräch → Zusage/Absage).

## Installieren
Nach dem Veröffentlichen (GitHub Pages, wie bei der Lebens-App) `https://<github-name>.github.io/lebens-app/job/` in **Safari** öffnen → Teilen → „Zum Home-Bildschirm“.
Danach im Tab **Profil**: Lebenslauf und Kontaktdaten eintragen (API-Key optional).

## Grenzen (ehrlich)
- Die App verschickt nichts automatisch: Du bestätigst jede Mail selbst in deiner Mail-App. Viele Pharmafirmen nehmen Bewerbungen nur über ihr Portal (z. B. Workday) an – dafür gibt es „PDF speichern“ / „Anschreiben kopieren“ + Link zum Portal.
- Die Suche läuft über die Claude-Websuche, nicht über direkte Portal-Schnittstellen (die gibt es für StepStone/LinkedIn & Co. nicht öffentlich). Treffer immer in der Originalanzeige prüfen.
- Gratis-Modus: abhängig vom Nachrichtenlimit deines Claude-Kontos. Nur API-Modus kostet: grob 1–3 € pro Komplettsuche, wenige Cent pro Anschreiben.

## Entwicklung
Kein Build-Schritt. `python3 -m http.server 8765` im Repo-Root → http://localhost:8765/job/ · Tests: `npm test` (`tests/job.test.js`).
Struktur: `js/logic.js` (Logik), `js/prompts.js` (alle KI-Aufträge), `js/ai.js` (Claude API), `js/pdf.js` (PDF-Erzeugung), `js/store.js` (Speicher/Verschlüsselung), `js/app.js` (Oberfläche). Bei Änderungen `VERSION` in `sw.js` und `APP_VERSION` in `js/logic.js` erhöhen.
