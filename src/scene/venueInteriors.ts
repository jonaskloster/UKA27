import * as THREE from 'three';
import { glow } from './glow';
import { instBoxes, instCyl, type Box } from './nbInterior';

/*
 * Innredning av lokalene som ikke har interiør fra egne uttrekk: Skala og Servering D (nybygget, plan 2),
 * Sitatet og Vuelie (nybyggets kjeller, U2/U1), Lyche (fløyen, U1) og Strossa (fløyen, U2).
 *
 * Plassering etter tegningene (verdenskoordinater, x nord, z øst):
 *  - Skala (NB plan 2 og 3): scenen +0,8 m i nordenden, «11 rader à 16 stoler – totalt 176 stoler»,
 *    miksebord bakerst, trapp langs vestveggen opp til galleriet i plan 3 langs sørsiden (buet mot øst),
 *    motortrekk over salen.
 *  - Servering D (NB plan 2): buet bar («bar D») i østenden med bakbar, sofaer og småbord langs nordveggen,
 *    dansegulv i midten, miksebord i sørvest.
 *  - Sitatet (blackbox, NB U2/U1): ingen tribune, stoler rett på gulvet i to blokker med midtgang,
 *    scenen i nordenden, teknisk bro med miksebord i sørenden på U1.
 *  - Vuelie (intimkonsert, NB U2/U1): miksebord vest i salen, scenen i østenden, galleri på U1 i vest.
 *  - Lyche (NB U1, gamlebygget): bar (buet ende og L), spiraltrapp i vest, kjøkken bak skilleveggen i
 *    østenden, bord i salen og i glassarkaden langs sørfasaden.
 *  - Strossa (NB U2, gamlebygget): åpen sal; scene i vestenden, bar langs nordveggen, ståbord og sofaer.
 * Møblene er skjønnsmessige der tegningene ikke viser dem. Ytterveggene er lave, så lokalet kan sees fra
 * alle kanter i røntgenvisningen.
 */

type Cyl = [number, number, number, number, number];
type Pt = [number, number];

const M = {
  wall: new THREE.MeshStandardMaterial({ color: '#e7e2d9', roughness: 0.9 }),
  darkWall: new THREE.MeshStandardMaterial({ color: '#232226', roughness: 0.85 }),
  black: new THREE.MeshStandardMaterial({ color: '#141416', roughness: 0.6 }),
  steel: new THREE.MeshStandardMaterial({ color: '#b9bec4', roughness: 0.3, metalness: 0.8 }),
  metal: new THREE.MeshStandardMaterial({ color: '#3b3f45', roughness: 0.4, metalness: 0.6 }),
  wood: new THREE.MeshStandardMaterial({ color: '#8a6440', roughness: 0.55 }),
  darkWood: new THREE.MeshStandardMaterial({ color: '#4a2f22', roughness: 0.5 }),
  top: new THREE.MeshStandardMaterial({ color: '#1f1c1a', roughness: 0.3, metalness: 0.25 }),
  red: new THREE.MeshStandardMaterial({ color: '#7d2a28', roughness: 0.8 }),
  wine: new THREE.MeshStandardMaterial({ color: '#5a1f22', roughness: 0.8 }),
  sofa: new THREE.MeshStandardMaterial({ color: '#2f3238', roughness: 0.75 }),
  teal: new THREE.MeshStandardMaterial({ color: '#2f5847', roughness: 0.8 }),
  curtain: new THREE.MeshStandardMaterial({ color: '#2a0d10', roughness: 1 }),
  shelf: glow(new THREE.MeshStandardMaterial({ color: '#3a2a1f', emissive: '#ffb066' }), 0.7, 0.9),
  lamp: glow(new THREE.MeshStandardMaterial({ color: '#fff6e6', emissive: '#ffe9c4' }), 0.6, 2.0),
  stageLamp: glow(new THREE.MeshStandardMaterial({ color: '#202024', emissive: '#ffd9a0' }), 0.5, 1.2),
  danceFloor: new THREE.MeshStandardMaterial({ color: '#141418', roughness: 0.15, metalness: 0.3 }),
};
const FLOOR = {
  oak: new THREE.MeshStandardMaterial({ color: '#9a7652', roughness: 0.55 }),
  darkOak: new THREE.MeshStandardMaterial({ color: '#5e4634', roughness: 0.5 }),
  concrete: new THREE.MeshStandardMaterial({ color: '#4a4744', roughness: 0.8 }),
  black: new THREE.MeshStandardMaterial({ color: '#1a1a1d', roughness: 0.7 }),
  tile: new THREE.MeshStandardMaterial({ color: '#c9c6bf', roughness: 0.6 }),
};

