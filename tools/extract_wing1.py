"""Henter vegger og møbler for plan 1 i fløyen (gammelt bygg) ut av NB plan 1 til JSON.

NB-arkitektens plan 1 viser også den eksisterende fløyen («Eksist.bygg»): Daglighallen/Origo,
Edgar Pub, bryggeriet, kontorer, lager, UD og trapperom. Veggene er teal-fylte, gulvene beige
(publikum) eller grå (bakrom), og møblene hvite.

Kjøres fra prosjektmappa:  python3 tools/extract_wing1.py . src/data/wing-plan1.json <forhåndsvisning.png>
Bare avledet geometri skrives ut (rektangler i meter), ikke selve tegningen.
"""
import json, math, sys
from collections import deque
import numpy as np
from PIL import Image, ImageFilter, ImageDraw

Image.MAX_IMAGE_PIXELS = None
root, out_json, out_png = sys.argv[1], sys.argv[2], sys.argv[3]
# tegning: NB plan 1 (standard) eller NB plan 2 (Klubben, Knaus, Selskapssiden)
DRAWING = sys.argv[5] if len(sys.argv) > 5 else 'NB-plan-1'
PLAN2 = DRAWING == 'NB-plan-2'
d = json.load(open(f'{root}/src/data/drawings.json'))
t = [x for x in d['drawings'] if x['id'] == DRAWING][0]['transform']
bld = json.load(open(f'{root}/src/data/building.json'))
outline = [m for m in bld['massing'] if m['id'] == 'gammelt-bygg'][0]['outline']
ROT = [m for m in bld['massing'] if m['id'] == 'rotunde'][0]['circle']


def w2p(wx, wz):
    dx = (wx - t['tx']) / t['s']; dz = (wz - t['tz']) / t['s']
    c = math.cos(t['r']); s = math.sin(t['r'])
    return (c * dx + s * dz, -s * dx + c * dz)


R = 40  # px per meter
X0, X1, Z0, Z1 = -18.5, 24.0, 13.0, 39.0
W = int((Z1 - Z0) * R); H = int((X1 - X0) * R)
src = Image.open(f'{root}/tegninger/png/{DRAWING}.png').convert('RGBA')
bg = Image.new('RGBA', src.size, (255, 255, 255, 255)); bg.alpha_composite(src)
src = bg.convert('RGB')
p00 = w2p(X1, Z0); pu = w2p(X1, Z0 + 1 / R); pv = w2p(X1 - 1 / R, Z0)
img = src.transform((W, H), Image.AFFINE, (pu[0] - p00[0], pv[0] - p00[0], p00[0], pu[1] - p00[1], pv[1] - p00[1], p00[1]), resample=Image.BILINEAR, fillcolor=(255, 255, 255))
rgb = np.asarray(img).astype(np.int32)
r_, g_, b_ = rgb[..., 0], rgb[..., 1], rgb[..., 2]
lum = (r_ * 299 + g_ * 587 + b_ * 114) // 1000

vv, uu = np.mgrid[0:H, 0:W]
xx = X1 - vv / R; zz = Z0 + uu / R


def inside_poly(px_, pz_, poly):
    res = np.zeros(px_.shape, bool)
    n = len(poly)
    for i in range(n):
        xa, za = poly[i]; xb, zb = poly[(i + 1) % n]
        cond = ((za > pz_) != (zb > pz_))
        xint = xa + (pz_ - za) * (xb - xa) / np.where(zb - za == 0, 1e-9, zb - za)
        res ^= cond & (px_ < xint)
    return res


def dist_to_poly(px_, pz_, poly):
    dmin = np.full(px_.shape, 1e9)
    n = len(poly)
    for i in range(n):
        xa, za = poly[i]; xb, zb = poly[(i + 1) % n]
        ex, ez = xb - xa, zb - za
        L2 = ex * ex + ez * ez
        tt = np.clip(((px_ - xa) * ex + (pz_ - za) * ez) / L2, 0, 1)
        dmin = np.minimum(dmin, np.hypot(px_ - (xa + tt * ex), pz_ - (za + tt * ez)))
    return dmin


