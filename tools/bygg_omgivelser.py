"""Bygger omgivelsene rundt Samfundet og Dødens dal (hvite bygg + terreng) som glb i prosjektets koordinater.

Kjøres fra prosjektmappa (bare standardbiblioteket):
    python3 tools/bygg_omgivelser.py <Trondheim_buildings_inner.fbx> <dtm.tif> public/kontekst/omgivelser.glb \
        [--monumenter Trondheim_monuments.fbx] [--osm landemerker.json]

Kilder (se docs/omgivelser.md):
  - Bygg: Digital 3D-bymodell Trondheim (Trondheim kommune 2014, NLOD), FBX-utgaven fra NTNU (PyGemini, NLOD 2.0).
    FBX-fila har lokale koordinater: UTM32-øst = x + 567000, UTM32-nord = y + 7030000, z = kote (NN2000).
  - Gamle Bybro: Trondheim_monuments.fbx fra samme sted (modellen «bybrua»).
  - Nidarosdomen, Elgeseter bru, Høgskolebrua: OpenStreetMap (ODbL), bygningsdeler og bruomriss (Overpass-JSON).
  - Terreng: Kartverket NHM DTM (WCS nhm_dtm_topo_25832), hentet som GeoTIFF med 2 m rutenett, CC BY 4.0.

Prosjektets koordinater: +x «nord», +z «øst», +y opp, meter, origo = Storsalens sentrum, y = 0 i kote 17,7.
Plassering funnet ved å tilpasse fotavtrykkene i building.json (fløyen, glasstårnet, rundbygget) til
Samfundets omriss i OpenStreetMap: median avvik 0,6 m. Prosjektets +x peker 20,0° øst for UTM-nord.
"""
import argparse, json, math, os, struct, sys, zlib
from collections import defaultdict

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import landemerker as lm

ap = argparse.ArgumentParser()
ap.add_argument('fbx'); ap.add_argument('dtm'); ap.add_argument('out')
ap.add_argument('--monumenter', help='Trondheim_monuments.fbx (gir Gamle Bybro)')
ap.add_argument('--osm', help='Overpass-JSON med Nidarosdomen-delene og bruomrissene (out geom)')
ap.add_argument('--natur', help='Overpass-JSON med grøntområder, vann og bygningsomriss (out geom)')
ap.add_argument('--realistisk', action='store_true', help='bak inn skygge i hjørner, takfarge og gater (vertex-farger)')
ap.add_argument('--gangveier', help='OSM-gang- og sykkelveier (Overpass JSON), males lyse i terrengteksturen')
ap.add_argument('--traer-json', help='skriv trærne fra laserdataene (krever --dom) til denne JSON-fila i stedet for i glb')
ap.add_argument('--veinett', action='store_true', help='veiene som egen mesh over terrenget (glatte svinger, skarpe kanter) i stedet for malt i teksturen')
ap.add_argument('--bakt-solskygge', action='store_true', help='bak solskyggen inn i terrengteksturen (ellers tegnes skygger av three.js)')
ap.add_argument('--hvite-bygg', action='store_true', help='med --realistisk: byggene uten farger (hvitt materiale, som i hovedfila)')
ap.add_argument('--tekstur', type=int, default=2048, help='størrelse på terrengteksturen med --realistisk')
ap.add_argument('--veier', help='Overpass-JSON med gater (highway, out geom) for gatefarge på terrenget')
ap.add_argument('--dom', help='Overflatemodell (GeoTIFF, samme rutenett som dtm) for å finne trær')
ARGS = ap.parse_args()
import natur as nt
import realisme as rl
import veier as vn
FBX, DTM, OUT = ARGS.fbx, ARGS.dtm, ARGS.out
BUILDING_JSON = 'src/data/building.json'

# --- prosjekt <-> UTM32 ------------------------------------------------------------------------------
E0, N0 = 569639.79, 7033423.46        # prosjektets origo i UTM32 (EUREF89)
THETA = math.radians(-19.998)         # E = E0 + c*z - s*x, N = N0 + s*z + c*x
KOTE0 = 17.7                          # y = 0
C, S = math.cos(THETA), math.sin(THETA)
FBX_E, FBX_N = 567000.0, 7030000.0


def to_project(E, N):
    dE, dN = E - E0, N - N0
    return -S * dE + C * dN, C * dE + S * dN  # (x, z)


def to_utm(x, z):
    return E0 + C * z - S * x, N0 + S * z + C * x


def utm_of(lat, lon):
    """EUREF89 grader -> UTM sone 32 (Krüger-rekker, mm-nøyaktig her)."""
    a = 6378137.0; f = 1 / 298.257222101; k0 = 0.9996
    e2 = f * (2 - f); ep2 = e2 / (1 - e2)
    phi = math.radians(lat); lam = math.radians(lon - 9.0)
    N = a / math.sqrt(1 - e2 * math.sin(phi) ** 2)
    T = math.tan(phi) ** 2; Cc = ep2 * math.cos(phi) ** 2; A = lam * math.cos(phi)
    e4, e6 = e2 * e2, e2 ** 3
    M = a * ((1 - e2 / 4 - 3 * e4 / 64 - 5 * e6 / 256) * phi - (3 * e2 / 8 + 3 * e4 / 32 + 45 * e6 / 1024) * math.sin(2 * phi)
             + (15 * e4 / 256 + 45 * e6 / 1024) * math.sin(4 * phi) - (35 * e6 / 3072) * math.sin(6 * phi))
    x = k0 * N * (A + (1 - T + Cc) * A ** 3 / 6 + (5 - 18 * T + T * T + 72 * Cc - 58 * ep2) * A ** 5 / 120) + 500000
    y = k0 * (M + N * math.tan(phi) * (A * A / 2 + (5 - T + 9 * Cc + 4 * Cc * Cc) * A ** 4 / 24
                                       + (61 - 58 * T + T * T + 600 * Cc - 330 * ep2) * A ** 6 / 720))
    return x, y


