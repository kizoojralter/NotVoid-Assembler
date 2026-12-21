"""Build logo.svg from the game's title logo (Data/View/TitleLogoLook.asset): letters lit, frame and i-dot in the accent."""
import sys, yaml
from export_parts import unity_yaml, color_hex
m = unity_yaml(sys.argv[1])
lit, accent = color_hex(m['lit']), color_hex(m['accent'])
xs, ys = [], []
paths = []
for p in m['pieces']:
    pts = [(q['x'], q['y']) for q in p['points']]
    xs += [x for x, _ in pts]; ys += [y for _, y in pts]
    fill = lit if p['kind'] == 0 else accent
    paths.append((fill, 'M' + 'L'.join(f'{x:g} {y:g}' for x, y in pts) + 'Z'))
pad = 4
x0, y0, x1, y1 = min(xs) - pad, min(ys) - pad, max(xs) + pad, max(ys) + pad
out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x0:g} {y0:g} {x1-x0:g} {y1-y0:g}" width="{(x1-x0)/4:g}" height="{(y1-y0)/4:g}" role="img" aria-label="NotVoid">']
for color in (lit, accent):
    d = ''.join(d for c, d in paths if c == color)
    cls = 'l' if color == lit else 'a'
    out.append(f'<path class="{cls}" fill="{color}" d="{d}"/>')
out.append('</svg>')
open(sys.argv[2], 'w').write(''.join(out) + '\n')
print('box', x0, y0, x1 - x0, y1 - y0)
