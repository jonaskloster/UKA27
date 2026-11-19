"""Geometri for landemerker i omgivelsene: bygg fra OSM-deler (Simple 3D Buildings) og enkle bruer.

Brukes av tools/bygg_omgivelser.py. Alle punkter er i prosjektets koordinater (x «nord», z «øst», y opp).
Polygoner behandles i planet (z, x): mot klokka der = mot klokka sett ovenfra (+y), som gir tak med
normal opp og vegger med normal ut.
"""
import math

# --- 2D-hjelpere i (z, x)-planet ------------------------------------------------------------------------

def area2(poly):
    return sum(poly[i - 1][1] * poly[i][0] - poly[i][1] * poly[i - 1][0] for i in range(len(poly)))  # (z, x)-orden


def ccw(poly):
    """Polygon som liste av (x, z), snudd slik at den går mot klokka sett ovenfra."""
    pts = [p for i, p in enumerate(poly) if i == 0 or math.dist(p, poly[i - 1]) > 1e-3]
    if len(pts) > 1 and math.dist(pts[0], pts[-1]) < 1e-3: pts.pop()
    return pts if area2(pts) > 0 else pts[::-1]


def triangulate(poly):
    """Øreklipping. poly: (x, z) mot klokka. Gir indeks-tripler mot klokka."""
    def cross(a, b, c):  # > 0 når a, b, c går mot klokka sett ovenfra
        return (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1])
    def inside(p, a, b, c):
        return cross(a, b, p) >= -1e-9 and cross(b, c, p) >= -1e-9 and cross(c, a, p) >= -1e-9
    idx = list(range(len(poly))); tris = []
    while len(idx) > 3:
        for k in range(len(idx)):
            i0, i1, i2 = idx[k - 1], idx[k], idx[(k + 1) % len(idx)]
            a, b, c = poly[i0], poly[i1], poly[i2]
            if cross(a, b, c) <= 1e-10: continue
            if any(inside(poly[j], a, b, c) for j in idx if j not in (i0, i1, i2)): continue
            tris.append((i0, i1, i2)); idx.pop(k); break
        else:
            break
    if len(idx) == 3: tris.append(tuple(idx))
    elif len(idx) > 3: tris += [(idx[0], idx[k], idx[k + 1]) for k in range(1, len(idx) - 1)]
    return tris


def clip_half(poly, d, s0, keep_below):
    """Sutherland–Hodgman: behold delen av poly der (p·d) <= s0 (eller >= s0)."""
    f = (lambda p: s0 - (p[0] * d[0] + p[1] * d[1])) if keep_below else (lambda p: (p[0] * d[0] + p[1] * d[1]) - s0)
    out = []
    for i in range(len(poly)):
        a, b = poly[i - 1], poly[i]
        fa, fb = f(a), f(b)
        if fb >= 0:
            if fa < 0:
                t = fa / (fa - fb); out.append((a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])))
            out.append(b)
        elif fa >= 0:
            t = fa / (fa - fb); out.append((a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])))
    return out


class Mesh:
    """Trekanter (a, b, c) eller (a, b, c, farge) når self.color er satt."""
    def __init__(self): self.tris = []; self.color = None
    def tri(self, a, b, c): self.tris.append((a, b, c) if self.color is None else (a, b, c, self.color))
    def quad(self, a, b, c, d): self.tri(a, b, c); self.tri(a, c, d)
    def cap(self, poly2, yfn, down=False):
        """Flate over polygonet (x, z) mot klokka, med høyde yfn(x, z). down=True: normal ned."""
        for i, j, k in triangulate(poly2):
            a, b, c = [(poly2[n][0], yfn(*poly2[n]), poly2[n][1]) for n in (i, j, k)]
            self.tri(*((a, c, b) if down else (a, b, c)))
    def walls(self, poly2, ybot, ytop):
        """Vegger rundt polygonet (mot klokka) fra ybot(x, z) til ytop(x, z), normal ut."""
        for i in range(len(poly2)):
            (x0, z0), (x1, z1) = poly2[i - 1], poly2[i]
            self.quad((x0, ybot(x0, z0), z0), (x1, ybot(x1, z1), z1), (x1, ytop(x1, z1), z1), (x0, ytop(x0, z0), z0))
    def prism(self, poly2, ybot, ytop, bottom=False):
        self.walls(poly2, ybot, ytop); self.cap(poly2, ytop)
        if bottom: self.cap(poly2, ybot, down=True)