# Utsnittet: begge stedene + ca. 400 m, og mot nord til og med Nidarosdomen og Gamle Bybro
X0, X1, Z0, Z1 = -560.0, 780.0, -400.0, 1080.0
# Sann nord i prosjektet: +x peker 20,0° øst for UTM-nord, og UTM-nord er 1,25° øst for sann nord her.
NORTH_OFFSET = -math.degrees(THETA) + 1.25
TERRAIN_STEP = 4.0

# --- terreng (GeoTIFF, ukomprimert float32) ----------------------------------------------------------
def read_tiff(path):
    d = open(path, 'rb').read()
    assert d[:2] == b'II', 'forventer little-endian TIFF'
    off = struct.unpack_from('<I', d, 4)[0]
    n = struct.unpack_from('<H', d, off)[0]
    tags = {}
    TYPES = {1: ('B', 1), 2: ('c', 1), 3: ('H', 2), 4: ('I', 4), 11: ('f', 4), 12: ('d', 8), 16: ('Q', 8)}
    for i in range(n):
        tag, typ, cnt, val = struct.unpack_from('<HHII', d, off + 2 + 12 * i)
        f, sz = TYPES[typ]
        p = off + 2 + 12 * i + 8 if cnt * sz <= 4 else val
        tags[tag] = struct.unpack_from('<%d%s' % (cnt, f), d, p) if typ != 2 else d[p:p + cnt]
    W, H = tags[256][0], tags[257][0]
    assert tags.get(259, (1,))[0] == 1 and tags[258][0] == 32 and tags.get(339, (1,))[0] == 3, 'forventer ukomprimert float32'
    vals = [0.0] * (W * H)
    if 273 in tags:  # striper
        flat_vals = []
        for so, sc in zip(tags[273], tags[279]):
            flat_vals.extend(struct.unpack_from('<%df' % (sc // 4), d, so))
        vals = flat_vals[:W * H]
    else:  # fliser
        tw, th = tags[322][0], tags[323][0]
        across = (W + tw - 1) // tw
        for t, (so, sc) in enumerate(zip(tags[324], tags[325])):
            tile = struct.unpack_from('<%df' % (tw * th), d, so)
            r0, c0 = (t // across) * th, (t % across) * tw
            for r in range(min(th, H - r0)):
                n = min(tw, W - c0)
                vals[(r0 + r) * W + c0:(r0 + r) * W + c0 + n] = tile[r * tw:r * tw + n]
    sx, sy = tags[33550][0], tags[33550][1]
    tie = tags[33922]  # (i, j, k, X, Y, Z)
    nodata = float(tags[42113].decode().strip('\x00')) if 42113 in tags else None
    return dict(W=W, H=H, v=vals[:W * H], e0=tie[3] - tie[0] * sx, n1=tie[4] + tie[1] * sy, sx=sx, sy=sy, nodata=nodata)


dtm = read_tiff(DTM)


def ground(E, N):
    """Bilineær høyde (kote) fra DTM; piksler er flater, sentrum i +0,5."""
    c = (E - dtm['e0']) / dtm['sx'] - 0.5
    r = (dtm['n1'] - N) / dtm['sy'] - 0.5
    c = min(max(c, 0), dtm['W'] - 1.001); r = min(max(r, 0), dtm['H'] - 1.001)
    c0, r0 = int(c), int(r); fc, fr = c - c0, r - r0
    W, v = dtm['W'], dtm['v']
    q = [v[(r0 + a) * W + c0 + b] for a in (0, 1) for b in (0, 1)]
    if dtm['nodata'] is not None and any(abs(t - dtm['nodata']) < 1e-3 or t < -1000 for t in q):
        good = [t for t in q if t > -1000]
        return sum(good) / len(good) if good else 0.0
    return (q[0] * (1 - fc) + q[1] * fc) * (1 - fr) + (q[2] * (1 - fc) + q[3] * fc) * fr


def ground_p(x, z):
    return ground(*to_utm(x, z))


# Prosjektets eget terreng (src/scene/terrain.ts) gjelder nærmest Samfundet: DTM-en fra 2022 har byggegropa
# til nybygget og interpolerte flater under bygningene der. Glb-terrenget får et hull som passer med
# terrainMesh(height, mat, 128, 1.25, [0, 20]) og glir over fra terrainHeight() til DTM over BLEND meter.
HOLE = (-64.0, 64.0, -44.0, 84.0)  # x0, x1, z0, z1
BLEND = 25.0
ts_src = open('src/scene/terrain.ts', encoding='utf-8').read()
along_src = ts_src[ts_src.index('const ALONG'):ts_src.index('];', ts_src.index('const ALONG'))]
ALONG = [(float(a), float(b)) for a, b in __import__('re').findall(r'\[(-?[\d.]+),\s*(-?[\d.]+)\]', along_src)]
assert 'return along(z) + 0.8 * smooth(22, 34, x);' in ts_src, 'terrainHeight() i terrain.ts er endret: oppdater project_height()'


def project_height(x, z):
    """Samme som terrainHeight() i src/scene/terrain.ts."""
    if z <= ALONG[0][0]: h = ALONG[0][1]
    elif z >= ALONG[-1][0]: h = ALONG[-1][1]
    else:
        for (z0, h0), (z1, h1) in zip(ALONG, ALONG[1:]):
            if z <= z1:
                h = h0 + (h1 - h0) * (z - z0) / (z1 - z0); break
    t = min(1.0, max(0.0, (x - 22) / (34 - 22)))
    return h + 0.8 * t * t * (3 - 2 * t)


def final_height(x, z):
    """Terrenget i glb-fila (y): prosjektets terreng i hullet, DTM utenfor, myk overgang imellom."""
    hx0, hx1, hz0, hz1 = HOLE
    dx = max(hx0 - x, 0, x - hx1); dz = max(hz0 - z, 0, z - hz1)
    d = math.hypot(dx, dz)
    w = min(1.0, d / BLEND); w = w * w * (3 - 2 * w)
    return (1 - w) * project_height(x, z) + w * (ground_p(x, z) - KOTE0)


nx = int(round((X1 - X0) / TERRAIN_STEP)) + 1
nz = int(round((Z1 - Z0) / TERRAIN_STEP)) + 1
hgrid = [[final_height(X0 + i * TERRAIN_STEP, Z0 + j * TERRAIN_STEP) for j in range(nz)] for i in range(nx)]
in_hole = lambda x, z: HOLE[0] <= x <= HOLE[1] and HOLE[2] <= z <= HOLE[3]
t_pos, t_nrm, t_idx, vid = [], [], [], {}
def tv(i, j):
    if (i, j) not in vid:
        hl = hgrid[max(i - 1, 0)][j]; hr = hgrid[min(i + 1, nx - 1)][j]
        hd = hgrid[i][max(j - 1, 0)]; hu = hgrid[i][min(j + 1, nz - 1)]
        dx = (hr - hl) / (TERRAIN_STEP * (min(i + 1, nx - 1) - max(i - 1, 0)))
        dz = (hu - hd) / (TERRAIN_STEP * (min(j + 1, nz - 1) - max(j - 1, 0)))
        L = math.sqrt(dx * dx + dz * dz + 1)
        vid[(i, j)] = len(t_pos)
        t_pos.append((X0 + i * TERRAIN_STEP, hgrid[i][j], Z0 + j * TERRAIN_STEP)); t_nrm.append((-dx / L, 1 / L, -dz / L))
    return vid[(i, j)]
for i in range(nx - 1):
    for j in range(nz - 1):
        cx, cz = X0 + (i + 0.5) * TERRAIN_STEP, Z0 + (j + 0.5) * TERRAIN_STEP
        if in_hole(cx, cz): continue
        a, b, c, d = tv(i, j), tv(i, j + 1), tv(i + 1, j), tv(i + 1, j + 1)
        # mot klokka sett ovenfra (+y): x = nord, z = øst
        t_idx += [a, b, c, b, d, c]

# --- farger på terrenget: vann, skog og gress (lyse og dempet) -----------------------------------------
notes = []
natur_els = json.load(open(ARGS.natur, encoding='utf-8'))['elements'] if ARGS.natur else []
cls = {}
PRI = {'grass': 1, 'wood': 2, 'water': 3}
for e in natur_els:
    c = nt.classify(e.get('tags', {}))
    if not c: continue
    rings = [[to_project(*utm_of(*p)) for p in r] for r in nt.rings_of(e)]
    cells = nt.scanfill(rings, nx, 0, 1, 0, 1, nz, lambda q: (q[0] - X0) / TERRAIN_STEP, lambda q: (q[1] - Z0) / TERRAIN_STEP)
    for ij in cells:
        if PRI[c] > PRI.get(cls.get(ij), 0): cls[ij] = c
COL = {None: nt.lin(nt.BASE), 'grass': nt.lin(nt.GRASS), 'wood': nt.lin(nt.WOOD), 'water': nt.lin(nt.WATER)}
t_col = [None] * len(t_pos)
for (i, j), k in vid.items():
    x, z = X0 + i * TERRAIN_STEP, Z0 + j * TERRAIN_STEP
    c = cls.get((i, j))
    if ground_p(x, z) < 0.7: c = 'water'  # elveflaten i DTM-en (kote 0)
    t_col[k] = COL[c]
if ARGS.veier:
    ways = json.load(open(ARGS.veier, encoding='utf-8'))['elements']
    road = rl.road_cells(ways, lambda la, lo: to_project(*utm_of(la, lo)), X0, Z0, TERRAIN_STEP, nx, nz)
    for ij in road:
        k = vid.get(ij)
        if k is not None and t_col[k] != COL['water']: t_col[k] = nt.lin(rl.ROAD)
    notes.append('gater: %d terrengpunkter' % len(road))
if natur_els:
    cnt = defaultdict(int)
    for c in cls.values(): cnt[c] += 1
    notes.append('terrengfarger: ' + ', '.join('%s %d punkter' % kv for kv in sorted(cnt.items())))

# --- bygg (FBX binær 7.x) -----------------------------------------------------------------------------
ARR = {'f': ('f', 4), 'd': ('d', 8), 'l': ('q', 8), 'i': ('i', 4), 'b': ('b', 1)}
WANT = {'Vertices', 'PolygonVertexIndex'}


def props(off, n, want):
    r = []
    for _ in range(n):
        t = chr(data[off]); off += 1
        if t == 'Y': r.append(struct.unpack_from('<h', data, off)[0]); off += 2
        elif t == 'C': r.append(data[off]); off += 1
        elif t == 'I': r.append(struct.unpack_from('<i', data, off)[0]); off += 4
        elif t == 'F': r.append(struct.unpack_from('<f', data, off)[0]); off += 4
        elif t == 'D': r.append(struct.unpack_from('<d', data, off)[0]); off += 8
        elif t == 'L': r.append(struct.unpack_from('<q', data, off)[0]); off += 8
        elif t in ARR:
            ln, enc, cl = struct.unpack_from('<III', data, off); off += 12
            raw = data[off:off + cl]; off += cl
            if want:
                if enc == 1: raw = zlib.decompress(raw)
                f, s = ARR[t]; r.append(struct.unpack('<%d%s' % (ln, f), raw[:ln * s]))
            else: r.append(None)
        elif t in 'SR':
            ln = struct.unpack_from('<I', data, off)[0]; off += 4
            b = data[off:off + ln]; off += ln
            r.append(b.decode('utf-8', 'replace') if t == 'S' else b)
        else: raise ValueError(t)
    return r


def node(off):
    end, n, pl = struct.unpack_from(HDR[0], data, off)
    if end == 0: return None, off + HDR[1]
    p = off + HDR[1] - 1
    nl = data[p]; name = data[p + 1:p + 1 + nl].decode('ascii', 'replace'); p += 1 + nl
    pr = props(p, n, name in WANT); p += pl
    ch = []
    while p < end:
        c, p = node(p)
        if c is None: break
        ch.append(c)
    return (name, pr, ch), end


def parse_fbx(path):
    """Gir [(modellnavn, Vertices, PolygonVertexIndex)] for alle geometrier i en binær FBX."""
    global data, HDR
    data = open(path, 'rb').read()
    HDR = ('<QQQ', 25) if struct.unpack_from('<I', data, 23)[0] >= 7500 else ('<III', 13)
    top, off = [], 27
    while off < len(data) - HDR[1]:
        nd, off = node(off)
        if nd is None: break
        top.append(nd)
    objs = [n for n in top if n[0] == 'Objects'][0][2]
    names = {n[1][0]: n[1][1].split('\x00')[0] for n in objs if n[0] == 'Model'}
    owner = {}
    for c in [n for n in top if n[0] == 'Connections'][0][2]:
        if c[1][0] == 'OO' and c[1][2] in names: owner[c[1][1]] = names[c[1][2]]
    out = []
    for n in objs:
        if n[0] != 'Geometry': continue
        V = [c for c in n[2] if c[0] == 'Vertices']; P = [c for c in n[2] if c[0] == 'PolygonVertexIndex']
        if V and P: out.append((owner.get(n[1][0], ''), V[0][1][0], P[0][1][0]))
    return out


objects = parse_fbx(FBX)

# Samfundet modelleres i prosjektet: fjern bymodellens versjon (alt innenfor fotavtrykkene + 4 m).
massing = json.load(open(BUILDING_JSON))['massing']
def point_in_poly(x, z, poly):
    inside = False
    for k in range(len(poly)):
        (ax, az), (bx, bz) = poly[k], poly[k - 1]
        if (az > z) != (bz > z) and x < ax + (z - az) * (bx - ax) / (bz - az): inside = not inside
    return inside
def seg_dist(x, z, a, b):
    vx, vz = b[0] - a[0], b[1] - a[1]; L2 = vx * vx + vz * vz or 1e-9
    t = max(0, min(1, ((x - a[0]) * vx + (z - a[1]) * vz) / L2))
    return math.hypot(x - a[0] - t * vx, z - a[1] - t * vz)
def in_samfundet(x, z, buf=4.0):
    for m in massing:
        if 'circle' in m:
            (cx, cz), r = m['circle']['center'], m['circle']['radius']
            if math.hypot(x - cx, z - cz) < r + buf: return True
        else:
            o = m['outline']
            if point_in_poly(x, z, o) or min(seg_dist(x, z, o[k - 1], o[k]) for k in range(len(o))) < buf: return True
    return False

# Enkeltbygg fra 2014-modellen som ikke står der lenger (x0, x1, z0, z1 for tyngdepunktet)
FJERN = [
    (-1.5, 4.5, -25.3, -21.8),  # lav boks på plassen foran hovedinngangen
]

b_tris = []  # trekanter i prosjektkoordinater
b_rand = []  # tilfeldig tall per bygg (0–1, fast ut fra plasseringen), ett per trekant
removed = kept = 0
for _, V, P in objects:
    # punkter -> prosjekt, sveiset per posisjon for å finne sammenhengende bygg
    nv = len(V) // 3
    pp = []
    for k in range(nv):
        x, z = to_project(V[3 * k] + FBX_E, V[3 * k + 1] + FBX_N)
        pp.append((x, V[3 * k + 2] - KOTE0, z))
    weld = {}
    wid = [weld.setdefault((round(p[0], 2), round(p[1], 2), round(p[2], 2)), len(weld)) for p in pp]
    parent = list(range(len(weld)))
    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]; a = parent[a]
        return a
    polys, poly = [], []
    for idx in P:
        last = idx < 0
        poly.append(~idx if last else idx)
        if last:
            polys.append(poly)
            r0 = find(wid[poly[0]])
            for k in poly[1:]:
                r1 = find(wid[k])
                if r1 != r0: parent[r1] = r0
            poly = []
    comp_polys = defaultdict(list)
    for pl in polys: comp_polys[find(wid[pl[0]])].append(pl)
    for comp, pls in comp_polys.items():
        vs = {k for pl in pls for k in pl}
        cx = sum(pp[k][0] for k in vs) / len(vs); cz = sum(pp[k][2] for k in vs) / len(vs)
        if not (X0 <= cx <= X1 and Z0 <= cz <= Z1): continue
        if sum(in_samfundet(pp[k][0], pp[k][2]) for k in vs) > 0.5 * len(vs):
            removed += 1; continue
        if any(xa <= cx <= xb and za <= cz <= zb for xa, xb, za, zb in FJERN):
            removed += 1; continue
        kept += 1
        rnd = ((int(round(cx * 7.3)) * 73856093) ^ (int(round(cz * 7.3)) * 19349663)) % 1000003 / 1000003
        ymin = min(pp[k][1] for k in vs)
        fixed = {}
        for k in vs:
            x, y, z = pp[k]
            g = final_height(x, z)
            if y < ymin + 0.3 or y < g + 0.5:  # bunnen av veggene: ned under dagens terreng så ingenting svever
                y = min(y, g) - 1.0
            fixed[k] = (x, y, z)
        for pl in pls:
            for a in range(1, len(pl) - 1):
                b_tris.append((fixed[pl[0]], fixed[pl[a]], fixed[pl[a + 1]])); b_rand.append(rnd)

# --- landemerker ----------------------------------------------------------------------------------------
dom, bruer = lm.Mesh(), lm.Mesh()
if ARGS.monumenter:
    for name, V, P in parse_fbx(ARGS.monumenter):
        if name != 'bybrua': continue  # Gamle Bybro (statuen og Tyholttårnet ligger utenfor utsnittet)
        pp = []
        for k in range(len(V) // 3):
            x, z = to_project(V[3 * k] + FBX_E, V[3 * k + 1] + FBX_N)
            pp.append((x, V[3 * k + 2] - KOTE0, z))
        poly = []
        for idx in P:
            last = idx < 0
            poly.append(~idx if last else idx)
            if last:
                bruer.tris += [(pp[poly[0]], pp[poly[a]], pp[poly[a + 1]]) for a in range(1, len(poly) - 1)]
                poly = []
        notes.append('Gamle Bybro fra monumentfila: %d trekanter' % len(bruer.tris))

if ARGS.osm:
    els = json.load(open(ARGS.osm, encoding='utf-8'))['elements']
    ring_of = lambda e: [to_project(*utm_of(p['lat'], p['lon'])) for p in e['geometry']]
    cat = [e for e in els if e.get('tags', {}).get('building') == 'cathedral' and 'Nidaros' in e['tags'].get('name', '')]
    if cat:
        outline = ring_of(cat[0])
        base = sorted(final_height(x, z) for x, z in outline)[len(outline) // 2]
        parts = 0
        for e in els:
            if 'building:part' not in e.get('tags', {}): continue
            r = ring_of(e)
            cx = sum(p[0] for p in r) / len(r); cz = sum(p[1] for p in r) / len(r)
            if not point_in_poly(cx, cz, outline): continue
            t = e['tags']
            wall = nt.osm_colour(t.get('building:colour')) or nt.hexcol('#c3c0b9')
            roof = nt.COPPER if t.get('roof:material') == 'copper' else (nt.osm_colour(t.get('roof:colour')) or wall)
            cols = (nt.lin(nt.lighten(wall, 0.35)), nt.lin(roof if roof is nt.COPPER else nt.lighten(roof, 0.35)))
            lm.osm_part(dom, r, t, base, NORTH_OFFSET, cols); parts += 1
        notes.append('Nidarosdomen: %d OSM-deler, bakken satt til y %.1f (kote %.1f), %d trekanter' % (parts, base, base + KOTE0, len(dom.tris)))
    ground_dtm = lambda x, z: ground_p(x, z) - KOTE0
    DECKS = []  # (omriss, dekkehøyde) for bruene fra OSM
    for e in els:
        t = e.get('tags', {})
        if t.get('man_made') != 'bridge': continue
        name = t.get('name', '')
        if name == 'Gamle Bybro' and ARGS.monumenter: continue
        opts = {'Elgeseter bru': dict(deck=1.4, pier_spacing=33, ground_at=ground_dtm)}.get(name, dict(deck=0.8))
        n0 = len(bruer.tris)
        DECKS.append(lm.bridge(bruer, ring_of(e), final_height, **opts))
        notes.append('%s fra OSM: %d trekanter' % (name, len(bruer.tris) - n0))


def weld(tris):
    """Indeksert mesh uten normaler (three.js bruker da flat skyggelegging). Trekanter kan ha farge som
    fjerde element; da sveises bare punkter med samme farge, og fargene returneres per punkt."""
    m, pos, idx, col = {}, [], [], []
    for tri in tris:
        c = tri[3] if len(tri) > 3 else None
        per = c is not None and isinstance(c[0], tuple)
        for n_, p in enumerate(tri[:3]):
            c_ = c[n_] if per else c
            key = (round(p[0], 3), round(p[1], 3), round(p[2], 3), c_)
            if key not in m:
                m[key] = len(pos); pos.append(p); col.append(c_)
            idx.append(m[key])
    return pos, idx, (col if any(c is not None for c in col) else None)


# FBX-polygonene er mot klokka med z opp i UTM (høyrehendt). Prosjektet (x=nord, y=opp, z=øst) er også
# høyrehendt, så omløpsretningen beholdes.
if ARGS.realistisk:
    hf = rl.Heightfield(X0, X1, Z0, Z1, 2.0, final_height)
    hf.add_tris(b_tris)
    shadow_tris = list(b_tris) + list(dom.tris)
    sm_terreng = rl.ShadowMap(rl.Heightfield(X0, X1, Z0, Z1, 2.0, final_height))  # bakker og skrenter; byggene projiseres
    if not ARGS.hvite_bygg: b_tris = rl.colour_buildings_clean(b_tris, nt.lin, b_rand)
    ways = json.load(open(ARGS.veier, encoding='utf-8'))['elements'] if ARGS.veier else []
    if ARGS.gangveier: ways += json.load(open(ARGS.gangveier, encoding='utf-8'))['elements']
    ll2p = lambda la, lo: to_project(*utm_of(la, lo))
    if ARGS.veinett:
        def terrain_at(x, z):  # samme flate som terrengnettet (trekanter med diagonal fra (i, j+1) til (i+1, j))
            fi = min(max((x - X0) / TERRAIN_STEP, 0.0), nx - 1.001); fj = min(max((z - Z0) / TERRAIN_STEP, 0.0), nz - 1.001)
            i, j = int(fi), int(fj); u, v = fi - i, fj - j
            a, b, c, d = hgrid[i][j], hgrid[i][j + 1], hgrid[i + 1][j], hgrid[i + 1][j + 1]
            return a + u * (c - a) + v * (b - a) if u + v <= 1 else d + (1 - u) * (b - d) + (1 - v) * (c - d)
        # i hullet rundt Samfundet på prosjektets eget terreng; over bruene på dekket
        vei_h = lambda x, z: project_height(x, z) if in_hole(x, z) else terrain_at(x, z)
        vei_skip = lambda x, z, t: not (X0 <= x <= X1 and Z0 <= z <= Z1)
        decks = globals().get('DECKS', [])
        def deck_at(x, z):
            for poly, ytop in decks:
                if point_in_poly(x, z, poly): return ytop(x, z)
            return None
        VEI = vn.build(ways, ll2p, vei_h, vei_skip, deck_at)
        VEI = (VEI[0], VEI[1], VEI[2], [nt.lin(c) for c in VEI[3]])
        notes.append('veinett: %d trekanter' % (len(VEI[1]) // 3))
    TEX, water_rings = rl.bake_terrain_texture(ARGS.tekstur, X0, X1, Z0, Z1, hf, sm_terreng, natur_els, [] if ARGS.veinett else ways,
                                               lambda la, lo: to_project(*utm_of(la, lo)), nt,
                                               shadow_tris, final_height, sol=ARGS.bakt_solskygge)
    # vannflate: ett flatt rektangel litt over elvebunnen i DTM-en (kote 0); breddene stikker opp gjennom den
    wp = [p for r in water_rings for p in r if X0 - 50 <= p[0] <= X1 + 50 and Z0 - 50 <= p[1] <= Z1 + 50]
    if wp:
        wx0, wx1 = max(X0, min(p[0] for p in wp)), min(X1, max(p[0] for p in wp))
        wz0, wz1 = max(Z0, min(p[1] for p in wp)), min(Z1, max(p[1] for p in wp))
        wy = 0.3 - KOTE0
        WATER = ([(wx0, wy, wz0), (wx0, wy, wz1), (wx1, wy, wz0), (wx1, wy, wz1)], [0, 1, 2, 1, 3, 2])
    t_uv = [((p[2] - Z0) / (Z1 - Z0), (X1 - p[0]) / (X1 - X0)) for p in t_pos]
    t_col = None
    notes.append('terrengtekstur: %d x %d piksler, %.1f MB PNG' % (ARGS.tekstur, ARGS.tekstur, len(TEX) / 1e6))
    notes.append('realisme: skygge i hjørner, takfarge og gater bakt inn i fargene')
b_pos, b_idx, b_col = weld(b_tris)
d_pos, d_idx, d_col = weld(dom.tris)
r_pos, r_idx, _ = weld(bruer.tris)

# --- trær fra laserdataene (overflatemodell minus terreng, utenfor byggene) ------------------------------
trees = []
if ARGS.dom:
    dsm = read_tiff(ARGS.dom)
    assert (dsm['W'], dsm['H'], round(dsm['e0'], 2), round(dsm['n1'], 2)) == (dtm['W'], dtm['H'], round(dtm['e0'], 2), round(dtm['n1'], 2)), \
        'DOM og DTM må ha samme rutenett'
    rowp = lambda q: (dtm['n1'] - q[1]) / dtm['sy'] - 0.5
    colp = lambda q: (q[0] - dtm['e0']) / dtm['sx'] - 0.5
    mask = set()
    for e in natur_els:
        if 'building' not in e.get('tags', {}): continue
        rings = [[utm_of(*p) for p in r] for r in nt.rings_of(e)]
        mask |= nt.scanfill(rings, dtm['H'], 0, 1, 0, 1, dtm['W'], rowp, colp)
    mask = {(r + dr, c + dc) for r, c in mask for dr in (-2, -1, 0, 1, 2) for dc in (-2, -1, 0, 1, 2)}  # 4 m buffer
    for r, c, h, rad in nt.detect_trees(dsm, dtm, mask):
        E = dtm['e0'] + (c + 0.5) * dtm['sx']; N = dtm['n1'] - (r + 0.5) * dtm['sy']
        x, z = to_project(E, N)
        if not (X0 <= x <= X1 and Z0 <= z <= Z1) or in_samfundet(x, z, 3.0) or ground_p(x, z) < 1.0: continue
        trees.append((x, final_height(x, z), z, min(h, 30.0), rad))
    trees = [t for t in trees if not (HOLE[0] <= t[0] <= HOLE[1] and HOLE[2] <= t[2] <= HOLE[3])]
    notes.append('trær: %d funnet i laserdataene' % len(trees))
    if ARGS.traer_json:  # x, bakke-y, z, høyde, kroneradius (stiliseres i nettleseren)
        json.dump([[round(v, 2) for v in t] for t in trees], open(ARGS.traer_json, 'w'), separators=(',', ':'))
        notes.append('trær skrevet til %s' % ARGS.traer_json)
        trees = []

# --- glb ----------------------------------------------------------------------------------------------
# Komprimert med KHR_mesh_quantization (three.js' GLTFLoader leser det uten ekstra dekoder):
#  - posisjoner som int16, med samme skala på alle akser i noden (oppløsning ca. 2 cm),
#  - normaler som int8,
#  - meshene delt i biter under 65 536 punkter, så indeksene kan være uint16.
bufs, views, accs = [], [], []
blen = 0
def view(raw, target, stride=None):
    global blen
    pad = (-blen) % 4
    if pad: bufs.append(b'\x00' * pad); blen += pad
    v = {'buffer': 0, 'byteOffset': blen, 'byteLength': len(raw)}
    if target: v['target'] = target
    if stride: v['byteStride'] = stride
    bufs.append(raw); blen += len(raw); views.append(v)
    return len(views) - 1
def accessor(**kw):
    accs.append(kw); return len(accs) - 1


def add_mesh(name, pos, idx, material, nrm=None, col=None, quantize=True, uv=None, bygg=None):
    """Mesh som én node. quantize: int16-posisjoner med skala/forskyvning i noden (ellers float32 uten
    transform, som trengs for instanser). col: lineære RGB-farger per punkt (COLOR_0)."""
    lo = [min(p[i] for p in pos) for i in range(3)]; hi = [max(p[i] for p in pos) for i in range(3)]
    center = [(a + b) / 2 for a, b in zip(lo, hi)] if quantize else [0.0, 0.0, 0.0]
    q = (max(b - a for a, b in zip(lo, hi)) / 65534 or 1e-3) if quantize else 1.0
    prims, start = [], 0
    while start < len(idx):
        local, order, end = {}, [], start
        while end < len(idx):
            new = [v for v in idx[end:end + 3] if v not in local]
            if len(local) + len(set(new)) > 65535: break
            for v in idx[end:end + 3]:
                if v not in local: local[v] = len(order); order.append(v)
            end += 3
        if quantize:
            qp = [tuple(int(round((pos[v][i] - center[i]) / q)) for i in range(3)) for v in order]
            raw = b''.join(struct.pack('<hhhxx', *p) for p in qp)
            pa = accessor(bufferView=view(raw, 34962, 8), componentType=5122, count=len(qp), type='VEC3',
                          min=[min(p[i] for p in qp) for i in range(3)], max=[max(p[i] for p in qp) for i in range(3)])
        else:
            fp = [pos[v] for v in order]
            pa = accessor(bufferView=view(b''.join(struct.pack('<fff', *p) for p in fp), 34962), componentType=5126, count=len(fp), type='VEC3',
                          min=[min(p[i] for p in fp) for i in range(3)], max=[max(p[i] for p in fp) for i in range(3)])
        attrs = {'POSITION': pa}
        if nrm:
            rawn = b''.join(struct.pack('<bbbx', *(max(-127, min(127, int(round(c * 127)))) for c in nrm[v])) for v in order)
            attrs['NORMAL'] = accessor(bufferView=view(rawn, 34962, 4), componentType=5120, normalized=True, count=len(order), type='VEC3')
        if col:
            rawc = b''.join(struct.pack('<BBBx', *(max(0, min(255, int(round(c * 255)))) for c in col[v])) for v in order)
            attrs['COLOR_0'] = accessor(bufferView=view(rawc, 34962, 4), componentType=5121, normalized=True, count=len(order), type='VEC3')
        if uv:
            rawt = b''.join(struct.pack('<HH', *(max(0, min(65535, int(round(c * 65535)))) for c in uv[v])) for v in order)
            attrs['TEXCOORD_0'] = accessor(bufferView=view(rawt, 34962, 4), componentType=5123, normalized=True, count=len(order), type='VEC2')
        if bygg:  # _BYGG: (tilfeldig tall for bygget, 1 for tak), for stiler i nettleseren
            rawb = b''.join(struct.pack('<BBxx', *(max(0, min(255, int(round(c * 255)))) for c in bygg[v])) for v in order)
            attrs['_BYGG'] = accessor(bufferView=view(rawb, 34962, 4), componentType=5121, normalized=True, count=len(order), type='VEC2')
        li = [local[v] for v in idx[start:end]]
        ia = accessor(bufferView=view(struct.pack('<%dH' % len(li), *li), 34963), componentType=5123, count=len(li), type='SCALAR')
        prims.append({'attributes': attrs, 'indices': ia, 'material': material})
        start = end
    meshes.append({'name': name, 'primitives': prims})
    node = {'name': name, 'mesh': len(meshes) - 1}
    if quantize: node.update(translation=center, scale=[q, q, q])
    nodes.append(node)
    return node


nodes, meshes = [], []
TEX = globals().get('TEX'); t_uv = globals().get('t_uv'); WATER = globals().get('WATER'); VEI = globals().get('VEI')
add_mesh('omgivelser_terreng', t_pos, t_idx, 3 if TEX else 0, t_nrm, t_col, uv=t_uv if TEX else None)
for name, pos, idx, col in (('omgivelser_bygg', b_pos, b_idx, b_col), ('omgivelser_nidarosdomen', d_pos, d_idx, d_col),
                            ('omgivelser_bruer', r_pos, r_idx, None)):
    if not idx: continue
    ext = None
    if col and len(col[0]) == 5: col, ext = [c[:3] for c in col], [c[3:] for c in col]
    add_mesh(name, pos, idx, 2 if col else 1, col=col, bygg=ext)
if VEI and VEI[1]: add_mesh('omgivelser_veier', VEI[0], VEI[1], 5, nrm=VEI[2], col=VEI[3])
if WATER: add_mesh('omgivelser_vann', WATER[0], WATER[1], 4, nrm=[(0.0, 1.0, 0.0)] * 4)
ext_used = ['KHR_mesh_quantization']
if trees:
    fl = lambda vals: b''.join(struct.pack('<%df' % len(v), *v) for v in vals)
    inst = [nt.tree_instances(*t) for t in trees]
    for k, (name, unit) in enumerate((('omgivelser_traer_kroner', nt.unit_crown()), ('omgivelser_traer_stammer', nt.unit_trunk()))):
        pos_, idx_, nrm_, col_ = unit
        node = add_mesh(name, pos_, idx_, 2, nrm=nrm_, col=col_, quantize=False)
        tr = [i[k][0] for i in inst]; sc = [i[k][1] for i in inst]
        node['extensions'] = {'EXT_mesh_gpu_instancing': {'attributes': {
            'TRANSLATION': accessor(bufferView=view(fl(tr), None), componentType=5126, count=len(tr), type='VEC3'),
            'SCALE': accessor(bufferView=view(fl(sc), None), componentType=5126, count=len(sc), type='VEC3')}}}
    ext_used.append('EXT_mesh_gpu_instancing')
if TEX: tex_view = view(TEX, None)
bin_ = b''.join(bufs)
while len(bin_) % 4: bin_ += b'\x00'

meta = {
    'beskrivelse': 'Omgivelser rundt Samfundet og Dødens dal i prosjektets koordinater (+x nord, +z øst, +y opp, meter).',
    'origo_utm32': [E0, N0], 'rotasjon_grader': math.degrees(THETA), 'kote_y0': KOTE0,
    'utsnitt': {'x': [X0, X1], 'z': [Z0, Z1]},
    'hull_for_prosjektets_terreng': {'x': list(HOLE[:2]), 'z': list(HOLE[2:]), 'overgang_m': BLEND,
                                     'bruk': 'terrainMesh(height, mat, 128, 1.25, [0, 20])'},
    'kilder': ['Digital 3D-bymodell Trondheim og Gamle Bybro, Trondheim kommune 2014 (NLOD), FBX fra NTNU PyGemini (NLOD 2.0)',
               'Nidarosdomen, Elgeseter bru, Høgskolebrua, grøntområder og vann: © OpenStreetMap-bidragsytere (ODbL)',
               'Terreng og trær: Kartverket, Nasjonal detaljert høydemodell DTM og DOM (CC BY 4.0)'],
}
gltf = {
    'asset': {'version': '2.0', 'generator': 'tools/bygg_omgivelser.py', 'extras': meta},
    'extensionsUsed': ext_used, 'extensionsRequired': ['KHR_mesh_quantization'],
    'scene': 0,
    'scenes': [{'name': 'omgivelser', 'nodes': list(range(len(nodes)))}],
    'nodes': nodes,
    'meshes': meshes,
    'materials': [
        {'name': 'terreng', 'pbrMetallicRoughness': {'baseColorFactor': [1, 1, 1, 1], 'metallicFactor': 0, 'roughnessFactor': 1}},
        {'name': 'bygg_hvit', 'pbrMetallicRoughness': {'baseColorFactor': [0.96, 0.96, 0.95, 1], 'metallicFactor': 0, 'roughnessFactor': 0.9}},
        {'name': 'farget', 'pbrMetallicRoughness': {'baseColorFactor': [1, 1, 1, 1], 'metallicFactor': 0, 'roughnessFactor': 0.9}},
        {'name': 'terreng_tekstur', 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0, 'roughnessFactor': 1}},
        {'name': 'vann', 'pbrMetallicRoughness': {'baseColorFactor': [0.030, 0.085, 0.120, 1], 'metallicFactor': 0, 'roughnessFactor': 0.12}},
        {'name': 'vei', 'pbrMetallicRoughness': {'baseColorFactor': [1, 1, 1, 1], 'metallicFactor': 0, 'roughnessFactor': 0.95}},
    ],
    **({'images': [{'bufferView': tex_view, 'mimeType': 'image/png'}], 'textures': [{'source': 0, 'sampler': 0}],
        'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}]} if TEX else {}),
    'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': len(bin_)}],
}
js = json.dumps(gltf, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
while len(js) % 4: js += b' '
glb = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(bin_), b'BIN\x00') + bin_
open(OUT, 'wb').write(glb)

# --- rapport ------------------------------------------------------------------------------------------
print('terreng: %d x %d punkter (%.0f m rutenett), %d trekanter, høyde y %.1f..%.1f' % (
    nx, nz, TERRAIN_STEP, len(t_idx) // 3, min(p[1] for p in t_pos), max(p[1] for p in t_pos)))
print('bygg: %d bygningsdeler beholdt, %d fjernet (Samfundet), %d trekanter, %d punkter' % (kept, removed, len(b_idx) // 3, len(b_pos)))
for n in notes: print(n)
print('glb: %.2f MB, %d tegnekall -> %s' % (len(glb) / 1e6, sum(len(m['primitives']) for m in meshes), OUT))