/** Samler bokser og sylindre per materiale og lager instansierte mesher. */
class Kit {
  readonly group: THREE.Group;
  private boxes = new Map<THREE.Material, Box[]>();
  private cyls = new Map<THREE.Material, Cyl[]>();
  constructor(
    name: string,
    readonly y: number,
  ) {
    this.group = new THREE.Group();
    this.group.name = name;
  }
  box(mat: THREE.Material, x0: number, z0: number, x1: number, z1: number, ya: number, yb: number) {
    const l = this.boxes.get(mat) ?? [];
    l.push([(x0 + x1) / 2, (ya + yb) / 2, (z0 + z1) / 2, Math.abs(x1 - x0), yb - ya, Math.abs(z1 - z0)]);
    this.boxes.set(mat, l);
  }
  cyl(mat: THREE.Material, x: number, z: number, r: number, ya: number, yb: number) {
    const l = this.cyls.get(mat) ?? [];
    l.push([x, (ya + yb) / 2, z, r, yb - ya]);
    this.cyls.set(mat, l);
  }
  /** Stol med rygg; `face` = retningen den som sitter ser. */
  chair(mat: THREE.Material, x: number, z: number, face: 'x+' | 'x-' | 'z+' | 'z-', y = this.y, w = 0.46) {
    const h = w / 2;
    this.box(mat, x - h, z - h, x + h, z + h, y, y + 0.45);
    const t = 0.07;
    if (face === 'x+') this.box(mat, x - h, z - h, x - h + t, z + h, y + 0.45, y + 0.85);
    if (face === 'x-') this.box(mat, x + h - t, z - h, x + h, z + h, y + 0.45, y + 0.85);
    if (face === 'z+') this.box(mat, x - h, z - h, x + h, z - h + t, y + 0.45, y + 0.85);
    if (face === 'z-') this.box(mat, x - h, z + h - t, x + h, z + h, y + 0.45, y + 0.85);
  }
  /** Firerbord med stoler. */
  table4(x: number, z: number, chairMat: THREE.Material = M.red, y = this.y) {
    this.box(M.wood, x - 0.4, z - 0.4, x + 0.4, z + 0.4, y + 0.71, y + 0.75);
    this.cyl(M.black, x, z, 0.05, y, y + 0.71);
    this.chair(chairMat, x + 0.65, z, 'x-', y);
    this.chair(chairMat, x - 0.65, z, 'x+', y);
    this.chair(chairMat, x, z + 0.65, 'z-', y);
    this.chair(chairMat, x, z - 0.65, 'z+', y);
  }
  /** Tomannsbord (stolene langs z). */
  table2(x: number, z: number, chairMat: THREE.Material = M.red, y = this.y) {
    this.box(M.wood, x - 0.35, z - 0.35, x + 0.35, z + 0.35, y + 0.71, y + 0.75);
    this.cyl(M.black, x, z, 0.05, y, y + 0.71);
    this.chair(chairMat, x, z + 0.6, 'z-', y);
    this.chair(chairMat, x, z - 0.6, 'z+', y);
  }
  highTable(x: number, z: number, y = this.y) {
    this.cyl(M.wood, x, z, 0.35, y + 1.06, y + 1.1);
    this.cyl(M.metal, x, z, 0.04, y, y + 1.06);
    this.cyl(M.metal, x, z, 0.25, y, y + 0.03);
  }
  bar(x0: number, z0: number, x1: number, z1: number, y = this.y) {
    this.box(M.darkWood, x0, z0, x1, z1, y, y + 1.04);
    this.box(M.top, x0 - 0.03, z0 - 0.03, x1 + 0.03, z1 + 0.03, y + 1.04, y + 1.08);
  }
  /** Lyshyller bak en bar (to lysende lister). */
  shelves(x0: number, z0: number, x1: number, z1: number, y = this.y) {
    this.box(M.shelf, x0, z0, x1, z1, y + 1.45, y + 1.49);
    this.box(M.shelf, x0, z0, x1, z1, y + 1.9, y + 1.94);
  }
  /** Scene: plattform, bakteppe langs én side og lysrigg. */
  stage(x0: number, z0: number, x1: number, z1: number, h: number, back: 'x+' | 'x-' | 'z+' | 'z-', rigY: number, y = this.y) {
    this.box(M.black, x0, z0, x1, z1, y, y + h);
    const t = 0.12;
    const top = y + h + 4.0;
    if (back === 'x+') this.box(M.curtain, x1 - t, z0, x1, z1, y + h, top);
    if (back === 'x-') this.box(M.curtain, x0, z0, x0 + t, z1, y + h, top);
    if (back === 'z+') this.box(M.curtain, x0, z1 - t, x1, z1, y + h, top);
    if (back === 'z-') this.box(M.curtain, x0, z0, x1, z0 + t, y + h, top);
    // trussen over scenekanten og spotter
    const alongX = back === 'z+' || back === 'z-';
    if (alongX) {
      const zf = back === 'z+' ? z0 + 0.6 : z1 - 0.6;
      this.box(M.metal, x0 + 0.2, zf - 0.15, x1 - 0.2, zf + 0.15, rigY, rigY + 0.3);
      for (let x = x0 + 0.8; x < x1 - 0.5; x += 1.2) this.cyl(M.stageLamp, x, zf, 0.11, rigY - 0.35, rigY);
    } else {
      const xf = back === 'x+' ? x0 + 0.6 : x1 - 0.6;
      this.box(M.metal, xf - 0.15, z0 + 0.2, xf + 0.15, z1 - 0.2, rigY, rigY + 0.3);
      for (let z = z0 + 0.8; z < z1 - 0.5; z += 1.2) this.cyl(M.stageLamp, xf, z, 0.11, rigY - 0.35, rigY);
    }
  }
  /** Gulv etter et omriss (polygon i x/z). */
  floor(mat: THREE.Material, poly: Pt[], y = this.y) {
    const s = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, -z)));
    const g = new THREE.ShapeGeometry(s);
    g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, mat);
    m.position.y = y + 0.012;
    m.receiveShadow = true;
    this.group.add(m);
  }
  /** Lav vegg langs omrisset (utelat kanter med `skip`). */
  lowWalls(poly: Pt[], h = 1.1, skip: number[] = [], mat: THREE.Material = M.wall, y = this.y) {
    for (let i = 0; i < poly.length; i++) {
      if (skip.includes(i)) continue;
      const [ax, az] = poly[i];
      const [bx, bz] = poly[(i + 1) % poly.length];
      const len = Math.hypot(bx - ax, bz - az);
      const w = new THREE.Mesh(new THREE.BoxGeometry(0.2, h, len + 0.2), mat);
      w.position.set((ax + bx) / 2, y + h / 2, (az + bz) / 2);
      w.rotation.y = Math.atan2(bx - ax, bz - az);
      w.castShadow = w.receiveShadow = true;
      this.group.add(w);
    }
  }
  /** Buet disk (ringsektor rundt cx, cz mellom r0 og r1, vinkler i grader som polar(): 0 = nord, 90 = øst). */
  arcCounter(cx: number, cz: number, r0: number, r1: number, a0: number, a1: number, ya: number, yb: number, mat: THREE.Material) {
    const n = 24;
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= n; i++) {
      const a = THREE.MathUtils.degToRad(a0 + ((a1 - a0) * i) / n);
      pts.push(new THREE.Vector2(cx + r1 * Math.cos(a), -(cz + r1 * Math.sin(a))));
    }
    for (let i = n; i >= 0; i--) {
      const a = THREE.MathUtils.degToRad(a0 + ((a1 - a0) * i) / n);
      pts.push(new THREE.Vector2(cx + r0 * Math.cos(a), -(cz + r0 * Math.sin(a))));
    }
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: yb - ya, bevelEnabled: false, curveSegments: 1 });
    g.rotateX(-Math.PI / 2);
    g.translate(0, ya, 0);
    const m = new THREE.Mesh(g, mat);
    m.castShadow = m.receiveShadow = true;
    this.group.add(m);
  }
  build() {
    for (const [mat, l] of this.boxes) this.group.add(instBoxes(l, mat));
    for (const [mat, l] of this.cyls) this.group.add(instCyl(l, mat, 20));
    return this.group;
  }
}

