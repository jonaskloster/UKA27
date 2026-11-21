import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Massing, Point2 } from '../data/types';
import * as T from './textures';
import { glow } from './glow';
import { monogramGeometry } from './monogram';
import { buildEntrance } from './entrance';
import { sesamFront, SESAM } from './sesam';
import { GANG, gangToWorld, gangWallAt } from './gangen';
import { terrainHeight } from './terrain';
import { RUNDGANG } from './wingPlan2';

/*
 * Rundbygget – hovedvisningen, modellert mot kveldsbildet fra Elgeseter gate.
 *
 * Teknikk (samme som Abela-modellen, bare uten båt):
 *  - Fasaden er et rutenett på sylinderen der vindusåpningene er hull, ikke
 *    bilder limt på veggen. Hver åpning har smyg, karm og sprosser i geometri,
 *    glass med refleks og et lite rom bak (gir dybde og parallakse).
 *  - Én stor, håndmalt tekstur for hele veggen: flekker, mørkning under
 *    gesimsen og ved sokkelen, rennestriper under vinduesbrettene og myk skygge
 *    rundt åpningene. Fin puss-struktur som bump map.
 *  - Profilerte detaljer: smalt grått takutstikk med tynn lys takkant, sokkel med avfasing,
 *    nedløpsrør med albue og braketter.
 *
 * Vinkler: 0° = +x (nord), 90° = +z (øst), 180° = sør, 270° = vest (Elgeseter gate).
 */

export interface Cover {
  inside(p: Point2): boolean;
  height(p: Point2): number;
}

type Kind = 'rect' | 'lattice' | 'vent' | 'small' | 'shop' | 'entry';
interface Opening {
  kind: Kind;
  deg: number;
  y: number; // midten
  w: number;
  h: number;
  lit: boolean;
}

const RED = '#b5362b';
const U_OFF = 5; // grader – sømmen i rutenettet ligger mellom vinduskolonnene
const REVEAL = 0.32; // muråpningens dybde (smyg)
const ROOM = 1.1; // dybden på «rommet» bak glasset

const rad = (d: number) => (d * Math.PI) / 180;

