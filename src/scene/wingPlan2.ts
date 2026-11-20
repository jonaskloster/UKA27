import * as THREE from 'three';
import { glow } from './glow';
import { mergeStatic } from './merge';

/*
 * Plan 2 i fløyen (+6,6, ca. 1,1 m over Storsalens gulv): Klubben langs sørfasaden, Knaus langs
 * østfasaden og Selskapssiden i nordvest, pluss Knausgangen, Sangerhallen og bakrom.
 *
 * Ryddet etter NB plan 2 (samme grep som i Origo): alle vegger er tegnet for hånd som hele, rette vegger
 * med jevn tykkelse (de skrå veggene er én skrå vegg, ikke trappetrinn), og gulvene er rene flater per rom.
 *  - Knausgangen: inngangen til Klubben (sør) og gangen til Selskapssiden (nord) ligger på +6,6. Midt i
 *    gangen ligger et lite platå foran døra til Knaus, med en liten trapp opp i hver ende (NB plan 2:
 *    trappene langs Knaus-veggen). Fra platået går en gangbro over hallen der trappene fra Origo starter,
 *    med buede, massive rekkverk på hver side, rett bort til baksiden av Storsalens scene og en stor, svart
 *    dobbeltdør inn til sceneområdet.
 *  - Knaus: ligger på platånivå og brukes i dag som lager (pallreoler, flightcaser, scenepodier, gamle
 *    Knaus-møbler, øltønner og kasser).
 *  - Klubben: rektangulær sal med rett nordvegg (utstikkeren fra rommet på 41 m² er ikke tatt med), scenen
 *    i østenden (z ca. 30,7), bar langs nordveggen, miksebord midt i salen.
 *  - Selskapssiden: fra veggen mot rotunden (z ca. 8,4, GB plan 4) til Sangerhallen. Trappet bardisk,
 *    langbord, podium og buffet etter omrissene, to runde søyler, dansegulv og barøy i vestre del.
 * Trappene fra plan 1 bygges med Origo (origo.ts); her ligger åpningene, platået, broen og rekkverkene.
 * Koordinater: verden (x mot nord, z mot øst).
 */

/** Gulvet i fløyens plan 2 og platået foran Knaus (seks opptrinn à 13,5 cm over gangen). */
export const WING2 = { floor: 6.6, plateau: 0.81 };

/** Vestveggen i Knausgangen (mot Storsalens scene): flaten mot gangen. */
const ZW = 26.62;
/** Gangbroen: midtlinje og halv bredde ved scenen, og radien i de buede rekkverkene. */
const BRIDGE = { xc: 2.35, half: 1.2, r: 2.25 };
/** Hullkanten langs løpene (z), der rekkverket står. */
const ZH = ZW + BRIDGE.r;

/** Trappene i Knausgangen (verden): løpene langs x, åpningene i plan 2-platen over dem og hallen på plan 1. */
export const KNAUS_STAIRS = {
  z0: 26.65,
  z1: 28.7,
  north: { bottom: 4.35, top: 10.65 },
  south: { bottom: 0.35, top: -5.95 },
  /** Omsluttende rektangel per åpning (nord, sør). */
  openings: [
    [BRIDGE.xc + BRIDGE.half, ZW, 10.75, ZH],
    [-6.05, ZW, BRIDGE.xc - BRIDGE.half, ZH],
  ] as [number, number, number, number][],
  hall: [0.35, 25.95, 4.35, 28.75] as [number, number, number, number],
};

type P2 = [number, number];
const ARC_SEG = 20;

/**
 * Kanten av trappeåpningen på broens side: buen fra vestveggen og den rette kanten langs løpet,
 * forskjøvet `off` ut fra hullet (inn på gulvet). Rekkefølgen går fra vestveggen og utover.
 */
export function stairEdge(side: 'n' | 's', off = 0): P2[] {
  const r = BRIDGE.r + off;
  const pts: P2[] = [];
  if (side === 'n') {
    const cx = BRIDGE.xc + BRIDGE.half + BRIDGE.r;
    for (let i = 0; i <= ARC_SEG; i++) {
      const t = (i / ARC_SEG) * (Math.PI / 2);
      pts.push([cx - r * Math.cos(t), ZW + r * Math.sin(t)]);
    }
    pts.push([KNAUS_STAIRS.openings[0][2], ZW + r]);
  } else {
    const cx = BRIDGE.xc - BRIDGE.half - BRIDGE.r;
    for (let i = 0; i <= ARC_SEG; i++) {
      const t = (i / ARC_SEG) * (Math.PI / 2);
      pts.push([cx + r * Math.cos(t), ZW + r * Math.sin(t)]);
    }
    pts.push([KNAUS_STAIRS.openings[1][0], ZW + r]);
  }
  return pts;
}

/**
 * Omrisset av trappeåpningen, med start og slutt på linjen z = zw (vestveggen), ordnet etter stigende x.
 * Brukes som hull i platen (lukket) eller som innhakk i et omriss som går langs vestveggen.
 */
export function stairHole(side: 'n' | 's', zw: number): P2[] {
  const e = stairEdge(side);
  const pts: P2[] =
    side === 'n'
      ? [[e[0][0], zw], ...e, [e[e.length - 1][0], zw]]
      : [[e[e.length - 1][0], zw], ...[...e].reverse(), [e[0][0], zw]]; // fra ytterenden og inn mot broen
  return pts.filter((p, i) => i === 0 || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 1e-4);
}

/** Platåets ender (der de små trappene starter) og trappenes nedre ende. */
const PLAT = { n: 6.1, s: -1.75, nBottom: 7.9, sBottom: -3.55 };
/** Knaus-veggen (flaten mot gangen og mot Knaus). */
const ZK = 31.38;
const ZK1 = 31.83;
/** Døra inn til scenen (svart dobbeltdør) og døra til Knaus. */
export const SCENE_DOOR = { x0: BRIDGE.xc - 1.1, x1: BRIDGE.xc + 1.1, h: 2.3 };
const KNAUS_DOOR = { x0: 2.0, x1: 3.2, h: 2.15 };

/** Den skrå veggen mot gangen til Selskapssiden (NB plan 2 og GB plan 4): midtlinjen, x ved z. */
const xD1 = (z: number) => 12.28 + 0.113 * (z - 14.4);
/** Sangerhallens sørvegg (skrå). */
const xD2 = (z: number) => 15.8 + 0.13 * (z - 24.4);
/** Nordfasaden langs Selskapssiden og Sangerhallen (innsiden). */
const xFac = (z: number) => 19.2 + 0.125 * (z - 8.45);
/** Knaus' nordvegg (svakt skrå, følger det gamle bygget). */
const xKN = (z: number) => 11.82 + 0.095 * (z - 31.6);
/** Den lille gangen fra Selskapssiden til Knausgangen (NB plan 2): første dobbeltdør, dobbeltdøra i den skrå
 * veggen inn til Knausgangen (z fra–til) og endeveggen. */
const SG = { door1: 26.1, door2: [27.55, 29.05] as [number, number], end: 30.0 };
const ZE = 37.85; // østfasaden (innsiden)

/**
 * Den runde gangen vest for Selskapssiden (GB plan 3 og 4): et åttekantet rom rett utenfor den nordre utgangen i
 * Storsalen (29°), på salens nivå (+5,5). Dører til Storsalen (sør), Bordlageret (nordvest) og et lager (nord), trapp
 * ned mot bl.a. Rundhallen (vest, langs ytterringen) og en kort trapp opp til dobbeltdøra inn til Selskapssiden (øst),
 * som ligger 1,1 m høyere. Innsiden av veggene: x0–x1, z0–z1, avfaset ch i hjørnene.
 */
export const RUNDGANG = { x0: 10.3, x1: 13.7, z0: 3.95, z1: 7.65, ch: 0.7, floor: 5.5, top: 8.75 };
/** Gangen og trappa opp til Selskapssiden (mellom x0 og x1, fra rommet til dobbeltdøra ved z1). */
const RG_PASS = { x0: 11.88, x1: 13.3, z1: 9.75 };
/** Trapperommet ned (rektangel i platen ved salens nivå). */
export const RUNDGANG_STAIRWELL: [number, number, number, number] = [11.85, 1.45, 12.95, 3.95];

/** Åttekanten forskjøvet `d` utover (hjørnene: 0 sør, 1 sørøst, 2 øst, … 7 sørvest). */
function rgOct(d: number): P2[] {
  const { x0, x1, z0, z1, ch } = RUNDGANG;
  const c = ch + d * (2 - Math.SQRT2);
  const [a0, a1, b0, b1] = [x0 - d, x1 + d, z0 - d, z1 + d];
  return [
    [a0, b0 + c],
    [a0, b1 - c],
    [a0 + c, b1],
    [a1 - c, b1],
    [a1, b1 - c],
    [a1, b0 + c],
    [a1 - c, b0],
    [a0 + c, b0],
  ];
}

/**
 * Hullet i fløyens plate (+6,6) over den runde gangen og trappa opp: åttekanten og gangen, minus salens sirkel
 * (radius r om (cx, cz)), som har et eget hull i platen.
 */