inside = inside_poly(xx, zz, outline)
edge = dist_to_poly(xx, zz, outline)
rr = np.hypot(xx - ROT['center'][0], zz - ROT['center'][1])
# fotavtrykk: fløyen innenfor ytterveggene (de finnes i fasaden), utenfor rotunden
F = inside & (edge > 0.75) & (rr > ROT['radius'] + 0.3)
# den lange gangen fra Rundhallen opp til Origo modelleres for hånd (gangen.ts, samme mål som GANG der):
# 2,85 m bred, aksen går ca. 4,6° mot nord og nesten gjennom salens sentrum
SAL_C = (-0.056, 0.137)
G_W, G_ANG, G_OFF, G_SEND = 2.85, math.radians(85.35), -0.09, 25.9
_d = (math.cos(G_ANG), math.sin(G_ANG)); _n = (math.sin(G_ANG), -math.cos(G_ANG))
_ox, _oz = SAL_C[0] + G_OFF * _n[0], SAL_C[1] + G_OFF * _n[1]
g_u = (xx - _ox) * _n[0] + (zz - _oz) * _n[1]
g_s = (xx - _ox) * _d[0] + (zz - _oz) * _d[1]
HALLM = (np.abs(g_u) < G_W / 2 + 0.4) & (g_s > 11.0) & (g_s < G_SEND + 0.25)
if PLAN2:
    # plan 2: gangen finnes ikke her, men Storsalens scene er modellert for seg (storsalen.ts)
    HALLM = (xx > -3.9) & (xx < 12.1) & (zz > 13.0) & (zz < 26.7)
F &= ~HALLM

# ---------- vegger: teal fyll og mørke teal kanter ----------
WALL_OPEN = int(sys.argv[4]) if len(sys.argv) > 4 else 5
teal = (g_ - r_ > 30) & (b_ - r_ > 20) & (r_ < 150)
m = Image.fromarray((teal * 255).astype(np.uint8))
opened = np.asarray(m.filter(ImageFilter.MinFilter(WALL_OPEN)).filter(ImageFilter.MaxFilter(WALL_OPEN))) > 0
walls = opened & F
if not PLAN2:
    walls &= ~((xx > -12.3) & (xx < -9.7) & (zz > 19.5) & (zz < 27.7))
# tynne skillevegger: lange, rette teal-streker (minst 1,2 m) langs aksene, utenom trapper og heis
thin = teal & ~opened
STAIRS = [
    (15.0, 18.6, 15.5, 19.5),   # vindeltrappa i UD
    (15.0, 19.5, 28.5, 32.0),   # trapp ved gangen i nord
    (14.5, 19.5, 31.5, 38.0),   # interntrappa i nordøst
    (-13.0, -9.6, 30.5, 37.5),  # interntrappa i sør
    (-8.0, -2.5, 25.8, 29.0),   # trappa ned ved bryggeriet
    (2.5, 9.5, 25.8, 29.2),     # trapp/lager mot Daglighallen
    (1.5, 7.0, 22.5, 26.5),     # heisen
    (-6.5, -3.5, 22.5, 26.8),   # heissjakt ved bryggeriet
    (-12.3, -9.7, 19.5, 27.7),  # den U-formede baren i Edgar (modellert som disk)
]
if PLAN2:
    STAIRS = [
        (2.5, 12.0, 25.8, 30.6),    # Knausgangen, nordre trapp
        (-8.0, -1.5, 25.8, 30.6),   # Knausgangen, søndre trapp
        (12.0, 15.8, 31.5, 38.2),   # ny gjennomgang nord (trapp)
        (-10.2, -6.6, 31.5, 38.2),  # ny gjennomgang sør (trapp)
        (14.5, 19.5, 31.0, 38.0),   # trapperommet i nordøst
        (-12.9, -9.6, 31.5, 37.8),  # interntrappa i Klubben
        (4.0, 8.0, 22.5, 26.5),     # heisen
        (-7.0, -5.0, 23.5, 26.5),   # sjakt
        # lokalene: strekene her er møbler, scenekant og himling, ikke vegger
        (-17.6, -9.5, 14.0, 37.8),  # Klubben
        (12.9, 21.8, 14.0, 23.9),   # Selskapssiden
        (-6.6, 12.0, 31.8, 37.8),   # Knaus
    ]
for (xa, xb, za, zb) in STAIRS:
    thin &= ~((xx > xa) & (xx < xb) & (zz > za) & (zz < zb))
MINLEN = int(1.2 * R)


