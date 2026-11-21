"""Legger byggene i Midtbyen (nord for Elgeseter bru) inn i en ferdig omgivelser.glb, uten å endre resten.

Bymodellen fra NTNU er delt i to filer: Trondheim_buildings_inner.fbx (som bygg_omgivelser.py bruker) har
ikke Midtbyen; den ligger i Trondheim_buildings_ravnkloa.fbx. Dette skriptet leser ravnkloa-fila og legger
byggene der som en egen mesh, `omgivelser_bygg_midtby` (samme hvite materiale og komprimering som
`omgivelser_bygg`). Alt annet i glb-fila (terreng, bygg, veier, domen, bruer, vann) kopieres uendret.

Kjøres fra prosjektmappa (bare standardbiblioteket):
    python3 tools/legg_til_midtby.py <Trondheim_buildings_ravnkloa.fbx> public/kontekst/omgivelser.glb

Hvilke bygg som tas med:
  - tyngdepunktet ligger innenfor kartets utsnitt (asset.extras.utsnitt), nord for hullet rundt Samfundet;
  - bygget overlapper ikke noe som allerede er i kartet (bygg, Nidarosdomen fra OSM eller bruene), så
    domen og byggene i kanten mot inner-fila ikke blir doble.
Bunnen av veggene senkes 1 m under kartets eget terreng, som i bygg_omgivelser.py.
"""
import json, math, struct, sys, zlib
from collections import defaultdict

FBX, GLB = sys.argv[1], sys.argv[2]
NAME = 'omgivelser_bygg_midtby'
E0, N0, KOTE0 = 569639.79, 7033423.46, 17.7       # samme som bygg_omgivelser.py
TH = math.radians(-19.998); C, S = math.cos(TH), math.sin(TH)
FBX_E, FBX_N = 567000.0, 7030000.0
CELL = 2.0          # rutenett for terreng og fotavtrykk (m)
X_MIN = 70.0        # bare nord for hullet rundt Samfundet (x −64…64)
OVERLAP = 0.3       # andel av byggets hjørner som kan ligge oppå noe som allerede er i kartet


def to_project(E, N):
    dE, dN = E - E0, N - N0
    return -S * dE + C * dN, C * dE + S * dN


# --- FBX (samme leser som i bygg_omgivelser.py) --------------------------------------------------------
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
    global data, HDR
    data = open(path, 'rb').read()
    HDR = ('<QQQ', 25) if struct.unpack_from('<I', data, 23)[0] >= 7500 else ('<III', 13)
    top, off = [], 27
    while off < len(data) - HDR[1]:
        nd, off = node(off)
        if nd is None: break
        top.append(nd)
    objs = [n for n in top if n[0] == 'Objects'][0][2]
    out = []
    for n in objs:
        if n[0] != 'Geometry': continue
        V = [c for c in n[2] if c[0] == 'Vertices']; P = [c for c in n[2] if c[0] == 'PolygonVertexIndex']
        if V and P: out.append((V[0][1][0], P[0][1][0]))
    return out


# --- glb inn -------------------------------------------------------------------------------------------
glb = open(GLB, 'rb').read()
assert glb[:4] == b'glTF'
jl = struct.unpack_from('<I', glb, 12)[0]
g = json.loads(glb[20:20 + jl])
bl = struct.unpack_from('<I', glb, 20 + jl)[0]
b0 = 20 + jl + 8
bin_ = bytearray(glb[b0:b0 + bl])
if any(m['name'] == NAME for m in g['meshes']):
    sys.exit('%s finnes allerede i %s (lag fila på nytt med bygg_omgivelser.py først)' % (NAME, GLB))
ut = g['asset']['extras']['utsnitt']
X0, X1 = ut['x']; Z0, Z1 = ut['z']
CT = {5120: ('b', 127), 5121: ('B', 255), 5122: ('h', 32767), 5123: ('H', 65535), 5125: ('I', 0), 5126: ('f', 0)}


def read_acc(i):
    a = g['accessors'][i]; bv = g['bufferViews'][a['bufferView']]
    f, div = CT[a['componentType']]; n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
    st = bv.get('byteStride', struct.calcsize('<' + f) * n); off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    out = [struct.unpack_from('<%d%s' % (n, f), bin_, off + k * st) for k in range(a['count'])]
    if a.get('normalized'): out = [tuple(c / div for c in v) for v in out]
    return out


