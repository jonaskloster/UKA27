"""Henter vegger og møbler ut av NB plan 1 (verdenskoordinater) til JSON.

Kjøres fra prosjektmappa:  python3 <denne fila> <prosjektmappe> <utfil.json> <forhåndsvisning.png>
Bare avledet geometri skrives ut (rektangler/sirkler i meter), ikke selve tegningen.
"""
import json, math, sys
from collections import deque
import numpy as np
from PIL import Image, ImageFilter, ImageDraw

Image.MAX_IMAGE_PIXELS = None
root, out_json, out_png = sys.argv[1], sys.argv[2], sys.argv[3]
d = json.load(open(f'{root}/src/data/drawings.json'))
t = [x for x in d['drawings'] if x['id'] == 'NB-plan-1'][0]['transform']


def w2p(wx, wz):
    dx = (wx - t['tx']) / t['s']; dz = (wz - t['tz']) / t['s']
    c = math.cos(t['r']); s = math.sin(t['r'])
    return (c * dx + s * dz, -s * dx + c * dz)


R = 40  # px per meter
X0, X1, Z0, Z1 = -17.5, 23.0, 38.0, 66.0
W = int((Z1 - Z0) * R); H = int((X1 - X0) * R)
src = Image.open(f'{root}/tegninger/png/NB-plan-1.png').convert('L')
p00 = w2p(X1, Z0); pu = w2p(X1, Z0 + 1 / R); pv = w2p(X1 - 1 / R, Z0)
img = src.transform((W, H), Image.AFFINE, (pu[0] - p00[0], pv[0] - p00[0], p00[0], pu[1] - p00[1], pv[1] - p00[1], p00[1]), resample=Image.BILINEAR, fillcolor=255)
a = np.asarray(img).astype(np.int16)

# piksel (v, u) -> verden (x, z)
def px2w(v, u):
    return X1 - v / R, Z0 + u / R

vv, uu = np.mgrid[0:H, 0:W]
xx = X1 - vv / R; zz = Z0 + uu / R
# fotavtrykk: foajeen (glassforbindelsen) + nybyggets søyleetasje
F = ((xx > -9.6) & (xx < 21.9) & (zz > 38.7) & (zz < 46.6)) | ((xx > -16.45) & (xx < 21.95) & (zz > 46.4) & (zz < 65.25))

# ---------- vegger ----------
dark = (a < 120)
m = Image.fromarray((dark * 255).astype(np.uint8))
opened = m.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(3))
thick = m.filter(ImageFilter.MinFilter(31)).filter(ImageFilter.MaxFilter(31)).filter(ImageFilter.MaxFilter(5))
walls = (np.asarray(opened) > 0) & ~(np.asarray(thick) > 0) & F
# halv oppløsning (5 cm) og løpslengde-sammenslåing til rektangler
# vindeltrappa er modellert for seg
walls &= ~(((xx - 9.0) ** 2 + (zz - 41.1) ** 2) < 2.5 ** 2)
h2, w2 = H // 2, W // 2
wm = walls[: h2 * 2, : w2 * 2].reshape(h2, 2, w2, 2).any(axis=(1, 3))
# mørke, kompakte blokker (benker) er ikke vegger: skilles ut som møbler
benches = []
wl = np.zeros(wm.shape, np.int32)
cid = 0
for v in range(h2):
    for u in range(w2):
        if wm[v, u] and wl[v, u] == 0:
            cid += 1
            q = deque([(v, u)]); wl[v, u] = cid; pts = []
            while q:
                y, x = q.popleft(); pts.append((y, x))
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ny, nx = y + dy, x + dx
                    if 0 <= ny < h2 and 0 <= nx < w2 and wm[ny, nx] and wl[ny, nx] == 0:
                        wl[ny, nx] = cid; q.append((ny, nx))
            ys = [p[0] for p in pts]; xs_ = [p[1] for p in pts]
            v0, v1, u0, u1 = min(ys), max(ys) + 1, min(xs_), max(xs_) + 1
            bw = (u1 - u0) * 2 / R; bd = (v1 - v0) * 2 / R
            fill = len(pts) / ((u1 - u0) * (v1 - v0))
            if min(bw, bd) >= 0.35 and max(bw, bd) >= 0.65 and max(bw, bd) <= 2.6 and fill > 0.75:
                benches.append({'c': 'bench', 'x0': round(X1 - v1 * 2 / R, 3), 'z0': round(Z0 + u0 * 2 / R, 3), 'x1': round(X1 - v0 * 2 / R, 3), 'z1': round(Z0 + u1 * 2 / R, 3)})
                for (y, x) in pts:
                    wm[y, x] = False