const rect = (x0: number, z0: number, x1: number, z1: number): Pt[] => [
  [x0, z0],
  [x1, z0],
  [x1, z1],
  [x0, z1],
];

// ---------------------------------------------------------------------------

function skala(y: number) {
  const K = new Kit('lokale-skala', y);
  K.floor(FLOOR.darkOak, rect(-6.3, 46.7, 11.9, 59.8));
  K.lowWalls(rect(-6.3, 46.7, 11.9, 59.8), 1.1, [], M.darkWall);
  // scenen +0,8 m i nordenden, bakteppe mot nordveggen, rigg over scenekanten
  K.stage(7.1, 48.6, 11.85, 59.7, 0.8, 'x+', y + 7.0);
  // 11 rader à 16 stoler mot scenen
  for (let i = 0; i < 11; i++) for (let j = 0; j < 16; j++) K.chair(M.wine, 5.3 - i * 0.92, 50.25 + j * 0.6, 'x+');
  // miksebord bakerst
  K.box(M.black, -4.75, 52.9, -3.95, 55.1, y, y + 1.0);
  K.chair(M.black, -5.2, 53.6, 'x+');
  K.chair(M.black, -5.2, 54.4, 'x+');
  // trapp langs vestveggen opp til galleriet i plan 3 (+4 m)
  const steps = 22;
  const rise = 4.0 / steps;
  for (let k = 0; k < steps; k++) {
    const xa = 4.6 - (k * 7.7) / steps;
    K.box(M.darkWood, xa - 7.7 / steps, 47.0, xa, 48.8, y, y + (k + 1) * rise);
  }
  // galleriet langs sørsiden (plan 3), med buet hjørne mot øst og rekkverk
  const gy = y + 4.0;
  K.box(M.darkWood, -6.25, 46.75, -3.65, 59.75, gy - 0.25, gy);
  K.box(M.darkWood, -3.65, 57.95, 1.4, 59.75, gy - 0.25, gy);
  K.box(M.metal, -3.7, 48.9, -3.6, 57.9, gy + 0.95, gy + 1.0);
  K.box(M.metal, -3.6, 57.9, 1.4, 58.0, gy + 0.95, gy + 1.0);
  for (let j = 0; j < 14; j++) K.chair(M.wine, -4.9, 49.6 + j * 0.6, 'x+', gy);
  // motortrekk over salen
  for (const z of [49.4, 52.6, 55.8, 59.0]) K.box(M.metal, -5.5, z - 0.12, 11.4, z + 0.12, y + 7.1, y + 7.3);
  return K.build();
}

