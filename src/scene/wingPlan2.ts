import * as THREE from 'three';
import plan from '../data/wing-plan2.json';
import { glow } from './glow';
import { instBoxes, instCyl, type Box } from './nbInterior';

/*
 * Plan 2 i fløyen (+6,6, ca. 1,1 m over Storsalens gulv): Klubben langs sørfasaden, Knaus langs
 * østfasaden og Selskapssiden i nordvest, pluss Knausgangen, Sangerhallen og bakrom.
 *
 * Vegger og gulvsoner er hentet ut av NB plan 2 med tools/extract_wing1.py (src/data/wing-plan2.json).
 * Tegningen viser ingen møbler her, bare noen omriss; innredningen er lagt inn for hånd etter dem:
 *  - Klubben: rektangulær sal (ikke avknekken på de gamle GB-tegningene), scenen i østenden der
 *    scenekanten er tegnet (z ca. 30,7), bar langs nordveggen, miksebord midt i salen.
 *  - Knaus: langt rom mot østfasaden, bar i nordenden, bord og sofaer, lerret i sørenden («filmrom»).
 *  - Selskapssiden: går fra veggen mot rotunden (z ca. 8,4, GB plan 4; NB-tegningen dekker bare den
 *    østre delen) til Sangerhallen. Trappet bardisk, langbord, podium og buffet etter omrissene, to runde
 *    søyler, dansegulv og barøy i vestre del.
 *  - Knausgangen: to trapper fra hallen innenfor døra der gangen fra Rundhallen ender (plan 1, +2,0), opp
 *    hver sin vei til Knausgangen mellom Storsalens scene og Knaus (GB plan 1 og 2, NB plan 1 og 2).
 */

/** Trappene i Knausgangen (verden): løpene langs x, åpningene i plan 2-platen over dem og hallen på plan 1. */
export const KNAUS_STAIRS = {
  z0: 26.65,
  z1: 28.7,
  north: { bottom: 4.35, top: 10.65 },
  south: { bottom: 0.35, top: -5.95 },
  openings: [
    [5.2, 26.6, 10.75, 28.75],
    [-6.05, 26.6, -0.85, 28.75],
  ] as [number, number, number, number][],
  hall: [0.35, 25.95, 4.35, 28.75] as [number, number, number, number],
};

/** Selskapssidens skrå vegg mot gangen: x ved z (NB plan 2 og GB plan 4). */
const selskX = (z: number) => 12.4 + 0.113 * (z - 14.4);

interface Floor {
  k: 'public' | 'back';
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}
const data = plan as unknown as { walls: [number, number, number, number][]; floors: Floor[] };

type Region = 'klubben' | 'knaus' | 'selskapssiden' | 'knausgangen' | 'bakrom2';
const regionOf = (x: number, z: number): Region =>
  x < -9.45
    ? 'klubben'
    : x > -6.9 && x < 12.3 && z > 31.5
      ? 'knaus'
      : x > selskX(z) - 0.05 && z < 23.9
        ? 'selskapssiden'
        : z > 26.3 && z < 31.55 && x < 13.3
          ? 'knausgangen'
          : 'bakrom2';
const inBox = (x: number, z: number, [x0, z0, x1, z1]: [number, number, number, number]) => x > x0 && x < x1 && z > z0 && z < z1;
/** Rektangel minus et hull (begge akseparallelle): opptil fire biter. */
function subtract(r: [number, number, number, number], h: [number, number, number, number]): [number, number, number, number][] {
  const [x0, z0, x1, z1] = r;
  const [hx0, hz0, hx1, hz1] = h;
  if (hx1 <= x0 || hx0 >= x1 || hz1 <= z0 || hz0 >= z1) return [r];
  const out: [number, number, number, number][] = [];
  if (hx0 > x0) out.push([x0, z0, hx0, z1]);
  if (hx1 < x1) out.push([hx1, z0, x1, z1]);
  const cx0 = Math.max(x0, hx0);
  const cx1 = Math.min(x1, hx1);
  if (hz0 > z0) out.push([cx0, z0, cx1, hz0]);
  if (hz1 < z1) out.push([cx0, hz1, cx1, z1]);
  return out;
}
type Cyl = [number, number, number, number, number];

