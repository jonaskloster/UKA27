import * as THREE from 'three';
import type { Building, Massing, Point2 } from '../data/types';
import * as T from './textures';
import { buildRotunda, glow, plasterBump, type Cover } from './rotunda';
import { buildFacades, type FEdge, type FOpening } from './facade';
import { terrainHeight, terrainMesh, type HeightFn } from './terrain';
import { distToStreet } from '../data/streets';
import { buildNewBuilding, NB_INSET, NB_LEVELS } from './newbuilding';
import { GANG, gangToWorld, gangWallAt } from './gangen';
import { buildWingInterior } from './wingInterior';
import { ORIGO, ORIGO_DOORS } from './origo';
import { buildWingPlan2, KNAUS_STAIRS, rundgangSlabHole, RUNDGANG_STAIRWELL, stairHole, WING2 } from './wingPlan2';
import { buildVenueInteriors } from './venueInteriors';

/*
 * Eksteriøret, basert på massevolumene i building.json og bilder av huset.
 * Orientering i modellen: +x = nord, +z = øst, −z = vest (Elgeseter gate), −x = sør.
 *  - Rundbygget: rød puss, nesten flatt mørkt tak med bredt utstikk og hvit gesims,
 *    rektangulære vinduer øverst, gittervinduer i midten, små ventiler under,
 *    inngangsparti mot vest og to lave sidepaviljonger.
 *  - Fløyen: høye hvite vinduer i to rader, Lyche-arkaden mot sør (3,6 m ut, ett stripete
 *    tønnehvelv per bue), mørkt valmtak.
 *  - Glasstrappetårnet (kom senere): bare trapper inni, mellom rundbygget og fløyens gavl,
 *    med den sorte inngangsboksen sør for seg og inngangen mot Elgeseter gate.
 *  - Nybygget: perforert teglfasade med ornamentvinduer, inntrukket glassfasade
 *    på søyler, rødt volum på taket.
 */

// ---------------------------------------------------------------------------
// Geometrihjelpere
// ---------------------------------------------------------------------------

function signedArea(p: Point2[]) {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const [x0, z0] = p[i];
    const [x1, z1] = p[(i + 1) % p.length];
    a += x0 * z1 - x1 * z0;
  }
  return a / 2;
}

