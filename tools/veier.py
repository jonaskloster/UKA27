"""Gater, gang- og sykkelveier som en tynn mesh draperet over terrenget (i stedet for malt i teksturen).

Kantene blir skarpe uansett hvor nær kameraet er, og svingene glattes (Chaikin) så OSM-linjenes knekk blir
myke kurver. Kryss (punkter flere veier deler) står fast under glattingen, så veiene møtes nøyaktig, og
fylles med en rund flate. Gangveier tas bort der de ligger under en kjørebane (ellers skinner de gjennom),
og fotgjengeroverganger (footway=crossing) tegnes som hvite striper over kjørebanen.
Brukes av tools/bygg_omgivelser.py med --veinett.
"""
import math

from realisme import ROAD_W, FOOT_W, ROAD, FOOT

LIFT_ROAD = 0.20   # over terrenget (m): gatene godt over gangveiene, så de ikke flimrer på avstand
LIFT_FOOT = 0.08
LIFT_ZEBRA = 0.27  # stripene i overgangene, over gatene
ZEBRA = (0.93, 0.93, 0.91)
STEP = 2.0         # punktavstand langs veien (følger terrenget)
CAP = 12           # punkter i sirkelen som fyller ender og kryss
CELL = 12.0        # rutenett for å finne kjørebaner nær et punkt
ACROSS = 3.0       # største avstand mellom punktene på tvers av veien (følger bakken også på tvers)


def chaikin(pts, n=2):
    """Glatter en åpen polylinje (endepunktene står fast)."""
    for _ in range(n):
        if len(pts) < 3: break
        out = [pts[0]]
        for (x1, z1), (x2, z2) in zip(pts, pts[1:]):
            out.append((0.75 * x1 + 0.25 * x2, 0.75 * z1 + 0.25 * z2))
            out.append((0.25 * x1 + 0.75 * x2, 0.25 * z1 + 0.75 * z2))
        out.append(pts[-1])
        pts = [out[0]] + out[2:-2] + [out[-1]] if len(out) > 4 else out
    return pts


def resample(pts, step):
    out = [pts[0]]
    for (x1, z1), (x2, z2) in zip(pts, pts[1:]):
        L = math.hypot(x2 - x1, z2 - z1)
        if L < 1e-6: continue
        n = max(1, int(math.ceil(L / step)))
        for k in range(1, n + 1):
            t = k / n
            out.append((x1 + (x2 - x1) * t, z1 + (z2 - z1) * t))
    return out