rects = []
open_runs = {}
for v in range(h2):
    row = wm[v]
    runs = []
    u = 0
    while u < w2:
        if row[u]:
            u0 = u
            while u < w2 and row[u]:
                u += 1
            runs.append((u0, u))
        else:
            u += 1
    new = {}
    for r in runs:
        if r in open_runs:
            new[r] = open_runs[r]
        else:
            new[r] = v
    for r, v0 in open_runs.items():
        if r not in new:
            rects.append((v0, v, r[0], r[1]))
    open_runs = new
for r, v0 in open_runs.items():
    rects.append((v0, h2, r[0], r[1]))
wall_out = []
for v0, v1, u0, u1 in rects:
    if (v1 - v0) * (u1 - u0) < 3:  # rusk
        continue
    xa, za = X1 - v1 * 2 / R, Z0 + u0 * 2 / R
    xb, zb = X1 - v0 * 2 / R, Z0 + u1 * 2 / R
    wall_out.append([round(xa, 3), round(za, 3), round(xb, 3), round(zb, 3)])

# ---------- møbler (hvite flater) ----------
EXCL = [
    (14.4, 22.0, 42.5, 46.6),   # interntrapp T1
    (-5.6, 1.7, 61.6, 65.2),    # interntrapp T2
    (-14.4, -11.0, 46.3, 48.5), # heissjakt 102
    (8.3, 12.2, 62.5, 65.2),    # heissjakt 120
    (14.7, 21.8, 38.6, 42.6),   # inngang Klostergata (trapp)
]
white = (a > 238) & F
for (xa, xb, za, zb) in EXCL:
    white &= ~((xx > xa) & (xx < xb) & (zz > za) & (zz < zb))