def mesh_tris(prefix):
    """Trekantene i meshene med navn som starter med prefix, i prosjektkoordinater."""
    tris = []
    for nd in g['nodes']:
        if 'mesh' not in nd or not nd['name'].startswith(prefix): continue
        t = nd.get('translation', [0, 0, 0]); s = nd.get('scale', [1, 1, 1])
        for p in g['meshes'][nd['mesh']]['primitives']:
            pos = [tuple(t[i] + s[i] * v[i] for i in range(3)) for v in read_acc(p['attributes']['POSITION'])]
            idx = [v[0] for v in read_acc(p['indices'])]
            tris += [(pos[idx[k]], pos[idx[k + 1]], pos[idx[k + 2]]) for k in range(0, len(idx), 3)]
    return tris


def raster(tris, fn):
    """Kaller fn(i, j, w) for hver rute (2 m) med sentrum inni trekantens fotavtrykk (xz), w = barysentriske vekter."""
    for a, b, c in tris:
        det = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2])
        if abs(det) < 1e-9: continue  # loddrett vegg
        i0 = math.floor(min(a[0], b[0], c[0]) / CELL); i1 = math.floor(max(a[0], b[0], c[0]) / CELL)
        j0 = math.floor(min(a[2], b[2], c[2]) / CELL); j1 = math.floor(max(a[2], b[2], c[2]) / CELL)
        for i in range(i0, i1 + 1):
            x = (i + 0.5) * CELL
            for j in range(j0, j1 + 1):
                z = (j + 0.5) * CELL
                l1 = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / det
                l2 = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / det
                l3 = 1 - l1 - l2
                if l1 >= -1e-6 and l2 >= -1e-6 and l3 >= -1e-6: fn(i, j, (l1, l2, l3), (a, b, c))


