import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import plan from '../data/nb-plan1.json';

/*
 * Interiøret i nybyggets plan 1 (foajeen/Minglehallen, servering A og B, kiosk, kjøkken,
 * varemottak, trapperom og heissjakter).
 *
 * Møblene er hentet ut av NB plan 1 med tools/extract_nb1.py (hvite flater, klassifisert etter
 * størrelse og form); bare den avledede geometrien ligger i src/data/nb-plan1.json, ikke tegningen.
 * Veggene er lagt inn for hånd etter tegningen: bare de ekte romveggene rundt de offentlige rommene
 * (Minglehallen, servering A og B, kiosken). Bakrommene (kjøkken, skrubb, varemottak, sanitet,
 * garderobe, drift, trapperom T2, heis, el og tele) og de tekniske rommene vises som lukkede blokker,
 * og fasadene er modellert i eksteriøret. (De automatisk uthentede veggene i JSON-fila brukes ikke:
 * de var mest vindusposter, prikker, dørslag og stiplede linjer.)
 *
 * Klasser: chair (stol/sete; nær et langbord blir den barkrakk), table (bord, runde der tegningen
 * er rund), high (langbord/høybord), counter (bar/disk/kjøkkenbenk), podium (båsene),
 * bench (mørke benker).
 */

interface Item {
  c: 'chair' | 'table' | 'high' | 'counter' | 'podium' | 'bench';
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  round?: number;
  parts?: [number, number, number, number][];
}

const data = plan as unknown as { items: Item[] };

/** Romvegger (x0, z0, x1, z1 langs midtlinja), lest av NB plan 1. */
const WALLS: [number, number, number, number][] = [
  // servering A mot Minglehallen, med den brede åpningen mellom båsene
  [4.8, 46.3, 12.2, 46.3],
  [-6.5, 46.3, 0.9, 46.3],
  // kiosken (utleie) mot servering A, med dør
  [12.2, 46.5, 12.2, 51.3],
  [12.2, 52.4, 12.2, 55.45],
  // skilleveggen mellom servering A og B
  [-6.5, 46.5, -6.5, 59.9],
  // trapperom T1 i hjørnet mot Klostergata: vestvegg, sørvegg med dør og østvegg
  [14.7, 42.6, 21.9, 42.6],
  [14.7, 42.6, 14.7, 43.6],
  [14.7, 44.5, 14.7, 46.4],
  [14.7, 46.4, 21.9, 46.4],
];
/** Lukkede blokker for bakrom og tekniske rom (x0, z0, x1, z1), fra gulv til himling. */
export const NB1_BLOCKS: [number, number, number, number][] = [
  [17.8, 46.7, 21.5, 51.8], // nettstasjon
  [16.6, 46.7, 17.8, 47.6], // VVS
  [12.2, 55.45, 14.7, 65.1], // wc, garderobe, ren sone, varemottak (kiosken)
  [-3.2, 55.45, 12.2, 65.1], // kjøkken, skrubb, varemottak, sanitet, drift, heis, el og tele
  [-6.6, 59.9, -3.2, 65.1], // gang, trapperom T2 og el
];
const T1: [number, number, number, number] = [14.7, 42.6, 21.9, 46.4];
const inRect = (x: number, z: number, [x0, z0, x1, z1]: [number, number, number, number], pad = 0) =>
  x > x0 - pad && x < x1 + pad && z > z0 - pad && z < z1 + pad;
const hidden = (x: number, z: number) => NB1_BLOCKS.some((b) => inRect(x, z, b, 0.1)) || inRect(x, z, T1);

export type Box = [number, number, number, number, number, number]; // x, y, z, sx, sy, sz

export function instBoxes(list: Box[], mat: THREE.Material, round = 0) {
  const geo = round > 0 ? new RoundedBoxGeometry(1, 1, 1, 2, round) : new THREE.BoxGeometry(1, 1, 1);
  const im = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
  const m4 = new THREE.Matrix4();
  list.forEach(([x, y, z, sx, sy, sz], i) => im.setMatrixAt(i, m4.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz))));
  im.count = list.length;
  im.castShadow = true;
  im.receiveShadow = true;
  return im;
}

export function instCyl(list: [number, number, number, number, number][], mat: THREE.Material, seg = 20) {
  // x, y (midt), z, radius, høyde
  const im = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, seg), mat, Math.max(1, list.length));
  const m4 = new THREE.Matrix4();
  list.forEach(([x, y, z, r, h], i) => im.setMatrixAt(i, m4.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(r, h, r))));
  im.count = list.length;
  im.castShadow = true;
  im.receiveShadow = true;
  return im;
}

