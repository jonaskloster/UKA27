"""Natur i omgivelsene: farger på terrenget (vann, gress, skog) og trær funnet i laserdataene.

Brukes av tools/bygg_omgivelser.py. Fargene er lyse og dempet, så byggene fortsatt er hvite og
UKA-lokalene i prosjektet skiller seg ut.
"""
import math

# --- farger -------------------------------------------------------------------------------------------

def lin(c):
    """sRGB (0–1) -> lineær, som glTF forventer for vertex-farger og materialer."""
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def hexcol(s):
    s = s.strip().lstrip('#')
    if len(s) == 3: s = ''.join(ch * 2 for ch in s)
    return tuple(int(s[i:i + 2], 16) / 255 for i in (0, 2, 4))


NAMED = {'grey': '#9a9a9a', 'gray': '#9a9a9a', 'white': '#f2f2f2', 'green': '#7fa37f', 'brown': '#8b6b52',
         'red': '#b0584a', 'beige': '#d9ccb0', 'black': '#4a4a4a', 'yellow': '#e3cf7a', 'blue': '#7f95b0'}


def osm_colour(v):
    if not v: return None
    v = v.strip().lower()
    try: return hexcol(NAMED.get(v, v))
    except ValueError: return None


def lighten(c, t):
    return tuple(x + (1 - x) * t for x in c)


# sRGB-farger for stilen (gjøres lineære der de brukes)
BASE = (0.812, 0.792, 0.753)  # samme som prosjektets terreng (#cfcac0 i exterior.ts)
GRASS = (0.76, 0.82, 0.70)
WOOD = (0.68, 0.77, 0.63)
WATER = (0.66, 0.76, 0.85)
CROWN = (0.84, 0.90, 0.80)
TRUNK = (0.86, 0.83, 0.79)
COPPER = (0.66, 0.80, 0.73)

GREEN_KEYS = {
    ('leisure', 'park'): 'grass', ('leisure', 'garden'): 'grass', ('leisure', 'pitch'): 'grass',
    ('leisure', 'golf_course'): 'grass', ('landuse', 'grass'): 'grass', ('landuse', 'meadow'): 'grass',
    ('landuse', 'cemetery'): 'grass', ('landuse', 'recreation_ground'): 'grass', ('landuse', 'village_green'): 'grass',
    ('landuse', 'allotments'): 'grass', ('landuse', 'orchard'): 'grass', ('natural', 'grassland'): 'grass',
    ('natural', 'heath'): 'grass', ('natural', 'scrub'): 'wood', ('natural', 'wood'): 'wood', ('landuse', 'forest'): 'wood',
    ('natural', 'water'): 'water', ('waterway', 'riverbank'): 'water',
}


def classify(tags):
    for (k, v), cls in GREEN_KEYS.items():
        if tags.get(k) == v: return cls
    return None

# --- polygoner ------------------------------------------------------------------------------------------

def rings_of(el):
    """Ringer (lister av (lat, lon)) for en way eller en multipolygon-relasjon (ytre og indre, ikke skilt)."""
    if el['type'] == 'way':
        g = [(p['lat'], p['lon']) for p in el.get('geometry', [])]
        return [g] if len(g) >= 4 and g[0] == g[-1] else []
    parts = [[(p['lat'], p['lon']) for p in m['geometry']] for m in el.get('members', []) if m['type'] == 'way' and m.get('geometry')]
    rings = []
    while parts:
        ring = parts.pop()
        changed = True
        while ring[0] != ring[-1] and changed:
            changed = False
            for k, p in enumerate(parts):
                if p[0] == ring[-1]: ring += p[1:]
                elif p[-1] == ring[-1]: ring += p[-2::-1]
                elif p[-1] == ring[0]: ring = p[:-1] + ring
                elif p[0] == ring[0]: ring = p[:0:-1] + ring
                else: continue
                parts.pop(k); changed = True; break
        if len(ring) >= 4 and ring[0] == ring[-1]: rings.append(ring)
    return rings


def scanfill(rings, rows, row0, drow, col0, dcol, ncols, row_of, col_of):
    """Partallsregel-fylling av ringer på et regulært rutenett. row_of/col_of: punkt -> kontinuerlig rad/kolonne.
    Gir mengden av (rad, kolonne) med sentrum inni."""
    edges = []
    for ring in rings:
        pts = [(row_of(p), col_of(p)) for p in ring]
        edges += [(pts[k], pts[k + 1]) for k in range(len(pts) - 1)]
    if not edges: return set()
    rmin = max(0, int(math.floor(min(min(a[0], b[0]) for a, b in edges))))
    rmax = min(rows - 1, int(math.ceil(max(max(a[0], b[0]) for a, b in edges))))
    out = set()
    for r in range(rmin, rmax + 1):
        xs = []
        for (r1, c1), (r2, c2) in edges:
            if (r1 <= r < r2) or (r2 <= r < r1):
                xs.append(c1 + (r - r1) * (c2 - c1) / (r2 - r1))
        xs.sort()
        for a, b in zip(xs[0::2], xs[1::2]):
            for c in range(max(0, int(math.ceil(a))), min(ncols - 1, int(math.floor(b))) + 1):
                out.add((r, c))
    return out

