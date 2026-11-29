#!/usr/bin/env python3
"""Собирает src/ в один dist/index.html. Использование: python3 build.py [--url ПУБЛИЧНЫЙ_АДРЕС]"""
import sys, pathlib, base64, hashlib, html as html_lib
root = pathlib.Path(__file__).parent
url = sys.argv[sys.argv.index('--url') + 1] if '--url' in sys.argv else ''
ai = sys.argv[sys.argv.index('--ai') + 1] if '--ai' in sys.argv else ''
js = '\n'.join((root/'src'/f).read_text() for f in ['data.js','cities.js','art.js','core.js','ui.js','views-public.js','views-personal.js','chat.js','rev2.js','rev3.js','auth.js','views-work.js','pwa.js'])
js = js.replace("const PUBLIC_URL=''", "const PUBLIC_URL=" + repr(url), 1)
css = (root/'src'/'style.css').read_text()
# Політика безпеки вмісту: виконується лише цей скрипт. Для claude.ai (--url) не додається: платформа вставляє власні скрипти.
csp = ''
if not url:
    digest = base64.b64encode(hashlib.sha256(f'\n{js}\n'.encode()).digest()).decode()
    origin = '/'.join(ai.split('/')[:3]) if ai else ''
    csp = ('<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; '
           f"script-src 'sha256-{digest}'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; "
           "img-src 'self' data: blob:; media-src 'self' data: blob:; "
           f"connect-src 'self' http://localhost:* http://127.0.0.1:* {html_lib.escape(origin)}; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'\">\n")
# PWA: лише для власного хостингу (claude.ai не віддає сусідні файли).
pwa = '' if url else ('<link rel="manifest" href="manifest.webmanifest">\n<meta name="theme-color" content="#3d528a">\n'
                      '<link rel="icon" href="icons/icon-192.png">\n<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">\n')
html = f'''<!DOCTYPE html>
<html lang="uk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
{csp}<meta name="referrer" content="no-referrer">
<meta name="ff-ai" content="{html_lib.escape(ai)}">
<title>FoodFrame</title>
{pwa}<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>{css}</style></head><body>
<a class="skip" href="#main">До вмісту</a>
<nav id="nav" aria-label="Основная навигация"></nav>
<div id="banner" role="status"></div>
<main id="main" tabindex="-1"></main>
<dialog id="dlg" aria-labelledby="dlg-title"></dialog>
<div id="toast" role="status" aria-live="polite" hidden></div>
<script>
{js}
</script></body></html>'''
(root/'dist').mkdir(exist_ok=True)
(root/'dist'/'index.html').write_text(html)
if not url:
    # Версія кешу залежить від вмісту сторінки: після оновлення сайту старий кеш видаляється.
    version = hashlib.sha256(html.encode()).hexdigest()[:12]
    sw = (root/'src'/'sw.js').read_text().replace('__VERSION__', version)
    (root/'dist'/'sw.js').write_text(sw)
if not url and not ai:  # копія в корені: для GitHub Pages і server.js
    (root/'index.html').write_text(html)
    (root/'sw.js').write_text(sw)
print(len(html), 'bytes')