function outwardNormals(p: Point2[]): Point2[] {
  const ccw = signedArea(p) > 0;
  return p.map((a, i) => {
    const b = p[(i + 1) % p.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const l = Math.hypot(dx, dz) || 1;
    return ccw ? [dz / l, -dx / l] : [-dz / l, dx / l];
  });
}

/** Parallellforskyv polygonet d meter utover (negativ = innover), med gjæring. */
export function offsetPolygon(p: Point2[], d: number): Point2[] {
  const n = outwardNormals(p);
  return p.map((v, i) => {
    const n0 = n[(i - 1 + p.length) % p.length];
    const n1 = n[i];
    const mx = n0[0] + n1[0];
    const mz = n0[1] + n1[1];
    const dot = n0[0] * n1[0] + n0[1] * n1[1];
    const k = Math.min(3, 1 / Math.max(0.3, (1 + dot) / 2));
    const ml = Math.hypot(mx, mz) || 1;
    return [v[0] + (mx / ml) * d * Math.sqrt(k), v[1] + (mz / ml) * d * Math.sqrt(k)];
  });
}

/** Forskyv hver kant med sin egen avstand (utover positiv), hjørnene løses som skjæringspunkter. */
function offsetVar(p: Point2[], dist: number[]): Point2[] {
  const n = outwardNormals(p);
  return p.map((v, i) => {
    const j = (i - 1 + p.length) % p.length;
    const [ax, az] = n[j];
    const [bx, bz] = n[i];
    const d0 = dist[j];
    const d1 = dist[i];
    const det = ax * bz - az * bx;
    if (Math.abs(det) < 0.05) return [v[0] + bx * d1, v[1] + bz * d1];
    const x = (d0 * bz - az * d1) / det;
    const z = (ax * d1 - d0 * bx) / det;
    const l = Math.hypot(x, z);
    const max = 3 * Math.max(Math.abs(d0), Math.abs(d1));
    return l > max ? [v[0] + (x / l) * max, v[1] + (z / l) * max] : [v[0] + x, v[1] + z];
  });
}

const glowMat = glow;

/** Vegger kant for kant (kanter med skip = true utelates), forskjøvet dist meter utover. */
function edgeWalls(o: Point2[], skip: boolean[], dist: number, y0: number, y1: number, mat: THREE.Material) {
  const p = offsetVar(o, o.map((_, i) => (skip[i] ? 0 : dist)));
  const n = outwardNormals(o);
  const pos: number[] = [];
  const uv: number[] = [];
  let run = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i];
    const b = p[(i + 1) % p.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (skip[i] || len < 1e-4) {
      run += len;
      continue;
    }
    // vinding slik at flaten vender ut (langs kantnormalen)
    const [nx, nz] = n[i];
    const ex = b[0] - a[0];
    const ez = b[1] - a[1];
    const flip = ex * nz - ez * nx < 0; // (B−A)×(C−A) har horisontal normal (−ez, ex); snu hvis den peker inn
    const A = [a[0], y0, a[1]];
    const B = [b[0], y0, b[1]];
    const Cc = [b[0], y1, b[1]];
    const D = [a[0], y1, a[1]];
    const tri = flip ? [A, Cc, B, A, D, Cc] : [A, B, Cc, A, Cc, D];
    for (const v of tri) pos.push(...v);
    const u0 = run;
    const u1 = run + len;
    const uvA = [u0, y0];
    const uvB = [u1, y0];
    const uvC = [u1, y1];
    const uvD = [u0, y1];
    const tuv = flip ? [uvA, uvC, uvB, uvA, uvD, uvC] : [uvA, uvB, uvC, uvA, uvC, uvD];
    for (const t of tuv) uv.push(...t);
    run += len;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, mat);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

const shapeOf = (p: Point2[]) => new THREE.Shape(p.map(([x, z]) => new THREE.Vector2(x, -z)));

function prism(p: Point2[] | THREE.Shape, y0: number, y1: number, mats: THREE.Material | THREE.Material[]) {
  const g = new THREE.ExtrudeGeometry(p instanceof THREE.Shape ? p : shapeOf(p), { depth: y1 - y0, bevelEnabled: false, curveSegments: 48 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0, 0);
  const m = new THREE.Mesh(g, mats);
  m.castShadow = m.receiveShadow = true;
  return m;
}

function pointInPolygon([x, z]: Point2, poly: Point2[]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

function rng(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Plassering av en flat ting (vindu, ornament) på en fasade. yaw: retningen den vender ut. */
interface Put {
  x: number;
  y: number;
  z: number;
  yaw: number;
  w: number;
  h: number;
  d?: number;
}

const yawOf = (nx: number, nz: number) => Math.atan2(nx, nz);

function instanced(list: Put[], geo: THREE.BufferGeometry, mat: THREE.Material, depth = 1) {
  const im = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
  const o = new THREE.Object3D();
  list.forEach((p, i) => {
    o.position.set(p.x, p.y, p.z);
    o.rotation.set(0, p.yaw, 0);
    o.scale.set(p.w, p.h, p.d ?? depth);
    o.updateMatrix();
    im.setMatrixAt(i, o.matrix);
  });
  im.count = list.length;
  im.castShadow = true;
  im.receiveShadow = true;
  return im;
}

// ---------------------------------------------------------------------------
// Materialer
// ---------------------------------------------------------------------------

/** Opplyst vindu: varm tekstur som også gløder om kvelden. */
function litWin(map: THREE.Texture) {
  return glow(new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, roughness: 0.35 }), 0, 0.9);
}

function materials() {
  const tex = (t: THREE.Texture, rx: number, ry: number) => {
    const c = t.clone();
    c.repeat.set(rx, ry);
    c.needsUpdate = true;
    return c;
  };
  const plasterTex = T.plaster('#b9382c', 17);
  const roofTex = T.roofSeams();
  const brick = T.brickLattice();
  const warm = T.warmInterior();
  return {
    redCyl: new THREE.MeshStandardMaterial({ color: '#cfc2bc', map: tex(plasterTex, 18, 4), roughness: 0.9 }),
    redExt: new THREE.MeshStandardMaterial({ color: '#cfc2bc', map: tex(plasterTex, 0.25, 0.25), roughness: 0.9 }),
    inner: new THREE.MeshStandardMaterial({ color: '#ddd6cc', roughness: 1, side: THREE.BackSide }),
    plinth: new THREE.MeshStandardMaterial({ color: '#4a4542', roughness: 0.9 }),
    roofDark: new THREE.MeshStandardMaterial({ color: '#7a7a7a', map: tex(roofTex, 0.3, 0.3), roughness: 0.6, metalness: 0.2, side: THREE.DoubleSide }),
    roofCone: new THREE.MeshStandardMaterial({ color: '#5a5a5a', map: tex(roofTex, 24, 1), roughness: 0.6, metalness: 0.2 }),
    roofFlat: new THREE.MeshStandardMaterial({ color: '#3a3a3c', roughness: 0.95 }),
    white: new THREE.MeshStandardMaterial({ color: '#f2ede4', roughness: 0.6 }),
    cream: new THREE.MeshStandardMaterial({ color: '#efe3c8', roughness: 0.8, side: THREE.DoubleSide }),
    dark: new THREE.MeshStandardMaterial({ color: '#2b2b2c', roughness: 0.8 }),
    eaveDark: new THREE.MeshStandardMaterial({ color: '#3a2a24', roughness: 0.8 }),
    pipe: new THREE.MeshStandardMaterial({ color: '#3c3f44', roughness: 0.5, metalness: 0.5 }),
    brick: new THREE.MeshStandardMaterial({ map: tex(brick, 1 / 2.4, 1 / 2.4), roughness: 0.95 }),
    redSmooth: new THREE.MeshStandardMaterial({ color: '#a6402e', roughness: 0.75 }),
    concrete: new THREE.MeshStandardMaterial({ color: '#cfc9c0', roughness: 0.85 }),
    winRot: new THREE.MeshStandardMaterial({ map: T.windowCased(2, 2, true, false, 3), roughness: 0.35 }),
    winRotLit: new THREE.MeshStandardMaterial({ map: T.windowCased(2, 2, true, true, 4), roughness: 0.35 }),
    winUpper: new THREE.MeshStandardMaterial({ map: T.windowCased(2, 3, true, false, 5), roughness: 0.35 }),
    winUpperLit: litWin(T.windowCased(2, 3, true, true, 6)),
    winLower: new THREE.MeshStandardMaterial({ map: T.windowCased(2, 2, false, false, 7), roughness: 0.35 }),
    winLowerLit: litWin(T.windowCased(2, 2, false, true, 8)),
    winLattice: new THREE.MeshStandardMaterial({ map: T.windowLattice(), roughness: 0.5 }),
    winArch: new THREE.MeshStandardMaterial({ map: T.windowArch(), roughness: 0.3, alphaTest: 0.5, side: THREE.DoubleSide }),
    balust: new THREE.MeshStandardMaterial({ map: T.balusters(), roughness: 0.7 }),
    diamond: new THREE.MeshStandardMaterial({ map: T.diamond(), alphaTest: 0.5, roughness: 0.9 }),
    vent: new THREE.MeshStandardMaterial({ color: '#111214', roughness: 0.9 }),
    awning: new THREE.MeshStandardMaterial({ map: T.awning(), roughness: 0.85, side: THREE.DoubleSide }),
    nested: new THREE.MeshStandardMaterial({ map: T.nestedSquares(), roughness: 0.9 }),
    narrow: glow(new THREE.MeshStandardMaterial({ color: '#2b2622', emissive: '#ffb066', roughness: 0.3 }), 0.12, 1.0),
    warm: glow(new THREE.MeshStandardMaterial({ map: warm, emissive: 0xffffff, emissiveMap: warm, roughness: 0.4 }), 0.6, 1.6),
    lamp: glow(new THREE.MeshStandardMaterial({ color: '#fff4dc', emissive: '#ffe0a8' }), 0.6, 2.2),
  };
}
type Mats = ReturnType<typeof materials>;

/** Glassvolum med sprosser og et varmt lys innenfor (glassgården). */
function glassVolume(outline: Point2[], y0: number, y1: number, tint: string, glowAmt: number) {
  const g = new THREE.Group();
  const grid = T.glassGrid(4, 6, tint);
  grid.repeat.set(1 / 4, 1 / 6);
  const glass = new THREE.MeshStandardMaterial({ map: grid, transparent: true, depthWrite: false, roughness: 0.08, metalness: 0.3, side: THREE.DoubleSide });
  const shell = prism(outline, y0, y1, [new THREE.MeshStandardMaterial({ color: '#202225', roughness: 0.7 }), glass]);
  shell.castShadow = false;
  g.add(shell);
  const core = prism(offsetPolygon(outline, -0.7), y0, y1 - 0.3, glowMat(new THREE.MeshStandardMaterial({ color: '#b86a52', emissive: '#ff9a5c', roughness: 0.9 }), glowAmt, glowAmt * 3));
  g.add(core);
  return g;
}


/**
 * Glassforbindelsen (foajeen med vindeltrappa) mellom fløyen og nybygget, etter NB plan 1 og bildet
 * fra sør: gardinvegg i mørkt, speilende glass med svarte sprosser mot sør og nord, dører i
 * bakkenivå («PARKINNGANGEN» mot sør), flatt tak litt under fløyens gesims. Under søyleetasjen går
 * foajeen inn under teglvolumet; over den bare fram til teglvolumets vestside (`zBrick`).
 */
function glassLink(m: Massing, zBrick: number, brickUnder: number, floorY: number, M: Mats) {
  const G = new THREE.Group();
  G.name = 'glassforbindelse';
  const xs = m.outline!.map((p) => p[0]);
  const zs = m.outline!.map((p) => p[1]);
  const x0 = Math.min(...xs); // sør
  const x1 = Math.max(...xs); // nord
  const z0 = Math.min(...zs); // fløyens østvegg
  const z1 = Math.max(...zs); // inn under teglvolumet
  const zU = Math.min(z1, zBrick); // øvre del slutter ved teglvolumet
  const top = m.eave;
  const g = terrainHeight(x0 - 1, (z0 + z1) / 2); // bakken foran
  const steel = new THREE.MeshStandardMaterial({ color: '#1b1d20', roughness: 0.45, metalness: 0.6 });
  // mørkt, men gjennomsiktig nok til at foajeen (Minglehallen) synes utenfra
  const glassMat = new THREE.MeshStandardMaterial({ color: '#22303a', roughness: 0.04, metalness: 0.45, transparent: true, opacity: 0.38, envMapIntensity: 1.4, depthWrite: false, side: THREE.DoubleSide });
  const bars: [number, number, number, number, number, number][] = []; // x, y, z, sx, sy, sz
  // en fasade langs z ved x = xf: nedre del z0..z1 (opp til teglvolumet), øvre del z0..zU
  for (const [xf, out] of [[x0, -1], [x1, 1]] as const) {
    const fx = xf + out * 0.04;
    for (const [za, zb, ya, yb] of [[z0, z1, g - 0.3, brickUnder], [z0, zU, brickUnder, top]] as const) {
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(zb - za, yb - ya), glassMat);
      pane.position.set(xf, (ya + yb) / 2, (za + zb) / 2);
      pane.rotation.y = Math.PI / 2;
      pane.renderOrder = 2;
      G.add(pane);
      const n = Math.max(2, Math.round((zb - za) / 1.35));
      for (let k = 0; k <= n; k++) bars.push([fx, (ya + yb) / 2, za + ((zb - za) * k) / n, 0.2, yb - ya, 0.09]);
    }
    for (const y of [g + 2.6, 4.3, brickUnder, 8.1, top - 0.1]) {
      const zb = y > brickUnder + 0.01 ? zU : z1;
      bars.push([fx, y, (z0 + zb) / 2, 0.2, y === top - 0.1 ? 0.3 : 0.09, zb - z0]);
    }
  }
  // tak og gulv (gulvet dekker også «gropa» i terrenget inne i bygget)
  const roof = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 + 0.3, 0.4, zU - z0), steel);
  roof.position.set((x0 + x1) / 2, top + 0.15, (z0 + zU) / 2);
  roof.castShadow = true;
  // Foajeen ligger på nybyggets plan 1 (floorY). Dørene står i bakkenivå, med trapp innenfor:
  // mot sør over hele bredden, mot nord i inngangen fra Klostergata (NB plan 1, rom 105).
  const gN = terrainHeight(x1 + 1, z0 + 2.2);
  const stepsIn = (gy: number) => Math.max(1, Math.round((floorY - gy) / 0.17));
  const nS = stepsIn(g);
  const nN = stepsIn(gN);
  const TR = 0.32;
  const lenS = nS * TR;
  const lenN = nN * TR;
  const zNorth1 = z0 + 4.3; // trappa i inngangen fra Klostergata
  const floorMat = new THREE.MeshStandardMaterial({ color: '#bdb6aa', roughness: 0.6 });
  const stepMat = new THREE.MeshStandardMaterial({ color: '#a9a39a', roughness: 0.8 });
  const slab = (xa: number, xb: number, za: number, zb: number) => {
    const f = new THREE.Mesh(new THREE.BoxGeometry(xb - xa, floorY + 0.02 - (g - 0.4), zb - za), floorMat);
    f.position.set((xa + xb) / 2, (floorY + 0.02 + g - 0.4) / 2, (za + zb) / 2);
    f.receiveShadow = true;
    G.add(f);
  };
  slab(x0 + lenS, x1 - lenN, z0, zNorth1);
  slab(x0 + lenS, x1, zNorth1, z1);
  for (let k = 0; k < nS; k++) {
    const top = g + ((k + 1) * (floorY - g)) / nS;
    const st = new THREE.Mesh(new THREE.BoxGeometry(TR, top - (g - 0.4), z1 - z0), stepMat);
    st.position.set(x0 + (k + 0.5) * TR, (top + g - 0.4) / 2, (z0 + z1) / 2);
    st.receiveShadow = true;
    G.add(st);
  }
  for (let k = 0; k < nN; k++) {
    const top = gN + ((k + 1) * (floorY - gN)) / nN;
    const st = new THREE.Mesh(new THREE.BoxGeometry(TR, top - (gN - 0.4), zNorth1 - z0), stepMat);
    st.position.set(x1 - (k + 0.5) * TR, (top + gN - 0.4) / 2, (z0 + zNorth1) / 2);
    st.receiveShadow = true;
    G.add(st);
  }
  G.add(roof);
  // dører: tre dobbeltdører mot sør (den første med «PARKINNGANGEN»), én mot nord
  const doorGlass = new THREE.MeshStandardMaterial({ color: '#2a3a40', roughness: 0.04, metalness: 0.4, envMapIntensity: 2.4 });
  const signTex = (() => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 72;
    const t2 = c.getContext('2d')!;
    t2.fillStyle = '#16181b';
    t2.fillRect(0, 0, 512, 72);
    t2.fillStyle = '#f2f0ea';
    t2.font = '700 40px "Helvetica Neue", Arial, sans-serif';
    t2.textAlign = 'center';
    t2.fillText('PARKINNGANGEN', 256, 50);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  // mot sør tre dobbeltdører (bildet fra gata): «PARKINNGANGEN», én til, og én under teglvolumet
  for (const [xf, out, zc, sign] of [[x0, -1, z0 + 1.65, true], [x0, -1, z0 + 4.2, false], [x0, -1, z0 + 6.35, false], [x1, 1, z0 + 2.2, false]] as const) {
    const gd = out < 0 ? g : gN;
    const fx = xf + out * 0.1;
    const dg = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.45), doorGlass);
    dg.position.set(xf + out * 0.02, gd + 1.22, zc);
    dg.rotation.y = out < 0 ? -Math.PI / 2 : Math.PI / 2;
    G.add(dg);
    for (const dz of [-1.1, 0, 1.1]) bars.push([fx, gd + 1.25, zc + dz, 0.12, 2.5, 0.1]);
    for (const dz of [-0.15, 0.15]) {
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.8, 0.035), M.pipe);
      h.position.set(xf + out * 0.16, gd + 1.1, zc + dz);
      G.add(h);
    }
    if (sign) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.27), new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.5 }));
      p.position.set(xf + out * 0.13, gd + 2.05, zc);
      p.rotation.y = -Math.PI / 2;
      G.add(p);
    }
  }
  {
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), steel, bars.length);
    bars.forEach(([x, y, z, sx, sy, sz], i) => im.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz))));
    im.castShadow = true;
    G.add(im);
  }
  // hvit vindeltrapp (NB plan 1: ved x ≈ 9,5, z ≈ 40,7)
  {
    const cx = Math.min(x1 - 2.5, 9.5);
    const cz = (z0 + zU) / 2;
    const R = 1.7;
    const white = new THREE.MeshStandardMaterial({ color: '#efece6', roughness: 0.5 });
    const rise = 0.19;
    const steps = Math.floor((brickUnder + 2.6 - floorY) / rise);
    const tread = new THREE.InstancedMesh(new THREE.BoxGeometry(R - 0.15, 0.05, 0.42), white, steps);
    const o3 = new THREE.Object3D();
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k < steps; k++) {
      const a = k * 0.42;
      const y = floorY + (k + 1) * rise;
      o3.position.set(cx + Math.cos(a) * (R / 2 + 0.05), y, cz + Math.sin(a) * (R / 2 + 0.05));
      o3.rotation.set(0, -a, 0);
      o3.updateMatrix();
      tread.setMatrixAt(k, o3.matrix);
      pts.push(new THREE.Vector3(cx + Math.cos(a) * R, y - 0.1, cz + Math.sin(a) * R));
    }
    G.add(tread);
    G.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), steps * 3, 0.13, 6), white));
    G.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => p.clone().setY(p.y + 1.0))), steps * 3, 0.03, 6), M.pipe));
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, steps * rise + 1, 10), white);
    core.position.set(cx, floorY + (steps * rise + 1) / 2, cz);
    G.add(core);
  }
  // varmt lys inne (kveld) – svakt om dagen
  for (const z of [z0 + 2, z1 - 2]) {
    const l = new THREE.PointLight(0xffc488, 1, 16, 2);
    l.userData.glow = { day: 1, night: 30 };
    l.position.set((x0 + x1) / 2 - 6, top - 2, z);
    G.add(l);
  }
  return G;
}