export function rundgangSlabHole(cx: number, cz: number, r: number): P2[] {
  const o = rgOct(0.22);
  const ne = o[4];
  // gangen stikker ut fra østsiden (mellom hjørne 2 og 3) og slutter mot nordøst-fasetten
  const tNE = (RG_PASS.x1 + 0.22 - o[3][0]) / (ne[0] - o[3][0]);
  const poly: P2[] = [
    o[0],
    o[1],
    o[2],
    [RG_PASS.x0 - 0.2, o[2][1]],
    [RG_PASS.x0 - 0.2, RG_PASS.z1 + 0.1],
    [RG_PASS.x1 + 0.22, RG_PASS.z1 + 0.1],
    [RG_PASS.x1 + 0.22, o[3][1] + (ne[1] - o[3][1]) * tNE],
    o[4],
    o[5],
    o[6],
    o[7],
  ];
  // tett langs kantene, og bort med alt innenfor sirkelen (én sammenhengende bit)
  const dense: P2[] = [];
  for (let i = 0; i < poly.length; i++) {
    const [ax, az] = poly[i];
    const [bx, bz] = poly[(i + 1) % poly.length];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.05));
    for (let k = 0; k < n; k++) dense.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
  }
  const R = r + 0.03;
  const out = (p: P2) => Math.hypot(p[0] - cx, p[1] - cz) > R;
  const start = dense.findIndex(out);
  const ring = [...dense.slice(start), ...dense.slice(0, start)];
  const res: P2[] = [];
  let exitA: number | null = null;
  const ang = (p: P2) => Math.atan2(p[1] - cz, p[0] - cx);
  for (const p of ring) {
    if (out(p)) {
      if (exitA !== null) {
        let a1 = ang(p);
        while (a1 - exitA > Math.PI) a1 -= 2 * Math.PI;
        while (a1 - exitA < -Math.PI) a1 += 2 * Math.PI;
        const n = Math.max(2, Math.ceil(Math.abs(a1 - exitA) / 0.02));
        for (let k = 0; k <= n; k++) {
          const a = exitA + ((a1 - exitA) * k) / n;
          res.push([cx + R * Math.cos(a), cz + R * Math.sin(a)]);
        }
        exitA = null;
      }
      res.push(p);
    } else if (exitA === null) exitA = ang(res[res.length - 1] ?? p);
  }
  return res;
}

