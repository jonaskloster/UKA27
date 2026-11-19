import * as THREE from 'three';

/*
 * Line array (etter produktbildet): kasser i J-kurve under en bumper, hengt i to kjettinger med motorer.
 * Brukes i Dødens dal og (mindre) i Storsalen. Materialer og teksturer deles mellom stedene.
 *
 * Hver plassering gir opphengspunktet (der kjettingene festes i bjelke eller tak) og retningen fronten
 * peker (yaw om loddaksen, 0 = fronten mot −x). Kassene henger `drop` m under opphengspunktet.
 */

export interface ArrayPlacement {
  x: number;
  y: number;
  z: number;
  /** Rotasjon om loddaksen; fronten peker mot (−cos yaw, 0, sin yaw). */
  yaw: number;
}

/** Yaw som får fronten til å peke fra (x, z) mot (tx, tz). */
export function aimYaw(x: number, z: number, tx: number, tz: number) {
  return Math.atan2(tz - z, -(tx - x));
}

/** Fronten: perforert grill i `fields` felt med rammer og et lite merke nederst i hvert. */
function grilleTexture(fields: number) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const g = c.getContext('2d')!;
  g.fillStyle = '#34373b';
  g.fillRect(0, 0, 512, 160);
  g.fillStyle = '#141517';
  for (let y = 8; y < 154; y += 4) for (let x = 6 + ((y / 4) % 2) * 2; x < 506; x += 4) g.fillRect(x, y, 2, 2);
  g.strokeStyle = '#18191b';
  g.lineWidth = 8;
  g.strokeRect(4, 4, 504, 152);
  g.lineWidth = 5;
  const fw = 512 / fields;
  for (let k = 1; k < fields; k++) {
    const x = Math.round(k * fw);
    g.beginPath();
    g.moveTo(x, 6);
    g.lineTo(x, 154);
    g.stroke();
  }
  g.fillStyle = '#5a5e63';
  g.fillRect(0, 0, 512, 3);
  g.fillStyle = '#e9e9e9';
  for (let k = 0; k < fields; k++) g.fillRect(Math.round((k + 0.5) * fw) - 6, 132, 12, 12);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Sidene: mørk plate med forsenket håndtak. */
function sideTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 96;
  const g = c.getContext('2d')!;
  g.fillStyle = '#222428';
  g.fillRect(0, 0, 128, 96);
  g.fillStyle = '#0d0e10';
  g.fillRect(40, 30, 48, 36);
  g.fillStyle = '#4b4f54';
  g.fillRect(46, 44, 36, 6);
  g.fillStyle = '#3a3d42';
  g.fillRect(0, 0, 128, 3);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// kassemål (m) i full størrelse
const D = 0.62;
const H = 0.4;
const W = 1.26;
const SPLAY = [1, 0.5, 1, 1.5, 2.5, 4, 6, 8.5]; // grader ned per kasse (J-kurve)

let shared: {
  cab: THREE.BufferGeometry;
  unit: THREE.BoxGeometry;
  cyl: THREE.CylinderGeometry;
  cabMats: (fields: number) => THREE.Material[];
  steel: THREE.Material;
  link: THREE.Material;
} | null = null;

function parts() {
  if (shared) return shared;
  const cab = new THREE.BoxGeometry(D, H, W);
  // kassene er lavere bak, så de kan vinkles mot hverandre
  const p = cab.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) if (p.getX(i) > 0 && p.getY(i) < 0) p.setY(i, p.getY(i) + 0.3 * H);
  p.needsUpdate = true;
  cab.computeVertexNormals();
  const dark = new THREE.MeshStandardMaterial({ color: '#202226', roughness: 0.55, metalness: 0.2 });
  const fronts = new Map<number, THREE.Material[]>();
  const side = new THREE.MeshStandardMaterial({ map: sideTexture(), roughness: 0.55, metalness: 0.2 });
  shared = {
    cab,
    unit: new THREE.BoxGeometry(1, 1, 1),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 8),
    // sider i BoxGeometry: +x bak, −x front, +y, −y, +z, −z
    cabMats: (fields) => {
      let m = fronts.get(fields);
      if (!m) {
        const front = new THREE.MeshStandardMaterial({ map: grilleTexture(fields), roughness: 0.6, metalness: 0.3 });
        fronts.set(fields, (m = [dark, front, dark, dark, side, side]));
      }
      return m;
    },
    steel: new THREE.MeshStandardMaterial({ color: '#3b3e42', roughness: 0.4, metalness: 0.7 }),
    link: new THREE.MeshStandardMaterial({ color: '#8b9096', roughness: 0.35, metalness: 0.8 }),
  };
  return shared;
}