function segDist(p: Point2, a: Point2, b: Point2) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const l2 = dx * dx + dz * dz || 1e-9;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz);
}

// ---------------------------------------------------------------------------
// Glasstrappetårnet
// ---------------------------------------------------------------------------

function stairTower(m: Massing, M: Mats) {
  // Glasstrappetårnet i hjørnet mellom rotunden og fløyens gavl (kom etter resten av huset).
  // Sørfasaden står i flukt med fløyens sørfasade, vestfasaden vender mot Elgeseter gate og
  // nordsiden følger rotundaveggen (omrisset i building.json). Mørkt, speilende glass i store
  // ruter; inni bare en ståltrapp der løpene går øst–vest, parallelt med fasaden.
  const G = new THREE.Group();
  const o = m.outline!;
  const x0 = o[0][0]; // sørfasaden (i flukt med fløyen)
  const z0 = o[0][1]; // vestfasaden
  const xW = o[1][0]; // der vestfasaden møter rotunden
  const z1 = o[o.length - 1][1]; // fløyens gavl
  const top = m.eave;
  const baseTop = 0.35;
  const steel = new THREE.MeshStandardMaterial({ color: '#1a1c1f', roughness: 0.45, metalness: 0.6 });
  const glassMat = new THREE.MeshStandardMaterial({ color: '#0e151b', roughness: 0.03, metalness: 0.85, transparent: true, opacity: 0.84, envMapIntensity: 2.8, depthWrite: false, side: THREE.DoubleSide });
  const faces = [
    { a: new THREE.Vector3(xW, 0, z0), b: new THREE.Vector3(x0, 0, z0), n: new THREE.Vector3(0, 0, -1), step: 1.2 }, // vest
    { a: new THREE.Vector3(x0, 0, z0), b: new THREE.Vector3(x0, 0, z1), n: new THREE.Vector3(-1, 0, 0), step: 1.07 }, // sør
  ];
  const transoms = [baseTop, 3.6, 6.4, top - 1.3, top - 0.05];
  const bars: { p: THREE.Vector3; s: THREE.Vector3; yaw: number }[] = [];
  const stone = new THREE.MeshStandardMaterial({ color: '#8f8a83', roughness: 0.9 });
  for (const f of faces) {
    const len = f.a.distanceTo(f.b);
    const dir = f.b.clone().sub(f.a).normalize();
    const yaw = Math.atan2(f.n.x, f.n.z);
    const mid = f.a.clone().add(f.b).multiplyScalar(0.5);
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(len, top - baseTop), glassMat);
    pane.position.copy(mid).setY((baseTop + top) / 2);
    pane.rotation.y = yaw;
    pane.renderOrder = 2;
    G.add(pane);
    // steinsokkel under glasset
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(len, baseTop - m.base, 0.4), stone);
    plinth.position.copy(mid).addScaledVector(f.n, -0.15).setY((baseTop + m.base) / 2);
    plinth.rotation.y = yaw;
    plinth.receiveShadow = true;
    G.add(plinth);
    const nCol = Math.max(2, Math.round(len / f.step));
    for (let k = 0; k <= nCol; k++) {
      const p = f.a.clone().addScaledVector(dir, (k * len) / nCol).addScaledVector(f.n, 0.06);
      bars.push({ p: p.setY((baseTop + top) / 2), s: new THREE.Vector3(0.09, top - baseTop, 0.22), yaw });
    }
    for (const y of transoms) {
      const p = mid.clone().addScaledVector(f.n, 0.06).setY(y);
      bars.push({ p, s: new THREE.Vector3(len + 0.1, y === top - 0.05 ? 0.3 : 0.09, 0.2), yaw });
    }
  }
  {
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), steel, bars.length);
    const o3 = new THREE.Object3D();
    bars.forEach((b, i) => {
      o3.position.copy(b.p);
      o3.rotation.set(0, b.yaw, 0);
      o3.scale.copy(b.s);
      o3.updateMatrix();
      im.setMatrixAt(i, o3.matrix);
    });
    im.castShadow = true;
    G.add(im);
  }
  // flatt tak og gulv etter omrisset (nordkanten følger rotunden)
  const roof = prism(offsetPolygon(o, 0.25), top, top + 0.4, steel);
  roof.castShadow = true;
  G.add(roof, prism(o, 0.2, baseTop, new THREE.MeshStandardMaterial({ color: '#7d7a74', roughness: 0.9 })));

  // ståltrapp: løpene går øst–vest langs sørglasset, i vestre del av tårnet
  const stairGrey = new THREE.MeshStandardMaterial({ color: '#5f6367', roughness: 0.5, metalness: 0.6 });
  const railGlass = new THREE.MeshStandardMaterial({ color: '#cfe0e8', roughness: 0.05, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide });
  const levels = [baseTop, 2.4, 5.5, top - 0.9]; // U1 → plan 1 → plan 2 → plan 3
  const za = z0 + 1.45; // vestenden av løpene
  const zb = za + 3.3; // østenden
  const xs = [x0 + 1.0, x0 + 2.3]; // ytre løp (mot sørglasset) og indre løp
  const treads: THREE.Vector3[] = [];
  for (let i = 0; i < levels.length - 1; i++) {
    const ya = levels[i];
    const yb = levels[i + 1];
    const mid = (ya + yb) / 2;
    for (const [yFrom, yTo, x, east] of [[ya, mid, xs[0], true], [mid, yb, xs[1], false]] as const) {
      const zFrom = east ? za : zb;
      const zTo = east ? zb : za;
      const run = Math.abs(zTo - zFrom);
      const rise = yTo - yFrom;
      const n = Math.max(6, Math.round(rise / 0.18));
      for (let k = 0; k < n; k++) treads.push(new THREE.Vector3(x, yFrom + rise * ((k + 1) / n) - 0.02, zFrom + (zTo - zFrom) * ((k + 0.5) / n)));
      const len = Math.hypot(run, rise);
      const tilt = Math.atan2(rise, run) * (east ? -1 : 1);
      const at = (dx: number, dy: number, mesh: THREE.Mesh) => {
        mesh.position.set(x + dx, (yFrom + yTo) / 2 + dy, (zFrom + zTo) / 2);
        mesh.rotation.x = tilt;
        G.add(mesh);
      };
      for (const dx of [-0.6, 0.6]) at(dx, -0.1, new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.32, len), stairGrey));
      at(-0.62, 0.5, new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.95, len), railGlass));
      at(-0.62, 0.98, new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, len), stairGrey));
    }
    for (const [z, y] of [[zb + 0.65, mid], [za - 0.65, yb]] as const) {
      const land = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.18, 1.3), stairGrey);
      land.position.set(x0 + 1.65, y - 0.09, z);
      land.receiveShadow = true;
      G.add(land);
    }
  }
  {
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1.15, 0.05, 0.3), stairGrey, treads.length);
    treads.forEach((p, i) => im.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x, p.y, p.z)));
    im.castShadow = true;
    G.add(im);
  }
  const cxT = x0 + 1.65;
  const czT = (za + zb) / 2;
  for (const y of [3.4, 6.3, top - 0.45]) {
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.05, 16), M.lamp);
    l.position.set(cxT, y, czT);
    G.add(l);
  }
  for (const y of [2.2, 5.2, top - 1.6]) {
    const warmLight = new THREE.PointLight(0xffa868, 2, 12, 2);
    warmLight.userData.glow = { day: 2, night: 35 }; // nesten av om dagen, så trappa ikke lyser gjennom glasset
    warmLight.position.set(cxT, y, czT);
    G.add(warmLight);
  }
  return G;
}

// ---------------------------------------------------------------------------
// Hovedinngangen ved glasstårnet: baldakin over trappa og en svart boks bort til Lyche
// ---------------------------------------------------------------------------