export function buildWingPlan2(floor: number, ceiling: number): THREE.Group {
  const G = new THREE.Group();
  G.name = 'floyen-plan2';
  const y0 = floor + 0.02;
  const wallH = ceiling - y0;
  const bin = () => ({
    floorBoxes: [] as Box[],
    back: [] as Box[],
    walls: [] as Box[],
    dark: [] as Box[], // scene, miksebord, høyttalere
    wood: [] as Box[],
    darkWood: [] as Box[],
    tops: [] as Box[],
    seats: [] as Box[],
    sofas: [] as Box[],
    glows: [] as Box[],
    stone: [] as Box[],
    rails: [] as Box[],
    roundTops: [] as Cyl[],
    legs: [] as Cyl[],
    cols: [] as Cyl[],
    lamps: [] as Cyl[],
  });
  const bins: Record<Region, ReturnType<typeof bin>> = { klubben: bin(), knaus: bin(), selskapssiden: bin(), knausgangen: bin(), bakrom2: bin() };

  // ---------- gulv og vegger fra tegningen ----------
  // gulvet har åpninger over trappene i Knausgangen
  for (const f of data.floors) {
    let pieces: [number, number, number, number][] = [[f.x0, f.z0, f.x1, f.z1]];
    for (const h of KNAUS_STAIRS.openings) pieces = pieces.flatMap((p) => subtract(p, h));
    for (const [x0, z0, x1, z1] of pieces) {
      const r = regionOf((x0 + x1) / 2, (z0 + z1) / 2);
      (f.k === 'public' && r !== 'bakrom2' ? bins[r].floorBoxes : bins.bakrom2.back).push([(x0 + x1) / 2, floor + 0.01, (z0 + z1) / 2, x1 - x0, 0.02, z1 - z0]);
    }
  }
  const walls = data.walls.map(([x0, z0, x1, z1]) => [x0, z0, x1, z1] as [number, number, number, number]);
  walls.push([15.7, 23.75, 21.3, 23.95]); // mellom Selskapssiden og Sangerhallen (bare strektegnet)
  walls.push([11.6, 8.25, 19.3, 8.45]); // Selskapssidens vestvegg (GB plan 4)
  for (const [x0, z0, x1, z1] of walls) {
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    if (KNAUS_STAIRS.openings.some((h) => inBox(cx, cz, h))) continue;
    bins[regionOf(cx, cz)].walls.push([cx, y0 + wallH / 2, cz, Math.max(0.05, x1 - x0), wallH, Math.max(0.05, z1 - z0)]);
  }

  const box = (list: Box[], x0: number, z0: number, x1: number, z1: number, ya: number, yb: number) =>
    list.push([(x0 + x1) / 2, (ya + yb) / 2, (z0 + z1) / 2, x1 - x0, yb - ya, z1 - z0]);
  const table4 = (B: ReturnType<typeof bin>, x: number, z: number) => {
    box(B.tops, x - 0.4, z - 0.4, x + 0.4, z + 0.4, y0 + 0.7, y0 + 0.74);
    B.legs.push([x, y0 + 0.35, z, 0.05, 0.7]);
    for (const [dx, dz] of [
      [0.62, 0],
      [-0.62, 0],
      [0, 0.62],
      [0, -0.62],
    ])
      box(B.seats, x + dx - 0.21, z + dz - 0.21, x + dx + 0.21, z + dz + 0.21, y0, y0 + 0.46);
  };
  const bar = (B: ReturnType<typeof bin>, x0: number, z0: number, x1: number, z1: number) => {
    box(B.darkWood, x0, z0, x1, z1, y0, y0 + 1.04);
    box(B.tops, x0 - 0.03, z0 - 0.03, x1 + 0.03, z1 + 0.03, y0 + 1.04, y0 + 1.08);
  };

  // ---------- Klubben ----------
  {
    const K = bins.klubben;
    // scenen i østenden (scenekanten på tegningen), bakteppe, høyttalere og lysrigg
    box(K.dark, -17.3, 30.8, -12.75, 37.45, y0, y0 + 0.6);
    box(K.dark, -17.3, 37.35, -12.75, 37.48, y0 + 0.6, y0 + 4.4); // bakteppe
    for (const x of [-16.75, -13.3]) box(K.dark, x - 0.3, 31.0, x + 0.3, 31.6, y0 + 0.6, y0 + 1.9);
    box(K.dark, -17.2, 31.05, -12.85, 31.35, y0 + 4.35, y0 + 4.55); // trussen
    for (let x = -16.6; x <= -13.4; x += 1.05) K.lamps.push([x, y0 + 4.15, 31.2, 0.11, 0.3]);
    // bar langs nordveggen med lyshyller bak
    bar(K, -10.65, 16.0, -9.98, 22.6);
    K.glows.push([-9.68, y0 + 1.5, 19.3, 0.1, 0.04, 6.2], [-9.68, y0 + 1.95, 19.3, 0.1, 0.04, 6.2]);
    // miksebord midt i salen, ståbord langs sørfasaden
    box(K.dark, -13.6, 25.2, -12.6, 26.5, y0, y0 + 1.0);
    for (const z of [16.5, 19.5, 22.5, 25.5, 28.5]) {
      K.roundTops.push([-16.7, y0 + 1.08, z, 0.35, 0.04]);
      K.legs.push([-16.7, y0 + 0.54, z, 0.04, 1.08]);
    }
    for (let z = 15.5; z < 30; z += 3.5) K.lamps.push([-13.4, ceiling - 0.04, z, 0.16, 0.04]);
  }

  // ---------- Knaus ----------
  {
    const N = bins.knaus;
    // bar i nordenden mot Knausgangen, bakdisk og lyshyller på veggen
    bar(N, 6.2, 32.35, 11.2, 33.05);
    box(N.darkWood, 6.4, 31.8, 11.2, 32.2, y0, y0 + 0.9);
    N.glows.push([8.8, y0 + 1.5, 31.8, 4.6, 0.04, 0.1], [8.8, y0 + 1.95, 31.8, 4.6, 0.04, 0.1]);
    // bord midt i rommet, sofaer langs østfasaden
    for (const x of [-3.6, -0.8, 2.0, 4.8]) table4(N, x, 34.5);
    for (const [xa, xb] of [
      [-5.6, -2.6],
      [-1.4, 1.6],
      [2.8, 5.8],
    ]) {
      box(N.sofas, xa, 37.0, xb, 37.7, y0, y0 + 0.44);
      box(N.sofas, xa, 37.55, xb, 37.75, y0 + 0.44, y0 + 0.95);
      box(N.tops, xa + 0.6, 36.1, xb - 0.6, 36.7, y0 + 0.42, y0 + 0.46);
    }
    for (let x = -4.5; x <= 10.5; x += 3) N.lamps.push([x, ceiling - 0.04, 34.8, 0.16, 0.04]);
  }

  // ---------- Selskapssiden ----------
  {
    const S = bins.selskapssiden;
    // trappet bardisk langs veggen mot gangen
    bar(S, 13.65, 15.1, 14.35, 19.3);
    bar(S, 14.35, 18.7, 15.7, 19.3);
    // to runde søyler (tegningen)
    S.cols.push([14.8, (y0 + ceiling) / 2, 17.1, 0.17, ceiling - y0], [15.3, (y0 + ceiling) / 2, 20.6, 0.17, ceiling - y0]);
    // langbord med stoler, podium og buffet
    box(S.wood, 17.6, 15.1, 18.5, 18.4, y0 + 0.71, y0 + 0.75);
    S.legs.push([18.05, y0 + 0.35, 15.5, 0.05, 0.7], [18.05, y0 + 0.35, 18.0, 0.05, 0.7]);
    for (let z = 15.4; z < 18.2; z += 0.62)
      for (const x of [17.25, 18.85]) box(S.seats, x - 0.2, z - 0.2, x + 0.2, z + 0.2, y0, y0 + 0.46);
    box(S.dark, 16.9, 18.9, 19.8, 22.7, y0, y0 + 0.25);
    box(S.darkWood, 15.2, 20.9, 16.1, 23.6, y0, y0 + 0.9);
    box(S.tops, 15.17, 20.87, 16.13, 23.63, y0 + 0.9, y0 + 0.94);
    // rundt bord med seks stoler
    S.roundTops.push([15.9, y0 + 0.74, 16.1, 0.6, 0.04]);
    S.legs.push([15.9, y0 + 0.37, 16.1, 0.06, 0.74]);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const x = 15.9 + Math.cos(a) * 0.95;
      const z = 16.1 + Math.sin(a) * 0.95;
      box(S.seats, x - 0.2, z - 0.2, x + 0.2, z + 0.2, y0, y0 + 0.46);
    }
    // vestre del (utenfor NB-tegningen): dansegulv, barøy og runde bord
    box(S.darkWood, 15.5, 8.6, 16.9, 9.9, y0, y0 + 1.04);
    box(S.tops, 15.47, 8.57, 16.93, 9.93, y0 + 1.04, y0 + 1.08);
    for (const [tx, tz] of [
      [13.75, 10.6],
      [14.05, 13.0],
    ]) {
      S.roundTops.push([tx, y0 + 0.74, tz, 0.6, 0.04]);
      S.legs.push([tx, y0 + 0.37, tz, 0.06, 0.74]);
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 + 0.3;
        const x = tx + Math.cos(a) * 0.95;
        const z = tz + Math.sin(a) * 0.95;
        box(S.seats, x - 0.2, z - 0.2, x + 0.2, z + 0.2, y0, y0 + 0.46);
      }
    }
    // lysekroner
    for (const [x, z] of [
      [16.6, 11.2],
      [17.2, 17.0],
      [17.8, 21.3],
    ])
      S.lamps.push([x, ceiling - 1.1, z, 0.45, 0.25]);
  }

  // ---------- Knausgangen: trappene fra plan 1 ----------
  {
    const KG = bins.knausgangen;
    const { z0, z1, north, south, hall } = KNAUS_STAIRS;
    const lower = 2.0; // plan 1 (Origo og hallen innenfor døra fra gangen)
    const n = 26;
    const rise = (floor - lower) / n;
    for (const fl of [north, south]) {
      const dir = Math.sign(fl.top - fl.bottom);
      const tread = Math.abs(fl.top - fl.bottom) / n;
      for (let k = 0; k < n; k++) {
        const xa = fl.bottom + dir * k * tread;
        const xb = xa + dir * tread;
        box(KG.stone, Math.min(xa, xb), z0, Math.max(xa, xb), z1, lower, lower + (k + 1) * rise);
      }
      // håndløper langs den åpne siden (hver 2. trinn som en kort, skrå bit) og rekkverk i plan 2
      for (let k = 0; k < n; k += 2) {
        const xa = fl.bottom + dir * k * tread;
        box(KG.rails, Math.min(xa, xa + dir * 2 * tread), z1 - 0.06, Math.max(xa, xa + dir * 2 * tread), z1, lower + (k + 1) * rise + 0.9, lower + (k + 1) * rise + 0.95);
      }
    }
    for (const [x0, , x1, ] of KNAUS_STAIRS.openings) box(KG.rails, x0, z1 + 0.0, x1, z1 + 0.06, floor + 0.95, floor + 1.0);
    for (const [x0, , x1, ] of KNAUS_STAIRS.openings) {
      const inner = x0 > 0 ? x0 : x1; // den indre enden av åpningen (mot midten)
      box(KG.rails, inner - 0.03, z0, inner + 0.03, z1, floor + 0.95, floor + 1.0);
    }
    // hallen på plan 1 innenfor døra fra gangen
    box(KG.stone, hall[0], hall[1], hall[2], hall[3], lower - 0.02, lower + 0.015);
  }

  // ---------- materialer og grupper ----------
  const M = {
    floor: {
      klubben: new THREE.MeshStandardMaterial({ color: '#3b302b', roughness: 0.5 }),
      knaus: new THREE.MeshStandardMaterial({ color: '#8f6a48', roughness: 0.55 }),
      selskapssiden: new THREE.MeshStandardMaterial({ color: '#a8835c', roughness: 0.45 }),
      knausgangen: new THREE.MeshStandardMaterial({ color: '#b9a68f', roughness: 0.6 }),
      bakrom2: new THREE.MeshStandardMaterial({ color: '#b9a68f', roughness: 0.6 }),
    } as Record<Region, THREE.Material>,
    stone: new THREE.MeshStandardMaterial({ color: '#a8a39a', roughness: 0.7 }),
    rail: new THREE.MeshStandardMaterial({ color: '#3b3f45', roughness: 0.4, metalness: 0.6 }),
    back: new THREE.MeshStandardMaterial({ color: '#c9c4bb', roughness: 0.8 }),
    wall: new THREE.MeshStandardMaterial({ color: '#e7e2d9', roughness: 0.9 }),
    dark: new THREE.MeshStandardMaterial({ color: '#1d1c1f', roughness: 0.6 }),
    wood: new THREE.MeshStandardMaterial({ color: '#8a6440', roughness: 0.55 }),
    darkWood: new THREE.MeshStandardMaterial({ color: '#4a2f22', roughness: 0.5 }),
    top: new THREE.MeshStandardMaterial({ color: '#1f1c1a', roughness: 0.3, metalness: 0.25 }),
    seat: {
      klubben: new THREE.MeshStandardMaterial({ color: '#7d2a28', roughness: 0.8 }),
      knaus: new THREE.MeshStandardMaterial({ color: '#2f5847', roughness: 0.8 }),
      selskapssiden: new THREE.MeshStandardMaterial({ color: '#7d2a28', roughness: 0.8 }),
      knausgangen: new THREE.MeshStandardMaterial({ color: '#7d2a28', roughness: 0.8 }),
      bakrom2: new THREE.MeshStandardMaterial({ color: '#7d2a28', roughness: 0.8 }),
    } as Record<Region, THREE.Material>,
    sofa: new THREE.MeshStandardMaterial({ color: '#2f3238', roughness: 0.75 }),
    black: new THREE.MeshStandardMaterial({ color: '#262528', roughness: 0.6, metalness: 0.2 }),
    column: new THREE.MeshStandardMaterial({ color: '#efe8dc', roughness: 0.7 }),
    shelf: glow(new THREE.MeshStandardMaterial({ color: '#3a2a1f', emissive: '#ffb066' }), 0.7, 0.9),
    lamp: glow(new THREE.MeshStandardMaterial({ color: '#fff6e6', emissive: '#ffe9c4' }), 0.6, 2.0),
  };
  for (const r of ['klubben', 'knaus', 'selskapssiden', 'knausgangen', 'bakrom2'] as Region[]) {
    const B = bins[r];
    const g = new THREE.Group();
    g.name = r;
    const boxes = (list: Box[], mat: THREE.Material, round = 0, shadow = true) => {
      if (!list.length) return;
      const m = instBoxes(list, mat, round);
      m.castShadow = shadow;
      g.add(m);
    };
    const cyls = (list: Cyl[], mat: THREE.Material, seg?: number) => {
      if (list.length) g.add(instCyl(list, mat, seg));
    };
    boxes(B.floorBoxes, M.floor[r], 0, false);
    boxes(B.back, M.back, 0, false);
    boxes(B.walls, M.wall);
    boxes(B.dark, M.dark);
    boxes(B.wood, M.wood);
    boxes(B.darkWood, M.darkWood);
    boxes(B.tops, M.top);
    boxes(B.seats, M.seat[r], 0.04);
    boxes(B.sofas, M.sofa, 0.05);
    boxes(B.glows, M.shelf);
    boxes(B.stone, M.stone);
    boxes(B.rails, M.rail, 0, false);
    cyls(B.roundTops, M.wood, 28);
    cyls(B.legs, M.black, 8);
    cyls(B.cols, M.column, 20);
    cyls(B.lamps, M.lamp, 16);
    G.add(g);
  }
  // Selskapssidens vestre del: gulv og skrå vegg mot gangen (utenfor NB-tegningen, GB plan 4)
  {
    const g = G.getObjectByName('selskapssiden')!;
    const quad = new THREE.Shape(
      ([[selskX(8.45), 8.45], [selskX(14.45), 14.45], [19.95, 14.45], [19.2, 8.45]] as [number, number][]).map(([x, z]) => new THREE.Vector2(x, -z)),
    );
    const fg = new THREE.ShapeGeometry(quad);
    fg.rotateX(-Math.PI / 2);
    const fm = new THREE.Mesh(fg, M.floor.selskapssiden);
    fm.position.y = floor + 0.01;
    fm.receiveShadow = true;
    const ax = selskX(8.4) - 0.12;
    const bx = selskX(14.6) - 0.12;
    const len = Math.hypot(bx - ax, 14.6 - 8.4);
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.25, wallH, len), M.wall);
    wall.position.set((ax + bx) / 2, y0 + wallH / 2, (8.4 + 14.6) / 2);
    wall.rotation.y = Math.atan2(bx - ax, 14.6 - 8.4);
    wall.castShadow = wall.receiveShadow = true;
    g.add(fm, wall);
  }
  // lerretet i sørenden av Knaus («filmrom»)
  {
    const scr = glow(new THREE.MeshStandardMaterial({ color: '#dfe8f2', emissive: '#cfe0ff' }), 0.5, 0.9);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.9), scr);
    p.rotation.y = Math.PI / 2;
    p.position.set(-6.3, y0 + 2.2, 34.75);
    G.getObjectByName('knaus')!.add(p);
  }
  return G;
}