# vindeltrappa
white &= ~(((xx - 9.0) ** 2 + (zz - 41.1) ** 2) < 2.4 ** 2)
lab = np.zeros(white.shape, np.int32)
items = []
nid = 0
Hh, Ww = white.shape
for v in range(Hh):
    for u in range(Ww):
        if white[v, u] and lab[v, u] == 0:
            nid += 1
            q = deque([(v, u)]); lab[v, u] = nid
            pts = []
            while q:
                y, x = q.popleft(); pts.append((y, x))
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ny, nx = y + dy, x + dx
                    if 0 <= ny < Hh and 0 <= nx < Ww and white[ny, nx] and lab[ny, nx] == 0:
                        lab[ny, nx] = nid; q.append((ny, nx))
            A = len(pts) / R / R
            if A < 0.05 or A > 30:
                continue
            ys = [p[0] for p in pts]; xs_ = [p[1] for p in pts]
            v0, v1, u0, u1 = min(ys), max(ys) + 1, min(xs_), max(xs_) + 1
            bw = (u1 - u0) / R; bd = (v1 - v0) / R
            fill = A / (bw * bd)
            # omkrets (kantpiksler)
            per = 0
            for (y, x) in pts:
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ny, nx = y + dy, x + dx
                    if not (0 <= ny < Hh and 0 <= nx < Ww) or lab[ny, nx] != nid:
                        per += 1
                        break
            circ = 4 * math.pi * len(pts) / max(1, per) ** 2 if per else 0
            long_, short = max(bw, bd), min(bw, bd)
            xa, za = X1 - v1 / R, Z0 + u0 / R
            xb, zb = X1 - v0 / R, Z0 + u1 / R
            if short < 0.18:  # strek/kant, ikke møbel
                continue
            cx_, cz_ = (xa + xb) / 2, (za + zb) / 2
            if cx_ > 21.3 or cx_ < -16.1 or cz_ > 64.3:  # vindusnisjer i fasaden
                continue
            if cz_ > 61 and (cx_ > 17 or cx_ < -10) and min(bw, bd) < 0.8:  # karnappene i de skrå hjørnene
                continue
            if A > 5 and short < 2.5:
                cls = 'podium'  # store hvite flater med bord/stoler oppå (båser)
            elif A > 5:
                cls = 'counter'  # den L-formede baren
            elif A <= 0.4 and long_ <= 0.75:
                cls = 'chair'
            elif long_ / short >= 2.4 and short <= 1.1 and long_ >= 1.6:
                cls = 'high'  # langbord / disk
            elif A <= 1.8 and long_ / short < 2.4:
                cls = 'table'
            elif A > 1.8 and fill < 0.6:
                cls = 'counter'  # L-formet bar e.l.
            else:
                cls = 'counter'
            round_ = fill > 0.7 and fill < 0.83 and long_ / short < 1.25  # sirkel fyller ca. 0,785 av boksen
            it = {'c': cls, 'x0': round(xa, 3), 'z0': round(za, 3), 'x1': round(xb, 3), 'z1': round(zb, 3)}
            if round_:
                it['round'] = 1
            if cls in ('counter', 'podium') and fill < 0.75:
                # ikke-rektangulær disk: del i rektangler (10 cm rutenett)
                sub = []
                cell = 4
                mask = np.zeros((v1 - v0, u1 - u0), bool)
                for (y, x) in pts:
                    mask[y - v0, x - u0] = True
                hh, ww = mask.shape
                for cy in range(0, hh, cell):
                    runs_u = []
                    row = mask[cy:cy + cell].mean(axis=0) > 0.5 if hh > cy else None
                    cu = 0
                    while cu < ww:
                        if row[cu:cu + cell].mean() > 0.5:
                            s0 = cu
                            while cu < ww and row[cu:cu + cell].mean() > 0.5:
                                cu += cell
                            sub.append([round(X1 - (v0 + min(cy + cell, hh)) / R, 3), round(Z0 + (u0 + s0) / R, 3), round(X1 - (v0 + cy) / R, 3), round(Z0 + (u0 + min(cu, ww)) / R, 3)])
                        else:
                            cu += cell
                it['parts'] = sub
            items.append(it)

items.extend(benches)
json.dump({'kilde': 'Avledet fra NB plan 1 (vegger = tykke mørke streker, møbler = hvite flater). Bare geometri, ikke tegningen.', 'walls': wall_out, 'items': items}, open(out_json, 'w'), separators=(',', ':'))
print('walls', len(wall_out), 'items', len(items), {c: sum(1 for i in items if i['c'] == c) for c in ('chair', 'table', 'high', 'counter', 'podium', 'bench')})

# forhåndsvisning
pv = img.convert('RGB')
dr = ImageDraw.Draw(pv)
def wp(x, z):
    return ((z - Z0) * R, (X1 - x) * R)
for x0, z0, x1, z1 in wall_out:
    a0 = wp(x1, z0); a1 = wp(x0, z1)
    dr.rectangle([a0, a1], fill=(220, 30, 30))
col = {'chair': (30, 120, 255), 'table': (30, 180, 60), 'high': (240, 160, 0), 'counter': (160, 40, 200), 'podium': (0, 200, 200), 'bench': (120, 70, 20)}
for it in items:
    a0 = wp(it['x1'], it['z0']); a1 = wp(it['x0'], it['z1'])
    if it.get('round'):
        dr.ellipse([a0, a1], outline=col[it['c']], width=3)
    else:
        dr.rectangle([a0, a1], outline=col[it['c']], width=3)
pv.save(out_png)