/** Bygger interiøret. `floor` = gulvnivå (plan 1), `ceiling` = himling (undersiden av teglvolumet). */
export function buildNbInterior(floor: number, ceiling: number): THREE.Group {
  const G = new THREE.Group();
  G.name = 'nybygg-plan1';
  const y0 = floor + 0.02;
  const wallH = ceiling - 0.05 - y0;

  // ---------- vegger og lukkede blokker ----------
  const T = 0.2;
  const walls: Box[] = WALLS.map(([x0, z0, x1, z1]) => [(x0 + x1) / 2, y0 + wallH / 2, (z0 + z1) / 2, Math.abs(x1 - x0) + T, wallH, Math.abs(z1 - z0) + T]);
  G.add(instBoxes(walls, new THREE.MeshStandardMaterial({ color: '#e7e2d9', roughness: 0.9 })));
  const blocks: Box[] = NB1_BLOCKS.map(([x0, z0, x1, z1]) => [(x0 + x1) / 2, y0 + wallH / 2, (z0 + z1) / 2, x1 - x0, wallH, z1 - z0]);
  G.add(instBoxes(blocks, new THREE.MeshStandardMaterial({ color: '#b9b4ac', roughness: 0.9 })));

  // ---------- møbler ----------
  const wood = new THREE.MeshStandardMaterial({ color: '#9a7350', roughness: 0.6 });
  const darkWood = new THREE.MeshStandardMaterial({ color: '#5a3f2c', roughness: 0.6 });
  const black = new THREE.MeshStandardMaterial({ color: '#262528', roughness: 0.6, metalness: 0.2 });
  const seatMat = new THREE.MeshStandardMaterial({ color: '#7d2a28', roughness: 0.8 }); // stoler/seter (Samfundet-rødt)
  const counterMat = new THREE.MeshStandardMaterial({ color: '#e9e4da', roughness: 0.5 });
  const counterTop = new THREE.MeshStandardMaterial({ color: '#2e2c2a', roughness: 0.35, metalness: 0.2 });
  const podiumMat = new THREE.MeshStandardMaterial({ color: '#b48a62', roughness: 0.7 });
  const benchMat = new THREE.MeshStandardMaterial({ color: '#3a3836', roughness: 0.8 });

  const highs = data.items.filter((i) => i.c === 'high');
  const nearHigh = (cx: number, cz: number) =>
    highs.some((h) => cx > h.x0 - 0.9 && cx < h.x1 + 0.9 && cz > h.z0 - 0.9 && cz < h.z1 + 0.9);

  const seats: Box[] = [];
  const seatsRound: [number, number, number, number, number][] = [];
  const stools: [number, number, number, number, number][] = [];
  const legs: [number, number, number, number, number][] = [];
  const tops: Box[] = [];
  const topsRound: [number, number, number, number, number][] = [];
  const highTops: Box[] = [];
  const counters: Box[] = [];
  const counterTops: Box[] = [];
  const podiums: Box[] = [];
  const benches: Box[] = [];

  for (const it of data.items) {
    const cx = (it.x0 + it.x1) / 2;
    const cz = (it.z0 + it.z1) / 2;
    if (hidden(cx, cz)) continue; // inne i bakrommene eller trapperommet
    const sx = it.x1 - it.x0;
    const sz = it.z1 - it.z0;
    switch (it.c) {
      case 'chair': {
        if (nearHigh(cx, cz)) {
          // barkrakk ved langbordene
          const r = Math.min(sx, sz) * 0.42;
          stools.push([cx, y0 + 0.74, cz, r, 0.06]);
          legs.push([cx, y0 + 0.37, cz, 0.03, 0.74]);
        } else if (it.round) {
          seatsRound.push([cx, y0 + 0.23, cz, Math.min(sx, sz) / 2, 0.46]);
        } else {
          seats.push([cx, y0 + 0.23, cz, sx * 0.92, 0.46, sz * 0.92]);
        }
        break;
      }
      case 'table': {
        if (it.round) topsRound.push([cx, y0 + 0.72, cz, Math.min(sx, sz) / 2, 0.04]);
        else tops.push([cx, y0 + 0.72, cz, sx, 0.04, sz]);
        legs.push([cx, y0 + 0.36, cz, 0.05, 0.72]);
        break;
      }
      case 'high': {
        highTops.push([cx, y0 + 1.04, cz, sx, 0.05, sz]);
        const along = sx > sz;
        for (const f of [-0.35, 0.35]) legs.push([cx + (along ? f * sx : 0), y0 + 0.52, cz + (along ? 0 : f * sz), 0.05, 1.04]);
        break;
      }
      case 'counter': {
        const rects = it.parts?.length ? it.parts : [[it.x0, it.z0, it.x1, it.z1] as [number, number, number, number]];
        const h = sx * sz > 6 ? 1.05 : 0.9; // baren høyere enn kjøkkenbenker
        for (const [a0, b0, a1, b1] of rects) {
          counters.push([(a0 + a1) / 2, y0 + (h - 0.04) / 2, (b0 + b1) / 2, a1 - a0, h - 0.04, b1 - b0]);
          counterTops.push([(a0 + a1) / 2, y0 + h - 0.02, (b0 + b1) / 2, a1 - a0 + 0.02, 0.04, b1 - b0 + 0.02]);
        }
        break;
      }
      case 'podium': {
        const rects = it.parts?.length ? it.parts : [[it.x0, it.z0, it.x1, it.z1] as [number, number, number, number]];
        for (const [a0, b0, a1, b1] of rects) podiums.push([(a0 + a1) / 2, y0 + 0.06, (b0 + b1) / 2, a1 - a0, 0.12, b1 - b0]);
        break;
      }
      case 'bench':
        benches.push([cx, y0 + 0.22, cz, sx, 0.44, sz]);
        break;
    }
  }
  G.add(
    instBoxes(seats, seatMat, 0.04),
    instCyl(seatsRound, seatMat),
    instCyl(stools, black),
    instCyl(legs, black, 8),
    instBoxes(tops, wood),
    instCyl(topsRound, wood, 28),
    instBoxes(highTops, darkWood),
    instBoxes(counters, counterMat),
    instBoxes(counterTops, counterTop),
    instBoxes(podiums, podiumMat),
    instBoxes(benches, benchMat, 0.03),
  );

  // ---------- trapperom og heissjakter ----------
  {
    const stairMat = new THREE.MeshStandardMaterial({ color: '#b9b4ab', roughness: 0.8 });
    const steps: Box[] = [];
    // T1 (nordvest): to løp opp mot neste etasje, lest av tegningen (T2 ligger i bakromsblokka)
    for (const [xa, xb, za, zb] of [[15.2, 18.0, 43.0, 46.0]] as const) {
      const n = 12;
      const rise = (ceiling - y0) / 2 / n;
      for (let k = 0; k < n; k++) {
        const z = za + ((zb - za) * (k + 0.5)) / n;
        steps.push([(xa + xb) / 2, y0 + (k + 1) * rise / 2, z, xb - xa, (k + 1) * rise, (zb - za) / n]);
      }
    }
    G.add(instBoxes(steps, stairMat));
    const shaft = new THREE.MeshStandardMaterial({ color: '#4a4b4e', roughness: 0.6, metalness: 0.3 });
    // heisen i servering B (heis 120 ligger i bakromsblokka)
    for (const [xa, xb, za, zb] of [[-14.0, -11.3, 46.6, 48.2]] as const) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(xb - xa, ceiling - y0 - 0.05, zb - za), shaft);
      b.position.set((xa + xb) / 2, (y0 + ceiling - 0.05) / 2, (za + zb) / 2);
      G.add(b);
    }
  }

  // ---------- himlingslys og lys inne ----------
  {
    const disc = new THREE.MeshStandardMaterial({ color: '#fff6e6', emissive: '#ffe9c4' });
    disc.userData.glow = { day: 0.6, night: 2.0 };
    disc.emissiveIntensity = 0.6;
    const lamps: [number, number, number, number, number][] = [];
    // bare under nybyggets himling (foajeen har høyt tak), og ikke over bakrommene
    for (let x = -14; x <= 20; x += 3.5) for (let z = 48.5; z <= 63; z += 3.5) if (!hidden(x, z)) lamps.push([x, ceiling - 0.03, z, 0.18, 0.03]);
    G.add(instCyl(lamps, disc, 16));
    for (const [x, z] of [
      [5, 42],
      [3, 51],
      [-10, 55],
      [15, 55],
    ] as const) {
      const l = new THREE.PointLight(0xffd9a8, 6, 16, 2);
      l.userData.glow = { day: 6, night: 28 };
      l.position.set(x, ceiling - 0.6, z);
      G.add(l);
    }
  }
  return G;
}
