"""Billig realisme som bakes inn i vertex-fargene: skygge i hjørner og trange gater (ambient occlusion),
tak i en annen tone enn veggene, og gater på terrenget. Koster ingenting ekstra i nettleseren.

Brukes av tools/bygg_omgivelser.py med --realistisk.
"""
import math

ROOF = (0.74, 0.74, 0.75)   # sRGB, takene: kjølig lys grå
WALL = (0.98, 0.98, 0.97)   # veggene: nesten hvite
ROAD = (0.70, 0.69, 0.68)   # asfalt, litt mørkere enn terrenget
ROAD_W = {'motorway': 16, 'trunk': 14, 'primary': 14, 'secondary': 12, 'tertiary': 10, 'unclassified': 7,
          'residential': 7, 'living_street': 6, 'pedestrian': 6, 'service': 4}
FOOT_W = {'footway': 2.4, 'cycleway': 3.0, 'path': 1.8, 'steps': 2.4, 'track': 3.0, 'bridleway': 2.0}
FOOT = (0.87, 0.86, 0.83)   # gang- og sykkelveier: lysere enn terrenget rundt
DIRS = [(math.cos(a), math.sin(a)) for a in [k * math.pi / 4 for k in range(8)]]
STEPS = (1.5, 3.0, 6.0, 12.0, 24.0)


class Heightfield:
    """Høyeste flate (bakke eller tak) i et rutenett med `res` meter."""
    def __init__(self, x0, x1, z0, z1, res, ground):
        self.x0, self.z0, self.res = x0, z0, res
        self.nx = int((x1 - x0) / res) + 1; self.nz = int((z1 - z0) / res) + 1
        self.h = [ground(x0 + i * res, z0 + j * res) for i in range(self.nx) for j in range(self.nz)]

    def add_tris(self, tris):
        r = self.res
        for tri in tris:
            (ax, ay, az), (bx, by, bz), (cx, cy, cz) = tri[:3]
            den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz)
            if abs(den) < 1e-9: continue  # loddrette vegger: taket dekker
            i0 = max(0, int((min(ax, bx, cx) - self.x0) / r)); i1 = min(self.nx - 1, int((max(ax, bx, cx) - self.x0) / r) + 1)
            j0 = max(0, int((min(az, bz, cz) - self.z0) / r)); j1 = min(self.nz - 1, int((max(az, bz, cz) - self.z0) / r) + 1)
            for i in range(i0, i1 + 1):
                x = self.x0 + i * r
                for j in range(j0, j1 + 1):
                    z = self.z0 + j * r
                    l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / den
                    l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / den
                    l3 = 1 - l1 - l2
                    if l1 >= -0.05 and l2 >= -0.05 and l3 >= -0.05:
                        y = l1 * ay + l2 * by + l3 * cy
                        k = i * self.nz + j
                        if y > self.h[k]: self.h[k] = y

    def at(self, x, z):
        i = int(round((x - self.x0) / self.res)); j = int(round((z - self.z0) / self.res))
        if 0 <= i < self.nx and 0 <= j < self.nz: return self.h[i * self.nz + j]
        return None

    def occlusion(self, x, y, z, nx=0.0, nz=0.0):
        """0 = åpen himmel, 1 = helt innestengt. (nx, nz): veggens retning ut (0, 0 for tak og bakke)."""
        tot = n = 0
        for dx, dz in DIRS:
            if dx * nx + dz * nz < -0.05: continue  # ikke se inn i sin egen vegg
            best = 0.0
            for d in STEPS:
                h = self.at(x + dx * d, z + dz * d)
                if h is not None and h > y:
                    best = max(best, (h - y) / math.hypot(h - y, d))
            tot += best; n += 1
        return tot / n if n else 0.0


def shade(c, occ, k):
    f = 1 - k * occ
    return tuple(v * f for v in c)