# --- OSM-deler -> bygg -----------------------------------------------------------------------------------

CARD = {k: i * 22.5 for i, k in enumerate('N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW'.split())}


def num(v, default=None):
    if v is None: return default
    try: return float(str(v).replace(',', '.').split()[0].rstrip('m'))
    except ValueError: return default


def bearing_vec(b, north_offset):
    """Kompassretning (grader fra sann nord, med klokka) -> enhetsvektor (x, z) i prosjektet."""
    a = math.radians(b - north_offset)
    return (math.cos(a), math.sin(a))


def osm_part(mesh, poly, tags, base, north_offset, colours=None):
    """Ett bygg/én bygningsdel etter Simple 3D Buildings. poly: (x, z) i prosjektet, base: bakkens y.
    colours: (veggfarge, takfarge) eller None (ingen vertex-farger)."""
    poly = ccw(poly)
    if len(poly) < 3: return
    wall_c, roof_c = colours or (None, None)
    def walls(ring, ybot, ytop): mesh.color = wall_c; mesh.walls(ring, ybot, ytop)
    def cap(ring, yfn): mesh.color = roof_c; mesh.cap(ring, yfn)
    top = base + num(tags.get('height'), 10.0)
    mh = num(tags.get('min_height'))
    bot = base + mh if mh else base - 1.0
    shape = tags.get('roof:shape', 'flat')
    rh = num(tags.get('roof:height'))
    xs = [p[0] for p in poly]; zs = [p[1] for p in poly]
    # lengste kant gir hovedretningen
    i_long = max(range(len(poly)), key=lambda i: math.dist(poly[i - 1], poly[i]))
    ex, ez = poly[i_long][0] - poly[i_long - 1][0], poly[i_long][1] - poly[i_long - 1][1]
    L = math.hypot(ex, ez) or 1; along = (ex / L, ez / L); across = (-along[1], along[0])
    proj = lambda p, d: p[0] * d[0] + p[1] * d[1]
    width = max(proj(p, across) for p in poly) - min(proj(p, across) for p in poly)
    if rh is None:
        rh = 0.0 if shape in ('flat', 'none') else min(0.5 * width, 0.6 * (top - bot))
    rh = max(0.0, min(rh, top - bot - 0.1))
    eave = top - rh
    rd = tags.get('roof:direction')
    rdeg = CARD.get(rd.upper()) if rd and rd.upper() in CARD else num(rd)
    ybot = lambda x, z: bot
    if shape in ('flat', 'none') or rh <= 0.05:
        y = lambda x, z: top
        walls(poly, ybot, y); cap(poly, y)
    elif shape == 'skillion':
        d = bearing_vec(rdeg, north_offset) if rdeg is not None else across  # retningen taket heller ned mot
        s = [proj(p, d) for p in poly]; s0, s1 = min(s), max(s)
        y = lambda x, z: top - rh * (proj((x, z), d) - s0) / ((s1 - s0) or 1)
        walls(poly, ybot, y); cap(poly, y)
    elif shape == 'gabled':
        if rdeg is not None:
            n = bearing_vec(rdeg, north_offset)          # takfallet; mønet står vinkelrett på
        else:
            n = along if tags.get('roof:orientation') == 'across' else across
        s = [proj(p, n) for p in poly]; s0, s1 = min(s), max(s); sm = (s0 + s1) / 2; w = (s1 - s0) / 2 or 1
        y = lambda x, z: top - rh * abs(proj((x, z), n) - sm) / w
        # sett inn punkter der mønet krysser omrisset (gavlspissene)
        ring = []
        for i in range(len(poly)):
            a, b = poly[i - 1], poly[i]
            fa, fb = proj(a, n) - sm, proj(b, n) - sm
            if fa * fb < 0:
                t = fa / (fa - fb); ring.append((a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])))
            ring.append(b)
        walls(ring, ybot, y)
        for half in (clip_half(ring, n, sm, True), clip_half(ring, n, sm, False)):
            if len(half) >= 3: cap(ccw(half), y)
    else:
        # pyramidal, onion og alt annet: topp over tyngdepunktet
        cx, cz = sum(xs) / len(xs), sum(zs) / len(zs)
        walls(poly, ybot, lambda x, z: eave)
        if shape == 'onion':
            prof = [(1.0, 0.0), (1.25, 0.25), (1.1, 0.5), (0.55, 0.75), (0.15, 0.9), (0.0, 1.0)]
        elif shape in ('dome', 'round'):
            prof = [(math.cos(a), math.sin(a)) for a in [k * math.pi / 12 for k in range(7)]]
        else:
            prof = [(1.0, 0.0), (0.0, 1.0)]
        rings = [[(cx + r * (p[0] - cx), eave + h * rh, cz + r * (p[1] - cz)) for p in poly] for r, h in prof]
        mesh.color = roof_c
        for ra, rb in zip(rings, rings[1:]):
            for i in range(len(poly)):
                a0, a1, b0, b1 = ra[i - 1], ra[i], rb[i - 1], rb[i]
                if math.dist(b0, b1) < 1e-6: mesh.tri(a0, a1, b1)
                else: mesh.quad(a0, a1, b1, b0)
    mesh.color = None