/**
 * Line arrays ved plasseringene, i én gruppe (instansiert: noen få tegnekall uansett antall).
 * `scale` skalerer hele hengen, `drop` er avstanden (i full størrelse) fra opphengspunktet ned til
 * overkanten av øverste kasse. `fields` er antall grillfelt på fronten av hver kasse (bredden er den samme).
 */
export function buildLineArrays(places: ArrayPlacement[], opts: { scale?: number; drop?: number; fields?: number } = {}) {
  const { scale = 1, drop = 1.5, fields = 3 } = opts;
  const P = parts();
  const cabs: THREE.Matrix4[] = [];
  const steel: THREE.Matrix4[] = [];
  const links: THREE.Matrix4[] = [];
  const chains: THREE.Matrix4[] = [];
  const Z = new THREE.Vector3(0, 0, 1);
  const I = new THREE.Quaternion();
  const local = (x: number, y: number, z: number, sx: number, sy: number, sz: number) =>
    new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), I, new THREE.Vector3(sx, sy, sz));
  for (const pl of places) {
    const base = new THREE.Matrix4().compose(
      new THREE.Vector3(pl.x, pl.y, pl.z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), pl.yaw),
      new THREE.Vector3(scale, scale, scale),
    );
    const put = (list: THREE.Matrix4[], m: THREE.Matrix4) => list.push(base.clone().multiply(m));
    // kassene: hver henger i fremre overkant av kassen over, og vinkles litt mer ned
    let px = 0;
    let py = -drop;
    let ang = 0;
    let first: THREE.Matrix4 | null = null;
    for (const a of SPLAY) {
      ang += a;
      const q = new THREE.Quaternion().setFromAxisAngle(Z, THREE.MathUtils.degToRad(ang));
      const c = new THREE.Vector3(px, py, 0).sub(new THREE.Vector3(-D / 2, H / 2, 0).applyQuaternion(q));
      const m = new THREE.Matrix4().compose(c, q, new THREE.Vector3(1, 1, 1));
      put(cabs, m);
      first ??= m;
      // riggebeslag på sidene, foran og bak, som griper over i neste kasse
      for (const s of [-1, 1]) {
        put(links, m.clone().multiply(local(-D / 2 + 0.05, -0.02, s * (W / 2 + 0.012), 0.06, H + 0.06, 0.024)));
        put(links, m.clone().multiply(local(D / 2 - 0.07, 0.04, s * (W / 2 + 0.012), 0.06, H * 0.7 + 0.04, 0.024)));
      }
      const step = new THREE.Vector3(0, -H, 0).applyQuaternion(q);
      px += step.x;
      py += step.y;
    }
    // bumper: rammeverk oppå øverste kasse med to tverrstag og løftebøyler
    const b = first!;
    for (const s of [-1, 1]) put(steel, b.clone().multiply(local(0.12, H / 2 + 0.05, s * (W / 2 - 0.04), 1.05, 0.1, 0.07)));
    for (const x of [-D / 2 + 0.04, D / 2 + 0.3]) put(steel, b.clone().multiply(local(x, H / 2 + 0.05, 0, 0.07, 0.1, W - 0.04)));
    for (const x of [-0.12, 0.4]) {
      put(steel, b.clone().multiply(local(x, H / 2 + 0.16, 0, 0.06, 0.14, 0.5)));
      // kjetting fra løftepunktet opp til motoren, og en kort kjetting fra motoren til opphenget
      const top = new THREE.Vector3(x, H / 2 + 0.23, 0).applyMatrix4(b);
      const mBot = -0.62;
      put(chains, local(top.x, (top.y + mBot) / 2, top.z, 0.022, mBot - top.y, 0.022));
      put(steel, local(top.x, -0.44, top.z, 0.3, 0.36, 0.34));
      put(chains, local(top.x, -0.13, top.z, 0.022, 0.26, 0.022));
    }
  }
  const G = new THREE.Group();
  G.name = 'line-arrays';
  const inst = (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], list: THREE.Matrix4[]) => {
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((m, i) => im.setMatrixAt(i, m));
    im.castShadow = true;
    im.computeBoundingSphere();
    G.add(im);
  };
  inst(P.cab, P.cabMats(fields), cabs);
  inst(P.unit, P.steel, steel);
  inst(P.unit, P.link, links);
  inst(P.cyl, P.link, chains);
  return G;
}