/** Edgar (sørstripa av fløyens plan 1) ligger over Lyche, høyere enn resten av plan 1 (se wingInterior.ts). */
export const EDGAR = { floor: 3.3, ceiling: 6.28, x0: -17.62, z0: 10.6, x1: -9.45, z1: 38.0 };
/** Fløyens plan 2 (Klubben, Knaus, Selskapssiden): ca. 1,1 m over Storsalens gulv (kotene). */
export const WING_PLAN2 = WING2.floor;
/** Storsalens scene (hull i fløyens plan 2-plate). */
const STAGE = { x0: -3.8, z0: 14.3, x1: 11.9, z1: 26.4 };
const LYCHE_DEPTH = 3.6;
const LYCHE_BAYS = 8; // sju buer + inngangsbuen (tredje fra vest)
// langs fløyens sørfasade (z): den svarte inngangsboksen fra litt øst for tårnets vestkant og ca. 2 m
// forbi tårnets østkant; derfra Lyche med 8 buer à ca. 3,4 m (bildene fra sør og sørvest)
const ENTRY_FROM = 1.0;
const LYCHE_FROM = 10.2;
const LYCHE_TO = 37.7;

/**
 * Inngangspartiet foran glasstårnet (bildene fra sørvest og sør): en lukket svart boks i flukt med
 * Lyche (3,6 m ut fra fasaden), fra litt øst for tårnets vestkant og bort til Lyche. Øverst et svart
 * gesimsbånd; under det glass i vestre del og svarte plater i østre del. Dobbeltdøra med
 * «INNGANG»-skilt sitter på vestveggen (rundt hjørnet, mot Sesam og Elgeseter gate), ikke mot Lyches
 * gate. Foran døra et repos, og trappa går rett ned mot vest. Langs hele fronten går en
 * rullestolrampe med rekkverk fra reposet ned til bakken ved Lyche.
 * Bygges i fasadens lokale system: u langs fasaden fra zFrom, w ut fra fasaden.
 */
function entranceBlock(a: Point2, b: Point2, n: Point2, zFrom: number, zTo: number, M: Mats) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const ex = (b[0] - a[0]) / len;
  const ez = (b[1] - a[1]) / len;
  const sOf = (z: number) => (z - a[1]) / ez;
  const s0 = sOf(zFrom);
  const L = sOf(zTo) - s0;
  const D = LYCHE_DEPTH;
  const G = new THREE.Group();
  G.position.set(a[0] + ex * s0, 0, a[1] + ez * s0);
  // lokal +z = ut (n), lokal +x = langs fasaden (for sørfasaden peker det mot øst, som e)
  G.rotation.y = Math.atan2(n[0], n[1]);
  const black = new THREE.MeshStandardMaterial({ color: '#17181a', roughness: 0.5, metalness: 0.2 });
  const stone = new THREE.MeshStandardMaterial({ color: '#9a958d', roughness: 0.9 });
  // mørkt glass; om kvelden skimtes et varmt opplyst rom innenfor
  const interior = T.warmInterior();
  interior.wrapS = THREE.RepeatWrapping;
  interior.repeat.set(2, 1);
  const darkGlass = glow(new THREE.MeshStandardMaterial({ color: '#0f161b', roughness: 0.05, metalness: 0.5, envMapIntensity: 2.0, emissive: 0xffffff, emissiveMap: interior }), 0, 0.45);
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    G.add(m);
    return m;
  };
  const inst = (list: [number, number, number, number, number, number][], mat: THREE.Material) => {
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, list.length);
    list.forEach(([x, y, z, w, h, d], i) => im.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(w, h, d))));
    im.castShadow = true;
    G.add(im);
  };
  const Y0 = -1.6; // underkant (under bakken; terrenget faller mot vest)
  const FL = 0.35; // gulvnivå inne / reposet
  const BY0 = 3.6; // gesimsbåndets underkant
  const BY1 = 4.35; // boksens topp
  const W2 = 1.6; // rampa foran boksen
  const WT = D + W2;
  const GL = L * 0.6; // glass i vestre del, plater i østre

  // ---------- Boksen ----------
  add(new THREE.BoxGeometry(L, BY1 - Y0, D), black, L / 2, (BY1 + Y0) / 2, D / 2);
  add(new THREE.BoxGeometry(L + 0.06, BY1 - BY0, D + 0.03), black, L / 2, (BY0 + BY1) / 2, D / 2 + 0.015); // gesimsbånd
  add(new THREE.BoxGeometry(L, FL - Y0, D + 0.02), stone, L / 2, (FL + Y0) / 2, D / 2 + 0.01); // sokkel
  // glass i front (vestre del) og på vestveggen, med svarte poster og losholt
  const front = new THREE.Mesh(new THREE.PlaneGeometry(GL, BY0 - FL), darkGlass);
  front.position.set(GL / 2, (FL + BY0) / 2, D + 0.012);
  const west = new THREE.Mesh(new THREE.PlaneGeometry(D, BY0 - FL), darkGlass);
  west.position.set(-0.012, (FL + BY0) / 2, D / 2);
  west.rotation.y = -Math.PI / 2;
  G.add(front, west);
  // døra på vestveggen, midt på (w langs veggen, ut fra fasaden)
  const doorW0 = D / 2 - 1.0;
  const doorW1 = D / 2 + 1.0;
  const frame: [number, number, number, number, number, number][] = [];
  const cols = Math.max(2, Math.round(GL / 1.15));
  for (let k = 0; k <= cols; k++) frame.push([(k * GL) / cols, (FL + BY0) / 2, D + 0.03, k === cols ? 0.1 : 0.08, BY0 - FL, k === cols ? 0.1 : 0.08]);
  frame.push([GL / 2, 2.6, D + 0.03, GL, 0.08, 0.08]);
  // vestveggen: hjørneposter, poster ved døra, losholt på hver side og dørkarm
  for (const w of [0.05, doorW0, doorW1, D - 0.05]) frame.push([-0.03, (FL + BY0) / 2, w, 0.08, BY0 - FL, 0.08]);
  frame.push([-0.03, 2.6, doorW0 / 2, 0.08, 0.08, doorW0], [-0.03, 2.6, (doorW1 + D) / 2, 0.08, 0.08, D - doorW1]);
  frame.push([-0.03, FL + 2.25, D / 2, 0.1, 0.1, doorW1 - doorW0], [-0.03, FL + 1.1, D / 2, 0.08, 2.2, 0.06]);
  inst(frame, black);
  // dobbeltdør i lysere glass, stålhåndtak og «INNGANG» over
  const doorGlass = new THREE.MeshStandardMaterial({ color: '#2a3a40', roughness: 0.04, metalness: 0.4, envMapIntensity: 2.4 });
  const dg = new THREE.Mesh(new THREE.PlaneGeometry(doorW1 - doorW0 - 0.08, 2.2), doorGlass);
  dg.position.set(-0.02, FL + 1.1, D / 2);
  dg.rotation.y = -Math.PI / 2;
  G.add(dg);
  for (const dw of [-0.16, 0.16]) add(new THREE.BoxGeometry(0.03, 0.9, 0.03), M.pipe, -0.12, FL + 1.05, D / 2 + dw);
  {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 72;
    const g = c.getContext('2d')!;
    g.fillStyle = '#dfe6e2';
    g.fillRect(0, 0, 256, 72);
    g.fillStyle = '#1c1f22';
    g.font = '700 46px "Helvetica Neue", Arial, sans-serif';
    g.textAlign = 'center';
    g.fillText('INNGANG', 128, 54);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.42, 0.08), [black, black, black, black, glow(new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t }), 0.25, 1.1), black]);
    box.position.set(-0.1, 3.0, D / 2);
    box.rotation.y = -Math.PI / 2;
    G.add(box);
  }
  // svarte plater med fuger i østre del
  {
    const seams: [number, number, number, number, number, number][] = [];
    for (let u = GL + 0.95; u < L - 0.2; u += 0.95) seams.push([u, (FL + BY0) / 2, D + 0.006, 0.025, BY0 - FL, 0.012]);
    seams.push([GL + (L - GL) / 2, 2.05, D + 0.006, L - GL, 0.025, 0.012]);
    inst(seams, new THREE.MeshStandardMaterial({ color: '#0a0b0c', roughness: 0.7 }));
  }

  // ---------- Repos foran døra og trapp rett ned mot Elgeseter gate (vest) ----------
  // Reposet tar imot både døra (vestveggen) og rampa langs fronten; trappa går videre mot vest.
  const LAND = 1.8;
  const TR = 0.32;
  add(new THREE.BoxGeometry(LAND, FL - Y0, WT), stone, -LAND / 2, (FL + Y0) / 2, WT / 2);
  const gFoot = terrainHeight(a[0] + n[0] * (WT / 2), zFrom - LAND - 1.6);
  const nSteps = Math.max(2, Math.round((FL - gFoot) / 0.17));
  const rise = (FL - gFoot) / nSteps;
  for (let k = 0; k < nSteps - 1; k++) {
    const topY = FL - (k + 1) * rise;
    add(new THREE.BoxGeometry(TR, topY - Y0, WT), stone, -LAND - (k + 0.5) * TR, (topY + Y0) / 2, WT / 2);
  }
  const uFoot = -LAND - (nSteps - 1) * TR;
  // rekkverk: langs begge sider av repos og trapp, og et midtrekkverk bare i selve trappa (ikke foran døra)
  const railPost = (u: number, y: number, w: number) => {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.95, 6), M.pipe);
    p.position.set(u, y + 0.475, w);
    G.add(p);
  };
  for (const w of [0.3, WT - 0.1]) {
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.1, FL + 0.95, w), new THREE.Vector3(-LAND, FL + 0.95, w), new THREE.Vector3(uFoot - 0.1, gFoot + 0.95, w)]);
    G.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.025, 6), M.pipe));
    for (const [u, y] of [[-0.15, FL], [-LAND, FL], [(-LAND + uFoot) / 2, (FL + gFoot) / 2], [uFoot - 0.05, gFoot]] as const) railPost(u, y, w);
  }
  {
    const w = D / 2;
    const curve = new THREE.LineCurve3(new THREE.Vector3(-LAND - 0.1, FL + 0.95, w), new THREE.Vector3(uFoot - 0.1, gFoot + 0.95, w));
    G.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 4, 0.025, 6), M.pipe));
    for (const [u, y] of [[-LAND - 0.15, FL - rise], [uFoot - 0.05, gFoot]] as const) railPost(u, y, w);
  }
  // rullestolrampe langs hele fronten: flat ut fra reposet, heller jevnt ned til bakken ved Lyche
  {
    const gEnd = terrainHeight(a[0] + ex * (s0 + L) + n[0] * (D + W2 / 2), a[1] + ez * (s0 + L) + n[1] * (D + W2 / 2));
    const yAt = (u: number) => FL + (gEnd - FL) * (u / L);
    const shape = new THREE.Shape([new THREE.Vector2(0, Y0), new THREE.Vector2(L, Y0), new THREE.Vector2(L, gEnd), new THREE.Vector2(0, FL)]);
    const ramp = add(new THREE.ExtrudeGeometry(shape, { depth: W2, bevelEnabled: false }), stone, 0, 0, D);
    ramp.receiveShadow = true;
    // rekkverk som følger hellingen: stolper, håndløper og knelist
    const posts: number[] = [];
    for (let u = 1.3; u < L - 0.3; u += 1.4) posts.push(u);
    posts.push(L - 0.1);
    for (const u of posts) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.95, 0.04), M.pipe);
      p.position.set(u, yAt(u) + 0.475, WT - 0.1);
      G.add(p);
    }
    for (const h of [0.95, 0.48]) {
      const curve = new THREE.LineCurve3(new THREE.Vector3(-0.05, FL + h, WT - 0.1), new THREE.Vector3(L - 0.1, yAt(L - 0.1) + h, WT - 0.1));
      G.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 2, h > 0.9 ? 0.025 : 0.016, 6), M.pipe));
    }
  }
  return G;
}

