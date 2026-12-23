#!/usr/bin/env python3
"""Builds the website (index.html) from the app file.

src/plan-studio.html is the same single-file app that runs inside Claude. This adds the
Supabase library, config.js and src/web-shim.js (sign-in + saving) in front of it.
Run:  python3 build.py
"""
import pathlib, re

root = pathlib.Path(__file__).parent
app = (root / 'src' / 'plan-studio.html').read_text(encoding='utf-8')
shim = (root / 'src' / 'web-shim.js').read_text(encoding='utf-8')

NAME = 'Greenline Studio'
head_extra = (
    '<title>' + NAME + '</title>'
    '<link rel="icon" href="icon.svg" type="image/svg+xml">'
    '<link rel="manifest" href="manifest.json"><meta name="theme-color" content="#8b4334">'
)
inject = (
    '<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js"></script>\n'
    '<script src="config.js"></script>\n'
    '<script>\n' + shim + '\n</script>\n'
)

marker = '<script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js">'
assert app.count(marker) == 1, 'could not find where to add the web scripts'
out = app.replace(marker, inject + marker, 1)
out = re.sub(r'<title>.*?</title>', '', out, flags=re.S)
out = out.replace('<head>', '<head>' + head_extra, 1)
out = out.replace("Open the page in Claude to export.", "Please reload the page and try again.")
# photos and plans come from Supabase storage on the website
old_fetch = "async function fetchBlob(id) { const r = await fetch('/_blob/' + id);"
assert out.count(old_fetch) == 1, 'could not find fetchBlob'
out = out.replace(old_fetch, "async function fetchBlob(id) { if (window.psFetchBlob) return window.psFetchBlob(id); const r = await fetch('/_blob/' + id);", 1)
# name in the header
out = out.replace('</svg></span>Plan Studio <small>The Plant Shack</small>', '</svg></span>' + NAME + ' <small>The Plant Shack</small>', 1)

(root / 'index.html').write_text(out, encoding='utf-8')
print('index.html written', len(out), 'bytes')