def long_runs(mask, axis):
    out = np.zeros_like(mask)
    mm = mask if axis == 1 else mask.T
    oo = out if axis == 1 else out.T
    # lukk hull på 1 px langs streken (antialiasing), men ikke mellom bokstaver
    mm = mm | (np.roll(mm, 1, axis=1) & np.roll(mm, -1, axis=1))
    for i in range(mm.shape[0]):
        row = mm[i]
        idx = np.flatnonzero(np.diff(np.concatenate(([0], row.astype(np.int8), [0]))))
        for a0, a1 in zip(idx[::2], idx[1::2]):
            if a1 - a0 >= MINLEN:
                oo[i, a0:a1] = True
    return out


lines = (long_runs(thin, 1) | long_runs(thin, 0)) & F
# bare tynne streker (ikke tekst/skravur): maks ca. 6 px tykke
walls |= lines
h2, w2 = H // 2, W // 2
wm = walls[: h2 * 2, : w2 * 2].reshape(h2, 2, w2, 2).any(axis=(1, 3))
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
        new[r] = open_runs.get(r, v)
    for r, v0 in open_runs.items():
        if r not in new:
            rects.append((v0, v, r[0], r[1]))
    open_runs = new
for r, v0 in open_runs.items():
    rects.append((v0, h2, r[0], r[1]))
wall_out = []
for v0, v1, u0, u1 in rects:
    if (v1 - v0) * (u1 - u0) < 4:  # rusk
        continue
    xa, za = X1 - v1 * 2 / R, Z0 + u0 * 2 / R
    xb, zb = X1 - v0 * 2 / R, Z0 + u1 * 2 / R
    wall_out.append([round(xa, 3), round(za, 3), round(xb, 3), round(zb, 3)])

# innsiden av ytterveggene (rektangler der alle hjørnene ligger tett inntil omrisset) er ikke
# skillevegger; fasaden finnes allerede, og i røntgenvisningen ville de stått foran lokalene
def _near_facade(w):
    x0, z0, x1, z1 = w
    px = np.array([x0, x1, x0, x1, (x0 + x1) / 2]); pz = np.array([z0, z0, z1, z1, (z0 + z1) / 2])
    return bool((dist_to_poly(px, pz, outline) < 1.15).all())


wall_out = [w for w in wall_out if not _near_facade(w)]

# skillevegger som stopper ved ytterveggen (utelatt over) forlenges ut til fasaden i modellen
def _edge(x, z):
    p = np.array([x]); q = np.array([z])
    return float(dist_to_poly(p, q, outline)[0]) if inside_poly(p, q, outline)[0] else -1.0


for w in wall_out:
    x0, z0, x1, z1 = w
    lx, lz = x1 - x0, z1 - z0
    if max(lx, lz) < 0.4 or max(lx, lz) < 2 * min(lx, lz):
        continue
    xc, zc = (x0 + x1) / 2, (z0 + z1) / 2
    for sgn in (-1, 1):
        if lx > lz:
            end = x1 if sgn > 0 else x0
            pt = lambda d: (end + sgn * d, zc)
        else:
            end = z1 if sgn > 0 else z0
            pt = lambda d: (xc, end + sgn * d)
        if _edge(*pt(0)) > 0.95:
            continue
        for k in range(1, 20):
            d = k * 0.05
            if _edge(*pt(d)) < 0.04:
                d -= 0.05
                if lx > lz:
                    w[2 if sgn > 0 else 0] = round(end + sgn * d, 3)
                else:
                    w[3 if sgn > 0 else 1] = round(end + sgn * d, 3)
                break