/**
 * Lyche: utstikkende arkade (3,6 m) langs sørfasaden. Hver bue har sitt eget tønnehvelv
 * med stripete duk, så taklinjen blir en rekke buer. Hvite buerammer, buevinduer med
 * vifteformede sprosser, kulelamper i dalene mellom hvelvene, «Lyche»-buen over inngangen.
 */
function lycheArcade(a: Point2, b: Point2, n: Point2, zFrom: number, zTo: number, M: Mats) {
  const G = new THREE.Group();
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const ex = (b[0] - a[0]) / len;
  const ez = (b[1] - a[1]) / len;
  const sOf = (z: number) => (Math.abs(ez) > 1e-6 ? (z - a[1]) / ez : 0);
  let s0 = sOf(zFrom);
  let s1 = sOf(zTo);
  if (s0 > s1) [s0, s1] = [s1, s0];
  const depth = LYCHE_DEPTH;
  const [nx, nz] = n;
  const P = (s: number, d: number): Point2 => [a[0] + ex * s + nx * d, a[1] + ez * s + nz * d];
  const yaw = Math.atan2(nx, nz);
  const baseTop = 0.55;
  const bays = LYCHE_BAYS;
  const bw = (s1 - s0) / bays;
  const r = (bw - 0.42) / 2; // buens radius
  const springY = baseTop + 1.75;
  const entrance = 2; // tredje bue er inngangen
  // nedre del av fronten og endeveggene (opp til buefoten) med ekte åpninger
  const openings: FOpening[] = [];
  for (let k = 0; k < bays; k++) openings.push({ s: (k + 0.5) * bw, y: (baseTop + springY) / 2, w: 2 * r, h: springY - baseTop, kind: 'rect', lit: true, cols: 2, rows: 1 });
  const sides: FEdge[] = [
    { a: P(s0, depth), b: P(s1, depth), n: [nx, nz], openings },
    { a: P(s0, 0), b: P(s0, depth), n: [-ex, -ez], openings: [] },
    { a: P(s1, depth), b: P(s1, 0), n: [ex, ez], openings: [] },
  ];
  G.add(buildFacades(sides, { y0: -1.6, y1: springY + 0.12, plinthTop: baseTop, color: '#ece6da', seed: 9, plinthColor: '#8d8a83' }, plasterBump()));
  // tønnehvelv, buevinduer (lunetter) og hvite buerammer per bue
  const vaultTex = T.awning();
  const vaultMat = new THREE.MeshStandardMaterial({ map: vaultTex, roughness: 0.85, side: THREE.DoubleSide });
  const vaultGeo = new THREE.CylinderGeometry(r + 0.16, r + 0.16, depth + 0.12, 32, 1, true, -Math.PI / 2, Math.PI);
  vaultGeo.rotateX(-Math.PI / 2);
  const white = new THREE.MeshStandardMaterial({ color: '#f1ece2', roughness: 0.55 });
  const lunGlass = new THREE.MeshStandardMaterial({ color: '#2a2018', emissive: '#ffb066', roughness: 0.1, metalness: 0.2 });
  glow(lunGlass, 0.25, 1.2);
  for (let k = 0; k < bays; k++) {
    const s = s0 + (k + 0.5) * bw;
    const g = new THREE.Group();
    const [gx, gz] = P(s, 0);
    g.position.set(gx, 0, gz);
    g.rotation.y = yaw;
    const vault = new THREE.Mesh(vaultGeo, vaultMat);
    vault.position.set(0, springY + 0.1, depth / 2);
    vault.castShadow = true;
    g.add(vault);
    const frame = new THREE.Mesh(new THREE.TorusGeometry(r + 0.06, 0.1, 10, 32, Math.PI), white);
    frame.position.set(0, springY + 0.1, depth + 0.03);
    frame.castShadow = true;
    g.add(frame);
    if (k !== entrance) {
      const lun = new THREE.Mesh(new THREE.CircleGeometry(r, 32, 0, Math.PI), lunGlass);
      lun.position.set(0, springY + 0.1, depth - 0.05);
      g.add(lun);
      for (const ang of [Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(r, 0.05, 0.06), white);
        bar.position.set((r / 2) * Math.cos(ang), springY + 0.1 + (r / 2) * Math.sin(ang), depth - 0.02);
        bar.rotation.z = ang;
        g.add(bar);
      }
      const sp = new THREE.Mesh(new THREE.BoxGeometry(2 * r + 0.1, 0.08, 0.1), white);
      sp.position.set(0, springY + 0.1, depth - 0.02);
      g.add(sp);
    } else {
      // «Lyche»-buen i mørkt treverk med gyllen skrift
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 256;
      const cg = c.getContext('2d')!;
      cg.clearRect(0, 0, 512, 256);
      cg.beginPath();
      cg.moveTo(0, 256);
      cg.arc(256, 256, 256, Math.PI, 0);
      cg.closePath();
      const wood = cg.createLinearGradient(0, 0, 0, 256);
      wood.addColorStop(0, '#2b211b');
      wood.addColorStop(1, '#1b1511');
      cg.fillStyle = wood;
      cg.fill();
      cg.fillStyle = '#d9b25a';
      cg.textAlign = 'center';
      cg.font = 'italic 600 104px Georgia, "Times New Roman", serif';
      cg.fillText('Lyche', 256, 190);
      cg.font = '500 28px Georgia, serif';
      cg.fillText('Kjøkken & Bar', 256, 238);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(2 * r, r), new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.5, roughness: 0.6 }));
      panel.position.set(0, springY + 0.1 + r / 2, depth - 0.04);
      g.add(panel);
    }
    G.add(g);
    // kulelampe på stolpe i dalen mellom to hvelv
    if (k > 0) {
      const [px, pz] = P(s0 + k * bw, depth + 0.15);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 8), M.pipe);
      post.position.set(px, springY + 0.45, pz);
      const globe = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), glow(new THREE.MeshStandardMaterial({ color: '#ffcf8a', emissive: '#ffb45a', roughness: 0.3 }), 0.35, 1.8));
      globe.position.set(px, springY + 0.98, pz);
      G.add(post, globe);
    }
  }
  // trapp og rekkverk opp til inngangen
  {
    const s = s0 + (entrance + 0.5) * bw;
    const stepMat = new THREE.MeshStandardMaterial({ color: '#8d8a83', roughness: 0.9 });
    const [fx, fz] = P(s, depth + 1.0);
    const g = terrainHeight(fx, fz);
    const nSteps = Math.max(2, Math.round((baseTop - g) / 0.18));
    const rise = (baseTop - g) / nSteps;
    const TR = 0.32;
    for (let k = 0; k < nSteps - 1; k++) {
      const top = baseTop - (k + 1) * rise;
      const [sx, sz] = P(s, depth + (k + 0.5) * TR);
      const st = new THREE.Mesh(new THREE.BoxGeometry(2 * r + 0.4, top + 1.6, TR), stepMat);
      st.position.set(sx, (top - 1.6) / 2, sz);
      st.rotation.y = yaw;
      st.receiveShadow = true;
      G.add(st);
    }
    const foot = depth + (nSteps - 1) * TR;
    for (const ds of [-r - 0.2, r + 0.2]) {
      const p0 = P(s + ds, foot + 0.1);
      const p1 = P(s + ds, depth + 0.05);
      const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(p0[0], g + 0.95, p0[1]), new THREE.Vector3(p1[0], baseTop + 0.95, p1[1])]);
      G.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 4, 0.025, 6), M.pipe));
    }
  }
  return G;
}

// ---------------------------------------------------------------------------
// Fløyen (gammelt bygg)
// ---------------------------------------------------------------------------