# --- bruer -----------------------------------------------------------------------------------------------

def bridge(mesh, poly, height_at, deck=1.2, rail=1.1, pier_spacing=None, ground_at=None):
    """Brudekke etter omrisset (x, z). Overflaten går rett mellom bakken ved de to endene.
    height_at(x, z): bakkens y (brukes ved endene). pier_spacing: avstand mellom søyler (None = ingen)."""
    poly = ccw(poly)
    # lengdeaksen: de to punktene lengst fra hverandre
    a, b = max(((p, q) for p in poly for q in poly), key=lambda pq: math.dist(*pq))
    L = math.dist(a, b); ax = ((b[0] - a[0]) / L, (b[1] - a[1]) / L); nx = (-ax[1], ax[0])
    s = lambda p: (p[0] - a[0]) * ax[0] + (p[1] - a[1]) * ax[1]
    t = lambda p: (p[0] - a[0]) * nx[0] + (p[1] - a[1]) * nx[1]
    ts = [t(p) for p in poly]; t0, t1 = min(ts), max(ts); tm = (t0 + t1) / 2
    end = lambda sv: (a[0] + ax[0] * sv + nx[0] * tm, a[1] + ax[1] * sv + nx[1] * tm)
    ya, yb = height_at(*end(-3.0)), height_at(*end(L + 3.0))
    ytop = lambda x, z: ya + (yb - ya) * min(1, max(0, s((x, z)) / L)) + 0.05
    # hjørnene i endene (skrå ender gir spisse hjørner) senkes under bakken, så dekket ikke titter fram ved
    # siden av veien der den kommer inn på brua; veien selv bruker ytop
    top_mesh = lambda x, z: min(ytop(x, z), height_at(x, z) - 0.3) if min(s((x, z)), L - s((x, z))) < 14 else ytop(x, z)
    mesh.prism(poly, lambda x, z: ytop(x, z) - deck, top_mesh, bottom=True)
    # rekkverk langs langsidene
    for i in range(len(poly)):
        p, q = poly[i - 1], poly[i]
        seg = math.dist(p, q)
        if seg < 2 or abs(((q[0] - p[0]) * ax[0] + (q[1] - p[1]) * ax[1]) / seg) < 0.9: continue
        if seg < 0.25 * L: continue  # korte, skrå biter i endene (der veien kommer inn) får ikke rekkverk
        inn = ((q[1] - p[1]) / seg * 0.3, -(q[0] - p[0]) / seg * 0.3)  # 0,3 m inn mot dekket
        strip = ccw([p, q, (q[0] + inn[0], q[1] + inn[1]), (p[0] + inn[0], p[1] + inn[1])])
        mesh.prism(strip, ytop, lambda x, z: ytop(x, z) + rail)
    # søyler der det er god klaring under
    if pier_spacing and ground_at:
        n = max(1, round(L / pier_spacing))
        for k in range(1, n):
            sv = L * k / n
            c = end(sv)
            g = ground_at(*c)
            if ytop(*c) - deck - g < 2.5: continue
            hw = (t1 - t0) / 2 - 1.0; ht = 0.8
            corners = [(sv - ht, -hw), (sv + ht, -hw), (sv + ht, hw), (sv - ht, hw)]
            rect = ccw([(a[0] + ax[0] * u + nx[0] * (tm + v), a[1] + ax[1] * u + nx[1] * (tm + v)) for u, v in corners])
            mesh.prism(rect, lambda x, z: g - 1.0, lambda x, z: ytop(x, z) - deck)
    return poly, ytop  # omrisset og høyden på dekket (for veinettet over brua)