# --- trær ------------------------------------------------------------------------------------------------

def detect_trees(dom, dtm, mask, min_h=4.0, veg_h=2.5, radius_px=3):
    """Trekroner som lokale topper i overflatemodellen minus terrenget, utenfor bygningsmasken.
    dom/dtm: like rutenett (dict fra read_tiff). Gir [(rad, kolonne, høyde, kroneradius_m)]."""
    W, H = dom['W'], dom['H']
    nd = [d - t for d, t in zip(dom['v'], dtm['v'])]
    veg = lambda r, c: nd[r * W + c] > veg_h and (r, c) not in mask
    trees = []
    for r in range(radius_px, H - radius_px):
        for c in range(radius_px, W - radius_px):
            h = nd[r * W + c]
            if h < min_h or (r, c) in mask: continue
            best = True
            for dr in range(-radius_px, radius_px + 1):
                row = (r + dr) * W
                for dc in range(-radius_px, radius_px + 1):
                    if (dr or dc) and dr * dr + dc * dc <= radius_px * radius_px:
                        v = nd[row + c + dc]
                        if v > h or (v == h and (dr, dc) < (0, 0)): best = False; break
                if not best: break
            if not best: continue
            # kroneradius: hvor langt vegetasjonen over halve høyden når ut i fire retninger
            reach = []
            for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                k = 1
                while k < 5 and 0 <= r + dr * k < H and 0 <= c + dc * k < W and nd[(r + dr * k) * W + c + dc * k] > h * 0.5 and veg(r + dr * k, c + dc * k):
                    k += 1
                reach.append(k - 0.5)
            rad = max(1.5, min(5.0, 0.85 * sum(reach) / 4 * dom['sx']))
            if sum(veg(r + dr, c + dc) for dr in (-1, 0, 1) for dc in (-1, 0, 1)) < 4: continue  # enkeltpiksler: master, lyktestolper
            trees.append((r, c, h, rad))
    return trees


def _icosphere():
    t = (1 + math.sqrt(5)) / 2
    V = [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]
    F = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8),
         (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    unit = lambda v: tuple(c / math.sqrt(sum(d * d for d in v)) for c in v)
    S = [unit(v) for v in V]
    mid = {}
    def m(i, j):
        k = (min(i, j), max(i, j))
        if k not in mid:
            mid[k] = len(S); S.append(unit(tuple((a + b) / 2 for a, b in zip(S[i], S[j]))))
        return mid[k]
    F2 = []
    for a, b, c in F:  # samme flater og omløp som THREE.IcosahedronGeometry (normal ut), delt i fire
        ab, bc, ca = m(a, b), m(b, c), m(c, a)
        F2 += [(a, ab, ca), (ab, b, bc), (ca, bc, c), (ab, bc, ca)]
    return S, F2


def unit_crown():
    """Kule med radius 1 og glatte normaler (80 trekanter). Skaleres per tre. Gir (pos, idx, nrm, farger)."""
    S, F = _icosphere()
    return list(S), [i for f in F for i in f], list(S), [lin(CROWN)] * len(S)


def unit_trunk(k=6):
    """Sekskantet stamme med radius 1 fra y 0 til 1 (uten lokk). Gir (pos, idx, nrm, farger)."""
    pos, nrm, idx = [], [], []
    for i in range(k):
        a = 2 * math.pi * i / k
        for y in (0.0, 1.0):
            pos.append((math.cos(a), y, math.sin(a))); nrm.append((math.cos(a), 0.0, math.sin(a)))
    for i in range(k):
        j = (i + 1) % k
        b0, t0, b1, t1 = 2 * i, 2 * i + 1, 2 * j, 2 * j + 1
        idx += [b0, t1, b1, b0, t0, t1]  # vinkelen øker med klokka sett ovenfra, så omløpet snus for normal ut
    return pos, idx, nrm, [lin(TRUNK)] * len(pos)


def tree_instances(x, ground, z, h, r):
    """(krone, stamme) som (translasjon, skala). Runde kroner: høyden følger bredden, toppen i trehøyden."""
    cv = min(1.05 * r, 0.42 * h)               # kronens halve høyde
    cy = ground + h - cv                       # kronens sentrum
    tw = 0.14 + 0.03 * r                       # stammens radius
    return ((x, cy, z), (r, cv, r)), ((x, ground - 0.3, z), (tw, cy - ground + 0.3, tw))