function hipRoof(p: Point2[], eave: number, ridge: number, inset: number, mat: THREE.Material, gable: boolean[] = []) {
  // kanter mot rundbygget får gavl: ikke noe utstikk og ikke noe innskudd
  const outer = offsetVar(p, p.map((_, i) => (gable[i] ? 0 : 0.6)));
  const inner = offsetVar(p, p.map((_, i) => (gable[i] ? 0 : -inset)));
  const pos: number[] = [];
  for (let i = 0; i < p.length; i++) {
    const j = (i + 1) % p.length;
    pos.push(outer[i][0], eave, outer[i][1], outer[j][0], eave, outer[j][1], inner[j][0], ridge, inner[j][1]);
    pos.push(outer[i][0], eave, outer[i][1], inner[j][0], ridge, inner[j][1], inner[i][0], ridge, inner[i][1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const uv: number[] = [];
  for (let i = 0; i < pos.length; i += 3) uv.push(pos[i] + pos[i + 2] * 0.3, pos[i + 1] * 1.6);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  const grp = new THREE.Group();
  const slopes = new THREE.Mesh(g, mat);
  slopes.castShadow = slopes.receiveShadow = true;
  const topG = new THREE.ShapeGeometry(shapeOf(inner));
  topG.rotateX(-Math.PI / 2);
  topG.translate(0, ridge, 0);
  const top = new THREE.Mesh(topG, mat);
  const sof = shapeOf(outer);
  sof.holes.push(new THREE.Path(p.map(([x, z]) => new THREE.Vector2(x, -z))));
  const sg = new THREE.ShapeGeometry(sof);
  sg.rotateX(-Math.PI / 2);
  sg.translate(0, eave - 0.3, 0);
  grp.add(slopes, top, new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ color: '#3a2a24', side: THREE.DoubleSide })));
  return grp;
}

/** Fløyens omriss uten rundbygget: hjørner langs rotunden trekkes inn bak veggen og blir gavler. */
function wingShape(m: Massing, rot: Massing | undefined) {
  const rc = rot?.circle;
  const src = m.outline!;
  const near = (v: Point2) => !!rc && Math.hypot(v[0] - rc.center[0], v[1] - rc.center[1]) < rc.radius + 2.2;
  const o: Point2[] = src.map((v) => {
    if (!rc || !near(v)) return v;
    const dx = v[0] - rc.center[0];
    const dz = v[1] - rc.center[1];
    const l = Math.hypot(dx, dz) || 1;
    const rr = rc.radius - 0.5;
    return [rc.center[0] + (dx / l) * rr, rc.center[1] + (dz / l) * rr];
  });
  const gable = src.map((v, i) => near(v) && near(src[(i + 1) % src.length]));
  return { o, gable };
}

function wingCover(m: Massing, rot: Massing | undefined): Cover {
  const { o, gable } = wingShape(m, rot);
  const inset = m.roofInset ?? 4;
  const ridge = m.ridge ?? m.eave;
  return {
    inside: (p) => pointInPolygon(p, o),
    height: (p) => {
      let d = Infinity;
      for (let i = 0; i < o.length; i++) if (!gable[i]) d = Math.min(d, segDist(p, o[i], o[(i + 1) % o.length]));
      return m.eave + (ridge - m.eave) * Math.min(1, d / inset);
    },
  };
}

/**
 * Fløyen. `before2012`: den opprinnelige sørfasaden (postkort fra Trondheim byarkiv, se historie.ts), før
 * Lyche ble bygd ut i 2012: åtte lave buevinduer på bakkeplan der arkaden står i dag (brukes i historien).
 * Arkaden heter «lyche-arkade» og inngangsboksen «luka», så historien kan skjule dem (main.ts: setEra).
 */
function wing(m: Massing, M: Mats, rot: Massing | undefined, before2012 = false) {
  const G = new THREE.Group();
  G.name = before2012 ? 'floy-for-2012' : 'floy';
  const { o, gable } = wingShape(m, rot);
  const ridge = m.ridge ?? m.eave + 2;
  const inset = m.roofInset ?? 4;
  const n = outwardNormals(o);
  const rc = rot?.circle;
  const rnd = rng(23);

  // Fasadeflater med ekte åpninger (mål fra kveldsbildet og bildet av Lyche fra sør):
  //  bakkeplan mot sør: den svarte inngangsboksen og Lyche-arkaden (egne funksjoner)
  //  plan 1: 1,1 × 1,85 m, 3 × 4 ruter, brett. På sørfasaden står de rett på arkadetaket (Edgar ligger
  //    ca. 1,3 m høyere enn resten av plan 1, over Lyche); ellers ca. 1 m over gulvet på +2,0
  //  plan 2: 1,2 × 2,8 m, 2 × 3 ruter + overlys, kappe over og balusterfelt under (rett over plan 1
  //    på sørfasaden, under gesimskonsollene)
  const edges: FEdge[] = [];
  const awn: Put[] = [];
  const brk: Put[] = [];
  const pil: Put[] = [];
  for (let i = 0; i < o.length; i++) {
    if (gable[i]) continue;
    const a = o[i];
    const b = o[(i + 1) % o.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-3) continue;
    const [nx, nz] = n[i];
    const yaw = yawOf(nx, nz);
    const along = (s: number, out: number) => ({ x: a[0] + ((b[0] - a[0]) * s) / len + nx * out, z: a[1] + ((b[1] - a[1]) * s) / len + nz * out });
    const e: FEdge = { a, b, n: [nx, nz], openings: [], diamonds: [] };
    edges.push(e);
    if (len < 2.5) continue;
    for (let k = 0, cnt = Math.floor(len / 1.3); k < cnt; k++) brk.push({ ...along(((k + 0.5) * len) / cnt, 0.3), yaw, y: m.eave - 0.55, w: 0.2, h: 0.5, d: 0.6 });
    for (const s of [0.35, len - 0.35]) pil.push({ ...along(s, 0.07), yaw, y: (m.base + m.eave - 0.3) / 2, w: 0.7, h: m.eave - 0.3 - m.base, d: 0.14 });
    const mid: Point2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (rc && Math.hypot(mid[0] - rc.center[0], mid[1] - rc.center[1]) < rc.radius + 1.5) continue;
    // korte endevegger (gavlen bak glasstårnet) har ingen vinduer
    if (len < 7) continue;
    const south = nx < -0.85;
    const lyche = south && len > 18;
    // vinduskolonner: jevnt fordelt, men på sørfasaden står de rett over Lyche-buene (bildene fra sør)
    let slots: number[];
    if (lyche) {
      const sOf = (z: number) => (z - a[1]) / ((b[1] - a[1]) / len);
      const bw = (LYCHE_TO - LYCHE_FROM) / LYCHE_BAYS;
      slots = Array.from({ length: LYCHE_BAYS }, (_, k) => sOf(LYCHE_FROM) + (k + 0.5) * bw);
      // to små røde ornamenter mellom glasstårnet og første vinduskolonne
      const sd = slots[0] / 2;
      e.diamonds!.push({ s: sd, y: 7.0 }, { s: sd, y: 4.98 });
    } else if (nz > 0.85) {
      // østfasaden mot glassgården: fagene står med 3,45 m deling (NB plan 1), med Origos tre
      // dobbeltdører i aksen til Ryttergangen og fagene på hver side (origo.ts)
      const sOfX = (x: number) => ((x - a[0]) * len) / (b[0] - a[0]);
      slots = [];
      for (let x = ORIGO_DOORS[1] - 3.45 * 9; x < b[0]; x += 3.45) {
        const s = sOfX(x);
        if (s > 0.9 && s < len - 0.9) slots.push(s);
      }
    } else {
      const count = Math.max(1, Math.floor((len - 1.6) / 2.75));
      const step = (len - 1.6) / count;
      slots = Array.from({ length: count }, (_, k) => 0.8 + (k + 0.5) * step);
      slots.forEach((s, k) => {
        if (k < count - 1 && k % 2 === 0) e.diamonds!.push({ s: s + step / 2, y: 5.25 });
      });
    }
    for (const s of slots) {
      e.openings.push({ s, y: 8.14, w: 1.2, h: 2.8, kind: 'rect', lit: rnd() < 0.65, cols: 2, rows: 3, transom: true, cap: true, balust: true });
      const x = a[0] + ((b[0] - a[0]) * s) / len;
      if (nz > 0.85 && ORIGO_DOORS.some((d) => Math.abs(d - x) < 0.3)) {
        // dobbeltdør fra Origo ut i glassgården (plan 1, +2,0)
        e.openings.push({ s, y: ORIGO.floor + 1.225, w: 1.7, h: 2.45, kind: 'rect', lit: true, cols: 2, rows: 3 });
        continue;
      }
      e.openings.push({ s, y: lyche ? 4.98 : 3.95, w: 1.1, h: 1.85, kind: 'rect', lit: rnd() < 0.55, cols: 3, rows: 4, sill: true });
      // de opprinnelige buevinduene på bakkeplan mot sør (der Lyche-buene står fra 2012)
      if (lyche && before2012) e.openings.push({ s, y: 1.3, w: 1.9, h: 1.3, kind: 'arch', lit: rnd() < 0.35, cols: 3, rows: 1, sill: true });
      if (!south) e.openings.push({ s, y: 1.35, w: 1.0, h: 1.5, kind: 'rect', lit: rnd() < 0.25, cols: 2, rows: 2, sill: true });
    }
    if (lyche && !before2012) {
      // Lyche-arkaden, og hovedinngangen (svart boks i flukt med Lyche) mellom glasstårnet og Lyche
      const arc = lycheArcade(a, b, [nx, nz], LYCHE_FROM, LYCHE_TO, M);
      arc.name = 'lyche-arkade';
      const luka = entranceBlock(a, b, [nx, nz], ENTRY_FROM, LYCHE_FROM, M);
      luka.name = 'luka';
      G.add(arc, luka);
    }
  }
  G.add(buildFacades(edges, { y0: m.base, y1: m.eave, plinthTop: 0.6, color: '#b5362b', seed: 31 }, plasterBump()));
  // lys innside (synlig når bygget snittes)
  G.add(new THREE.Mesh(edgeWalls(o, gable, -0.02, m.base, m.eave, M.inner).geometry, M.inner));
  if (m.ridge) G.add(hipRoof(o, m.eave, ridge, inset, M.roofDark, gable));
  // mørkt takutstikk med lyse konsoller (som på kveldsbildet)
  G.add(edgeWalls(o, gable, 0.62, m.eave - 0.3, m.eave + 0.02, M.eaveDark));
  const box = new THREE.BoxGeometry(1, 1, 1);
  const dome = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI, 0, Math.PI / 2);
  G.add(instanced(pil, box, M.redExt), instanced(brk, box, M.cream), instanced(awn, dome, M.awning));

  const o3 = new THREE.Object3D();
  const skyM: THREE.Matrix4[] = [];
  for (let i = 0; i < o.length; i++) {
    if (gable[i]) continue;
    const a = o[i];
    const b = o[(i + 1) % o.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [nx, nz] = n[i];
    const south = nx < -0.85;
    if (!(m.ridge && (south || nx > 0.85) && len > 12)) continue;
    const slope = Math.atan2(ridge - m.eave, inset);
    const ny = Math.cos(slope);
    const nh = Math.sin(slope);
    for (let k = 0; k < 6; k++) {
      const t = 0.15 + k * 0.13;
      const px = a[0] + (b[0] - a[0]) * t - nx * 1.6;
      const pz = a[1] + (b[1] - a[1]) * t - nz * 1.6;
      const y = m.eave + (ridge - m.eave) * (1.6 / inset) + 0.06;
      o3.position.set(px, y, pz);
      o3.lookAt(px + nx * nh, y + ny, pz + nz * nh);
      o3.scale.set(0.8, 1.2, 1);
      o3.updateMatrix();
      skyM.push(o3.matrix.clone());
    }
  }
  // takvinduer (egen orientering langs takflaten)
  if (skyM.length) {
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 0.12), new THREE.MeshStandardMaterial({ color: '#9fb2bf', roughness: 0.1, metalness: 0.4 }), skyM.length);
    skyM.forEach((mx, i) => im.setMatrixAt(i, mx));
    G.add(im);
  }
  // den store antennen og to mindre master på fløyens tak
  const mast = (x: number, z: number, h: number, yagi: boolean) => {
    const g = new THREE.Group();
    const y0 = ridge;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, h, 8), M.pipe);
    pole.position.set(x, y0 + h / 2, z);
    g.add(pole);
    if (yagi) {
      for (const [yy, rotY, boom] of [[h - 0.3, 0.6, 7], [h - 2.2, -0.9, 5]] as const) {
        const b = new THREE.Group();
        b.position.set(x, y0 + yy, z);
        b.rotation.y = rotY;
        const bm = new THREE.Mesh(new THREE.BoxGeometry(boom, 0.05, 0.05), M.pipe);
        b.add(bm);
        for (let k = 0; k < 9; k++) {
          const el = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 2.6 - k * 0.12), M.pipe);
          el.position.x = -boom / 2 + (k * boom) / 8;
          b.add(el);
        }
        g.add(b);
      }
    } else {
      for (const k of [0.7, 0.88]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.04, 0.04), M.pipe);
        bar.position.set(x, y0 + h * k, z);
        bar.rotation.y = x;
        g.add(bar);
      }
    }
    return g;
  };
  G.add(mast(-7.5, 13.5, 11, true), mast(-9, 27, 7, false), mast(-6, 32, 6, false));
  return G;
}