function rng(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

export { glow };

// ---------------------------------------------------------------------------
// Fasadetekstur – hele omkretsen i én tekstur
// ---------------------------------------------------------------------------

/** Ren, jevn farge som på fløyen, bare med svak kornstøy (flekker og smuss så skittent ut). */
function wallTexture() {
  const W = 4096;
  const H = 1024;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const R = rng(91);
  g.fillStyle = RED;
  g.fillRect(0, 0, W, H);
  // fin kornstøy
  const img = g.getImageData(0, 0, W, H);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (R() - 0.5) * 5;
    img.data[i] += n;
    img.data[i + 1] += n * 0.8;
    img.data[i + 2] += n * 0.8;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

/** Fin puss-struktur til bump map (fliser). */
export function plasterBump(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const R = rng(7);
  const img = g.createImageData(256, 256);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 128 + (R() - 0.5) * 90;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  g.filter = 'blur(1px)';
  g.drawImage(c, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** «Rom» bak glasset: varmt opplyst eller mørkt. */
function roomTexture(lit: boolean) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d')!;
  // vegg, gulv og en taklampe – mykt og varmt
  const wall = g.createLinearGradient(0, 0, 0, 128);
  if (lit) {
    wall.addColorStop(0, '#d98a48');
    wall.addColorStop(0.7, '#b8662f');
    wall.addColorStop(1, '#6a3518');
  } else {
    wall.addColorStop(0, '#2c3238');
    wall.addColorStop(1, '#121519');
  }
  g.fillStyle = wall;
  g.fillRect(0, 0, 128, 128);
  if (lit) {
    const lamp = g.createRadialGradient(64, 18, 2, 64, 30, 70);
    lamp.addColorStop(0, 'rgba(255,236,190,0.95)');
    lamp.addColorStop(1, 'rgba(255,200,130,0)');
    g.fillStyle = lamp;
    g.fillRect(0, 0, 128, 128);
  }
  // gardinkanter (svake) i stedet for møbelsilhuetter
  g.fillStyle = lit ? 'rgba(255,230,190,0.18)' : 'rgba(255,255,255,0.05)';
  g.fillRect(0, 0, 18, 128);
  g.fillRect(110, 0, 18, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------------------------------------------------------------------------
// Geometri
// ---------------------------------------------------------------------------

class Builder {
  pos: number[] = [];
  uv: number[] = [];
  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, ua = [0, 0, 1, 1]) {
    // a-b-c-d mot klokka sett fra forsiden
    this.pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
    const [u0, v0, u1, v1] = ua;
    this.uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeVertexNormals();
    return g;
  }
}

export function buildRotunda(m: Massing, covers: Cover[]) {
  const G = new THREE.Group();
  G.name = 'rundbygget';
  const enter: THREE.Object3D[] = [];
  const [cx, cz] = m.circle!.center;
  const r = m.circle!.radius;
  const eave = m.eave;
  const vmin = -1.6; // muren går ned under bakken (terrenget faller mot Elgeseter gate)
  const vmax = eave - 0.4; // der takutstikket begynner (litt rød mur over de øverste vinduene)
  const C = 2 * Math.PI * r;
  const P = (deg: number, y: number, R = r) => new THREE.Vector3(cx + R * Math.cos(rad(deg)), y, cz + R * Math.sin(rad(deg)));
  const uOf = (deg: number) => r * rad((((deg - U_OFF) % 360) + 360) % 360);
  const degOf = (u: number) => U_OFF + (u / r) * (180 / Math.PI);
  const coverAt = (p: Point2) => covers.reduce((h, c) => (c.inside(p) ? Math.max(h, c.height(p)) : h), -Infinity);
  const probe = (deg: number): Point2 => [cx + (r + 1.4) * Math.cos(rad(deg)), cz + (r + 1.4) * Math.sin(rad(deg))];

  // ---------- Åpninger ----------
  const R = rng(19);
  const openings: Opening[] = [];
  for (let i = 0; i < 16; i++) {
    const deg = 270 + i * 22.5;
    const cov = coverAt(probe(deg));
    const rows: Opening[] = [
      // mål fra frontbildet (minst perspektiv): øverste rad rett under takutstikket
      { kind: 'rect', deg, y: eave - 1.95, w: 1.25, h: 2.05, lit: R() < 0.55 },
      { kind: 'lattice', deg, y: eave - 4.25, w: 1.35, h: 1.35, lit: false },
      { kind: 'vent', deg, y: eave - 7.3, w: 0.36, h: 0.36, lit: false },
    ];
    for (const o of rows) {
      if (o.y - o.h / 2 < cov + 0.1) continue;
      if (o.kind === 'vent' && (i <= 1 || i === 15)) continue; // bak og inntil inngangspartiet
      openings.push(o);
    }
    const d2 = deg + 11.25;
    if (eave - 1.25 > coverAt(probe(d2)) + 0.2) openings.push({ kind: 'small', deg: d2, y: eave - 1.25, w: 0.2, h: 0.2, lit: false });
  }
  // Sesam på hver side av inngangspartiet: til høyre (sørvest) der kiosken var, og til venstre
  // (nordvest) under vinduskolonnen ved 315°
  // gjennomgang i muren bak hovedinngangen (døra står i inngangspartiet foran; vestibyl og trapp innenfor)
  openings.push({ kind: 'entry', deg: 270, y: (-1.1 + 4.1) / 2, w: 4.0, h: 4.1 + 1.1, lit: false });
  // gjennomgang i muren mot øst: gangen fra Rundhallen opp til Origo (gangen.ts), inne i fløyen
  {
    const [gx, gz] = gangToWorld(0, r);
    const gangDeg = (Math.atan2(gz - cz, gx - cx) * 180) / Math.PI;
    openings.push({ kind: 'entry', deg: gangDeg, y: (-0.25 + 5.2) / 2, w: GANG.width + 0.3, h: 5.45, lit: false });
  }
  // gjennomgang mot nordøst: den runde gangen utenfor Storsalens nordre utgang og trappa opp til Selskapssiden
  // (wingPlan2.ts) ligger der muren ellers ville gått (ca. 16–36°)
  openings.push({ kind: 'entry', deg: 26, y: (RUNDGANG.floor - 0.2 + RUNDGANG.top + 0.15) / 2, w: r * rad(20.5), h: RUNDGANG.top + 0.35 - RUNDGANG.floor, lit: false });
  // butikkgulvet følger fortauet utenfor (avrundet til 5 cm)
  const shopFloor = new Map<number, number>();
  for (const deg of [228, 315]) {
    const p = P(deg, 0, r + 1.2);
    const f = Math.round(terrainHeight(p.x, p.z) * 20) / 20 + 0.03;
    shopFloor.set(deg, f);
    openings.push({ kind: 'shop', deg, y: f + SESAM.OPEN_H / 2, w: SESAM.OPEN_W, h: SESAM.OPEN_H, lit: true });
  }
  // nedløpsrør: røret ved den venstre Sesam er flyttet nærmere hovedinngangen (302°)
  const pipes = [242, 198, 302, 30, 140].filter((d) => coverAt(probe(d)) < -1);

  // ---------- Veggen som rutenett med hull ----------
  const rects = openings.map((o) => {
    const uc = uOf(o.deg);
    return { u0: uc - o.w / 2, u1: uc + o.w / 2, v0: o.y - o.h / 2, v1: o.y + o.h / 2, o };
  });
  const ub = new Set<number>();
  for (let u = 0; u < C; u += 0.3) ub.add(+u.toFixed(4));
  ub.add(+C.toFixed(4));
  for (const q of rects) {
    ub.add(+q.u0.toFixed(4));
    ub.add(+q.u1.toFixed(4));
  }
  const us = [...ub].sort((a, b) => a - b);
  const plinthTop = 0.55;
  const vb = new Set<number>([vmin, plinthTop, vmax]);
  for (const q of rects) {
    if (q.v0 > vmin && q.v0 < vmax) vb.add(+q.v0.toFixed(4));
    if (q.v1 > vmin && q.v1 < vmax) vb.add(+q.v1.toFixed(4));
  }
  const vs = [...vb].sort((a, b) => a - b);
  const wallB = new Builder();
  const plinthB = new Builder();
  for (let i = 0; i < us.length - 1; i++) {
    const u0 = us[i];
    const u1 = us[i + 1];
    if (u1 - u0 < 1e-5) continue;
    for (let j = 0; j < vs.length - 1; j++) {
      const v0 = vs[j];
      const v1 = vs[j + 1];
      const uc = (u0 + u1) / 2;
      const vc = (v0 + v1) / 2;
      if (rects.some((q) => uc > q.u0 && uc < q.u1 && vc > q.v0 && vc < q.v1)) continue;
      const isPlinth = v1 <= plinthTop + 1e-6;
      const Rr = isPlinth ? r + 0.07 : r;
      const a = P(degOf(u0), v0, Rr);
      const b = P(degOf(u1), v0, Rr);
      const c = P(degOf(u1), v1, Rr);
      const d = P(degOf(u0), v1, Rr);
      const uvs = [u0 / C, (v0 - vmin) / (vmax - vmin), u1 / C, (v1 - vmin) / (vmax - vmin)];
      // utovervendt: a, d, c / a, c, b (se kommentar i Builder)
      (isPlinth ? plinthB : wallB).quad(a, d, c, b, [uvs[0], uvs[1], uvs[0], uvs[3]]);
      // korrekte uv for andre trekant settes under (enkelt: bruk samme som hjørnene)
    }
  }
  // Builder.quad sin uv-mapping antar a-b-c-d; vi bygger veggen med egen uv-funksjon:
  const wallGeo = new THREE.BufferGeometry();
  {
    const pos: number[] = [];
    const uvv: number[] = [];
    const push = (B: Builder) => {
      for (let k = 0; k < B.pos.length; k += 3) {
        const x = B.pos[k];
        const y = B.pos[k + 1];
        const z = B.pos[k + 2];
        pos.push(x, y, z);
        let deg = (Math.atan2(z - cz, x - cx) * 180) / Math.PI;
        const u = uOf(deg);
        uvv.push(u / C, (y - vmin) / (vmax - vmin));
        void deg;
      }
    };
    push(wallB);
    wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    wallGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvv, 2));
    // radielle normaler gir myk sylinder
    const nrm: number[] = [];
    for (let k = 0; k < pos.length; k += 3) {
      const dx = pos[k] - cx;
      const dz = pos[k + 2] - cz;
      const l = Math.hypot(dx, dz) || 1;
      nrm.push(dx / l, 0, dz / l);
    }
    wallGeo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  }
  // uv-sømmen: trekanter som krysser u = 0/C får feil u. Siden sømmen ligger på et rutenettsnitt
  // (u = 0) og hver celle ligger helt på én side, rettes det ved å bruke cellens midtpunkt.
  {
    const uvA = wallGeo.getAttribute('uv') as THREE.BufferAttribute;
    for (let t = 0; t < uvA.count; t += 3) {
      const us3 = [uvA.getX(t), uvA.getX(t + 1), uvA.getX(t + 2)];
      if (Math.max(...us3) - Math.min(...us3) > 0.5) for (let k = 0; k < 3; k++) if (us3[k] < 0.5) uvA.setX(t + k, us3[k] + 1);
    }
  }
  const wallTex = wallTexture();
  const bump = plasterBump();
  bump.repeat.set(C / 1.6, (vmax - vmin) / 1.6);
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, bumpMap: bump, bumpScale: 1.2, roughness: 0.92 });
  const wall = new THREE.Mesh(wallGeo, wallMat);
  wall.castShadow = wall.receiveShadow = true;
  wall.userData.enter = 'storsalen';
  enter.push(wall);
  G.add(wall);
  // innerveggen, med åpning der gangen mot Origo går gjennom
  const ri = r - 0.4;
  const gA = gangWallAt(GANG.width / 2 + 0.1, ri).deg; // nordveggen
  const gB = gangWallAt(-GANG.width / 2 - 0.1, ri).deg; // sørveggen
  const innerShell = new THREE.Mesh(
    new THREE.CylinderGeometry(ri, ri, vmax - vmin, 96, 1, true, Math.PI / 2 - rad(gA + 360), rad(gA + 360 - gB)),
    new THREE.MeshStandardMaterial({ color: '#ddd6cc', roughness: 1, side: THREE.BackSide }),
  );
  innerShell.position.set(cx, (vmax + vmin) / 2, cz);
  G.add(innerShell);
  const plinthMat = new THREE.MeshStandardMaterial({ color: '#4d4844', roughness: 0.85, bumpMap: bump, bumpScale: 2 });
  const plinthMesh = new THREE.Mesh(plinthB.build(), plinthMat);
  plinthMesh.receiveShadow = true;
  G.add(plinthMesh);
  // avfaset overkant på sokkelen
  const cham = new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(r + 0.07, plinthTop), new THREE.Vector2(r + 0.01, plinthTop + 0.07)], 160), plinthMat);
  cham.position.set(cx, 0, cz);
  G.add(cham);

  // ---------- Smyg, rom bak glass, karmer, sprosser, brett ----------
  const revealB = new Builder();
  const stoneB = new Builder(); // smyg i grå stein (Sesam)
  const roomLit = new Builder();
  const roomDark = new Builder();
  const backLit = new Builder();
  const backDark = new Builder();
  const ventB = new Builder();
  const white = new THREE.MeshStandardMaterial({ color: '#f1ece2', roughness: 0.55 });
  const boxes: { pos: THREE.Vector3; yaw: number; s: THREE.Vector3 }[] = [];
  const glassList: { pos: THREE.Vector3; yaw: number; w: number; h: number }[] = [];
  const monoList: { pos: THREE.Vector3; yaw: number; s: THREE.Vector3 }[] = [];
  // plassering i en åpnings lokale system: x langs fasaden, y opp, z ut (negativ = inn i muren)
  const local = (o: Opening, x: number, y: number, z: number) => {
    const th = rad(o.deg);
    const n = new THREE.Vector3(Math.cos(th), 0, Math.sin(th));
    const t = new THREE.Vector3(-Math.sin(th), 0, Math.cos(th));
    return P(o.deg, o.y + y).add(t.multiplyScalar(x)).add(n.multiplyScalar(z));
  };
  const yawOf = (o: Opening) => Math.atan2(Math.cos(rad(o.deg)), Math.sin(rad(o.deg)));
  const box = (o: Opening, x: number, y: number, z: number, sx: number, sy: number, sz: number) =>
    boxes.push({ pos: local(o, x, y, z), yaw: yawOf(o), s: new THREE.Vector3(sx, sy, sz) });

  for (const o of openings) {
    const hw = o.w / 2;
    const hh = o.h / 2;
    const depth = o.kind === 'vent' || o.kind === 'small' ? 0.16 : o.kind === 'lattice' ? 0.24 : REVEAL;
    // smyg (fire sider) fra fasaden og inn til karmen
    const A = (x: number, y: number, z: number) => local(o, x, y, z);
    const target = o.kind === 'vent' || o.kind === 'small' ? ventB : o.kind === 'shop' ? stoneB : revealB;
    target.quad(A(-hw, -hh, 0), A(-hw, -hh, -depth), A(-hw, hh, -depth), A(-hw, hh, 0));
    target.quad(A(hw, -hh, -depth), A(hw, -hh, 0), A(hw, hh, 0), A(hw, hh, -depth));
    target.quad(A(-hw, hh, 0), A(-hw, hh, -depth), A(hw, hh, -depth), A(hw, hh, 0));
    target.quad(A(-hw, -hh, -depth), A(-hw, -hh, 0), A(hw, -hh, 0), A(hw, -hh, -depth));
    if (o.kind === 'vent' || o.kind === 'small') {
      ventB.quad(A(-hw, -hh, -depth), A(hw, -hh, -depth), A(hw, hh, -depth), A(-hw, hh, -depth));
      continue;
    }
    if (o.kind === 'entry') continue; // bare smyg; resten ligger i inngangspartiet og rundhallen.ts
    // rommet bak glasset (sider + bakvegg), fra smygen og innover
    const Bk = o.lit ? roomLit : roomDark;
    const z0 = -depth;
    // øverste rader: grunt «rom», så det ikke stikker inn i galleriet bak Storsalen
    const z1 = -depth - (o.kind === 'rect' || o.kind === 'lattice' ? 0.25 : ROOM);
    const ex = 0.25; // rommet er litt større enn åpningen
    Bk.quad(A(-hw - ex, -hh - ex, z1), A(-hw - ex, -hh - ex, z0), A(-hw - ex, hh + ex, z0), A(-hw - ex, hh + ex, z1));
    Bk.quad(A(hw + ex, -hh - ex, z0), A(hw + ex, -hh - ex, z1), A(hw + ex, hh + ex, z1), A(hw + ex, hh + ex, z0));
    Bk.quad(A(-hw - ex, hh + ex, z1), A(-hw - ex, hh + ex, z0), A(hw + ex, hh + ex, z0), A(hw + ex, hh + ex, z1));
    Bk.quad(A(-hw - ex, -hh - ex, z0), A(-hw - ex, -hh - ex, z1), A(hw + ex, -hh - ex, z1), A(hw + ex, -hh - ex, z0));
    (o.lit ? backLit : backDark).quad(A(-hw - ex, -hh - ex, z1), A(hw + ex, -hh - ex, z1), A(hw + ex, hh + ex, z1), A(-hw - ex, hh + ex, z1));
    if (o.kind === 'shop') {
      // Sesam: egen front (sesam.ts) med grå steinomramming i stedet for hvit karm
      const front = sesamFront(r, shopFloor.get(o.deg)!);
      front.position.copy(P(o.deg, 0));
      front.rotation.y = yawOf(o);
      G.add(front);
      continue;
    }
    // fasadeomramming (hvit karm utenpå muren)
    const cw = 0.14;
    box(o, -hw - cw / 2, 0, 0.035, cw, o.h + cw * 2, 0.07);
    box(o, hw + cw / 2, 0, 0.035, cw, o.h + cw * 2, 0.07);
    box(o, 0, hh + cw / 2, 0.035, o.w, cw, 0.07);
    box(o, 0, -hh - cw / 2, 0.035, o.w, cw, 0.07);
    if (o.kind === 'rect') {
      // vinduesbrett, ramme, midtpost og overlys
      box(o, 0, -hh - 0.05, 0.08, o.w + 0.36, 0.08, 0.26);
      const fz = -0.17;
      const f = 0.07;
      box(o, -hw + f / 2, 0, fz, f, o.h, 0.08);
      box(o, hw - f / 2, 0, fz, f, o.h, 0.08);
      box(o, 0, hh - f / 2, fz, o.w, f, 0.08);
      box(o, 0, -hh + f / 2, fz, o.w, f, 0.08);
      box(o, 0, hh - o.h * 0.26, fz, o.w, 0.06, 0.08); // overlys
      box(o, 0, 0, fz, 0.06, o.h, 0.08); // midtpost
      box(o, 0, -o.h * 0.13, fz, o.w, 0.045, 0.06); // tverrpost: fire ruter under overlyset
      glassList.push({ pos: local(o, 0, 0, -0.2), yaw: yawOf(o), w: o.w, h: o.h });
    } else if (o.kind === 'lattice') {
      // Samfundet-monogrammet: hvit plate med hull (se monogram.ts), glass bak
      monoList.push({ pos: local(o, 0, 0, -0.1), yaw: yawOf(o), s: new THREE.Vector3(o.w, o.h, 0.07) });
      glassList.push({ pos: local(o, 0, 0, -0.15), yaw: yawOf(o), w: o.w, h: o.h });
    }
  }
  const plasterInner = new THREE.MeshStandardMaterial({ color: '#c25445', roughness: 0.95, side: THREE.DoubleSide });
  const revealMesh = new THREE.Mesh(revealB.build(), plasterInner);
  revealMesh.receiveShadow = true;
  revealMesh.castShadow = true;
  const ventMesh = new THREE.Mesh(ventB.build(), new THREE.MeshStandardMaterial({ color: '#0d0e10', roughness: 1, side: THREE.DoubleSide }));
  const litTex = roomTexture(true);
  const darkTex = roomTexture(false);
  const litMat = glow(new THREE.MeshStandardMaterial({ map: litTex, emissive: 0xffffff, emissiveMap: litTex, roughness: 1, side: THREE.DoubleSide }), 0.3, 0.95);
  const litSide = glow(new THREE.MeshStandardMaterial({ color: '#8a4a24', emissive: '#b8622c', roughness: 1, side: THREE.DoubleSide }), 0.12, 0.55);
  const darkMat = glow(new THREE.MeshStandardMaterial({ map: darkTex, emissive: '#ffb878', roughness: 1, side: THREE.DoubleSide }), 0, 0.22);
  const darkSide = new THREE.MeshStandardMaterial({ color: '#202327', roughness: 1, side: THREE.DoubleSide });
  const stoneMesh = new THREE.Mesh(stoneB.build(), new THREE.MeshStandardMaterial({ color: '#8c8882', roughness: 0.9, side: THREE.DoubleSide }));
  stoneMesh.receiveShadow = true;
  G.add(stoneMesh);
  G.add(revealMesh, ventMesh, new THREE.Mesh(roomLit.build(), litSide), new THREE.Mesh(roomDark.build(), darkSide), new THREE.Mesh(backLit.build(), litMat), new THREE.Mesh(backDark.build(), darkMat));
  // karmer og sprosser (instanser)
  {
    const geo = new RoundedBoxGeometry(1, 1, 1, 1, 0.012);
    const im = new THREE.InstancedMesh(geo, white, boxes.length);
    const o3 = new THREE.Object3D();
    boxes.forEach((b, i) => {
      o3.position.copy(b.pos);
      o3.rotation.set(0, b.yaw, 0);
      o3.scale.copy(b.s);
      o3.updateMatrix();
      im.setMatrixAt(i, o3.matrix);
    });
    im.castShadow = true;
    im.receiveShadow = true;
    G.add(im);
  }
  // monogramvinduene (instanser av samme plate)
  {
    const im = new THREE.InstancedMesh(monogramGeometry(), white, monoList.length);
    const o3 = new THREE.Object3D();
    monoList.forEach((b, i) => {
      o3.position.copy(b.pos);
      o3.rotation.set(0, b.yaw, 0);
      o3.scale.copy(b.s);
      o3.updateMatrix();
      im.setMatrixAt(i, o3.matrix);
    });
    im.castShadow = true;
    im.receiveShadow = true;
    G.add(im);
  }
  // glass med refleks (litt gjennomsiktig, så rommet bak synes)
  {
    const glassMat = new THREE.MeshStandardMaterial({ color: '#0f161b', roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.3, envMapIntensity: 2.2, depthWrite: false });
    const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), glassMat, glassList.length);
    const o3 = new THREE.Object3D();
    glassList.forEach((g, i) => {
      o3.position.copy(g.pos);
      o3.rotation.set(0, g.yaw, 0);
      o3.scale.set(g.w, g.h, 1);
      o3.updateMatrix();
      im.setMatrixAt(i, o3.matrix);
    });
    im.renderOrder = 2;
    G.add(im);
  }

  // ---------- Takutstikk, takkant, takrenne, tak ----------
  // Bildet nærmere: et smalt, grått utstikk (ca. 0,85 m) med myk overgang fra muren, en tynn lys
  // takkant ytterst og en mørk renne. Ingen bred, lys «bjelle».
  const over = 0.85;
  const soffH = 0.5;
  const prof: THREE.Vector2[] = [];
  for (let i = 0; i <= 14; i++) {
    const t = (i / 14) * (Math.PI / 2);
    prof.push(new THREE.Vector2(r + over * (1 - Math.cos(t)), vmax + soffH * Math.sin(t)));
  }
  const soffitMat = new THREE.MeshStandardMaterial({ color: '#77756f', roughness: 0.8, side: THREE.DoubleSide });
  const bell = new THREE.Mesh(new THREE.LatheGeometry(prof, 192), soffitMat);
  bell.position.set(cx, 0, cz);
  bell.receiveShadow = true;
  bell.castShadow = true;
  // tynn takkant (beslag) ytterst
  const R0 = r + over;
  const y0 = vmax + soffH;
  const fasciaMat = new THREE.MeshStandardMaterial({ color: '#c3c0b9', roughness: 0.6, metalness: 0.2 });
  const corn = [
    [R0 - 0.02, y0 - 0.01], [R0 + 0.03, y0], [R0 + 0.045, y0 + 0.03], [R0 + 0.045, y0 + 0.2], [R0 + 0.02, y0 + 0.23],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const cornice = new THREE.Mesh(new THREE.LatheGeometry(corn, 192), fasciaMat);
  cornice.position.set(cx, 0, cz);
  cornice.castShadow = true;
  const pipeMat = new THREE.MeshStandardMaterial({ color: '#3b3f45', roughness: 0.4, metalness: 0.6 });
  const gutter = new THREE.Mesh(new THREE.TorusGeometry(R0 + 0.06, 0.05, 8, 192), pipeMat);
  gutter.rotation.x = Math.PI / 2;
  gutter.position.set(cx, y0 + 0.24, cz);
  const roofTex = T.roofSeams();
  roofTex.repeat.set(28, 1);
  const roofMat = new THREE.MeshStandardMaterial({ color: '#4c4c4e', map: roofTex, roughness: 0.55, metalness: 0.3 });
  const roofH = 1.35;
  const yR = y0 + 0.22; // takflaten starter på oversiden av takkanten
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(2.4, R0 + 0.04, roofH, 192, 1, false), roofMat);
  roof.position.set(cx, yR + roofH / 2, cz);
  roof.castShadow = true;
  roof.userData.enter = 'storsalen';
  enter.push(roof);
  G.add(bell, cornice, gutter, roof);

  // ---------- Lanterninen på toppen (etter bilder av taket) ----------
  // Lav, rund overbygning med en rad matte vinduer under et bredt, mørkt og flatt «lokk» som stikker godt
  // ut. På lokket står tre hvite master i en trekant som heller utover hver sin vei, holdt sammen av
  // strekkstag til en ring i midten. En liten aluminiumsstige går fra taket og
  // opp til lokket på siden mot nybygget.
  {
    const yTop = yR + roofH; // toppen av takkjeglen (radius 2,4)
    const drumR = 2.0;
    const drumH = 0.95;
    const capR = 2.95;
    const capH = 0.34;
    const dark = new THREE.MeshStandardMaterial({ color: '#2b2d30', roughness: 0.6, metalness: 0.35 });
    const capMat = new THREE.MeshStandardMaterial({ color: '#33363a', roughness: 0.5, metalness: 0.4, side: THREE.DoubleSide });
    const paneMat = new THREE.MeshStandardMaterial({ color: '#c4c9cc', emissive: '#c9cfd2', emissiveIntensity: 0.06, roughness: 0.3 });
    const white = new THREE.MeshStandardMaterial({ color: '#eef0f1', roughness: 0.35, metalness: 0.3 });
    const alu = new THREE.MeshStandardMaterial({ color: '#b9bdc2', roughness: 0.3, metalness: 0.85 });
    // trommelen med vinduer (mørke karmer, matte ruter)
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(drumR, drumR, drumH, 64), dark);
    drum.position.set(cx, yTop + drumH / 2, cz);
    G.add(drum);
    const panes = 14;
    const paneW = ((2 * Math.PI * drumR) / panes) * 0.8;
    const pane = new THREE.InstancedMesh(new THREE.BoxGeometry(paneW, drumH * 0.72, 0.03), paneMat, panes);
    const o3 = new THREE.Object3D();
    for (let k = 0; k < panes; k++) {
      const a = ((k + 0.5) / panes) * Math.PI * 2;
      o3.position.set(cx + (drumR + 0.03) * Math.cos(a), yTop + drumH * 0.47, cz + (drumR + 0.03) * Math.sin(a));
      o3.rotation.set(0, Math.PI / 2 - a, 0);
      o3.updateMatrix();
      pane.setMatrixAt(k, o3.matrix);
    }
    G.add(pane);
    // lokket: bred, flat skive med en høy, mørk kant (beslag) og svakt fall utover
    const yCap = yTop + drumH;
    const capProf = [
      [drumR, yCap], [capR - 0.04, yCap + 0.02], [capR, yCap + 0.05], [capR, yCap + capH], [capR - 0.05, yCap + capH + 0.02],
      [1.3, yCap + capH + 0.12], [0.001, yCap + capH + 0.14],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const cap = new THREE.Mesh(new THREE.LatheGeometry(capProf, 96), capMat);
    cap.position.set(cx, 0, cz);
    cap.castShadow = true;
    G.add(cap);
    const capTop = yCap + capH + 0.13;
    // retningen mot nybygget (stigen) og tvers på den
    const aN = rad(87);
    const dirN = new THREE.Vector3(Math.cos(aN), 0, Math.sin(aN));
    const side = new THREE.Vector3(-Math.sin(aN), 0, Math.cos(aN));
    const at = (u: number, w: number, y: number) => new THREE.Vector3(cx, y, cz).addScaledVector(side, u).addScaledVector(dirN, w);
    const rod = (a: THREE.Vector3, b: THREE.Vector3, rad0: number, m: THREE.Material, seg = 10) => {
      const d = b.clone().sub(a);
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rad0, rad0, d.length(), seg), m);
      mesh.position.copy(a).add(b).multiplyScalar(0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
      mesh.castShadow = true;
      G.add(mesh);
      return mesh;
    };
    // tre master i en trekant, hver heller utover i sin egen retning (120° mellom), på trekantede braketter.
    // Den ene peker bort fra nybygget, så de to andre står til hver side sett fra stigen.
    const lean = rad(13);
    const mastL = 8.4;
    const footR = 0.95;
    const hubY = capTop + 2.6;
    const hub = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.03, 6, 16), white);
    hub.rotation.x = Math.PI / 2;
    hub.position.set(cx, hubY, cz);
    G.add(hub);
    for (let k = 0; k < 3; k++) {
      const a = aN + Math.PI + (k * 2 * Math.PI) / 3;
      const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const foot = new THREE.Vector3(cx, capTop, cz).addScaledVector(out, footR);
      const top = foot.clone().addScaledVector(out, Math.sin(lean) * mastL).setY(capTop + Math.cos(lean) * mastL);
      rod(foot, top, 0.07, white);
      // brakett: trekantet plate i masteretningen, på en fotplate
      const tri = new THREE.Shape([new THREE.Vector2(-0.32, 0), new THREE.Vector2(0.32, 0), new THREE.Vector2(0.05, 0.75), new THREE.Vector2(-0.05, 0.75)]);
      const plate = new THREE.Mesh(new THREE.ExtrudeGeometry(tri, { depth: 0.04, bevelEnabled: false }), white);
      plate.position.copy(foot);
      plate.lookAt(plate.position.clone().add(new THREE.Vector3(-out.z, 0, out.x))); // platen står i planet til masten
      plate.translateZ(-0.02);
      G.add(plate);
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.7), white);
      base.position.copy(foot).setY(capTop + 0.03);
      base.lookAt(base.position.clone().add(out));
      G.add(base);
      // strekkstag fra ringen i midten ut til masten
      const tOut = foot.clone().addScaledVector(out, Math.tan(lean) * (hubY + 0.2 - capTop)).setY(hubY + 0.2);
      rod(new THREE.Vector3(cx, hubY, cz).addScaledVector(out, 0.2), tOut, 0.012, alu, 5);
      const clamp = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 10), white);
      clamp.position.copy(tOut);
      G.add(clamp);
    }
    // flaggstang midt på lokket med norsk flagg; skjult til vanlig, heises i historien (mai 1945, main.ts)
    {
      const fg = new THREE.Group();
      fg.name = 'flaggstang';
      fg.visible = false;
      const poleH = 10;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, poleH, 10), white);
      pole.position.set(cx, capTop + poleH / 2, cz);
      pole.castShadow = true;
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), new THREE.MeshStandardMaterial({ color: '#d9b45a', roughness: 0.35, metalness: 0.7 }));
      knob.position.set(cx, capTop + poleH + 0.08, cz);
      fg.add(pole, knob);
      // flagget (22:16), festet i stangen langs venstre kant; userData brukes til heising og vaiing
      const c = document.createElement('canvas');
      c.width = 220;
      c.height = 160;
      const g = c.getContext('2d')!;
      g.fillStyle = '#ba0c2f';
      g.fillRect(0, 0, 220, 160);
      g.fillStyle = '#ffffff';
      g.fillRect(60, 0, 40, 160);
      g.fillRect(0, 60, 220, 40);
      g.fillStyle = '#00205b';
      g.fillRect(70, 0, 20, 160);
      g.fillRect(0, 70, 220, 20);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const fw = 2.2;
      const fh = 1.6;
      const geo = new THREE.PlaneGeometry(fw, fh, 16, 4);
      geo.translate(fw / 2, -fh / 2, 0);
      const flag = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, side: THREE.DoubleSide }));
      flag.name = 'flagg';
      flag.castShadow = true;
      flag.position.set(cx, capTop + poleH - 0.05, cz);
      flag.rotation.y = Math.PI; // vaier ut mot vest (−x, mot Elgeseter gate), sett fra siden fra inngangen
      flag.userData = { top: capTop + poleH - 0.05, bottom: capTop + fh + 0.3, base: Float32Array.from(geo.attributes.position.array as Float32Array) };
      fg.add(flag);
      G.add(fg);
    }
    // aluminiumsstige fra takflaten opp til kanten av lokket, mot nybygget
    {
      const footR = capR + 0.75;
      const roofY = yR + roofH * ((R0 + 0.04 - footR) / (R0 + 0.04 - 2.4));
      const topR = capR + 0.02;
      const topY = yCap + capH + 0.1;
      for (const u of [-0.42, 0.42]) rod(at(u, footR, roofY), at(u, topR, topY), 0.03, alu, 6);
      const rungs = 5;
      for (let k = 1; k <= rungs; k++) {
        const t = k / (rungs + 1);
        const w = footR + (topR - footR) * t;
        const y = roofY + (topY - roofY) * t;
        rod(at(-0.42, w, y), at(0.42, w, y), 0.018, alu, 6);
      }
    }
  }

  // ---------- Nedløpsrør med albue og braketter ----------
  for (const deg of pipes) {
    const pts = [
      P(deg, y0 + 0.22, R0 + 0.07),
      P(deg, vmax - 0.1, R0 + 0.07),
      P(deg, vmax - 0.55, r + 0.45),
      P(deg, vmax - 1.0, r + 0.16),
      P(deg, 1.0, r + 0.16),
      P(deg, 0.35, r + 0.18),
      P(deg, 0.15, r + 0.42),
    ];
    const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.2);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 80, 0.055, 10, false), pipeMat);
    tube.castShadow = true;
    G.add(tube);
    for (let y = 1.5; y < vmax - 1; y += 2.2) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.015, 6, 12), pipeMat);
      ring.position.copy(P(deg, y, r + 0.16));
      ring.rotation.x = Math.PI / 2;
      G.add(ring);
    }
  }

  // ---------- Inngangspartiet mot Elgeseter gate ----------
  {
    // døra nær gatenivå (ca. 1,1 m under Rundhallen); trappa opp er innenfor (snittet)
    const ent = buildEntrance({ cx, cz, r, red: RED, bump, ground: terrainHeight(cx, cz - r - 2.0), doorY: -1.1 });
    G.add(ent.group);
    enter.push(...ent.enter);
  }

  return { group: G, enter, top: new THREE.Vector3(cx, eave + 5, cz) };
}