# ---------- gulv: beige = publikum, grå = bakrom (5 cm-celler, slått sammen) ----------
beige = (abs(r_ - 223) < 10) & (abs(g_ - 214) < 10) & (abs(b_ - 206) < 10)
grey = (abs(r_ - 219) < 8) & (abs(g_ - 220) < 8) & (abs(b_ - 220) < 8)
floors = []
C = 20  # 0,5 m celler
for kind, msk in (('public', beige), ('back', grey)):
    cells = np.zeros((H // C, W // C), bool)
    fm = msk & inside & (rr > ROT['radius'] - 0.2) & ~HALLM
    for cv in range(H // C):
        for cu in range(W // C):
            blk = fm[cv * C:(cv + 1) * C, cu * C:(cu + 1) * C]
            cells[cv, cu] = blk.mean() > 0.25
    # rader slått sammen til rektangler
    open_r = {}
    for cv in range(cells.shape[0] + 1):
        runs = []
        if cv < cells.shape[0]:
            row = cells[cv]
            cu = 0
            while cu < len(row):
                if row[cu]:
                    s0 = cu
                    while cu < len(row) and row[cu]:
                        cu += 1
                    runs.append((s0, cu))
                else:
                    cu += 1
        new = {r: open_r.get(r, cv) for r in runs}
        for r, v0 in open_r.items():
            if r not in new:
                floors.append({'k': kind, 'x0': round(X1 - cv * C / R, 2), 'z0': round(Z0 + r[0] * C / R, 2), 'x1': round(X1 - v0 * C / R, 2), 'z1': round(Z0 + r[1] * C / R, 2)})
        open_r = new

# ---------- møbler (hvite flater) ----------
# møbler bare i Daglighallen/Origo (hvite flater andre steder er heiser, trapper og sjakter)
DAGL = (-9.6, 14.6, 29.2, 38.2)
white = (lum > 240) & F & (xx > DAGL[0]) & (xx < DAGL[1]) & (zz > DAGL[2]) & (zz < DAGL[3])
if PLAN2:
    white &= False  # ingen møbler på plan 2-tegningen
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
            if A < 0.05 or A > 12:
                continue
            ys = [p[0] for p in pts]; xs_ = [p[1] for p in pts]
            v0, v1, u0, u1 = min(ys), max(ys) + 1, min(xs_), max(xs_) + 1
            bw = (u1 - u0) / R; bd = (v1 - v0) / R
            fill = A / (bw * bd)
            long_, short = max(bw, bd), min(bw, bd)
            if short < 0.25:
                continue
            xa, za = X1 - v1 / R, Z0 + u0 / R
            xb, zb = X1 - v0 / R, Z0 + u1 / R
            if A <= 0.4 and long_ <= 0.75:
                cls = 'chair'
            elif long_ / short >= 2.4 and short <= 1.1 and long_ >= 1.6:
                cls = 'high'
            elif A <= 1.8 and long_ / short < 2.4:
                cls = 'table'
            else:
                cls = 'counter'
            it = {'c': cls, 'x0': round(xa, 3), 'z0': round(za, 3), 'x1': round(xb, 3), 'z1': round(zb, 3)}
            if fill > 0.7 and fill < 0.83 and long_ / short < 1.25:
                it['round'] = 1
            if cls == 'counter' and fill < 0.75:
                sub = []
                cell = 4
                mask = np.zeros((v1 - v0, u1 - u0), bool)
                for (y, x) in pts:
                    mask[y - v0, x - u0] = True
                hh, ww = mask.shape
                for cy in range(0, hh, cell):
                    row = mask[cy:cy + cell].mean(axis=0) > 0.5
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

json.dump({'kilde': f'Avledet fra {DRAWING}, fløyen (vegger = teal fyll, gulv = beige/grå, møbler = hvite flater). Bare geometri, ikke tegningen.',
           'walls': wall_out, 'floors': floors, 'items': items}, open(out_json, 'w'), separators=(',', ':'))
print('walls', len(wall_out), 'floors', len(floors), 'items', len(items), {c: sum(1 for i in items if i['c'] == c) for c in ('chair', 'table', 'high', 'counter')})

pv = img.convert('RGB')
dr = ImageDraw.Draw(pv, 'RGBA')


def wp(x, z):
    return ((z - Z0) * R, (X1 - x) * R)


for f in floors:
    a0 = wp(f['x1'], f['z0']); a1 = wp(f['x0'], f['z1'])
    dr.rectangle([a0, a1], fill=(255, 200, 0, 50) if f['k'] == 'public' else (0, 0, 255, 30))
for x0, z0, x1, z1 in wall_out:
    a0 = wp(x1, z0); a1 = wp(x0, z1)
    dr.rectangle([a0, a1], fill=(220, 30, 30))
col = {'chair': (30, 120, 255), 'table': (30, 180, 60), 'high': (240, 160, 0), 'counter': (160, 40, 200)}
for it in items:
    a0 = wp(it['x1'], it['z0']); a1 = wp(it['x0'], it['z1'])
    if it.get('round'):
        dr.ellipse([a0, a1], outline=col[it['c']], width=3)
    else:
        dr.rectangle([a0, a1], outline=col[it['c']], width=3)
pts = [wp(x, z) for x, z in outline]
dr.line(pts + [pts[0]], fill=(0, 0, 0), width=2)
pv.save(out_png)
