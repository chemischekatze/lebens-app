#!/usr/bin/env python3
"""Baut die reine Demo-Seite (öffnet direkt mit Beispieldaten) in einen Zielordner.
Aufruf: python3 scripts/build-demo.py ../ironlife  (Repo ironlife-app/ironlife → https://ironlife-app.github.io/ironlife/)"""
import pathlib, shutil, sys, json

src = pathlib.Path(__file__).resolve().parent.parent
dst = pathlib.Path(sys.argv[1]).resolve()
for name in ['css', 'js', 'icons']:
    shutil.rmtree(dst / name, ignore_errors=True)
    shutil.copytree(src / name, dst / name)
shutil.copy2(src / 'sw.js', dst / 'sw.js')
html = (src / 'index.html').read_text(encoding='utf-8')
html = html.replace('<html lang="de">', '<html lang="de" data-demo-only="1">', 1).replace('<title>Lebens-App</title>', '<title>IronLife – Demo</title>', 1)
html = html.replace('content="Lebens-App"', 'content="IronLife"')
assert 'data-demo-only="1"' in html
(dst / 'index.html').write_text(html, encoding='utf-8')
m = json.loads((src / 'manifest.webmanifest').read_text(encoding='utf-8'))
m.update(name='IronLife – Demo', short_name='IronLife', description='Demo: Ironman-Training, Ernährung, Wellbeing und Ziele für Ärztinnen und Ärzte im Schichtdienst.')
(dst / 'manifest.webmanifest').write_text(json.dumps(m, ensure_ascii=False, indent=2), encoding='utf-8')
(dst / 'README.md').write_text('# IronLife – Demo\n\nVorschau der App mit erfundenen Beispieldaten: https://ironlife-app.github.io/ironlife/\n\nAlle Daten bleiben im Browser des Geräts, es gibt keinen Server.\n', encoding='utf-8')
(dst / '.nojekyll').write_text('', encoding='utf-8')
print('Demo gebaut in', dst)