function rng(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

type Region = 'klubben' | 'knaus' | 'selskapssiden' | 'knausgangen' | 'bakrom2';
/** En åpning i en vegg: fra s0 til s1 langs veggen, fra yb til yt. */
type Op = { s0: number; s1: number; yb: number; yt: number; door?: 'closed' | 'open' | 'none'; leaf?: THREE.Material };

export function buildWingPlan2(floor: number, ceiling: number): THREE.Group {
  const G = new THREE.Group();
  G.name = 'floyen-plan2';
  const F = floor;
  const L1 = F + WING2.plateau;
  const y0 = F + 0.02;
  const groups = {} as Record<Region, THREE.Group>;
  for (const r of ['klubben', 'knaus', 'selskapssiden', 'knausgangen', 'bakrom2'] as Region[]) {
    const g = new THREE.Group();
    g.name = r;
    groups[r] = g;
    G.add(g);
  }

  // ---------- materialer ----------
  const std = (color: string, roughness = 0.6, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const M = {
    floor: {
      klubben: std('#3b302b', 0.5),
      knaus: std('#80827d', 0.8), // malt betong i lageret
      selskapssiden: std('#8e8b86', 0.55), // slipt betong
      knausgangen: std('#b9a68f', 0.55),
      bakrom2: std('#b9a68f', 0.6),
    } as Record<Region, THREE.Material>,
    back: std('#c9c4bb', 0.8),
    wall: std('#e7e2d9', 0.9),
    skirting: std('#5b4a3e', 0.6),
    parapet: std('#3e584b', 0.8), // samme grønne som vangene i Origo
    handrail: std('#4a2a1d', 0.4),
    nosing: std('#9b9c98', 0.35, 0.7),
    frame: std('#2a2724', 0.5, 0.2),
    doorWood: std('#6b4a33', 0.55),
    doorBlack: std('#121214', 0.45, 0.25),
    steel: std('#a7aaad', 0.3, 0.8),
    dark: std('#1d1c1f', 0.6),
    wood: std('#8a6440', 0.55),
    darkWood: std('#4a2f22', 0.5),
    top: std('#1f1c1a', 0.3, 0.25),
    seat: std('#7d2a28', 0.8),
    black: std('#262528', 0.6, 0.2),
    column: std('#efe8dc', 0.7),
    shelf: glow(new THREE.MeshStandardMaterial({ color: '#3a2a1f', emissive: '#ffb066' }), 0.7, 0.9),
    exit: glow(new THREE.MeshStandardMaterial({ color: '#0d3b1e', emissive: '#22c55e' }), 1.2, 1.4),
    lamp: glow(new THREE.MeshStandardMaterial({ color: '#fff6e6', emissive: '#ffe9c4' }), 0.6, 2.0),
    tube: glow(new THREE.MeshStandardMaterial({ color: '#f4f8ff', emissive: '#eef4ff' }), 0.9, 2.2),
    // Selskapssiden (bildet): mørkeblå vegger, betonggulv, lys tredisk med hvit, opplyst front, benker med skinnputer
    navy: std('#27313f', 0.85),
    acoustic: std('#1f2a3a', 0.95),
    lightWood: std('#cfa871', 0.6),
    cognac: std('#a35a2a', 0.55),
    barFront: std('#eceae4', 0.8),
    barTop: std('#dccaa3', 0.45),
    steelTop: std('#b9bdc0', 0.3, 0.8),
    stoolSeat: std('#7a7d81', 0.45, 0.5),
    screen: std('#0b0c0f', 0.25, 0.3),
    led: glow(new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fff4e2' }), 1.2, 2.2),
    bulb: glow(new THREE.MeshStandardMaterial({ color: '#fff3dc', emissive: '#ffd79a' }), 1.6, 3.0),
    flagA: new THREE.MeshStandardMaterial({ color: '#d8c3a0', roughness: 0.9, side: THREE.DoubleSide }),
    flagB: new THREE.MeshStandardMaterial({ color: '#f1ece2', roughness: 0.9, side: THREE.DoubleSide }),
    rgFloor: std('#a39f97', 0.5),
    // lageret
    upright: std('#2b4c8c', 0.5, 0.3),
    beam: std('#e0661c', 0.5, 0.2),
    pallet: std('#b08a5a', 0.85),
    cardboard: std('#b98d5c', 0.9),
    cardboard2: std('#a17448', 0.9),
    wrap: std('#d9dee2', 0.35),
    case: std('#1b1b1d', 0.55, 0.1),
    caseEdge: std('#9fa3a7', 0.35, 0.8),
    crateRed: std('#b3262b', 0.6),
    crateGreen: std('#2f6b3a', 0.6),
    keg: std('#c3c7cb', 0.25, 0.9),
    deck: std('#151517', 0.7),
    oldSeat: std('#2f5847', 0.8), // de grønne stolene fra baren i Knaus
    sofa: std('#2f3238', 0.75),
    tape: std('#e8c21c', 0.6),
    red: std('#c4282d', 0.45, 0.2),
    yellow: std('#e3b414', 0.5, 0.2),
  };

  // ---------- hjelpere ----------
  const add = (g: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, shadow = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = shadow;
    m.receiveShadow = true;
    g.add(m);
    return m;
  };
  const box = (g: THREE.Object3D, mat: THREE.Material, x0: number, ya: number, z0: number, x1: number, yb: number, z1: number, shadow = true) =>
    add(g, new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(yb - ya), Math.abs(z1 - z0)), mat, (x0 + x1) / 2, (ya + yb) / 2, (z0 + z1) / 2, shadow);
  const cyl = (g: THREE.Object3D, mat: THREE.Material, x: number, ya: number, z: number, r: number, h: number, seg = 20) =>
    add(g, new THREE.CylinderGeometry(r, r, h, seg), mat, x, ya + h / 2, z);
  /** Prisme fra et omriss i (x, z), fra ya til yb. Hull som egne omriss. */
  const prism = (pts: P2[], ya: number, yb: number, holes: P2[][] = []) => {
    const s = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
    for (const h of holes) s.holes.push(new THREE.Path(h.map(([x, z]) => new THREE.Vector2(x, -z))));
    const geo = new THREE.ExtrudeGeometry(s, { depth: yb - ya, bevelEnabled: false, curveSegments: 1 });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, ya, 0);
    return geo;
  };
  const slab = (g: THREE.Object3D, mat: THREE.Material, pts: P2[], ya: number, yb: number, holes: P2[][] = [], shadow = false) => add(g, prism(pts, ya, yb, holes), mat, 0, 0, 0, shadow);
  /** Bånd langs en polylinje: mellom kanten `a` og kanten `b` (samme antall punkter). */
  const band = (g: THREE.Object3D, mat: THREE.Material, a: P2[], b: P2[], ya: number, yb: number) => add(g, prism([...a, ...[...b].reverse()], ya, yb), mat);
  /** Vegg i (x, y)-planet fra et omriss, fra z0 til z1. */
  const wallXY = (g: THREE.Object3D, mat: THREE.Material, pts: P2[], z0: number, z1: number) => {
    const geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), { depth: z1 - z0, bevelEnabled: false });
    geo.translate(0, 0, z0);
    return add(g, geo, mat);
  };

  /**
   * Rett vegg fra a til b (midtlinjen), tykkelse t, fra gulvet (y0) til taket, med åpninger. Lukkede dører får
   * dørblad midt i veggen og karm på begge sider.
   */
  const wall = (g: THREE.Object3D, a: P2, b: P2, t: number, ops: Op[] = [], opts: { yb?: number; yt?: number; mat?: THREE.Material; skirting?: boolean } = {}) => {
    const yb = opts.yb ?? y0;
    const yt = opts.yt ?? ceiling;
    const mat = opts.mat ?? M.wall;
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    const ux = dx / len;
    const uz = dz / len;
    const rot = -Math.atan2(dz, dx);
    const piece = (s0: number, s1: number, ya: number, yb2: number, m: THREE.Material, th: number) => {
      if (s1 - s0 < 0.005 || yb2 - ya < 0.005) return;
      const s = (s0 + s1) / 2;
      const mesh = add(g, new THREE.BoxGeometry(s1 - s0, yb2 - ya, th), m, a[0] + ux * s, (ya + yb2) / 2, a[1] + uz * s);
      mesh.rotation.y = rot;
    };
    const sorted = [...ops].sort((p, q) => p.s0 - q.s0);
    let s = 0;
    for (const o of sorted) {
      piece(s, o.s0, yb, yt, mat, t);
      piece(o.s0, o.s1, yb, o.yb, mat, t); // under døra (platånivå)
      piece(o.s0, o.s1, o.yt, yt, mat, t); // over døra
      if (o.door !== 'none') {
        // karm på begge sider og dørblad i midten av veggen
        const fw = 0.08;
        piece(o.s0 - fw, o.s0, o.yb, o.yt + fw, M.frame, t + 0.04);
        piece(o.s1, o.s1 + fw, o.yb, o.yt + fw, M.frame, t + 0.04);
        piece(o.s0 - fw, o.s1 + fw, o.yt, o.yt + fw, M.frame, t + 0.04);
        if (o.door !== 'open') {
          const leaf = o.leaf ?? M.doorWood;
          const w = o.s1 - o.s0;
          if (w > 1.3) {
            piece(o.s0 + 0.01, o.s0 + w / 2 - 0.006, o.yb + 0.01, o.yt - 0.01, leaf, 0.06);
            piece(o.s0 + w / 2 + 0.006, o.s1 - 0.01, o.yb + 0.01, o.yt - 0.01, leaf, 0.06);
          } else piece(o.s0 + 0.01, o.s1 - 0.01, o.yb + 0.01, o.yt - 0.01, leaf, 0.06);
        }
      }
      s = o.s1;
    }
    piece(s, len, yb, yt, mat, t);
    // fotlist på begge sider (ikke i døråpningene)
    if (opts.skirting !== false) {
      let s2 = 0;
      for (const o of [...sorted, { s0: len, s1: len, yb, yt }]) {
        for (const sgn of [-1, 1]) {
          const off = sgn * (t / 2 + 0.008);
          const ss = (s2 + o.s0) / 2;
          if (o.s0 - s2 < 0.05) continue;
          const mesh = add(g, new THREE.BoxGeometry(o.s0 - s2, 0.09, 0.016), M.skirting, a[0] + ux * ss - uz * off, Math.max(yb, y0) + 0.045, a[1] + uz * ss + ux * off, false);
          mesh.rotation.y = rot;
        }
        s2 = o.s1;
      }
    }
  };
  /** Lengden langs veggen fra a til punktet (x, z) (projisert). */
  const along = (a: P2, b: P2, x: number, z: number) => {
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    return ((x - a[0]) * dx + (z - a[1]) * dz) / len;
  };
  const doorOp = (a: P2, b: P2, p0: P2, p1: P2, yb: number, h: number, extra: Partial<Op> = {}): Op => {
    const s0 = along(a, b, p0[0], p0[1]);
    const s1 = along(a, b, p1[0], p1[1]);
    return { s0: Math.min(s0, s1), s1: Math.max(s0, s1), yb, yt: yb + h, ...extra };
  };

  // ---------- gulv ----------
  const KG = groups.knausgangen;
  {
    // Knausgangen på +6,6 med innhakk for trappeåpningene, fra Klubben til den skrå veggen i nord
    const outline: P2[] = [
      [-9.3, ZK],
      [-9.3, ZW],
      ...stairHole('s', ZW),
      ...stairHole('n', ZW),
      [xD1(ZW), ZW],
      [xD1(ZK), ZK],
    ];
    slab(KG, M.floor.knausgangen, outline, F - 0.05, F + 0.01);
  }
  // platået og broen (massivt, på platen), og Knaus på samme nivå
  {
    const eN = stairEdge('n');
    const eS = stairEdge('s');
    const nArc = eN.slice(0, ARC_SEG + 1);
    const sArc = eS.slice(0, ARC_SEG + 1);
    const plat: P2[] = [...nArc, [PLAT.n, ZH], [PLAT.n, ZK], [PLAT.s, ZK], [PLAT.s, ZH], ...[...sArc].reverse()];
    slab(KG, M.floor.knausgangen, plat, F, L1);
    // mørk kantlist langs platåkanten ved trappene
    for (const x of [PLAT.n, PLAT.s]) box(KG, M.nosing, x - 0.03, L1 - 0.01, ZH + 0.18, x + 0.03, L1 + 0.006, ZK, false);
  }
  const knausPoly: P2[] = [
    [-6.75, ZK1 - 0.2],
    [xKN(ZK1 - 0.2), ZK1 - 0.2],
    [xKN(ZE), ZE],
    [-6.75, ZE],
  ];
  slab(groups.knaus, M.floor.knaus, knausPoly, F, L1);
  slab(groups.klubben, M.floor.klubben, [
    [-17.45, 14.3],
    [-9.3, 14.3],
    [-9.3, 32.35],
    [-12.0, 32.35],
    [-12.0, ZE],
    [-17.45, ZE],
  ], F - 0.05, F + 0.01);
  slab(groups.selskapssiden, M.floor.selskapssiden, [
    [xD1(RG_PASS.z1 + 0.1), RG_PASS.z1 + 0.1],
    [xD1(23.9), 23.9],
    [xFac(23.9), 23.9],
    [xFac(8.45), 8.45],
    [RG_PASS.x1 + 0.2, 8.45],
    [RG_PASS.x1 + 0.2, RG_PASS.z1 + 0.1],
  ], F - 0.05, F + 0.01);
  // den lille gangen fra Selskapssiden mellom den skrå veggen og Sangerhallen: tregulv fram til den første
  // dobbeltdøra, så samme gulv som Knausgangen fram til dobbeltdøra inn dit
  slab(groups.selskapssiden, M.floor.selskapssiden, [
    [xD1(23.9), 23.9],
    [xD2(23.9), 23.9],
    [xD2(SG.door1), SG.door1],
    [xD1(SG.door1), SG.door1],
  ], F - 0.05, F + 0.01);
  slab(groups.selskapssiden, M.floor.knausgangen, [
    [xD1(SG.door1), SG.door1],
    [xD2(SG.door1), SG.door1],
    [xD2(SG.end), SG.end],
    [xD1(SG.end), SG.end],
  ], F - 0.05, F + 0.01);
  // bakrom: Sangerhallen, rommene langs gangen, de nye gjennomgangene, Klubbens interntrapp og rommene ved scenen
  {
    const B = groups.bakrom2;
    const backs: P2[][] = [
      [
        [xD2(23.9), 23.9],
        [xFac(23.9), 23.9],
        [xFac(ZE), ZE],
        [xD2(ZE), ZE],
      ],
      [
        [xD1(SG.end), SG.end],
        [xD2(SG.end), SG.end],
        [xD2(ZE), ZE],
        [xD1(ZE), ZE],
      ],
      [
        [xKN(ZK1 - 0.2), ZK1 - 0.2],
        [xD1(ZK1 - 0.2), ZK1 - 0.2],
        [xD1(ZE), ZE],
        [xKN(ZE), ZE],
      ],
      [
        [-9.3, ZK1 - 0.2],
        [-6.75, ZK1 - 0.2],
        [-6.75, ZE],
        [-9.3, ZE],
      ],
      [
        [-12.0, 32.35],
        [-9.3, 32.35],
        [-9.3, ZE],
        [-12.0, ZE],
      ],
      [
        [-9.3, 14.3],
        [-4.06, 14.3],
        [-4.06, 20.25],
        [-1.41, 20.25],
        [-1.41, 26.36],
        [-9.3, 26.36],
      ],
      [
        [8.74, 14.3],
        [xD1(14.3), 14.3],
        [xD1(26.36), 26.36],
        [8.74, 26.36],
      ],
    ];
    for (const p of backs) slab(B, M.back, p, F - 0.05, F + 0.01);
  }

  // ---------- vegger ----------
  {
    // vestveggen i Knausgangen (mot Storsalens scene), helt bort til den skrå veggen i nord: den svarte
    // dobbeltdøra inn til scenen ved broen
    const a: P2 = [-9.3, ZW - 0.13];
    const b: P2 = [xD1(ZW - 0.13), ZW - 0.13];
    wall(KG, a, b, 0.26, [doorOp(a, b, [SCENE_DOOR.x0, 0], [SCENE_DOOR.x1, 0], L1, SCENE_DOOR.h, { leaf: M.doorBlack })], { yb: F - 0.15 }); // ned til trapperommet under (Origo)
    // trykkstenger på den svarte døra
    for (const [xa, xb] of [
      [SCENE_DOOR.x0 + 0.12, BRIDGE.xc - 0.1],
      [BRIDGE.xc + 0.1, SCENE_DOOR.x1 - 0.12],
    ])
      box(KG, M.steel, xa, L1 + 1.0, ZW - 0.09, xb, L1 + 1.05, ZW - 0.04);
    // skilt over døra
    {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 48;
      const g2 = c.getContext('2d')!;
      g2.fillStyle = '#121214';
      g2.fillRect(0, 0, 256, 48);
      g2.fillStyle = '#f2efe8';
      g2.font = '700 28px "Futura", "Avenir Next Condensed", "Arial Narrow", sans-serif';
      g2.textAlign = 'center';
      g2.textBaseline = 'middle';
      g2.fillText('SCENE', 128, 25);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const p = add(KG, new THREE.PlaneGeometry(0.8, 0.15), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }), BRIDGE.xc, L1 + SCENE_DOOR.h + 0.2, ZW + 0.005, false);
      p.rotation.y = 0;
    }
  }
  {
    // Knaus-veggen: døra til Knaus på platået
    const a: P2 = [-9.3, (ZK + ZK1) / 2];
    const b: P2 = [xD1((ZK + ZK1) / 2), (ZK + ZK1) / 2];
    wall(groups.knaus, a, b, ZK1 - ZK, [doorOp(a, b, [KNAUS_DOOR.x0, 0], [KNAUS_DOOR.x1, 0], L1, KNAUS_DOOR.h, { door: 'open' })]);
  }
  // Knaus: nordveggen (svakt skrå) og sørveggen mot den nye gjennomgangen
  wall(groups.knaus, [xKN(ZK1) + 0.2, ZK1], [xKN(ZE) + 0.2, ZE], 0.4, [], { yb: y0 });
  wall(groups.knaus, [-6.75, ZK1], [-6.75, ZE], 0.2);
  // Klubbens nordvegg (rett, uten utstikkeren mot rommet på 41 m²), med dobbeltdøra fra Knausgangen
  {
    const a: P2 = [-9.52, 14.3];
    const b: P2 = [-9.52, ZE];
    wall(groups.klubben, a, b, 0.45, [doorOp(a, b, [0, 28.95], [0, 30.55], y0, 2.3, { door: 'open' })]);
    // interntrappa i nordøsthjørnet
    wall(groups.klubben, [-12.0, 32.2], [-12.0, ZE], 0.3);
    const c: P2 = [-12.15, 32.35];
    const d: P2 = [-9.75, 32.35];
    wall(groups.klubben, c, d, 0.4);
  }
  // rommene ved scenen (mot sør): rommet bak Klubben og rommet på 41 m²
  wall(groups.bakrom2, [-9.3, 20.45], [-4.06, 20.45], 0.4);
  wall(groups.bakrom2, [-8.1, 14.5], [-8.1, 20.25], 0.15);
  // rommene nord for scenen hører til scenerommet: avgrenset mot vest (mot salen)
  wall(groups.bakrom2, [8.74, 14.3], [xD1(14.3), 14.3], 0.25);
  // den skrå veggen langs Knausgangen og gangen til Selskapssiden: hele veien fra rotunden til østfasaden,
  // med dobbeltdøra fra den lille gangen inn til Knausgangen
  {
    const a: P2 = [xD1(8.4), 8.4];
    const b: P2 = [xD1(ZE), ZE];
    wall(groups.selskapssiden, a, b, 0.25, [doorOp(a, b, [xD1(SG.door2[0]), SG.door2[0]], [xD1(SG.door2[1]), SG.door2[1]], y0, 2.3)]);
  }
  // Sangerhallen (ikke innredet): vestveggen mot Selskapssiden og den skrå sørveggen langs den lille gangen
  wall(groups.selskapssiden, [xD2(23.85), 23.85], [xFac(23.85) + 0.2, 23.85], 0.2);
  wall(groups.selskapssiden, [xD2(23.85), 23.85], [xD2(ZE), ZE], 0.3);
  // den lille gangen: dobbeltdøra der tregulvet slutter, og endeveggen mot bakrommene
  {
    const a: P2 = [xD1(SG.door1) + 0.12, SG.door1];
    const b: P2 = [xD2(SG.door1) - 0.15, SG.door1];
    const w = Math.hypot(b[0] - a[0], b[1] - a[1]);
    wall(groups.selskapssiden, a, b, 0.15, [{ s0: w / 2 - 0.8, s1: w / 2 + 0.8, yb: y0, yt: y0 + 2.3 }]);
    wall(groups.selskapssiden, [xD1(SG.end) + 0.12, SG.end], [xD2(SG.end) - 0.15, SG.end], 0.2);
  }
  wall(groups.bakrom2, [xD1(32.8) + 0.12, 32.8], [xD2(32.8) - 0.15, 32.8], 0.15);
  // Selskapssidens vestvegg (GB plan 4), fra gangen til den runde gangen og ut til fasaden
  wall(groups.selskapssiden, [RG_PASS.x1 + 0.1, 8.35], [xFac(8.35) + 0.15, 8.35], 0.2);

  // ---------- Knausgangen: trapper, rekkverk, dører og lys ----------
  {
    const rise = WING2.plateau / 6;
    // de små trappene opp på platået (fem trinn, seks opptrinn), langs Knaus-veggen
    for (const [top, bottom] of [
      [PLAT.n, PLAT.nBottom],
      [PLAT.s, PLAT.sBottom],
    ]) {
      const dir = Math.sign(bottom - top);
      const tread = Math.abs(bottom - top) / 5;
      for (let k = 0; k < 5; k++) {
        const xa = bottom - dir * k * tread;
        const xb = xa - dir * tread;
        const y = F + (k + 1) * rise;
        box(KG, M.floor.knausgangen, Math.min(xa, xb), F, ZH + 0.18, Math.max(xa, xb), y, ZK);
        box(KG, M.nosing, xa - dir * 0.05, y - 0.006, ZH + 0.2, xa, y + 0.004, ZK - 0.02, false);
      }
      // håndlist på Knaus-veggen langs trappa
      const hy = 0.9;
      const len = Math.hypot(bottom - top, WING2.plateau);
      const m = add(KG, new THREE.BoxGeometry(len, 0.05, 0.05), M.handrail, (top + bottom) / 2, F + WING2.plateau / 2 + hy, ZK - 0.07);
      m.rotation.z = Math.atan2(WING2.plateau, top - bottom);
    }
    // massive, buede rekkverk langs broen og platået, og videre langs løpet (trapper seg ned med de små trappene)
    const T = 0.18;
    const hr = 1.0; // høyde over gulvet
    for (const side of ['n', 's'] as const) {
      const inner = stairEdge(side, -0.012); // litt ut over hullkanten, så flatene ikke flimrer mot gulvkanten
      const outer = stairEdge(side, T);
      const xEnd = side === 'n' ? PLAT.n : PLAT.s;
      const xBot = side === 'n' ? PLAT.nBottom : PLAT.sBottom;
      // buen og den rette biten på platået: konstant høyde
      const cut = (pts: P2[], z: number): P2[] => [...pts.slice(0, ARC_SEG + 1), [xEnd, z]];
      band(KG, M.parapet, cut(inner, ZH - 0.012), cut(outer, ZH + T), F - 0.3, L1 + hr);
      band(KG, M.handrail, cut(stairEdge(side, -0.03), ZH - 0.03), cut(stairEdge(side, T + 0.03), ZH + T + 0.03), L1 + hr, L1 + hr + 0.05);
      // resten langs løpet: ned over den lille trappa og flatt til toppen av løpet
      const xTop = inner[inner.length - 1][0];
      const pts: P2[] = [
        [xEnd, F - 0.3],
        [xTop, F - 0.3],
        [xTop, F + hr],
        [xBot, F + hr],
        [xEnd, L1 + hr],
      ];
      wallXY(KG, M.parapet, pts, ZH - 0.012, ZH + T);
      const slopeLen = Math.hypot(xBot - xEnd, WING2.plateau);
      const sl = add(KG, new THREE.BoxGeometry(slopeLen, 0.05, T + 0.06), M.handrail, (xEnd + xBot) / 2, F + hr + WING2.plateau / 2 + 0.025, ZH + T / 2);
      sl.rotation.z = Math.atan2(WING2.plateau, xEnd - xBot);
      box(KG, M.handrail, Math.min(xBot, xTop), F + hr, ZH - 0.03, Math.max(xBot, xTop), F + hr + 0.05, ZH + T + 0.03);
      // endestolpe ved toppen av løpet
      box(KG, M.handrail, xTop - 0.06, F, ZH - 0.03, xTop + 0.06, F + hr + 0.1, ZH + T + 0.03);
    }
    // døra til Knaus: slått opp mot gangen (hengslet i nordre karm)
    box(KG, M.doorWood, KNAUS_DOOR.x1 - 0.03, L1 + 0.01, ZK - 1.15, KNAUS_DOOR.x1 + 0.02, L1 + KNAUS_DOOR.h - 0.01, ZK - 0.02);
    box(KG, M.steel, KNAUS_DOOR.x1 - 0.08, L1 + 1.0, ZK - 1.0, KNAUS_DOOR.x1 - 0.03, L1 + 1.03, ZK - 0.85);
    // dobbeltdøra til Klubben: begge bladene slått opp mot Knausgangen
    for (const [z, sgn] of [
      [28.95, 1],
      [30.55, -1],
    ]) {
      box(KG, M.doorWood, -9.3 + 0.02, y0 + 0.01, z + (sgn > 0 ? 0.02 : -0.06), -9.3 + 0.8, y0 + 2.28, z + (sgn > 0 ? 0.06 : -0.02));
    }
    // skilt over dørene
    const sign = (text: string, x: number, y: number, z: number, ry: number, w = 0.9) => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 56;
      const g2 = c.getContext('2d')!;
      g2.fillStyle = '#2b3a33';
      g2.fillRect(0, 0, 256, 56);
      g2.fillStyle = '#f2efe8';
      g2.font = '700 30px "Futura", "Avenir Next Condensed", "Arial Narrow", sans-serif';
      g2.textAlign = 'center';
      g2.textBaseline = 'middle';
      g2.fillText(text, 128, 29);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const p = add(KG, new THREE.PlaneGeometry(w, (w * 56) / 256), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }), x, y, z, false);
      p.rotation.y = ry;
    };
    sign('KNAUS', (KNAUS_DOOR.x0 + KNAUS_DOOR.x1) / 2, L1 + KNAUS_DOOR.h + 0.22, ZK - 0.005, Math.PI, 0.7);
    sign('KLUBBEN', -9.3 + 0.005, y0 + 2.75, 29.75, Math.PI / 2, 1.0);
    // downlights i taket langs gangen
    for (let x = -8.2; x <= 11.5; x += 2.6) {
      const z = x > PLAT.s - 0.5 && x < PLAT.n + 0.5 ? 30.2 : 30.0;
      add(KG, new THREE.CylinderGeometry(0.14, 0.14, 0.04, 16), M.lamp, x, ceiling - 0.02, z, false);
    }
    for (const x of [BRIDGE.xc - 0.9, BRIDGE.xc + 0.9]) add(KG, new THREE.CylinderGeometry(0.14, 0.14, 0.04, 16), M.lamp, x, ceiling - 0.02, 27.4, false);
  }

  // ---------- Klubben ----------
  {
    const K = groups.klubben;
    // scenen i østenden (scenekanten på tegningen), bakteppe, høyttalere og lysrigg
    box(K, M.dark, -17.3, y0, 30.8, -12.75, y0 + 0.6, 37.45);
    box(K, M.dark, -17.3, y0 + 0.6, 37.35, -12.75, y0 + 4.4, 37.48);
    for (const x of [-16.75, -13.3]) box(K, M.dark, x - 0.3, y0 + 0.6, 31.0, x + 0.3, y0 + 1.9, 31.6);
    box(K, M.dark, -17.2, y0 + 4.35, 31.05, -12.85, y0 + 4.55, 31.35);
    for (let x = -16.6; x <= -13.4; x += 1.05) cyl(K, M.lamp, x, y0 + 4.0, 31.2, 0.11, 0.3, 12);
    // bar langs nordveggen med lyshyller bak
    box(K, M.darkWood, -10.65, y0, 16.0, -9.98, y0 + 1.04, 22.6);
    box(K, M.top, -10.68, y0 + 1.04, 15.97, -9.95, y0 + 1.08, 22.63);
    box(K, M.shelf, -9.75, y0 + 1.48, 16.2, -9.69, y0 + 1.52, 22.4, false);
    box(K, M.shelf, -9.75, y0 + 1.93, 16.2, -9.69, y0 + 1.97, 22.4, false);
    // miksebord midt i salen, ståbord langs sørfasaden
    box(K, M.dark, -13.6, y0, 25.2, -12.6, y0 + 1.0, 26.5);
    for (const z of [16.5, 19.5, 22.5, 25.5, 28.5]) {
      cyl(K, M.wood, -16.7, y0 + 1.06, z, 0.35, 0.04, 28);
      cyl(K, M.black, -16.7, y0, z, 0.04, 1.06, 8);
    }
    for (let z = 15.5; z < 30; z += 3.5) cyl(K, M.lamp, -13.4, ceiling - 0.06, z, 0.16, 0.04, 16);
  }

  // ---------- Selskapssiden (etter bildet mot Storsalen og GB plan 4) ----------
  {
    const S = groups.selskapssiden;
    const r = rng(77);
    /** Boks i en skrå ramme: lokal x på tvers (mot nord), lokal z langs veggen; origo (ox, oz), stigning k (x per z). */
    const frame = (ox: number, oz: number, k: number) => {
      const g = new THREE.Group();
      g.position.set(ox, 0, oz);
      g.rotation.y = Math.atan(k);
      S.add(g);
      return {
        g,
        len: (z: number) => (z - oz) * Math.hypot(1, k),
        box: (mat: THREE.Material, x0: number, ya: number, z0: number, x1: number, yb: number, z1: number, shadow = true) => box(g, mat, x0, ya, z0, x1, yb, z1, shadow),
      };
    };
    const blackTable = (g: THREE.Object3D, x: number, z: number, sz = 0.5, h = 0.44) => {
      box(g, M.black, x - sz / 2, y0 + h - 0.03, z - sz / 2, x + sz / 2, y0 + h, z + sz / 2);
      for (const [dx, dz] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ])
        box(g, M.black, x + (dx * sz) / 2 - dx * 0.012 - 0.01, y0, z + (dz * sz) / 2 - dz * 0.012 - 0.01, x + (dx * sz) / 2 - dx * 0.012 + 0.01, y0 + h - 0.03, z + (dz * sz) / 2 - dz * 0.012 + 0.01, false);
      box(g, M.black, x - sz / 2 + 0.02, y0 + 0.08, z - sz / 2 + 0.02, x + sz / 2 - 0.02, y0 + 0.095, z + sz / 2 - 0.02, false);
    };
    /** Innebygd benk: lys treramme, skinnpute og ryggpute mot veggen (lokal x fra veggen og inn). */
    const bench = (b: ReturnType<typeof frame>, z0: number, z1: number, depth = 0.62) => {
      for (let za = z0; za < z1 - 0.1; za += 2.4) {
        const zb = Math.min(z1, za + 2.4) - 0.015;
        b.box(M.lightWood, 0, y0, za + 0.015, depth, y0 + 0.36, zb);
        b.box(M.cognac, 0.12, y0 + 0.36, za + 0.03, depth - 0.02, y0 + 0.46, zb - 0.015);
        b.box(M.cognac, 0.01, y0 + 0.46, za + 0.03, 0.13, y0 + 0.92, zb - 0.015);
      }
    };

    // mørkeblå vegger på innsiden (den skrå veggen, vestveggen og veggen mot Sangerhallen)
    const lining = (a: P2, b: P2) => wall(S, a, b, 0.02, [], { mat: M.navy, skirting: false });
    lining([xD1(RG_PASS.z1 + 0.1) + 0.137, RG_PASS.z1 + 0.1], [xD1(23.75) + 0.137, 23.75]);
    lining([RG_PASS.x1 + 0.2, 8.46], [xFac(8.46), 8.46]);
    lining([xD2(23.74) + 0.16, 23.74], [xFac(23.74), 23.74]);
    // lobbyen ut mot den runde gangen: mørk karm rundt dobbeltdøra og grønt utgangsskilt
    box(S, M.frame, RG_PASS.x0 - 0.02, y0 + 2.3, RG_PASS.z1 + 0.07, RG_PASS.x1 + 0.1, y0 + 2.42, RG_PASS.z1 + 0.11);
    box(S, M.exit, (RG_PASS.x0 + RG_PASS.x1) / 2 - 0.2, y0 + 2.5, RG_PASS.z1 + 0.08, (RG_PASS.x0 + RG_PASS.x1) / 2 + 0.2, y0 + 2.64, RG_PASS.z1 + 0.12, false);

    // langs den skrå veggen (venstre på bildet): lang benk med skinnputer, lyslist, svarte småbord og akustikkplater
    {
      const zA = RG_PASS.z1 + 0.25;
      const zB = 23.6;
      const b = frame(xD1(zA) + 0.15, zA, 0.113);
      const L = b.len(zB);
      bench(b, 0, L);
      b.box(M.steel, 0.0, y0 + 1.25, 0.2, 0.05, y0 + 1.28, L - 0.2, false);
      b.box(M.led, 0.0, y0 + 1.2, 0.2, 0.04, y0 + 1.22, L - 0.2, false);
      for (let z = 1.3; z < L - 0.6; z += 2.4) blackTable(b.g, 1.1, z);
      // akustikkplater i grupper (forskjøvet rutemønster)
      for (const z0 of [0.6, 6.6]) {
        for (let i = 0; i < 4; i++)
          for (let j = 0; j < 3; j++) {
            const zz = z0 + i * 0.66 + (j % 2) * 0.33;
            b.box(M.acoustic, 0, y0 + 1.45 + j * 0.62, zz, 0.05, y0 + 2.03 + j * 0.62, zz + 0.6);
          }
      }
      // vimpelsnor ved vestenden
      for (let i = 0; i < 9; i++) {
        const z = 0.4 + i * 0.32;
        const sag = 0.12 * Math.sin((i / 8) * Math.PI);
        const tri = new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-0.12, 0), new THREE.Vector2(0.12, 0), new THREE.Vector2(0, -0.26)]));
        const m = add(b.g, tri, i % 2 ? M.flagA : M.flagB, 0.12, y0 + 2.75 - sag, z, false);
        m.rotation.y = Math.PI / 2;
      }
    }
    // tre svarte søyler med svart sokkel (søylene på tegningen)
    for (const [x, z] of [
      [14.6, 13.15],
      [15.0, 17.1],
      [15.5, 21.5],
    ]) {
      cyl(S, M.black, x, y0, z, 0.11, ceiling - y0, 16);
      box(S, M.black, x - 0.24, y0, z - 0.24, x + 0.24, y0 + 0.45, z + 0.24);
    }

    // baren langs vinduene (høyre på bildet): hvit, opplyst front, lys topp, barkrakker, og bakdisk under vinduene
    {
      const z0 = 13.4;
      const b = frame(xFac(z0), z0, 0.125);
      const L = 5.4;
      b.box(M.barFront, -2.25, y0, 0, -1.6, y0 + 1.03, L);
      b.box(M.barTop, -2.42, y0 + 1.03, -0.06, -1.55, y0 + 1.09, L + 0.06);
      b.box(M.led, -2.28, y0 + 0.98, 0.02, -2.26, y0 + 1.02, L - 0.02, false);
      b.box(M.led, -2.27, y0 + 0.02, 0.02, -2.255, y0 + 0.05, L - 0.02, false);
      // kassa i enden mot salen
      b.box(M.screen, -1.95, y0 + 1.09, 0.25, -1.75, y0 + 1.35, 0.6);
      // barkrakker
      for (let z = 0.45; z < L - 0.2; z += 0.72) {
        const x = -2.78;
        b.box(M.stoolSeat, x - 0.19, y0 + 0.76, z - 0.19, x + 0.19, y0 + 0.8, z + 0.19);
        for (const [dx, dz] of [
          [-0.16, -0.16],
          [0.16, -0.16],
          [-0.16, 0.16],
          [0.16, 0.16],
        ])
          b.box(M.black, x + dx - 0.012, y0, z + dz - 0.012, x + dx + 0.012, y0 + 0.76, z + dz + 0.012, false);
        b.box(M.black, x - 0.17, y0 + 0.3, z - 0.17, x + 0.17, y0 + 0.32, z + 0.17, false);
        b.box(M.black, x + 0.15, y0 + 0.8, z - 0.17, x + 0.18, y0 + 1.05, z + 0.17, false);
      }
      // bakdisken under vinduene: hvite skap, ståltopp, vask og kaffemaskin
      b.box(M.barFront, -0.72, y0, -1.4, -0.1, y0 + 0.88, L - 1.2);
      b.box(M.steelTop, -0.75, y0 + 0.88, -1.42, -0.08, y0 + 0.92, L - 1.18);
      b.box(M.dark, -0.6, y0 + 0.86, 0.6, -0.25, y0 + 0.925, 1.1, false);
      b.box(M.black, -0.6, y0 + 0.92, 2.2, -0.2, y0 + 1.35, 2.6);
      b.box(M.red, -0.5, y0, L - 1.1, -0.3, y0 + 0.5, L - 0.95);
    }

    // vestenden mot Storsalen: høy kloss av lyst tre i midten, benker på hver side, TV-er over
    {
      const zw = 8.46;
      box(S, M.lightWood, 15.6, y0, zw, 17.0, y0 + 2.3, zw + 1.0);
      for (let k = 1; k < 6; k++) box(S, M.darkWood, 15.6, y0 + k * 0.38, zw + 1.0, 17.0, y0 + k * 0.38 + 0.012, zw + 1.012, false);
      for (const [xa, xb] of [
        [RG_PASS.x1 + 0.3, 15.6],
        [17.0, xFac(9.0) - 0.15],
      ]) {
        box(S, M.lightWood, xa, y0, zw, xb, y0 + 0.36, zw + 0.62);
        box(S, M.cognac, xa + 0.015, y0 + 0.36, zw + 0.12, xb - 0.015, y0 + 0.46, zw + 0.6);
        box(S, M.cognac, xa + 0.015, y0 + 0.46, zw + 0.01, xb - 0.015, y0 + 0.92, zw + 0.13);
        blackTable(S, (xa + xb) / 2, zw + 1.15);
      }
      for (const x of [14.6, 18.1]) box(S, M.screen, x - 0.55, y0 + 2.15, zw + 0.02, x + 0.55, y0 + 2.78, zw + 0.08);
    }
    // østenden mot Sangerhallen: benk langs veggen med småbord
    {
      const ze = 23.73;
      const xa = xD2(23.7) + 0.35;
      const xb = xFac(23.0) - 0.2;
      for (let x = xa; x < xb - 0.2; x += 2.4) {
        const x1 = Math.min(xb, x + 2.4) - 0.015;
        box(S, M.lightWood, x + 0.015, y0, ze - 0.62, x1, y0 + 0.36, ze);
        box(S, M.cognac, x + 0.03, y0 + 0.36, ze - 0.6, x1 - 0.015, y0 + 0.46, ze - 0.12);
        box(S, M.cognac, x + 0.03, y0 + 0.46, ze - 0.13, x1 - 0.015, y0 + 0.92, ze - 0.01);
      }
      for (let x = xa + 1.0; x < xb - 0.4; x += 2.0) blackTable(S, x, ze - 1.15);
    }

    // nakne lyspærer i ledning fra det svarte taket, i ulik høyde over hele rommet
    {
      const cordGeo = new THREE.BoxGeometry(0.008, 1, 0.008);
      const bulbGeo = new THREE.SphereGeometry(0.055, 12, 8);
      const sockGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.06, 8);
      for (let z = 9.9; z < 23.4; z += 1.05)
        for (let x = xD1(z) + 1.1; x < xFac(z) - 0.8; x += 1.15) {
          const px = x + (r() - 0.5) * 0.5;
          const pz = z + (r() - 0.5) * 0.5;
          const drop = 0.45 + r() * 1.0;
          const yb = ceiling - drop;
          const cord = add(S, cordGeo, M.black, px, (yb + ceiling) / 2, pz, false);
          cord.scale.y = drop;
          add(S, sockGeo, M.black, px, yb + 0.07, pz, false);
          add(S, bulbGeo, M.bulb, px, yb, pz, false);
        }
    }
  }

  // ---------- Den runde gangen (vest for Selskapssiden, på salens nivå) ----------
  {
    const S = groups.selskapssiden;
    const RG = RUNDGANG;
    const Y = RG.floor;
    const o = rgOct(0.1); // veggenes midtlinje
    const ws = { yb: Y, yt: RG.top, skirting: false };
    const face = (i: number) => [o[i], o[(i + 1) % 8]] as [P2, P2];
    const [s0, s1] = face(0);
    wall(S, s0, s1, 0.2, [doorOp(s0, s1, [0, 4.85], [0, 6.55], Y, 2.25, { leaf: M.doorBlack })], ws); // til Storsalen
    for (const i of [1, 3, 7]) wall(S, ...face(i), 0.2, [], ws);
    const [e0, e1] = face(2);
    wall(S, e0, e1, 0.2, [{ s0: along(e0, e1, RG_PASS.x0, 0), s1: Math.hypot(e1[0] - e0[0], e1[1] - e0[1]) + 0.01, yb: Y, yt: RG.top, door: 'none' }], ws);
    const [n0, n1] = face(4);
    wall(S, n0, n1, 0.2, [doorOp(n0, n1, [0, 5.15], [0, 6.05], Y, 2.1)], ws); // lager
    const [w0, w1] = face(5);
    const wl = Math.hypot(w1[0] - w0[0], w1[1] - w0[1]);
    wall(S, w0, w1, 0.2, [{ s0: wl / 2 - 0.42, s1: wl / 2 + 0.42, yb: Y, yt: Y + 2.1 }], ws); // Bordlageret
    const [v0, v1] = face(6);
    const [sx0, , sx1] = RUNDGANG_STAIRWELL;
    wall(S, v0, v1, 0.2, [doorOp(v0, v1, [sx0, 0], [sx1, 0], Y, RG.top - Y, { door: 'none' })], ws); // trappa ned
    slab(S, M.rgFloor, o, Y - 0.05, Y + 0.012);
    cyl(S, M.lamp, (RG.x0 + RG.x1) / 2, RG.top - 0.7, (RG.z0 + RG.z1) / 2, 0.22, 0.32, 20);
    // skilt
    const plate = (text: string, x: number, y: number, z: number, ry: number, w: number) => {
      const c = document.createElement('canvas');
      c.width = 320;
      c.height = 56;
      const g2 = c.getContext('2d')!;
      g2.fillStyle = '#1d2420';
      g2.fillRect(0, 0, 320, 56);
      g2.fillStyle = '#f2efe8';
      g2.font = '700 30px "Futura", "Avenir Next Condensed", "Arial Narrow", sans-serif';
      g2.textAlign = 'center';
      g2.textBaseline = 'middle';
      g2.fillText(text, 160, 29);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const p = add(S, new THREE.PlaneGeometry(w, (w * 56) / 320), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }), x, y, z, false);
      p.rotation.y = ry;
    };
    plate('STORSALEN', RG.x0 + 0.005, Y + 2.5, 5.7, Math.PI / 2, 1.0);
    plate('LAGER', RG.x1 - 0.005, Y + 2.35, 5.6, -Math.PI / 2, 0.6);
    {
      const mx = (o[5][0] + o[6][0]) / 2 - 0.1 * Math.SQRT1_2 - 0.01;
      const mz = (o[5][1] + o[6][1]) / 2 + 0.1 * Math.SQRT1_2 + 0.01;
      plate('BORDLAGER', mx, Y + 2.35, mz, -Math.PI / 4, 0.75);
    }
    plate('RUNDHALLEN ↓', (sx0 + sx1) / 2, Y + 2.6, RG.z0 + 0.005, 0, 0.9);
    // trappa opp til Selskapssiden: seks opptrinn, repos foran dobbeltdøra
    {
      const rise = (F - Y) / 6;
      const z0 = RG.z1 + 0.1;
      const tread = 0.28;
      for (let k = 0; k < 5; k++) {
        const y = Y + (k + 1) * rise;
        box(S, M.rgFloor, RG_PASS.x0, Y, z0 + k * tread, RG_PASS.x1, y, z0 + (k + 1) * tread);
        box(S, M.nosing, RG_PASS.x0, y - 0.006, z0 + k * tread, RG_PASS.x1, y + 0.004, z0 + k * tread + 0.05, false);
      }
      box(S, M.rgFloor, RG_PASS.x0, Y, z0 + 5 * tread, RG_PASS.x1, F + 0.012, RG_PASS.z1 + 0.05);
      // veggene langs gangen (ned til salens nivå) og dobbeltdøra inn til Selskapssiden
      wall(S, [RG_PASS.x0 - 0.1, RG.z1 - 0.1], [RG_PASS.x0 - 0.1, RG_PASS.z1 + 0.1], 0.2, [], ws);
      wall(S, [RG_PASS.x1 + 0.1, RG.z1 - 0.3], [RG_PASS.x1 + 0.1, RG_PASS.z1 + 0.1], 0.2, [], { ...ws, yt: ceiling });
      const a: P2 = [RG_PASS.x0 - 0.2, RG_PASS.z1 + 0.04];
      const b: P2 = [RG_PASS.x1 + 0.2, RG_PASS.z1 + 0.04];
      wall(S, a, b, 0.12, [doorOp(a, b, [RG_PASS.x0 + 0.04, 0], [RG_PASS.x1 - 0.04, 0], F + 0.012, 2.3, { leaf: M.doorBlack })], { ...ws, yt: ceiling });
      const hl = Math.hypot(5 * tread, F - Y);
      const h = add(S, new THREE.BoxGeometry(0.05, 0.05, hl), M.handrail, RG_PASS.x1 - 0.03, (Y + F) / 2 + 0.9, z0 + 2.5 * tread);
      h.rotation.x = -Math.atan2(F - Y, 5 * tread);
    }
    // trappa ned (mot Rundhallen), langs ytterringen mot vest
    {
      const [x0, zb, x1, zt] = RUNDGANG_STAIRWELL;
      const n = 10;
      const rise = 0.18;
      const tread = (zt - 0.1 - zb) / n;
      for (let k = 0; k < n; k++) {
        const y = Y - (k + 1) * rise;
        const za = zt - 0.1 - (k + 1) * tread;
        box(S, M.rgFloor, x0, y - 0.25, za, x1, y, za + tread);
        box(S, M.nosing, x0, y - 0.006, za + tread - 0.05, x1, y + 0.004, za + tread, false);
      }
      const yLow = Y - n * rise - 0.4;
      wall(S, [x0 - 0.1, zb - 0.2], [x0 - 0.1, zt - 0.1], 0.2, [], { yb: yLow, yt: RG.top, skirting: false });
      wall(S, [x1 + 0.1, zb - 0.2], [x1 + 0.1, zt - 0.1], 0.2, [], { yb: yLow, yt: RG.top, skirting: false });
      wall(S, [x0 - 0.2, zb - 0.1], [x1 + 0.2, zb - 0.1], 0.2, [], { yb: yLow, yt: RG.top, skirting: false });
      const hl = Math.hypot(n * tread, n * rise);
      for (const x of [x0 + 0.04, x1 - 0.04]) {
        const h = add(S, new THREE.BoxGeometry(0.05, 0.05, hl), M.handrail, x, Y - (n * rise) / 2 + 0.9, zt - 0.1 - (n * tread) / 2);
        h.rotation.x = -Math.atan2(n * rise, n * tread);
      }
    }
  }

  // ---------- Knaus: lager ----------
  {
    const N = groups.knaus;
    const r = rng(2027);
    const Y = L1 + 0.005; // gulvet i lageret
    const zIn = ZK1 + 0.04; // innsiden av Knaus-veggen
    const zOut = ZE - 0.12; // innsiden av fasaden
    // gul tape langs gangen foran reolene
    box(N, M.tape, -6.4, Y, 33.42, 11.3, Y + 0.003, 33.48, false);
    box(N, M.tape, -6.4, Y, 36.35, 11.3, Y + 0.003, 36.41, false);

    /** En pall med last: kartonger, plastinnpakket last, kasser eller flightcaser. */
    const load = (x: number, y: number, z: number, w: number, d: number, hMax: number) => {
      // pallen
      box(N, M.pallet, x - w / 2, y, z - d / 2, x + w / 2, y + 0.03, z + d / 2);
      for (const dz of [-d / 2 + 0.05, 0, d / 2 - 0.05]) box(N, M.pallet, x - w / 2, y + 0.03, z + dz - 0.05, x + w / 2, y + 0.11, z + dz + 0.05);
      box(N, M.pallet, x - w / 2, y + 0.11, z - d / 2, x + w / 2, y + 0.14, z + d / 2);
      const yb = y + 0.14;
      const kind = r();
      const h = Math.min(hMax, 0.5 + r() * 0.9);
      if (kind < 0.35) {
        // stablede kartonger, litt ujevne
        const nx = 2;
        const nz = 2;
        const layers = Math.max(1, Math.floor(h / 0.38));
        for (let l = 0; l < layers; l++)
          for (let i = 0; i < nx; i++)
            for (let j = 0; j < nz; j++) {
              if (l === layers - 1 && r() < 0.3) continue;
              const bw = w / nx - 0.02;
              const bd = d / nz - 0.02;
              const cx = x - w / 2 + (i + 0.5) * (w / nx) + (r() - 0.5) * 0.03;
              const cz = z - d / 2 + (j + 0.5) * (d / nz) + (r() - 0.5) * 0.03;
              box(N, r() < 0.5 ? M.cardboard : M.cardboard2, cx - bw / 2, yb + l * 0.38, cz - bd / 2, cx + bw / 2, yb + l * 0.38 + 0.37, cz + bd / 2);
            }
      } else if (kind < 0.55) {
        box(N, M.wrap, x - w / 2 + 0.02, yb, z - d / 2 + 0.02, x + w / 2 - 0.02, yb + h, z + d / 2 - 0.02);
      } else if (kind < 0.8) {
        // ølkasser
        const layers = Math.max(1, Math.floor(h / 0.28));
        const mat = r() < 0.5 ? M.crateRed : M.crateGreen;
        for (let l = 0; l < layers; l++)
          for (let i = 0; i < 2; i++)
            for (let j = 0; j < 2; j++) {
              const cx = x - w / 2 + (i + 0.5) * (w / 2);
              const cz = z - d / 2 + (j + 0.5) * (d / 2);
              box(N, mat, cx - w / 4 + 0.015, yb + l * 0.28, cz - d / 4 + 0.015, cx + w / 4 - 0.015, yb + l * 0.28 + 0.27, cz + d / 4 - 0.015);
            }
      } else {
        // flightcaser
        const ch = Math.min(h, 0.75);
        box(N, M.case, x - w / 2 + 0.02, yb, z - d / 2 + 0.02, x + w / 2 - 0.02, yb + ch, z + d / 2 - 0.02);
        box(N, M.caseEdge, x - w / 2 + 0.01, yb + ch - 0.03, z - d / 2 + 0.01, x + w / 2 - 0.01, yb + ch + 0.005, z + d / 2 - 0.01, false);
        box(N, M.caseEdge, x - w / 2 + 0.01, yb, z - d / 2 + 0.01, x + w / 2 - 0.01, yb + 0.03, z + d / 2 - 0.01, false);
      }
    };

    // pallreoler langs Knaus-veggen: blå stendere, oransje bjelker, tre nivåer
    const rz0 = zIn + 0.05;
    const rz1 = rz0 + 1.1;
    const levels = [Y, Y + 1.12, Y + 2.06];
    const rack = (x0: number, bays: number, bw: number) => {
      for (let i = 0; i <= bays; i++) {
        const x = x0 + i * bw;
        for (const z of [rz0, rz1]) box(N, M.upright, x - 0.04, Y, z - 0.04, x + 0.04, Y + 2.4, z + 0.04);
        // diagonalstag i gavlen
        for (let k = 0; k < 3; k++) box(N, M.upright, x - 0.015, Y + 0.3 + k * 0.7, rz0, x + 0.015, Y + 0.33 + k * 0.7, rz1, false);
      }
      for (let i = 0; i < bays; i++) {
        const xa = x0 + i * bw + 0.04;
        const xb = x0 + (i + 1) * bw - 0.04;
        for (const y of levels.slice(1)) for (const z of [rz0, rz1]) box(N, M.beam, xa, y - 0.11, z - 0.03, xb, y, z + 0.03);
        // last: tre paller per hylle (av og til et tomt felt)
        for (let l = 0; l < levels.length; l++) {
          const hMax = l === 2 ? 0.28 : 0.9;
          for (let p = 0; p < 3; p++) {
            if (r() < 0.18) continue;
            const px = xa + (p + 0.5) * ((xb - xa) / 3);
            if (l === 2) {
              // øverst bare lette esker
              const bh = 0.15 + r() * 0.12;
              box(N, r() < 0.5 ? M.cardboard : M.cardboard2, px - 0.32, levels[l], (rz0 + rz1) / 2 - 0.4, px + 0.32, levels[l] + bh, (rz0 + rz1) / 2 + 0.4);
            } else load(px, levels[l], (rz0 + rz1) / 2, 0.8, 1.15, hMax);
          }
        }
      }
    };
    rack(-6.35, 3, 2.65);
    rack(3.7, 3, 2.55);

    // langs fasaden: flightcaser to i høyden, øltønner og kassestabler (lavt, under vinduene)
    {
      let x = -6.3;
      while (x < 10.8) {
        const t = r();
        if (t < 0.45) {
          const w = 0.9 + r() * 0.5;
          const d = 0.55 + r() * 0.15;
          const n = r() < 0.5 ? 2 : 1;
          for (let k = 0; k < n; k++) {
            const h = 0.45 + r() * 0.15;
            const yb = Y + k * 0.62;
            box(N, M.case, x, yb, zOut - d, x + w, yb + h, zOut);
            box(N, M.caseEdge, x - 0.005, yb + h - 0.03, zOut - d - 0.005, x + w + 0.005, yb + h, zOut + 0.003, false);
            box(N, M.caseEdge, x - 0.005, yb, zOut - d - 0.005, x + w + 0.005, yb + 0.03, zOut + 0.003, false);
            for (const cx of [x + 0.03, x + w - 0.03]) box(N, M.caseEdge, cx - 0.025, yb, zOut - d - 0.006, cx + 0.025, yb + h, zOut - d + 0.02, false);
          }
          x += w + 0.08;
        } else if (t < 0.7) {
          // øltønner (fire og fire)
          for (let i = 0; i < 2; i++)
            for (let j = 0; j < 2; j++) {
              const kx = x + 0.22 + i * 0.44;
              const kz = zOut - 0.24 - j * 0.44;
              cyl(N, M.keg, kx, Y, kz, 0.2, 0.6, 18);
              cyl(N, M.black, kx, Y + 0.6, kz, 0.06, 0.05, 10);
            }
          x += 0.98;
        } else {
          // kassestabel
          const mat = r() < 0.5 ? M.crateRed : M.crateGreen;
          const n = 2 + Math.floor(r() * 3);
          for (let i = 0; i < 2; i++) for (let k = 0; k < n; k++) box(N, mat, x + i * 0.42, Y + k * 0.28, zOut - 0.32, x + i * 0.42 + 0.4, Y + k * 0.28 + 0.27, zOut);
          x += 0.94;
        }
      }
    }

    // midt i lageret: gamle Knaus-møbler, scenepodier, truss og kabeltromler
    {
      // stablede stoler (de grønne fra baren)
      for (const [sx, sz, n] of [
        [-5.6, 35.0, 9],
        [-5.0, 35.0, 7],
        [-5.6, 35.6, 8],
        [-5.0, 35.6, 9],
      ]) {
        for (let k = 0; k < n; k++) {
          const yb = Y + 0.46 + k * 0.09;
          box(N, M.oldSeat, sx - 0.21, yb - 0.04, sz - 0.21, sx + 0.21, yb, sz + 0.21);
        }
        for (const [dx, dz] of [
          [-0.19, -0.19],
          [0.19, -0.19],
          [-0.19, 0.19],
          [0.19, 0.19],
        ])
          box(N, M.black, sx + dx - 0.012, Y, sz + dz - 0.012, sx + dx + 0.012, Y + 0.46 + n * 0.09, sz + dz + 0.012, false);
        box(N, M.oldSeat, sx - 0.21, Y + 0.46 + (n - 1) * 0.09, sz + 0.17, sx + 0.21, Y + 0.9 + (n - 1) * 0.09, sz + 0.21);
      }
      // bordplater stablet på en pall, og runde bord med beina opp
      load(-3.6, Y, 35.3, 1.2, 0.8, 0.01);
      for (let k = 0; k < 6; k++) box(N, M.top, -4.0, Y + 0.14 + k * 0.04, 34.95, -3.2, Y + 0.17 + k * 0.04, 35.75);
      for (const [tx, tz] of [
        [-2.2, 35.1],
        [-2.2, 35.95],
      ]) {
        cyl(N, M.wood, tx, Y, tz, 0.35, 0.04, 24);
        cyl(N, M.black, tx, Y + 0.04, tz, 0.04, 0.7, 8);
      }
      // sofaer pakket inn i plast
      box(N, M.wrap, -1.3, Y, 34.8, 1.6, Y + 0.9, 35.55);
      box(N, M.sofa, -1.25, Y, 35.6, 1.55, Y + 0.85, 36.25);
      // scenepodier (2 × 1 m), stablet
      for (let k = 0; k < 7; k++) box(N, M.deck, 4.0, Y + k * 0.2, 34.7, 6.0, Y + k * 0.2 + 0.19, 35.7);
      for (let k = 0; k < 5; k++) box(N, M.deck, 4.0, Y + k * 0.2, 35.75, 6.0, Y + k * 0.2 + 0.19, 36.25);
      // truss på bukker (3 m firkanttruss)
      {
        const tx0 = 6.6;
        const tx1 = 9.6;
        const tz = 35.3;
        const ty = Y + 0.45;
        const s = 0.29;
        for (const [dy, dz] of [
          [0, -s / 2],
          [0, s / 2],
          [s, -s / 2],
          [s, s / 2],
        ])
          add(N, new THREE.CylinderGeometry(0.024, 0.024, tx1 - tx0, 8), M.caseEdge, (tx0 + tx1) / 2, ty + dy, tz + dz).rotation.z = Math.PI / 2;
        for (let x = tx0 + 0.1; x < tx1; x += 0.5) {
          box(N, M.caseEdge, x - 0.01, ty, tz - s / 2, x + 0.01, ty + s, tz - s / 2 + 0.02, false);
          box(N, M.caseEdge, x - 0.01, ty, tz + s / 2 - 0.02, x + 0.01, ty + s, tz + s / 2, false);
        }
        for (const x of [tx0 + 0.3, tx1 - 0.3]) box(N, M.black, x - 0.2, Y, tz - 0.25, x + 0.2, ty, tz + 0.25);
      }
      // kabeltromler
      for (const [kx, kz] of [
        [10.2, 35.0],
        [10.9, 35.0],
      ]) {
        const d = add(N, new THREE.CylinderGeometry(0.3, 0.3, 0.3, 20), M.yellow, kx, Y + 0.3, kz);
        d.rotation.x = Math.PI / 2;
        cyl(N, M.black, kx, Y + 0.15, kz, 0.17, 0.3, 14).rotation.x = Math.PI / 2;
      }
      // palletruck i gangen
      {
        const px = 2.6;
        const pz = 33.9;
        box(N, M.yellow, px - 0.3, Y + 0.05, pz - 0.3, px + 0.3, Y + 0.3, pz + 0.3);
        for (const dz of [-0.2, 0.2]) box(N, M.black, px + 0.3, Y + 0.04, pz + dz - 0.08, px + 1.45, Y + 0.09, pz + dz + 0.08);
        const h = add(N, new THREE.BoxGeometry(0.04, 1.1, 0.04), M.black, px - 0.48, Y + 0.8, pz);
        h.rotation.z = 0.35;
        box(N, M.black, px - 0.72, Y + 1.28, pz - 0.2, px - 0.66, Y + 1.32, pz + 0.2);
      }
      // brannslukker ved døra
      cyl(N, M.red, KNAUS_DOOR.x1 + 0.35, Y + 0.25, zIn + 0.12, 0.08, 0.55, 14);
    }
    // lysrør i taket
    for (let x = -5.2; x < 11; x += 2.7)
      for (const z of [33.9, 36.0]) {
        box(N, M.frame, x - 0.8, ceiling - 0.06, z - 0.08, x + 0.8, ceiling - 0.01, z + 0.08, false);
        box(N, M.tube, x - 0.75, ceiling - 0.085, z - 0.035, x + 0.75, ceiling - 0.06, z + 0.035, false);
      }
  }

  for (const g of Object.values(groups)) mergeStatic(g);
  return G;
}