// ---------------------------------------------------------------------------
// Etasjeskillere (vises når bygget snittes)
// ---------------------------------------------------------------------------

export function buildSlabs(data: Building, salCenter: Point2): THREE.Group {
  // Etasjeskillere bare der etasjene faktisk finnes, så snittet ikke viser plater i åpne rom:
  //  - Gammelt bygg (fløyen + rotunden): U1, plan 1 og plan 2. Fløyen har ingen plan 3/4 (Klubben,
  //    scenetårnet og taket går over). Rotunden har egne nivåer (Rundhallen, Bodegaen, trappene,
  //    galleriet modelleres for seg); på plan 4 er det bare loftsringen rundt kuppelen.
  //  - Nybygget: U1 og plan 1 innenfor søyleetasjens fasade (ikke forplassen under utkragingen),
  //    plan 2 under hele teglvolumet, plan 3 med hull over Skala (dobbel takhøyde), ingen plan 4 (taket).
  const G = new THREE.Group();
  G.name = 'etasjeskillere';
  const mat = new THREE.MeshStandardMaterial({ color: '#cfc8bd', roughness: 0.95, side: THREE.DoubleSide });
  const massing = data.massing ?? [];
  const old = massing.find((m) => m.id === 'gammelt-bygg')?.outline;
  const nbM = massing.find((m) => m.id === 'nybygg');
  const link = massing.find((m) => m.id === 'glassgarden')?.outline;
  const [cx, cz] = salCenter;
  const rad = (d: number) => (d * Math.PI) / 180;
  /** Ringsektor som lukket sti (shape-koordinater, y = −z). */
  const annulus = (r0: number, r1: number, a0: number, a1: number) => {
    const pts: THREE.Vector2[] = [];
    const n = Math.max(4, Math.ceil((a1 - a0) / 3));
    for (let i = 0; i <= n; i++) {
      const t = rad(a0 + ((a1 - a0) * i) / n);
      pts.push(new THREE.Vector2(cx + r1 * Math.cos(t), -(cz + r1 * Math.sin(t))));
    }
    for (let i = n; i >= 0; i--) {
      const t = rad(a0 + ((a1 - a0) * i) / n);
      pts.push(new THREE.Vector2(cx + r0 * Math.cos(t), -(cz + r0 * Math.sin(t))));
    }
    return pts;
  };
  const rect = (x0: number, z0: number, x1: number, z1: number) => [
    new THREE.Vector2(x0, -z0),
    new THREE.Vector2(x1, -z0),
    new THREE.Vector2(x1, -z1),
    new THREE.Vector2(x0, -z1),
  ];
  const circlePath = (r: number) => {
    const p = new THREE.Path();
    p.absarc(cx, -cz, r, 0, Math.PI * 2, true);
    return p;
  };
  const put = (shape: THREE.Shape, y: number, floorId: string) => {
    const slab = prism(shape, y - 0.3, y - 0.02, mat);
    slab.userData.floorId = floorId;
    G.add(slab);
  };
  // nybyggets søyleetasje (fasadelinjen) og Skala
  let nbGround: THREE.Vector2[] | null = null;
  if (nbM?.outline) {
    const xs = nbM.outline.map((p) => p[0]);
    const zs = nbM.outline.map((p) => p[1]);
    const gz0 = link ? Math.max(...link.map((p) => p[1])) : Math.min(...zs) + 1.6;
    nbGround = rect(Math.min(...xs) + NB_INSET.south + 0.05, gz0 + 0.05, Math.max(...xs) - NB_INSET.north - 0.05, Math.max(...zs) - NB_INSET.east - 0.05);
  }
  const f2 = data.floors.find((f) => f.id === '2');
  const skala = f2?.rooms.filter((r) => r.id === 'skala' || r.id === 'skala-scene').flatMap((r) => r.outline) ?? [];

  for (const f of data.floors) {
    if (f.id === 'U2') continue;
    // ---- gammelt bygg ----
    if (old && ['U1', '1', '2'].includes(f.id)) {
      const oo = offsetPolygon(old, -0.25);
      const s = shapeOf(oo);
      // omrisset følger rotunden med korder; hullene må holde seg innenfor (ellers blir platen ødelagt)
      let rIn = Infinity;
      for (let i = 0; i < oo.length; i++) rIn = Math.min(rIn, segDist([cx, cz], oo[i], oo[(i + 1) % oo.length]));
      const R14 = Math.min(14.0, rIn - 0.05);
      if (f.id === 'U1') {
        // åpent over vestibylen, inngangstrappa (utenfor ringveggen) og passasjen bak hoveddøra, og inne i Sesam
        s.holes.push(new THREE.Path(annulus(11.45, 14.8, 256, 284)));
        for (const a of [228, 315]) s.holes.push(new THREE.Path(annulus(12.4, R14 - 0.05, a - 7, a + 7)));
      } else if (f.id === '1') {
        // salen/ringen og gangen opp fra Rundhallen (åpen fra Rundhallens gulv opp til Origo) som ett hull
        const hw = GANG.width / 2 + 0.05;
        // gangWallAt gir punktet relativt til salens sentrum, som også er platens sentrum her
        const ang = (u: number) => {
          const w = gangWallAt(u, R14);
          return Math.atan2(w.z, w.x);
        };
        const aS = ang(-hw); // sørveggen (ca. 91°)
        const aN = ang(hw); // nordveggen (ca. 79°); buen går den lange veien rundt fra sør til nord
        const pts: THREE.Vector2[] = [];
        for (let i = 0; i <= 120; i++) {
          const t = aS + ((aN + 2 * Math.PI - aS) * i) / 120;
          pts.push(new THREE.Vector2(cx + R14 * Math.cos(t), -(cz + R14 * Math.sin(t))));
        }
        for (const u of [hw, -hw]) {
          const [x, z] = gangToWorld(u, GANG.sEnd + 0.05);
          pts.push(new THREE.Vector2(x, -z));
        }
        s.holes.push(new THREE.Path(pts));
        // Edgar ligger høyere enn resten av plan 1 (over Lyche): egen plate, hull i denne
        s.holes.push(new THREE.Path(rect(EDGAR.x0 + 0.15, EDGAR.z0 + 0.2, EDGAR.x1 - 0.15, EDGAR.z1 - 0.15)));
        put(new THREE.Shape(rect(EDGAR.x0, EDGAR.z0, EDGAR.x1, EDGAR.z1)), EDGAR.floor, f.id);
      } else {
        // plan 2: fløyen ligger ca. 1,1 m høyere enn Storsalen (kotene), med hull for salen og scenen.
        // Ytterringen øst for salen (mot scenen) ligger på salens nivå.
        s.holes.push(circlePath(R14));
        s.holes.push(new THREE.Path(rect(STAGE.x0, STAGE.z0, STAGE.x1, STAGE.z1)));
        // åpningene over trappene fra plan 1 opp til Knausgangen
        for (const side of ['n', 's'] as const) s.holes.push(new THREE.Path(stairHole(side, KNAUS_STAIRS.openings[0][1]).map(([x, z]) => new THREE.Vector2(x, -z))));
        // den runde gangen ved Selskapssiden ligger på salens nivå (hull i fløyens plate), med trapp ned i ringen
        s.holes.push(new THREE.Path(rundgangSlabHole(cx, cz, R14).map(([x, z]) => new THREE.Vector2(x, -z))));
        const ring = new THREE.Shape(annulus(11.6, R14, 0, 180));
        ring.holes.push(new THREE.Path(rect(...RUNDGANG_STAIRWELL)));
        put(ring, f.elevation, f.id);
      }
      // fløyens plan 1 ligger på nybyggets nivå (+2,0): gangen fra Rundhallen ender der, og Origo går
      // i ett med glassgården (se docs/romplaner.md)
      put(s, f.id === '1' ? (f.nbElevation ?? f.elevation) : f.id === '2' ? WING_PLAN2 : f.elevation, f.id);
    }
    if (f.id === '4') {
      // loftet rundt kuppelen: ringen utenfor salen, ikke over scenetårnet
      put(new THREE.Shape(annulus(11.6, 14.0, 125, 400)), f.elevation, f.id);
    }
    // ---- nybygget ----
    if (nbM?.outline) {
      const y = f.nbElevation ?? f.elevation;
      if ((f.id === 'U1' || f.id === '1') && nbGround) put(new THREE.Shape(nbGround), y, f.id);
      else if (f.id === '2') put(shapeOf(offsetPolygon(nbM.outline, -0.25)), y, f.id);
      else if (f.id === '3') {
        const s = shapeOf(offsetPolygon(nbM.outline, -0.25));
        if (skala.length) {
          const xs = skala.map((p) => p[0]);
          const zs = skala.map((p) => p[1]);
          s.holes.push(new THREE.Path(rect(Math.min(...xs) + 0.1, Math.min(...zs) + 0.1, Math.max(...xs) - 0.1, Math.max(...zs) - 0.1).reverse()));
        }
        put(s, y, f.id);
      }
    }
  }
  return G;
}