def colour_buildings_clean(tris, lin, rand=None):
    """Rene bygg: tak og vegger i hver sin jevne tone, uten skygge bakt inn. (Skygge per hjørne smøres skrått
    over store veggtrekanter og ser skitten ut; skyggesiden får byggene av lyset i three.js.)"""
    roof, wall = lin(ROOF), lin(WALL)
    out = []
    for a, b, c in tris:
        ux, uy, uz = b[0] - a[0], b[1] - a[1], b[2] - a[2]
        vx, vy, vz = c[0] - a[0], c[1] - a[1], c[2] - a[2]
        ny = uz * vx - ux * vz
        L = math.sqrt((uy * vz - uz * vy) ** 2 + ny ** 2 + (ux * vy - uy * vx) ** 2) or 1
        is_roof = ny / L > 0.35
        col = roof if is_roof else wall
        if rand is not None:  # + tilfeldig tall for bygget og tak-flagg (blir attributtet _BYGG)
            col = col + (rand[len(out)], 1.0 if is_roof else 0.0)
        out.append((a, b, c, (col, col, col)))
    return out


def colour_buildings(tris, hf, ground, lin, sm):
    """Gir trekanter med farge per hjørne: (a, b, c, (fa, fb, fc)). Tak og vegger i hver sin tone, mørkere
    nederst på veggene og der naboer stenger for himmelen. (Ikke i bruk: ser skitten ut, se over.)"""
    roof, wall = lin(ROOF), lin(WALL)
    out = []
    cache = {}
    for a, b, c in tris:
        ux, uy, uz = b[0] - a[0], b[1] - a[1], b[2] - a[2]
        vx, vy, vz = c[0] - a[0], c[1] - a[1], c[2] - a[2]
        n = (uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)
        L = math.sqrt(n[0] ** 2 + n[1] ** 2 + n[2] ** 2) or 1
        n = (n[0] / L, n[1] / L, n[2] / L)
        is_roof = n[1] > 0.35
        base = roof if is_roof else wall
        hn = math.hypot(n[0], n[2]) or 1
        cols = []
        for p in (a, b, c):
            key = (round(p[0], 1), round(p[1], 1), round(p[2], 1), is_roof, round(n[0] / hn, 1), round(n[2] / hn, 1))
            if key not in cache:
                if is_roof:
                    occ = hf.occlusion(p[0], p[1] + 0.3, p[2])
                else:
                    ox, oz = n[0] / hn * 0.6, n[2] / hn * 0.6
                    occ = hf.occlusion(p[0] + ox, p[1] + 0.3, p[2] + oz, n[0] / hn, n[2] / hn)
                    hg = p[1] - ground(p[0], p[2])
                    t = min(1.0, max(0.0, hg / 4.0))
                    occ = min(1.0, occ + 0.35 * (1 - t * t * (3 - 2 * t)))  # mørkere der veggen møter bakken
                q = round(occ * 12) / 12  # få nivåer, så flere punkter kan deles
                lit = 1.0 - 0.35 * sm.at(p[0] + (0 if is_roof else n[0] / hn * 0.6), p[1] + 0.4, p[2] + (0 if is_roof else n[2] / hn * 0.6))
                cache[key] = tuple(v * lit for v in shade(base, q, 0.45))
            cols.append(cache[key])
        out.append((a, b, c, tuple(cols)))
    return out


def road_cells(ways, to_proj, X0, Z0, step, nx, nz):
    """Terrengpunkter som ligger på en gate (innenfor halve gatebredden)."""
    cells = set()
    for w in ways:
        t = w.get('tags', {})
        if t.get('bridge') or t.get('tunnel'): continue
        half = ROAD_W.get(t.get('highway'), 0) / 2
        if not half: continue
        pts = [to_proj(p['lat'], p['lon']) for p in w.get('geometry', [])]
        for (x1, z1), (x2, z2) in zip(pts, pts[1:]):
            vx, vz = x2 - x1, z2 - z1; L2 = vx * vx + vz * vz or 1e-9
            i0 = max(0, int((min(x1, x2) - half - X0) / step)); i1 = min(nx - 1, int((max(x1, x2) + half - X0) / step) + 1)
            j0 = max(0, int((min(z1, z2) - half - Z0) / step)); j1 = min(nz - 1, int((max(z1, z2) + half - Z0) / step) + 1)
            for i in range(i0, i1 + 1):
                x = X0 + i * step
                for j in range(j0, j1 + 1):
                    z = Z0 + j * step
                    s = max(0, min(1, ((x - x1) * vx + (z - z1) * vz) / L2))
                    if math.hypot(x - x1 - s * vx, z - z1 - s * vz) <= half: cells.add((i, j))
    return cells