def build(ways, ll2p, height_at, skip, deck_at=lambda x, z: None):
    """ways: OSM-veier (Overpass, med geometri). ll2p: (lat, lon) -> (x, z). height_at(x, z): terrengflaten.
    skip(x, z, tags): punkter som ikke skal ha vei. deck_at(x, z): høyden på et brudekke (None utenfor); veier
    merket bridge legges der, og utenfor et kjent dekke droppes de. Gir (pos, idx, nrm, col)."""
    pos, idx, nrm, col = [], [], [], []

    def normal_at(x, z):
        e = 1.0
        dx = (height_at(x + e, z) - height_at(x - e, z)) / (2 * e)
        dz = (height_at(x, z + e) - height_at(x, z - e)) / (2 * e)
        L = math.sqrt(dx * dx + dz * dz + 1)
        return (-dx / L, 1 / L, -dz / L)

    def vert(x, z, lift, c, y=None):
        if y is None:
            pos.append((x, height_at(x, z) + lift, z)); nrm.append(normal_at(x, z))
        else:  # fast høyde (brudekket: hele bredden i senterlinjens høyde)
            pos.append((x, y + lift, z)); nrm.append((0.0, 1.0, 0.0))
        col.append(c)
        return len(pos) - 1

    def disc(x, z, r, lift, c, y=None):
        ctr = vert(x, z, lift, c, y)
        rings = max(1, int(math.ceil(r / ACROSS)))  # flere ringer på store kryss, så flaten følger bakken
        prev = None
        for q in range(1, rings + 1):
            rr = r * q / rings
            ring = [vert(x + rr * math.cos(2 * math.pi * k / CAP), z + rr * math.sin(2 * math.pi * k / CAP), lift, c, y) for k in range(CAP)]
            for k in range(CAP):
                k1 = (k + 1) % CAP
                # mot klokka sett ovenfra (+y) med x = nord, z = øst: (senter, k+1, k)
                if prev is None: idx.extend((ctr, ring[k1], ring[k]))
                else: idx.extend((prev[k], prev[k1], ring[k1], prev[k], ring[k1], ring[k]))
            prev = ring

    def strip(pts, half, lift, c, deck, keep=None):
        """Bånd langs pts. keep(x, z): hvilke biter som tegnes (None = alle)."""
        n = len(pts)
        if n < 2: return
        nd = max(1, int(math.ceil(2 * half / ACROSS)))  # punkter på tvers: fra venstre kant (0) til høyre (nd)
        cols = []
        for k, (x, z) in enumerate(pts):
            ax, az = pts[max(0, k - 1)]; bx, bz = pts[min(n - 1, k + 1)]
            tx, tz = bx - ax, bz - az
            tl = math.hypot(tx, tz) or 1
            tx, tz = tx / tl, tz / tl
            if 0 < k < n - 1:
                px, pz = x - ax, z - az; pl = math.hypot(px, pz) or 1
                m = min(1.6, 1 / max(0.6, (px / pl) * tx + (pz / pl) * tz))
            else:
                m = 1.0
            ox, oz = -tz * half * m, tx * half * m
            y = (deck_at(x, z) if deck else None)
            if deck:  # på dekket, men aldri under bakken (dekket er senket litt ytterst ved endene)
                y = height_at(x, z) if y is None else max(y, height_at(x, z))
            cols.append([vert(x + ox * (1 - 2 * q / nd), z + oz * (1 - 2 * q / nd), lift, c, y) for q in range(nd + 1)])
        for k in range(n - 1):
            if keep and not keep((pts[k][0] + pts[k + 1][0]) / 2, (pts[k][1] + pts[k + 1][1]) / 2): continue
            for q in range(nd):
                a, b, c2, d = cols[k][q], cols[k][q + 1], cols[k + 1][q], cols[k + 1][q + 1]
                idx.extend((a, c2, b, b, c2, d))

    # ---- veiene som polylinjer, delt i kryssene ----
    key = lambda p: (round(p[0], 2), round(p[1], 2))
    items = []
    for w in ways:
        t = w.get('tags', {})
        if t.get('tunnel') or t.get('indoor') == 'yes' or t.get('area') == 'yes': continue
        hw = t.get('highway')
        half = (FOOT_W.get(hw) or ROAD_W.get(hw, 0)) / 2  # standardbredden for veitypen (så de ser fyldige ut)
        if not half: continue
        pts = [ll2p(p['lat'], p['lon']) for p in w.get('geometry', [])]
        if len(pts) < 2: continue
        deck = bool(t.get('bridge')) and t.get('bridge') != 'no'
        items.append((t, hw in FOOT_W, half, deck, pts))
    uses = {}
    for t, foot, half, deck, pts in items:
        for p in pts:
            k = key(p); uses[k] = uses.get(k, 0) + 1
    # kryss og ender: der skal ingen glatting flytte noe, og en rund flate fyller hjørnene
    junction = {}
    for t, foot, half, deck, pts in items:
        for i, p in enumerate(pts):
            k = key(p)
            if uses[k] > 1 or i in (0, len(pts) - 1):
                j = junction.setdefault(k, {'p': p, 'road': 0.0, 'foot': 0.0, 'deck': deck})
                j['foot' if foot else 'road'] = max(j['foot' if foot else 'road'], half)

    def pieces(pts):
        """Delt i kryssene, hver bit glattet for seg (endene står fast)."""
        out, cur = [], [pts[0]]
        for p in pts[1:]:
            cur.append(p)
            if key(p) in junction:
                out.append(cur); cur = [p]
        if len(cur) > 1: out.append(cur)
        return [resample(chaikin(c), STEP) for c in out]

    def runs(pts, t, deck):
        """Biter av pts der veien skal tegnes (utenfor utsnittet kuttes). Bruveier tegnes bare der de har et
        kjent dekke, men går 4 m ut over endene så dekket ikke titter fram der veien slutter skrått."""
        if deck:
            on = [deck_at(*p) is not None for p in pts]
            near = [any(on[max(0, i - 2):i + 3]) for i in range(len(pts))]
        run = []
        for i, p in enumerate(pts + [None]):
            if p is not None and not skip(p[0], p[1], t) and (not deck or near[i]):
                run.append(p); continue
            if len(run) >= 2: yield run
            run = []

    # ---- kjørebanene først, så gangveiene kan kuttes der de ligger under en kjørebane ----
    grid = {}

    def on_road(x, z, margin=0.0):
        gi, gj = int(math.floor(x / CELL)), int(math.floor(z / CELL))
        for di in (-1, 0, 1):
            for dj in (-1, 0, 1):
                for (x1, z1, x2, z2, h) in grid.get((gi + di, gj + dj), ()):
                    vx, vz = x2 - x1, z2 - z1; L2 = vx * vx + vz * vz or 1e-9
                    s = max(0.0, min(1.0, ((x - x1) * vx + (z - z1) * vz) / L2))
                    if (x - x1 - s * vx) ** 2 + (z - z1 - s * vz) ** 2 < max(0.0, h + margin) ** 2: return True
        return False

    def nearest_road(x, z):
        """(avstand til kanten, retning ut fra senterlinja) for nærmeste kjørebane innen ett rutenett."""
        best = None
        gi, gj = int(math.floor(x / CELL)), int(math.floor(z / CELL))
        for di in (-1, 0, 1):
            for dj in (-1, 0, 1):
                for (x1, z1, x2, z2, h) in grid.get((gi + di, gj + dj), ()):
                    vx, vz = x2 - x1, z2 - z1; L2 = vx * vx + vz * vz or 1e-9
                    s_ = max(0.0, min(1.0, ((x - x1) * vx + (z - z1) * vz) / L2))
                    dx, dz = x - x1 - s_ * vx, z - z1 - s_ * vz
                    d = math.hypot(dx, dz)
                    if best is None or d - h < best[0]: best = (d - h, dx / (d or 1), dz / (d or 1))
        return best

    def beside_roads(run, half):
        """Fortau som delvis ligger under en kjørebane, skyves ut så de ligger ved siden av den (inntil 3 m)."""
        out = []
        for x, z in run:
            n = nearest_road(x, z)
            need = half + 0.15
            if n and -3.0 + need < n[0] < need and n[0] > -half:  # overlapper kanten, men går ikke over veien
                push = need - n[0]
                x, z = x + n[1] * push, z + n[2] * push
            out.append((x, z))
        return out

    for t, foot, half, deck, pts in items:
        if foot: continue
        for piece in pieces(pts):
            for run in runs(piece, t, deck):
                strip(run, half, LIFT_ROAD, ROAD, deck)
                for (x1, z1), (x2, z2) in zip(run, run[1:]):
                    cell = (int(math.floor((x1 + x2) / 2 / CELL)), int(math.floor((z1 + z2) / 2 / CELL)))
                    grid.setdefault(cell, []).append((x1, z1, x2, z2, half))
    for j in junction.values():
        x, z = j['p']
        if j['road'] and not skip(x, z, {}) and (not j['deck'] or deck_at(x, z) is not None):
            disc(x, z, j['road'], LIFT_ROAD, ROAD, deck_at(x, z) if j['deck'] else None)
            # kryssflaten er også kjørebane (overgangene får striper over den, gangveiene går ikke under den)
            grid.setdefault((int(math.floor(x / CELL)), int(math.floor(z / CELL))), []).append((x, z, x, z, j['road']))

    # gangveier: ikke under kjørebanene (der ligger de bare og flimrer); overgangene blir striper
    crossings = []
    keep = lambda x, z: not on_road(x, z, 0.4)
    for t, foot, half, deck, pts in items:
        if not foot: continue
        if t.get('footway') == 'crossing': crossings.append(pts)
        for piece in pieces(pts):
            for run in runs(piece, t, deck):
                if t.get('footway') != 'crossing' and not deck: run = beside_roads(run, half)
                strip(run, half, LIFT_FOOT, FOOT, deck, keep)
    for j in junction.values():
        x, z = j['p']
        if j['foot'] and not j['road'] and not j['deck'] and not skip(x, z, {}) and keep(x, z):
            disc(x, z, j['foot'], LIFT_FOOT, FOOT)

    # fotgjengeroverganger: hvite striper (0,5 m brede, 0,5 m mellom, 3 m lange) der overgangen krysser kjørebanen
    for pts in crossings:
        for (x1, z1), (x2, z2) in zip(pts, pts[1:]):
            L = math.hypot(x2 - x1, z2 - z1)
            if L < 1: continue
            tx, tz = (x2 - x1) / L, (z2 - z1) / L
            nx, nz = -tz, tx
            s = 0.5
            while s < L - 0.25:
                cx, cz = x1 + tx * s, z1 + tz * s
                if on_road(cx, cz, -0.4) and not skip(cx, cz, {}):
                    p0, p1, p2, p3 = (vert(cx + tx * a + nx * b, cz + tz * a + nz * b, LIFT_ZEBRA, ZEBRA)
                                      for a, b in ((-0.25, -1.5), (0.25, -1.5), (0.25, 1.5), (-0.25, 1.5)))
                    # omløp mot klokka sett ovenfra (som (origo, +z, +x)), uansett retning på overgangen
                    ax_, az_ = pos[p1][0] - pos[p0][0], pos[p1][2] - pos[p0][2]
                    bx_, bz_ = pos[p2][0] - pos[p0][0], pos[p2][2] - pos[p0][2]
                    if az_ * bx_ - ax_ * bz_ > 0: idx.extend((p0, p1, p2, p0, p2, p3))
                    else: idx.extend((p0, p2, p1, p0, p3, p2))
                s += 1.0
    return pos, idx, nrm, col