function serveringD(y: number) {
  const K = new Kit('lokale-servering-d', y);
  const room = rect(-17.35, 50.15, -9.0, 64.95);
  K.floor(FLOOR.oak, room);
  K.lowWalls(room);
  // dansegulv i midten
  K.box(M.danceFloor, -14.6, 53.6, -10.9, 60.4, y + 0.012, y + 0.03);
  // «bar D»: buet disk i østenden, bakbar med lyshyller langs østveggen
  K.arcCounter(-12.1, 64.7, 2.75, 3.4, 200, 340, y, y + 1.04, M.darkWood);
  K.arcCounter(-12.1, 64.7, 2.7, 3.45, 200, 340, y + 1.04, y + 1.08, M.top);
  K.box(M.darkWood, -15.4, 64.35, -9.4, 64.85, y, y + 0.9);
  K.shelves(-15.2, 64.75, -9.6, 64.88);
  for (let a = 210; a <= 330; a += 20) {
    const r = 3.9;
    const t = THREE.MathUtils.degToRad(a);
    K.cyl(M.black, -12.1 + r * Math.cos(t), 64.7 + r * Math.sin(t), 0.18, y + 0.7, y + 0.76);
    K.cyl(M.metal, -12.1 + r * Math.cos(t), 64.7 + r * Math.sin(t), 0.03, y, y + 0.7);
  }
  // sofaer og småbord langs nordveggen
  K.box(M.sofa, -9.95, 52.3, -9.15, 59.0, y, y + 0.44);
  K.box(M.sofa, -9.35, 52.3, -9.1, 59.0, y + 0.44, y + 0.95);
  for (const z of [53.4, 55.6, 57.8]) {
    K.cyl(M.wood, -10.6, z, 0.32, y + 0.5, y + 0.54);
    K.cyl(M.black, -10.6, z, 0.04, y, y + 0.5);
    K.cyl(M.teal, -11.3, z - 0.4, 0.22, y, y + 0.45);
    K.cyl(M.teal, -11.3, z + 0.4, 0.22, y, y + 0.45);
  }
  // miksebord i sørvest
  K.box(M.black, -15.9, 51.0, -15.0, 52.6, y, y + 1.0);
  return K.build();
}