// ---------------------------------------------------------------------------
// Omgivelser
// ---------------------------------------------------------------------------

function surroundings(data: Building) {
  const G = new THREE.Group();
  G.name = 'omgivelser';
  // Bakken følger terrenget (stiger mot øst, se terrain.ts). Inne i bygningene (mer enn 1,7 m
  // innenfor veggen) senkes den under laveste kjeller, så den ikke stikker opp gjennom gulvene
  // når bygget snittes. Nær veggene beholder den terrenghøyden, så overgangen skjules av muren.
  const inward: { id: string; f: (x: number, z: number) => number }[] = [];
  for (const m of data.massing ?? []) {
    if (m.circle) {
      const [cx, cz] = m.circle.center;
      const r = m.circle.radius;
      inward.push({ id: m.id, f: (x, z) => r - Math.hypot(x - cx, z - cz) });
    } else if (m.id === 'nybygg' && m.outline) {
      // nybygget: bare glassetasjens fotavtrykk (1,6 m inne under teglen, og først øst for foajeen).
      // Under utkragingen sørvest for foajeen er det åpen forplass.
      const xs = m.outline.map((p) => p[0]);
      const zs = m.outline.map((p) => p[1]);
      const link = data.massing?.find((x) => x.id === 'glassgarden')?.outline;
      const gx0 = Math.min(...xs) + NB_INSET.south;
      const gx1 = Math.max(...xs) - NB_INSET.north;
      const gz0 = link ? Math.max(...link.map((p) => p[1])) : Math.min(...zs) + 1.6;
      const gz1 = Math.max(...zs) - NB_INSET.east;
      inward.push({ id: m.id, f: (x, z) => (x > gx0 && x < gx1 && z > gz0 && z < gz1 ? Math.min(x - gx0, gx1 - x, z - gz0, gz1 - z) : -1) });
    } else if (m.outline && ['gammelt-bygg', 'glasstarn', 'glassgarden'].includes(m.id)) {
      const o = m.outline;
      inward.push({
        id: m.id,
        f: (x, z) => {
          if (!pointInPolygon([x, z], o)) return -1;
          let d = Infinity;
          for (let i = 0; i < o.length; i++) d = Math.min(d, segDist([x, z], o[i], o[(i + 1) % o.length]));
          return d;
        },
      });
    }
  }
  /** Bakken når delene i `absent` ikke står der (historien): jevn bakke i stedet for gropa under dem. */
  const heightWithout = (absent: string[]): HeightFn => {
    const parts = inward.filter((p) => !absent.includes(p.id));
    return (x, z) => (parts.some((p) => p.f(x, z) > 1.7) ? -5.6 : terrainHeight(x, z));
  };
  const height = heightWithout([]);
  // bare hullet i kartet over omgivelsene (x −64…64, z −44…84); resten av byen kommer fra kartet
  const ground = terrainMesh(height, new THREE.MeshStandardMaterial({ color: '#cfcac0', roughness: 1 }), 128);
  // historien: bakkehøydene uten gropa under deler som ikke var bygget ennå (main.ts: setGroundWithout).
  // `null` = ingen grop i det hele tatt (før huset sto der). Delene: id-ene i massing.
  {
    const pos = ground.geometry.attributes.position as THREE.BufferAttribute;
    ground.userData.heightsWithout = (absent: string[] | null) => {
      const h = absent ? heightWithout(absent) : terrainHeight;
      const y = new Float32Array(pos.count);
      for (let i = 0; i < pos.count; i++) y[i] = h(pos.getX(i), pos.getZ(i));
      return y;
    };
  }
  G.add(ground);
  // Elgeseter gate, Klostergata, Høgskoleveien og fortauet legges etter at kartet er lastet (streets.ts),
  // så de kan følge kartets bakke utenfor hullet
  // trær
  const trunk = new THREE.MeshStandardMaterial({ color: '#857668', roughness: 1 });
  const leaves = [new THREE.MeshStandardMaterial({ color: '#8a9a7e', roughness: 1, flatShading: true }), new THREE.MeshStandardMaterial({ color: '#788b6c', roughness: 1, flatShading: true })];
  const trees: Point2[] = [[-47, 13], [-42, 27], [-40, 48], [-26, 62], [28, -10], [30, 14], [31, 34], [33, 70], [-14, 80], [12, 80], [-40, -12], [40, -18]];
  const r = rng(5);
  for (const [x, z] of trees.filter(([x, z]) => distToStreet(x, z) > 2.5)) { // ikke i veibanen (gatene etter OSM)
    const g = terrainHeight(x, z);
    const h = 3 + r() * 1.5;
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, h, 8), trunk);
    t.position.set(x, g + h / 2, z);
    t.castShadow = true;
    G.add(t);
    for (let k = 0; k < 3; k++) {
      const c = new THREE.Mesh(new THREE.IcosahedronGeometry(2.2 + r() * 1.2, 1), leaves[k % 2]);
      c.position.set(x + (r() - 0.5) * 2.2, g + h + 1.6 + r() * 1.6, z + (r() - 0.5) * 2.2);
      c.castShadow = true;
      G.add(c);
    }
  }
  return G;
}

// ---------------------------------------------------------------------------

export function buildExterior(data: Building) {
  const massing = data.massing ?? [];
  const M = materials();
  const building = new THREE.Group();
  building.name = 'bygg';
  const out = { enter: [] as THREE.Object3D[], top: null as THREE.Vector3 | null };
  const old = massing.find((m) => m.id === 'gammelt-bygg');
  const rot = massing.find((m) => m.circle);

  const covers: Cover[] = [];
  if (old) covers.push(wingCover(old, rot));
  for (const g of massing.filter((x) => x.id === 'glasstarn' && x.outline)) {
    covers.push({ inside: (p) => pointInPolygon(p, g.outline!), height: () => g.eave });
  }
  for (const m of massing) {
    if (m.circle) {
      const rot = buildRotunda(m, covers);
      building.add(rot.group);
      out.enter.push(...rot.enter);
      out.top = rot.top;
    } else if (m.id === 'gammelt-bygg') {
      building.add(wing(m, M, rot));
      const pre = wing(m, M, rot, true); // vises bare i historien før 2012 (main.ts: setEra)
      pre.visible = false;
      building.add(pre);
    } else if (m.id === 'glasstarn') {
      const t = stairTower(m, M);
      t.name = 'glasstarn';
      building.add(t);
    }
    else if (m.id === 'nybygg') building.add(buildNewBuilding(m, massing.find((x) => x.id === 'nybygg-tekn'), massing.find((x) => x.id === 'glassgarden')));
    else if (m.id === 'nybygg-tekn') continue; // bygges sammen med nybygget
    else if (m.id === 'glassgarden' && m.outline) {
      const nb = massing.find((x) => x.id === 'nybygg');
      const zBrick = nb?.outline ? Math.min(...nb.outline.map((p) => p[1])) : Infinity;
      building.add(glassLink(m, zBrick, NB_LEVELS.PIL, NB_LEVELS.GROUND, M));
    } else if (m.glass && m.outline) building.add(glassVolume(m.outline, m.base, m.eave, 'rgba(30,38,46,0.6)', 0.15));
    else if (m.outline) {
      const box = prism(m.outline, m.base, m.eave, [M.roofFlat, M.redSmooth]);
      building.add(box, prism(offsetPolygon(m.outline, 0.1), m.eave - 0.05, m.eave + 0.35, M.dark));
    }
  }
  // plan 1 i fløyen (Origo, Edgar, bryggeriet m.m.) på nybyggets nivå, under plan 2
  if (old) {
    building.add(buildWingInterior(NB_LEVELS.GROUND, (data.floors.find((f) => f.id === '2')?.elevation ?? 5.5) - 0.32, EDGAR.floor, EDGAR.ceiling));
    // plan 2 i fløyen (Klubben, Knaus, Selskapssiden): opp til under takfoten (ingen plan 3 i fløyen)
    building.add(buildWingPlan2(WING_PLAN2, old.eave - 0.7));
  }
  // de øvrige lokalene (Skala, Servering D, Sitatet, Vuelie, Lyche, Strossa)
  {
    const fl = (id: string) => data.floors.find((f) => f.id === id);
    building.add(buildVenueInteriors({ nbPlan2: fl('2')?.nbElevation ?? 6.3, nbU2: fl('U2')?.nbElevation ?? -5.2, lyche: fl('U1')?.elevation ?? 0, strossa: fl('U2')?.elevation ?? -4.3 }));
  }
  const group = new THREE.Group();
  group.name = 'eksterior';
  const env = surroundings(data);
  group.add(building, env);
  return { group, building, surroundings: env, enterables: out.enter, rotundaTop: out.top };
}
