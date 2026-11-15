import * as THREE from 'three';
import plan from '../data/wing-plan1.json';
import { glow } from './glow';
import { instBoxes, instCyl, type Box } from './nbInterior';

/*
 * Plan 1 i fløyen (den firkantede delen av gamle bygg), på samme nivå som nybyggets plan 1 (+2,0):
 * Origo (Daglighallen på tegningene) mot glassgården, Edgar Pub mot sør, og bryggeriet, kontorer,
 * lager, UD, Klubbstyrets hybel og trapperom i midten og mot nord.
 *
 * Vegger, gulvsoner (publikum/bakrom) og møblene i Origo er hentet ut av NB plan 1 med
 * tools/extract_wing1.py (bare avledet geometri i src/data/wing-plan1.json). Edgar har ingen møbler
 * på tegningen: den U-formede baren er lagt inn etter tegningen, bordene er skjønnsmessige.
 * Gangen fra Rundhallen opp hit ligger i gangen.ts.
 */

interface Item {
  c: 'chair' | 'table' | 'high' | 'counter';
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  round?: number;
  parts?: [number, number, number, number][];
}
interface Floor {
  k: 'public' | 'back';
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

const data = plan as unknown as { walls: [number, number, number, number][]; floors: Floor[]; items: Item[] };

/**
 * Bygger plan 1 i fløyen. `floor` = gulvnivå, `ceiling` = himling (under plan 2). Edgar ligger høyere
 * (`edgarFloor`, over Lyche: plan 1-vinduene på sørfasaden står rett på Lyche-arkaden) og bygges på
 * samme nivå som resten, flyttes opp til slutt.
 */
export function buildWingInterior(floor: number, ceiling: number, edgarFloor = floor, edgarCeiling = ceiling): THREE.Group {
  const dyE = edgarFloor - floor;
  const ceilE = edgarCeiling - dyE; // Edgars himling før flyttingen
  const G = new THREE.Group();
  G.name = 'floyen-plan1';
  const y0 = floor + 0.02;

  // Delt i lokaler: Origo (mot glassgården), Edgar (mot sør) og bakrom (bryggeri, kontorer, lager,
  // UD, trapperom). Lokalvelgeren viser ett lokale av gangen; bakrommene vises ikke.
  type Region = 'origo' | 'edgar' | 'bakrom';
  const X_EDGAR = -9.45; // nordveggen i Edgar
  const Z_ORIGO = 25.9; // vestkanten av Origo (der gangen fra Rundhallen ender)
  const X_ORIGO_N = 15.0;
  const regionOf = (x: number, z: number): Region => (x < X_EDGAR ? 'edgar' : z >= Z_ORIGO && x < X_ORIGO_N ? 'origo' : 'bakrom');
  /** Deler et rektangel langs lokalgrensene. */
  const splitRect = (x0: number, z0: number, x1: number, z1: number): [number, number, number, number, Region][] => {
    const xs = [x0, ...[X_EDGAR, X_ORIGO_N].filter((v) => v > x0 && v < x1), x1];
    const zs = [z0, ...[Z_ORIGO].filter((v) => v > z0 && v < z1), z1];
    const out: [number, number, number, number, Region][] = [];
    for (let i = 0; i < xs.length - 1; i++)
      for (let j = 0; j < zs.length - 1; j++) out.push([xs[i], zs[j], xs[i + 1], zs[j + 1], regionOf((xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2)]);
    return out;
  };
  type Cyl = [number, number, number, number, number];
  const bin = () => ({
    pub: [] as Box[],
    back: [] as Box[],
    walls: [] as Box[],
    seats: [] as Box[],
    seatsRound: [] as Cyl[],
    legs: [] as Cyl[],
    tops: [] as Box[],
    topsRound: [] as Cyl[],
    bars: [] as Box[],
    barTops: [] as Box[],
    sofas: [] as Box[],
    glows: [] as Box[],
    lamps: [] as Cyl[],
  });
  const bins: Record<Region, ReturnType<typeof bin>> = { origo: bin(), edgar: bin(), bakrom: bin() };
  const at = (x: number, z: number) => bins[regionOf(x, z)];

  // ---------- gulv ----------
  const floors = data.floors.map((f) => ({ ...f }));
  // Edgar fortsetter vestover til veggen mot trapperommet (utenfor NB-tegningen)
  floors.push({ k: 'public', x0: -17.3, z0: 10.7, x1: -10.2, z1: 14.5 });
  for (const f of floors)
    for (const [x0, z0, x1, z1, r] of splitRect(f.x0, f.z0, f.x1, f.z1))
      (f.k === 'public' && r !== 'bakrom' ? bins[r].pub : bins.bakrom.back).push([(x0 + x1) / 2, floor + 0.01, (z0 + z1) / 2, x1 - x0, 0.02, z1 - z0]);

  // ---------- vegger ----------
  const wallH = ceiling - y0;
  const wallRects = data.walls.map(([x0, z0, x1, z1]) => [x0, z0, x1, z1] as [number, number, number, number]);
  wallRects.push([-17.4, 10.475, -10.1, 10.725]); // Edgars vestvegg
  // trappene opp til Knausgangen går gjennom lagerrommene her (modellert i wingPlan2.ts)
  const stairZone = (x: number, z: number) => x > -6.2 && x < 10.9 && z > 26.45 && z < 28.8;
  for (const [wx0, wz0, wx1, wz1] of wallRects.filter(([a, b, c, d]) => !stairZone((a + c) / 2, (b + d) / 2)))
    for (const [x0, z0, x1, z1, r] of splitRect(wx0, wz0, wx1, wz1)) {
      const h = r === 'edgar' ? ceilE - y0 : wallH;
      bins[r].walls.push([(x0 + x1) / 2, y0 + h / 2, (z0 + z1) / 2, Math.max(0.05, x1 - x0), h, Math.max(0.05, z1 - z0)]);
    }

  // ---------- Origo (Daglighallen): møbler fra tegningen ----------
  for (const it of data.items) {
    const cx = (it.x0 + it.x1) / 2;
    const cz = (it.z0 + it.z1) / 2;
    const sx = it.x1 - it.x0;
    const sz = it.z1 - it.z0;
    const B = at(cx, cz);
    if (it.c === 'chair') {
      if (it.round) B.seatsRound.push([cx, y0 + 0.23, cz, Math.min(sx, sz) / 2, 0.46]);
      else B.seats.push([cx, y0 + 0.23, cz, sx * 0.92, 0.46, sz * 0.92]);
    } else if (it.c === 'table') {
      if (sx > 1.5 && sz > 1.5) continue; // flaten mellom sofaene, ikke et bord
      if (it.round) B.topsRound.push([cx, y0 + 0.72, cz, Math.min(sx, sz) / 2, 0.04]);
      else B.tops.push([cx, y0 + 0.72, cz, sx, 0.04, sz]);
      B.legs.push([cx, y0 + 0.36, cz, 0.05, 0.72]);
    } else if (it.c === 'high') {
      B.sofas.push([cx, y0 + 0.22, cz, sx, 0.44, sz]); // benker langs veggene
    } else {
      const rects = it.parts?.length ? it.parts : [[it.x0, it.z0, it.x1, it.z1] as [number, number, number, number]];
      if (Math.max(sx, sz) < 1.5) continue; // terskler o.l.
      const isBar = it.x1 < -5; // baren mot sørveggen
      for (const [a0, b0, a1, b1] of rects) {
        if (isBar) {
          B.bars.push([(a0 + a1) / 2, y0 + 0.52, (b0 + b1) / 2, a1 - a0, 1.04, b1 - b0]);
          B.barTops.push([(a0 + a1) / 2, y0 + 1.06, (b0 + b1) / 2, a1 - a0 + 0.04, 0.04, b1 - b0 + 0.04]);
        } else B.sofas.push([(a0 + a1) / 2, y0 + 0.22, (b0 + b1) / 2, a1 - a0, 0.44, b1 - b0]);
      }
    }
  }
  // bakdisk og lyshylle bak baren i Origo
  {
    const O = bins.origo;
    O.bars.push([-9.0, y0 + 0.45, 34.9, 0.5, 0.9, 5.0]);
    O.barTops.push([-9.0, y0 + 0.92, 34.9, 0.55, 0.04, 5.05]);
    O.glows.push([-9.17, y0 + 1.5, 34.9, 0.12, 0.04, 4.8], [-9.17, y0 + 1.95, 34.9, 0.12, 0.04, 4.8]);
  }

  // ---------- Edgar Pub ----------
  {
    const E = bins.edgar;
    // U-formet bar mot nordveggen (tegningen), bartenderen står inne i U-en
    for (const [x0, z0, x1, z1] of [
      [-12.0, 19.6, -11.45, 27.6],
      [-11.45, 19.6, -9.62, 20.15],
      [-11.45, 27.05, -9.62, 27.6],
    ]) {
      E.bars.push([(x0 + x1) / 2, y0 + 0.53, (z0 + z1) / 2, x1 - x0, 1.06, z1 - z0]);
      E.barTops.push([(x0 + x1) / 2, y0 + 1.08, (z0 + z1) / 2, x1 - x0 + 0.06, 0.04, z1 - z0 + 0.06]);
    }
    E.glows.push([-9.68, y0 + 1.45, 23.6, 0.12, 0.04, 6.6], [-9.68, y0 + 1.9, 23.6, 0.12, 0.04, 6.6]);
    // barkrakker langs baren
    for (let z = 20.3; z < 27.0; z += 0.75) E.seatsRound.push([-12.4, y0 + 0.37, z, 0.19, 0.06]), E.legs.push([-12.4, y0 + 0.18, z, 0.03, 0.36]);
    // firerbord i rader (skjønnsmessig)
    for (const x of [-16.1, -14.0, -11.0])
      for (let z = 11.8; z < 37.0; z += 2.4) {
        if (x === -11.0 && z > 18.6 && z < 28.6) continue; // baren
        if (x === -11.0 && z > 33.5) continue; // interntrappa
        E.tops.push([x, y0 + 0.72, z, 0.8, 0.04, 0.8]);
        E.legs.push([x, y0 + 0.36, z, 0.05, 0.72]);
        for (const [dx, dz] of [
          [0.62, 0],
          [-0.62, 0],
          [0, 0.62],
          [0, -0.62],
        ])
          E.seats.push([x + dx, y0 + 0.23, z + dz, 0.42, 0.46, 0.42]);
      }
  }

  // ---------- himlingslys ----------
  for (let x = -8.5; x <= 13; x += 3) for (let z = 30.5; z <= 37.5; z += 3) bins.origo.lamps.push([x, ceiling - 0.03, z, 0.18, 0.03]);
  for (let x = -16.5; x <= -11; x += 2.7) for (let z = 11.5; z <= 37; z += 3) bins.edgar.lamps.push([x, ceilE - 0.03, z, 0.18, 0.03]);

  // ---------- materialer og grupper per lokale ----------
  const M = {
    oak: new THREE.MeshStandardMaterial({ color: '#9a7652', roughness: 0.55 }),
    vinyl: new THREE.MeshStandardMaterial({ color: '#c9c4bb', roughness: 0.8 }),
    wall: new THREE.MeshStandardMaterial({ color: '#e7e2d9', roughness: 0.9 }),
    wood: new THREE.MeshStandardMaterial({ color: '#8a6440', roughness: 0.55 }),
    darkWood: new THREE.MeshStandardMaterial({ color: '#4a2f22', roughness: 0.5 }),
    top: new THREE.MeshStandardMaterial({ color: '#1f1c1a', roughness: 0.3, metalness: 0.25 }),
    black: new THREE.MeshStandardMaterial({ color: '#262528', roughness: 0.6, metalness: 0.2 }),
    seat: new THREE.MeshStandardMaterial({ color: '#7d2a28', roughness: 0.8 }),
    sofa: new THREE.MeshStandardMaterial({ color: '#2f3238', roughness: 0.75 }),
    shelf: glow(new THREE.MeshStandardMaterial({ color: '#3a2a1f', emissive: '#ffb066' }), 0.7, 0.9),
    lamp: glow(new THREE.MeshStandardMaterial({ color: '#fff6e6', emissive: '#ffe9c4' }), 0.6, 2.0),
  };
  const lights: Record<Region, [number, number][]> = {
    origo: [
      [2, 33],
      [10, 34],
    ],
    edgar: [
      [-14, 16],
      [-14, 30],
    ],
    bakrom: [],
  };
  for (const r of ['origo', 'edgar', 'bakrom'] as Region[]) {
    const B = bins[r];
    const g = new THREE.Group();
    g.name = r;
    const boxes = (list: Box[], mat: THREE.Material, round = 0, shadow = true) => {
      if (!list.length) return;
      const m = instBoxes(list, mat, round);
      m.castShadow = shadow;
      g.add(m);
    };
    const cyls = (list: Cyl[], mat: THREE.Material, seg?: number) => list.length && g.add(instCyl(list, mat, seg));
    boxes(B.pub, M.oak, 0, false);
    boxes(B.back, M.vinyl, 0, false);
    boxes(B.walls, M.wall);
    boxes(B.seats, M.seat, 0.04);
    cyls(B.seatsRound, M.seat);
    cyls(B.legs, M.black, 8);
    boxes(B.tops, M.wood);
    cyls(B.topsRound, M.wood, 28);
    boxes(B.bars, M.darkWood);
    boxes(B.barTops, M.top);
    boxes(B.sofas, M.sofa, 0.05);
    boxes(B.glows, M.shelf);
    cyls(B.lamps, M.lamp, 16);
    for (const [x, z] of lights[r]) {
      const l = new THREE.PointLight(0xffd9a8, 6, 16, 2);
      l.userData.glow = { day: 6, night: 24 };
      l.position.set(x, (r === 'edgar' ? ceilE : ceiling) - 0.6, z);
      g.add(l);
    }
    if (r === 'edgar') g.position.y = dyE;
    G.add(g);
  }
  return G;
}