function sitatet(y: number) {
  const K = new Kit('lokale-sitatet', y);
  const room = rect(-6.25, 46.6, 9.4, 59.9);
  K.floor(FLOOR.black, room);
  K.lowWalls(room, 1.1, [], M.darkWall);
  // stoler rett på gulvet (ingen tribune): to blokker med midtgang langs salen, vendt mot scenen i nord
  const zMid = 53.25;
  const aisle = 0.6; // halve midtgangen
  for (let i = 0; i < 10; i++) {
    const x = 5.0 - i * 0.95;
    for (let j = 0; j < 7; j++) {
      const dz = aisle + 0.28 + j * 0.56;
      K.chair(M.wine, x, zMid - dz, 'x+', y);
      K.chair(M.wine, x, zMid + dz, 'x+', y);
    }
  }
  // scenegulvet i nordenden med bakteppe og rigg
  K.stage(6.4, 47.2, 9.3, 59.3, 0.3, 'x+', y + 5.8);
  // teknisk bro med miksebord i sørenden på U1
  const by = -1.3;
  K.box(M.metal, -6.2, 46.7, -4.85, 59.8, by - 0.2, by);
  K.box(M.metal, -4.9, 46.7, -4.8, 59.8, by + 0.95, by + 1.0);
  K.box(M.black, -6.0, 52.2, -5.4, 54.6, by, by + 1.0);
  return K.build();
}

function vuelie(y: number) {
  const K = new Kit('lokale-vuelie', y);
  const room = rect(-16.1, 48.6, -6.75, 64.6);
  K.floor(FLOOR.black, room);
  K.lowWalls(room, 1.1, [], M.darkWall);
  // scenen i østenden
  K.stage(-15.5, 61.4, -7.4, 64.45, 0.6, 'z+', y + 5.6);
  // miksebord vest i salen, ståbord langs sideveggene
  K.box(M.black, -12.9, 53.0, -11.1, 53.7, y, y + 1.0);
  for (const z of [55.5, 58.0]) {
    K.highTable(-15.4, z);
    K.highTable(-7.5, z);
  }
  // galleriet på U1 i vestenden
  const gy = -1.3;
  K.box(M.darkWood, -16.05, 48.65, -6.8, 51.8, gy - 0.25, gy);
  K.box(M.metal, -16.0, 51.75, -6.85, 51.85, gy + 0.95, gy + 1.0);
  for (let x = -15.2; x <= -7.8; x += 1.85) K.highTable(x, 50.3, gy);
  return K.build();
}

