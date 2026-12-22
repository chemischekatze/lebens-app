# Unfall – Klinikhelfer Unfallchirurgie

Eigenständige Web-App (PWA) wie `job/`, Adresse: `…/lebens-app/unfall/`. In Safari öffnen → Teilen → „Zum Home-Bildschirm“.

- **Röntgen:** Bilder schwärzen, eigenen Eindruck festlegen, KI-Zweitblick mit Behandlungsvorschlag. Ergebnis ist Frakturverdacht, keine Fraktur erkannt oder nicht beurteilbar.
- **Diagnose:** Differenzialdiagnosen, gefährliche Ursachen, fehlende Angaben, nächste Schritte.
- **Station:** Entlassungs-, Notaufnahme- und Verlegungsbrief, Visite, SBAR-Übergabe, OP-Bericht, D-Arzt-Texte, Konsil, Patienteninfo; Medikationsvorschlag und -check mit Websuche (Websuche nur mit API-Key).
- **Scores (offline, ohne KI):** Ottawa, NEXUS, Canadian CT Head Rule, Wells, Kocher, Cockcroft-Gault, Schockindex, Liste leicht übersehener Verletzungen.

## Grenzen
Kein Medizinprodukt, nicht validiert. Die KI kann Frakturen übersehen oder erfinden; 100 % Sicherheit gibt es nicht. Für verlässliche Frakturerkennung ein CE-zertifiziertes System der Klinik nutzen.

## Datenschutz
- Falldaten bleiben im Arbeitsspeicher und werden nie gespeichert. Gespeichert werden nur Key, Vorlagen und Einstellungen (optional verschlüsselt).
- Namen im Bild werden vor dem Senden übermalt, Metadaten entfernt; Text wird auf Personenangaben geprüft (findet nicht alles). Name und Geburtsdatum werden erst auf dem Gerät in den Brief eingesetzt.
- Beim Auswerten gehen Bild und Text an Anthropic; das verwendete Modell setzt 30 Tage Datenspeicherung voraus. Nutzung mit echten Fällen vorher mit Klinik und Datenschutz klären.

## Entwicklung
Kein Build-Schritt, Tests mit `npm test`. Bei Änderungen `VERSION` in `sw.js` und `APP_VERSION` in `js/logic.js` erhöhen.