# --- solskygge og terrengtekstur -------------------------------------------------------------------------

# Samme sol som i src/scene/look.ts: lyset kommer fra (-72, 40, 22) relativt til bygget.
_s = math.sqrt(72 ** 2 + 40 ** 2 + 22 ** 2)
SUN = (-72 / _s, 40 / _s, 22 / _s)


class ShadowMap:
    """Solskygge over et høydefelt, regnet med ett sveip fra solsiden: T er høyden av «skyggeflaten»
    (det høyeste noe mot solen kaster skygge ned til). Myke kanter over SOFT meter."""
    SOFT = 0.7

    def __init__(self, hf):
        self.hf = hf
        L = math.hypot(SUN[0], SUN[2])
        self.dx, self.dz, self.tan = SUN[0] / L, SUN[2] / L, SUN[1] / L
        self.D = 2.0  # oppstrøms avstand i ruter (sikrer at naboene allerede er regnet)
        nz = hf.nz
        T = list(hf.h)
        for k in sorted(range(len(T)), key=lambda k: -((k // nz) * self.dx + (k % nz) * self.dz)):
            i, j = divmod(k, nz)
            t = self._bil(T, i + self.dx * self.D, j + self.dz * self.D)
            if t is not None:
                v = t - self.tan * self.D * hf.res
                if v > T[k]: T[k] = v
        self.T = T

    def _bil(self, A, fi, fj):
        hf = self.hf
        i0, j0 = int(math.floor(fi)), int(math.floor(fj))
        if i0 < 0 or j0 < 0 or i0 >= hf.nx - 1 or j0 >= hf.nz - 1: return None
        ti, tj = fi - i0, fj - j0; k = i0 * hf.nz + j0
        return (A[k] * (1 - ti) + A[k + hf.nz] * ti) * (1 - tj) + (A[k + 1] * (1 - ti) + A[k + hf.nz + 1] * ti) * tj

    def at(self, x, y, z):
        """0 = i sol, 1 = i skygge (mykt over SOFT meter)."""
        hf = self.hf
        t = self._bil(self.T, (x - hf.x0) / hf.res + self.dx * self.D, (z - hf.z0) / hf.res + self.dz * self.D)
        if t is None: return 0.0
        return max(0.0, min(1.0, (t - self.tan * self.D * hf.res - y) / self.SOFT))

    def ground_grid(self):
        hf = self.hf
        return [self.at(hf.x0 + (k // hf.nz) * hf.res, hf.h[k] + 0.05, hf.z0 + (k % hf.nz) * hf.res) for k in range(len(hf.h))]


def ao_grid(hf, ground):
    """Hjørneskygge på bakken, også under byggene (så bakken inntil veggene blir mørk, ikke lys som taket)."""
    out = []
    for k in range(len(hf.h)):
        x, z = hf.x0 + (k // hf.nz) * hf.res, hf.z0 + (k % hf.nz) * hf.res
        out.append(hf.occlusion(x, ground(x, z) + 0.3, z))
    return out


def shadow_mask(M, X0, X1, Z0, Z1, tris, ground):
    """Skyggen byggene kaster på bakken: hver trekant (vegger og tak) projiseres langs solstrålene ned på
    bakken og fylles i et M x M rutenett (rad 0 = x1, kolonne 0 = z0). Unionen er hele skyggen, med
    fotavtrykket. Gir bytearray med 1 i skygge."""
    dx, dz = (X1 - X0) / M, (Z1 - Z0) / M
    mask = bytearray(M * M)
    cache = {}
    def proj(p):
        k = (p[0], p[1], p[2])
        if k not in cache:
            h = max(0.0, p[1] - ground(p[0], p[2])) / SUN[1]
            cache[k] = ((X1 - (p[0] - SUN[0] * h)) / dx - 0.5, (p[2] - SUN[2] * h - Z0) / dz - 0.5)
        return cache[k]
    for tri in tris:
        a, b, c = proj(tri[0]), proj(tri[1]), proj(tri[2])
        if abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) < 1e-4: continue
        r0 = max(0, int(math.ceil(min(a[0], b[0], c[0])))); r1 = min(M - 1, int(math.floor(max(a[0], b[0], c[0]))))
        edges = ((a, b), (b, c), (c, a))
        for r in range(r0, r1 + 1):
            xs = []
            for (ra, ca), (rb, cb) in edges:
                if (ra <= r < rb) or (rb <= r < ra):
                    xs.append(ca + (r - ra) * (cb - ca) / (rb - ra))
            if len(xs) < 2: continue
            c0 = max(0, int(math.ceil(min(xs)))); c1 = min(M - 1, int(math.floor(max(xs))))
            if c1 >= c0:
                base = r * M
                mask[base + c0:base + c1 + 1] = b'\x01' * (c1 - c0 + 1)
    return mask


def _blur(A, N, rad):
    """Boksfilter (to ganger, nesten gaussisk) over et N x N felt, for myke skyggekanter."""
    for _ in range(2):
        for horiz in (True, False):
            B = [0.0] * (N * N)
            w = 2 * rad + 1
            for line in range(N):
                get = (lambda i: A[line * N + i]) if horiz else (lambda i: A[i * N + line])
                idx = (lambda i: line * N + i) if horiz else (lambda i: i * N + line)
                acc = sum(get(min(N - 1, max(0, i))) for i in range(-rad, rad + 1))
                for i in range(N):
                    B[idx(i)] = acc / w
                    acc += get(min(N - 1, i + rad + 1)) - get(max(0, i - rad))
            A = B
    return A


GRASS_T = (0.76, 0.82, 0.70); WOOD_T = (0.68, 0.77, 0.63); WATER_T = (0.20, 0.33, 0.40); BASE_T = (0.812, 0.792, 0.753)
FOOT_T = (0.88, 0.87, 0.84)


def png(width, height, rows):
    import struct, zlib
    raw = b''.join(b'\x00' + bytes(r) for r in rows)
    ck = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + ck(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0)) + ck(b'IDAT', zlib.compress(raw, 9)) + ck(b'IEND', b'')


def _sample(hf, A, x, z):
    fi = (x - hf.x0) / hf.res; fj = (z - hf.z0) / hf.res
    i0 = min(max(int(fi), 0), hf.nx - 2); j0 = min(max(int(fj), 0), hf.nz - 2)
    ti = min(max(fi - i0, 0.0), 1.0); tj = min(max(fj - j0, 0.0), 1.0); k = i0 * hf.nz + j0
    return (A[k] * (1 - ti) + A[k + hf.nz] * ti) * (1 - tj) + (A[k + 1] * (1 - ti) + A[k + hf.nz + 1] * ti) * tj


def bake_terrain_texture(N, X0, X1, Z0, Z1, hf_ao, sm, natur_els, ways, ll2p, nt, shadow_tris, ground, sol=True):
    """Terrengbilde N x N (sRGB PNG), malt i dobbel oppløsning og skalert ned (glatte kanter).
    Rad 0 = x1 («nord»), kolonne 0 = z0. UV: u = (z - z0)/(z1 - z0), v = (x1 - x)/(x1 - x0).
    sol=False: ingen solskygge bakt inn (skyggene tegnes av three.js og kan slås av); ways=[]: ingen veier malt."""
    M = 2 * N
    dx, dz = (X1 - X0) / M, (Z1 - Z0) / M
    row_of = lambda q: (X1 - q[0]) / dx - 0.5
    col_of = lambda q: (q[1] - Z0) / dz - 0.5
    cls = bytearray(M * M)  # 0 grunn, 1 gress, 2 skog, 3 gate, 4 vann, 5 gang-/sykkelvei
    def paint(cells, v):
        for r, c in cells: cls[r * M + c] = v
    groups = {'grass': [], 'wood': [], 'water': []}
    for e in natur_els:
        k = nt.classify(e.get('tags', {}))
        if k: groups[k].append([[ll2p(*p) for p in r] for r in nt.rings_of(e)])
    for k, v in (('grass', 1), ('wood', 2)):
        for rings in groups[k]: paint(nt.scanfill(rings, M, 0, 1, 0, 1, M, row_of, col_of), v)
    foot = [w for w in ways if w.get('tags', {}).get('highway') in FOOT_W]
    for w in foot + [w for w in ways if w.get('tags', {}).get('highway') not in FOOT_W]:  # gangveier først, gatene over
        t = w.get('tags', {})
        if t.get('bridge') or t.get('tunnel') or t.get('indoor') == 'yes': continue
        hw = t.get('highway')
        half = (FOOT_W.get(hw) or ROAD_W.get(hw, 0)) / 2
        val = 5 if hw in FOOT_W else 3
        if not half: continue
        pts = [ll2p(p['lat'], p['lon']) for p in w.get('geometry', [])]
        for (x1, z1), (x2, z2) in zip(pts, pts[1:]):
            vx, vz = x2 - x1, z2 - z1; L2 = vx * vx + vz * vz or 1e-9
            r0 = max(0, int(row_of((max(x1, x2) + half, 0)))); r1 = min(M - 1, int(row_of((min(x1, x2) - half, 0))) + 1)
            c0 = max(0, int(col_of((0, min(z1, z2) - half)))); c1 = min(M - 1, int(col_of((0, max(z1, z2) + half))) + 1)
            for r in range(r0, r1 + 1):
                x = X1 - (r + 0.5) * dx
                for c in range(c0, c1 + 1):
                    z = Z0 + (c + 0.5) * dz
                    s = max(0.0, min(1.0, ((x - x1) * vx + (z - z1) * vz) / L2))
                    if (x - x1 - s * vx) ** 2 + (z - z1 - s * vz) ** 2 <= half * half and cls[r * M + c] != 4: cls[r * M + c] = val
    for rings in groups['water']: paint(nt.scanfill(rings, M, 0, 1, 0, 1, M, row_of, col_of), 4)
    # skygge: byggene projisert langs solen (skarpe kanter, 4 punkter per piksel), terrenget fra sm
    mask = shadow_mask(M, X0, X1, Z0, Z1, shadow_tris if sol else [], ground)
    tsh = sm.ground_grid()
    shadow = [0.0] * (N * N)
    for r in range(N):
        a0 = 2 * r * M; a1 = a0 + M; x = X1 - (r + 0.5) * 2 * dx
        for c in range(N):
            b = (mask[a0 + 2 * c] + mask[a0 + 2 * c + 1] + mask[a1 + 2 * c] + mask[a1 + 2 * c + 1]) / 4
            if b < 1 and sol:
                b = max(b, _sample(sm.hf, tsh, x, Z0 + (c + 0.5) * 2 * dz))
            shadow[r * N + c] = b
    shadow = _blur(shadow, N, 1)  # myk halvskygge, ca. 1 m
    ao = ao_grid(hf_ao, ground)
    pal = [tuple(int(v * 255) for v in c) for c in (BASE_T, GRASS_T, WOOD_T, ROAD, WATER_T, FOOT_T)]
    rows = []
    for r in range(N):
        x = X1 - (r + 0.5) * 2 * dx
        row = bytearray(3 * N)
        a0 = (2 * r) * M; a1 = a0 + M
        for c in range(N):
            z = Z0 + (c + 0.5) * 2 * dz
            f = (1 - 0.38 * shadow[r * N + c]) * (1 - 0.22 * _sample(hf_ao, ao, x, z))
            q0, q1, q2, q3 = pal[cls[a0 + 2 * c]], pal[cls[a0 + 2 * c + 1]], pal[cls[a1 + 2 * c]], pal[cls[a1 + 2 * c + 1]]
            f4 = f / 4
            row[3 * c] = int((q0[0] + q1[0] + q2[0] + q3[0]) * f4)
            row[3 * c + 1] = int((q0[1] + q1[1] + q2[1] + q3[1]) * f4)
            row[3 * c + 2] = int((q0[2] + q1[2] + q2[2] + q3[2]) * f4)
        rows.append(row)
    water_rings = [r for g in groups['water'] for r in g]
    return png(N, N, rows), water_rings