function lyche(y: number) {
  const K = new Kit('lokale-lyche', y);
  // salen innenfor fasaden og glassarkaden utenfor (sørfasaden ved x ca. −17,9)
  K.floor(FLOOR.oak, rect(-17.65, 10.4, -9.65, 32.0));
  K.floor(FLOOR.tile, rect(-17.65, 32.0, -9.65, 37.9));
  K.floor(FLOOR.oak, rect(-21.3, 10.3, -17.65, 37.6));
  K.lowWalls(
    [
      [-9.65, 10.4],
      [-9.65, 37.9],
      [-17.65, 37.9],
    ],
    1.1,
    [2],
  );
  K.box(M.wall, -17.65, 10.4, -9.65, 10.6, y, y + 1.1); // vestveggen
  // bar: buet ende og L-formet disk, lyshyller på nordveggen
  K.bar(-12.7, 18.6, -12.0, 23.2);
  K.bar(-12.0, 22.6, -10.0, 23.2);
  K.arcCounter(-12.35, 18.6, 0.0, 0.7, 180, 360, y, y + 1.04, M.darkWood);
  K.shelves(-9.85, 18.0, -9.7, 22.4);
  for (let z = 19.2; z < 22.4; z += 0.75) {
    K.cyl(M.black, -13.15, z, 0.19, y + 0.72, y + 0.78);
    K.cyl(M.metal, -13.15, z, 0.03, y, y + 0.72);
  }
  // spiraltrapp i vest
  K.cyl(M.metal, -11.3, 15.45, 0.08, y, y + 3.0);
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * Math.PI * 2 * 1.1;
    const r = 0.5;
    K.box(M.metal, -11.3 + Math.cos(a) * r - 0.4, 15.45 + Math.sin(a) * r - 0.15, -11.3 + Math.cos(a) * r + 0.4, 15.45 + Math.sin(a) * r + 0.15, y + k * 0.21, y + k * 0.21 + 0.05);
  }
  // kjøkkenet bak skilleveggen i østenden
  K.box(M.wall, -17.6, 31.95, -13.2, 32.1, y, y + 2.6);
  K.box(M.steel, -17.3, 37.2, -12.4, 37.85, y, y + 0.9);
  K.box(M.steel, -15.6, 33.8, -14.0, 36.0, y, y + 0.9);
  K.box(M.steel, -17.5, 32.4, -16.9, 36.6, y, y + 0.9);
  // bord i salen og i arkaden (to bord per bue)
  for (let z = 12.2; z < 31; z += 2.25) K.table4(-15.9, z);
  for (let z = 24.6; z < 31; z += 2.25) K.table4(-13.9, z);
  for (let z = 11.2; z < 37.4; z += 1.72) K.table2(-19.8, z);
  return K.build();
}

function strossa(y: number) {
  const K = new Kit('lokale-strossa', y);
  const room = rect(-17.5, 14.4, -9.7, 38.0);
  K.floor(FLOOR.concrete, room);
  K.lowWalls(room, 1.1, [], M.darkWall);
  // smårom og trapp i nordøst
  K.lowWalls(rect(-12.3, 31.0, -9.7, 37.6), 1.1, [], M.darkWall);
  // scene i vestenden
  K.stage(-17.3, 14.6, -11.2, 18.2, 0.5, 'z-', y + 3.1);
  // bar langs nordveggen og miksebord
  K.bar(-10.75, 23.5, -10.05, 30.0);
  K.shelves(-9.85, 23.7, -9.72, 29.8);
  K.box(M.black, -14.6, 25.0, -13.6, 26.4, y, y + 1.0);
  // ståbord langs sørveggen og sofaer i østenden
  for (const z of [21.0, 24.0, 27.0, 30.0, 33.0, 36.0]) K.highTable(-16.8, z);
  K.box(M.sofa, -17.3, 37.2, -12.8, 37.85, y, y + 0.44);
  K.box(M.sofa, -17.3, 37.65, -12.8, 37.9, y + 0.44, y + 0.95);
  return K.build();
}

/** Bygger interiørene; nivåene er gulvene i de respektive etasjene. */
export function buildVenueInteriors(levels: { nbPlan2: number; nbU2: number; lyche: number; strossa: number }) {
  const G = new THREE.Group();
  G.name = 'lokaler';
  G.add(skala(levels.nbPlan2), serveringD(levels.nbPlan2), sitatet(levels.nbU2), vuelie(levels.nbU2), lyche(levels.lyche), strossa(levels.strossa));
  return G;
}
