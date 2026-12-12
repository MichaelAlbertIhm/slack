"""Package the compiled app as a standalone HTML review, without remote resources."""
from pathlib import Path
from shutil import copy2

root = Path(__file__).resolve().parent
output = root.parents[1] / 'output/dorka-ui-comparison'
output.mkdir(parents=True, exist_ok=True)
for destination in (output/'font-licenses', root/'dist/font-licenses'):
    destination.mkdir(parents=True, exist_ok=True)
    for source in (root/'src/assets/fonts').glob('*.txt'):
        copy2(source, destination/source.name)
css = '\n'.join(p.read_text(encoding='utf-8') for p in (root/'dist').glob('*.css'))
js = (root/'dist/dorka.js').read_text(encoding='utf-8')
html = '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,interactive-widget=resizes-content"><title>Dorka · 함선 작업실</title><style>' + css.replace('</style', '<\\/style') + '</style></head><body><div id="root"></div><script>' + js.replace('</script', '<\\/script') + '</script></body></html>'
(output/'index.html').write_text(html,encoding='utf-8')
# Review entry with columns enabled. Normal app entry keeps guides hidden.
grid_html = html.replace('<div id="root"></div>', '<div id="root"></div><script>if(!location.search)history.replaceState(null,"","?grid=columns,bounds");</script>')
(output/'grid.html').write_text(grid_html,encoding='utf-8')
# The HTTP host uses self-only CSP; keep scripts external there, inline only for offline review.
(root/'dist/index.html').write_text('<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,interactive-widget=resizes-content"><title>Dorka · 함선 작업실</title><link rel="stylesheet" href="/dorka-web-design.css"></head><body><div id="root"></div><script src="/dorka.js"></script></body></html>',encoding='utf-8')
print(output/'index.html')