# --- Midtbyen fra ravnkloa-fila ------------------------------------------------------------------------
comps = []  # (punkter, polygoner) per sammenhengende bygg
for V, P in parse_fbx(FBX):
    pp = []
    for k in range(len(V) // 3):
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
    by = defaultdict(list)
    for pl in polys: by[find(wid[pl[0]])].append(pl)
    for pls in by.values():
        vs = {k for pl in pls for k in pl}
        cx = sum(pp[k][0] for k in vs) / len(vs); cz = sum(pp[k][2] for k in vs) / len(vs)
        if X_MIN <= cx <= X1 and Z0 <= cz <= Z1:
            comps.append(({k: pp[k] for k in vs}, pls))
xs = [p[0] for vs, _ in comps for p in vs.values()]; zs = [p[2] for vs, _ in comps for p in vs.values()]
bx0, bx1, bz0, bz1 = min(xs) - 10, max(xs) + 10, min(zs) - 10, max(zs) + 10
near = lambda t: any(bx0 <= p[0] <= bx1 and bz0 <= p[2] <= bz1 for p in t)

# det som allerede står i kartet (fotavtrykk), og kartets terreng
occupied = set()
raster([t for pre in ('omgivelser_bygg', 'omgivelser_nidarosdomen', 'omgivelser_bruer') for t in mesh_tris(pre) if near(t)],
       lambda i, j, w, t: occupied.add((i, j)))
ground = {}
raster([t for t in mesh_tris('omgivelser_terreng') if near(t)],
       lambda i, j, w, t: ground.setdefault((i, j), sum(w[k] * t[k][1] for k in range(3))))


def ground_at(x, z):
    i, j = math.floor(x / CELL), math.floor(z / CELL)
    for r in range(4):
        hs = [ground[(i + di, j + dj)] for di in range(-r, r + 1) for dj in range(-r, r + 1) if (i + di, j + dj) in ground]
        if hs: return min(hs)
    return None


tris, kept, dup = [], 0, 0
for vs, pls in comps:
    cells = [(math.floor(p[0] / CELL), math.floor(p[2] / CELL)) for p in vs.values()]
    hit = sum(any((i + di, j + dj) in occupied for di in (-1, 0, 1) for dj in (-1, 0, 1)) for i, j in cells)
    if hit > OVERLAP * len(cells): dup += 1; continue
    kept += 1
    ymin = min(p[1] for p in vs.values())
    fixed = {}
    for k, (x, y, z) in vs.items():
        gy = ground_at(x, z)
        if gy is None: gy = ymin
        if y < ymin + 0.3 or y < gy + 0.5: y = min(y, gy) - 1.0  # bunnen ned under terrenget, så ingenting svever
        fixed[k] = (x, y, z)
    for pl in pls:
        for a in range(1, len(pl) - 1):
            tris.append((fixed[pl[0]], fixed[pl[a]], fixed[pl[a + 1]]))

# sveis og legg inn som egen mesh (int16-posisjoner, skala og forskyvning i noden, som omgivelser_bygg)
m, pos, idx = {}, [], []
for t in tris:
    for p in t:
        key = (round(p[0], 3), round(p[1], 3), round(p[2], 3))
        if key not in m: m[key] = len(pos); pos.append(p)
        idx.append(m[key])
lo = [min(p[i] for p in pos) for i in range(3)]; hi = [max(p[i] for p in pos) for i in range(3)]
center = [(a + b) / 2 for a, b in zip(lo, hi)]
q = max(b - a for a, b in zip(lo, hi)) / 65534


def view(raw, target, stride=None):
    while len(bin_) % 4: bin_.append(0)
    v = {'buffer': 0, 'byteOffset': len(bin_), 'byteLength': len(raw), 'target': target}
    if stride: v['byteStride'] = stride
    bin_.extend(raw); g['bufferViews'].append(v)
    return len(g['bufferViews']) - 1


prims, start = [], 0
while start < len(idx):
    local, order, end = {}, [], start
    while end < len(idx):
        new = {v for v in idx[end:end + 3] if v not in local}
        if len(local) + len(new) > 65535: break
        for v in idx[end:end + 3]:
            if v not in local: local[v] = len(order); order.append(v)
        end += 3
    qp = [tuple(int(round((pos[v][i] - center[i]) / q)) for i in range(3)) for v in order]
    g['accessors'].append({'bufferView': view(b''.join(struct.pack('<hhhxx', *p) for p in qp), 34962, 8),
                           'componentType': 5122, 'count': len(qp), 'type': 'VEC3',
                           'min': [min(p[i] for p in qp) for i in range(3)], 'max': [max(p[i] for p in qp) for i in range(3)]})
    pa = len(g['accessors']) - 1
    li = [local[v] for v in idx[start:end]]
    g['accessors'].append({'bufferView': view(struct.pack('<%dH' % len(li), *li), 34963),
                           'componentType': 5123, 'count': len(li), 'type': 'SCALAR'})
    mat = next(k for k, mt in enumerate(g['materials']) if mt['name'] == 'bygg_hvit')
    prims.append({'attributes': {'POSITION': pa}, 'indices': len(g['accessors']) - 1, 'material': mat})
    start = end
g['meshes'].append({'name': NAME, 'primitives': prims})
g['nodes'].append({'name': NAME, 'mesh': len(g['meshes']) - 1, 'translation': center, 'scale': [q, q, q]})
g['scenes'][g.get('scene', 0)]['nodes'].append(len(g['nodes']) - 1)
g['asset']['extras']['midtby'] = 'Trondheim_buildings_ravnkloa.fbx, %d bygg (tools/legg_til_midtby.py)' % kept

while len(bin_) % 4: bin_.append(0)
g['buffers'][0]['byteLength'] = len(bin_)
js = json.dumps(g, separators=(',', ':')).encode()
js += b' ' * ((-len(js)) % 4)
out = b'glTF' + struct.pack('<II', 2, 12 + 8 + len(js) + 8 + len(bin_)) + struct.pack('<I', len(js)) + b'JSON' + js \
      + struct.pack('<I', len(bin_)) + b'BIN\x00' + bytes(bin_)
open(GLB, 'wb').write(out)
print('Midtbyen: %d bygg lagt inn, %d hoppet over (finnes i kartet fra før), %d trekanter, %d punkter; %s er nå %.1f MB'
      % (kept, dup, len(idx) // 3, len(pos), GLB, len(out) / 1e6))
