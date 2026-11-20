import * as THREE from 'three';
import { glow } from './glow';
import { GANG, gangToWorld } from './gangen';
import { mergeStatic } from './merge';
import { KNAUS_STAIRS, stairEdge, stairHole } from './wingPlan2';

/*
 * Origo (Daglighallen på NB-tegningene): den store hallen i fløyens plan 1, mellom Ryttergangen og
 * glassgården/nybygget. Ryddet og forenklet etter bildet fra enden av Ryttergangen:
 *  - stor rund bue fra Ryttergangen inn i hallen, i den tykke, gamle vestveggen
 *  - grønne vegger, mørkt tak med en bjelke over søylene, blankt lyst terrazzogulv med mørke
 *    rammer rundt søylefotene (samme stil som Rundhallen)
 *  - to mørke, svakt utovervidende søyler med kobberkapitel (riflet bjelle) og krage
 *  - de to trappene opp til Knausgangen langs vestveggen, med mørke tretrinn og en massiv, grønn vange
 *    med mørk håndlist; ingen rom under trappene
 *  - tre dobbeltdører til glassgården/nybygget i østveggen (NB plan 1: x ca. −0,6, 2,95 og 6,4; den
 *    midterste i aksen til Ryttergangen), vinduer i de andre fagene (3,45 m fagdeling)
 *  - baren i sørhjørnet mot Daglighallen beholdes, sittegruppene i nord ryddes; puffene er fjernet
 * Mål fra NB plan 1 (verdenskoordinater, x nord, z øst). Søylene står på linjen z ca. 31,55.
 */

/** Nivåene i Origo: gulv (= nybyggets plan 1), himling (under plan 2) og plan 2 i fløyen (= WING_PLAN2). */
export const ORIGO = { floor: 2.0, ceiling: 5.18, upper: 6.6 };

const XS = -9.3; // sørveggen (mot Daglighallen)
const ZW = 26.6; // vestveggen (der trappene starter)
const ZW0 = 25.55; // baksiden av vestveggen (Ryttergangen ender inni den)
const ZE = 37.8; // østveggen (den gamle fasaden mot glassgården)
const ZE1 = 38.2;
/** Nordveggen er skrå (følger det gamle bygget): x ved z. */
const xN = (z: number) => 13.3 + 0.15 * (z - 27);
export const ORIGO_COLUMNS: [number, number][] = [
  [4.85, 31.55],
  [-0.25, 31.55],
];
const Z_BEAM = 31.55;
export const ORIGO_DOORS = [-0.5, 2.95, 6.4];
const WINDOWS = [-7.4, -3.95, 9.85, 13.3];
const DOOR = { w: 1.7, h: 2.45 };
const WIN = { w: 1.1, h: 1.85, y: 3.95 }; // samme som plan 1-vinduene i fasaden
const ARCH_R = 1.55;

function rng(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
function canvasTex(c: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Lys, blankpolert terrazzo med små steiner (2 × 2 m per rute). */
function terrazzoTex() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#b3bab6';
  g.fillRect(0, 0, 512, 512);
  const r = rng(77);
  const cols = ['#8c958f', '#d6dbd7', '#6f7a74', '#c4c9c3', '#9aa59e'];
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = cols[i % cols.length];
    const s = 0.6 + r() * 1.8;
    g.fillRect(r() * 512, r() * 512, s, s);
  }
  const t = canvasTex(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(0.5, 0.5);
  return t;
}

/** Kobberkapitelet: riflet, med lyse rygger og mørkere renner. */
function copperTex() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d')!;
  const n = 24;
  for (let i = 0; i < n; i++) {
    const x0 = (i * 512) / n;
    const gr = g.createLinearGradient(x0, 0, x0 + 512 / n, 0);
    gr.addColorStop(0, '#7a4127');
    gr.addColorStop(0.45, '#d99a6c');
    gr.addColorStop(0.6, '#e7b085');
    gr.addColorStop(1, '#7a4127');
    g.fillStyle = gr;
    g.fillRect(x0, 0, 512 / n + 1, 128);
  }
  const v = g.createLinearGradient(0, 0, 0, 128);
  v.addColorStop(0, 'rgba(255,230,200,0.25)');
  v.addColorStop(0.15, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(40,15,5,0.35)');
  g.fillStyle = v;
  g.fillRect(0, 0, 512, 128);
  const t = canvasTex(c);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

/** Myk lyskjegle på veggen (veggvaskere over åpningene). */
function poolTex() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(64, 8, 2, 64, 30, 90);
  gr.addColorStop(0, 'rgba(255,236,200,0.95)');
  gr.addColorStop(0.35, 'rgba(255,226,180,0.45)');
  gr.addColorStop(1, 'rgba(255,220,170,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  return canvasTex(c);
}

/** Rød infoskjerm. */
function screenTex() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 224;
  const g = c.getContext('2d')!;
  g.fillStyle = '#d4223a';
  g.fillRect(0, 0, 128, 224);
  g.fillStyle = '#fff';
  g.font = '700 26px "Futura", "Avenir Next Condensed", "Arial Narrow", sans-serif';
  g.textAlign = 'center';
  g.fillText('UKA-27', 64, 44);
  g.fillRect(24, 58, 80, 4);
  for (let i = 0; i < 4; i++) g.fillRect(22, 78 + i * 12, 84 - (i % 2) * 20, 5);
  g.strokeStyle = '#fff';
  g.lineWidth = 4;
  g.strokeRect(36, 140, 56, 56);
  g.beginPath();
  g.arc(64, 168, 14, 0, Math.PI * 2);
  g.stroke();
  return canvasTex(c);
}

/** Skiltet ved midtdøra: lokalene i nybygget. */
function wayTex() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 320;
  const g = c.getContext('2d')!;
  g.fillStyle = '#1d2420';
  g.font = '700 46px "Futura", "Avenir Next Condensed", "Arial Narrow", sans-serif';
  g.textBaseline = 'middle';
  ['SKALA', 'VOLLAN', 'EDGAR', 'SITATET', 'VUELIE'].forEach((t, i) => g.fillText(t, 8, 34 + i * 62));
  return canvasTex(c);
}

export interface OrigoOpts {
  floor?: number;
  ceiling?: number;
  upper?: number;
  /** Lysstyrke og antall punktlys (Ryttergangen-visningen i Storsal-modus bruker færre, men sterkere lys). */
  lights?: { at: [number, number][]; intensity: number; glow?: { day: number; night: number } };
}

/** Bygger Origo i verdenskoordinater. */
export function buildOrigo(opts: OrigoOpts = {}): THREE.Group {
  const F = opts.floor ?? ORIGO.floor;
  const C = opts.ceiling ?? ORIGO.ceiling;
  const UP = opts.upper ?? ORIGO.upper;
  const G = new THREE.Group();
  G.name = 'origo-hall';

  const M = {
    wall: new THREE.MeshStandardMaterial({ color: '#5e8170', roughness: 0.85 }),
    wallDark: new THREE.MeshStandardMaterial({ color: '#3e584b', roughness: 0.8 }),
    ceiling: new THREE.MeshStandardMaterial({ color: '#34413b', roughness: 0.9 }),
    floor: new THREE.MeshStandardMaterial({ map: terrazzoTex(), roughness: 0.16, metalness: 0.05 }),
    inlay: new THREE.MeshStandardMaterial({ color: '#3f5249', roughness: 0.2 }),
    shaft: new THREE.MeshStandardMaterial({ color: '#1e2a25', roughness: 0.75 }),
    copper: new THREE.MeshStandardMaterial({ map: copperTex(), color: '#ffffff', roughness: 0.38, metalness: 0.55, side: THREE.DoubleSide }),
    copperBand: new THREE.MeshStandardMaterial({ color: '#c98a5e', roughness: 0.3, metalness: 0.7 }),
    tread: new THREE.MeshStandardMaterial({ color: '#3a2620', roughness: 0.55 }),
    nosing: new THREE.MeshStandardMaterial({ color: '#9b9c98', roughness: 0.35, metalness: 0.7 }),
    rail: new THREE.MeshStandardMaterial({ color: '#4a2a1d', roughness: 0.4 }),
    frame: new THREE.MeshStandardMaterial({ color: '#1c2420', roughness: 0.5, metalness: 0.2 }),
    leaf: new THREE.MeshStandardMaterial({ color: '#243229', roughness: 0.45, metalness: 0.15 }),
    steel: new THREE.MeshStandardMaterial({ color: '#a7aaad', roughness: 0.3, metalness: 0.8 }),
    white: new THREE.MeshStandardMaterial({ color: '#eeeae2', roughness: 0.6 }),
    winGlass: glow(new THREE.MeshStandardMaterial({ color: '#cbd8dd', emissive: '#dce8ee', roughness: 0.1 }), 0.55, 0.3),
    doorGlass: glow(new THREE.MeshStandardMaterial({ color: '#4a3a28', emissive: '#f0cf9c', roughness: 0.1 }), 0.45, 0.8),
    panel: new THREE.MeshStandardMaterial({ color: '#33443c', roughness: 0.95 }),
    darkWood: new THREE.MeshStandardMaterial({ color: '#3b2419', roughness: 0.5 }),
    top: new THREE.MeshStandardMaterial({ color: '#1f1c1a', roughness: 0.3, metalness: 0.25 }),
    black: new THREE.MeshStandardMaterial({ color: '#262528', roughness: 0.6, metalness: 0.2 }),
    seat: new THREE.MeshStandardMaterial({ color: '#7d2a28', roughness: 0.8 }),
    sofa: new THREE.MeshStandardMaterial({ color: '#2c463c', roughness: 0.8 }),
    wood: new THREE.MeshStandardMaterial({ color: '#8a6440', roughness: 0.55 }),
    shelf: glow(new THREE.MeshStandardMaterial({ color: '#3a2a1f', emissive: '#ffb066' }), 0.7, 0.9),
    spot: glow(new THREE.MeshStandardMaterial({ color: '#fff6e6', emissive: '#ffe9c4' }), 1.4, 2.2),
  };

  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, shadow = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = shadow;
    m.receiveShadow = true;
    G.add(m);
    return m;
  };
  const box = (mat: THREE.Material, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, shadow = true) =>
    add(new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)), mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, shadow);
  /** Skrå bjelke/list mellom to punkter i xy-planet (z0–z1 på tvers). */
  const slope = (mat: THREE.Material, xa: number, ya: number, xb: number, yb: number, z0: number, z1: number, h: number) => {
    const len = Math.hypot(xb - xa, yb - ya);
    const m = add(new THREE.BoxGeometry(len, h, z1 - z0), mat, (xa + xb) / 2, (ya + yb) / 2, (z0 + z1) / 2);
    m.rotation.z = Math.atan2(yb - ya, xb - xa);
    return m;
  };
  /** Vannrett flate fra et polygon i (x, z); `down` = vender ned (himling). */
  const flat = (pts: [number, number][], y: number, mat: THREE.Material, down = false) => {
    const g = new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, down ? z : -z))));
    g.rotateX(down ? Math.PI / 2 : -Math.PI / 2);
    g.translate(0, y, 0);
    return add(g, mat, 0, 0, 0, false);
  };
  /** Vegg i xy-planet fra en Shape, ekstrudert fra z0 til z1. */
  const extrudeZ = (shape: THREE.Shape, z0: number, z1: number, mat: THREE.Material) => {
    const g = new THREE.ExtrudeGeometry(shape, { depth: z1 - z0, bevelEnabled: false, curveSegments: 28 });
    g.translate(0, 0, z0);
    return add(g, mat);
  };

  // buen fra Ryttergangen: midt i gangens akse
  const xc = gangToWorld(0, GANG.sEnd)[0];
  const archTop = F + GANG.headroom; // samme høyde som himlingen i gangen
  const spring = archTop - ARCH_R;

  // ---------- gulv ----------
  const FY = F + 0.012;
  flat(
    [
      [XS, ZW],
      [xc - ARCH_R - 0.05, ZW],
      [xc - ARCH_R - 0.05, ZW0],
      [xc + ARCH_R + 0.05, ZW0],
      [xc + ARCH_R + 0.05, ZW],
      [xN(ZW), ZW],
      [xN(ZE), ZE],
      [XS, ZE],
    ],
    FY,
    M.floor,
  );
  // mørke rammer rundt søylefotene (to firkanter)
  for (const [cx, cz] of ORIGO_COLUMNS)
    for (const [r, w] of [
      [1.45, 0.14],
      [1.15, 0.06],
    ])
      for (const s of [-1, 1]) {
        box(M.inlay, cx - r, FY, cz + s * r - w / 2, cx + r, FY + 0.003, cz + s * r + w / 2, false);
        box(M.inlay, cx + s * r - w / 2, FY, cz - r, cx + s * r + w / 2, FY + 0.003, cz + r, false);
      }
  // bord langs foten av veggene
  box(M.inlay, XS, FY, ZE - 0.32, xN(ZE), FY + 0.002, ZE - 0.2, false);

  // ---------- vegger ----------
  // vestveggen med buen; over trappene går den opp til plan 2 (trapperommet)
  {
    const [o0, o1] = KNAUS_STAIRS.openings;
    const sh = new THREE.Shape();
    sh.moveTo(XS, F);
    sh.lineTo(xc - ARCH_R, F);
    sh.lineTo(xc - ARCH_R, spring);
    sh.absarc(xc, spring, ARCH_R, Math.PI, 0, true);
    sh.lineTo(xc + ARCH_R, F);
    sh.lineTo(xN(ZW0), F);
    sh.lineTo(xN(ZW0), C);
    for (const [x0, , x1] of [o0, o1].sort((a, b) => b[0] - a[0])) {
      sh.lineTo(x1, C);
      sh.lineTo(x1, UP - 0.13); // under scenegulvet og bakromsgulvene i plan 2
      sh.lineTo(x0, UP - 0.13);
      sh.lineTo(x0, C);
    }
    sh.lineTo(XS, C);
    sh.closePath();
    extrudeZ(sh, ZW0, ZW, M.wall);
  }
  // sørveggen (mot Daglighallen) og den skrå nordveggen
  box(M.wall, XS - 0.15, F, ZW0, XS, C, ZE1);
  {
    const a = [xN(ZW0), ZW0];
    const b = [xN(ZE1), ZE1];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const m = add(new THREE.BoxGeometry(0.3, C - F, len), M.wall, (a[0] + b[0]) / 2 + 0.15, (F + C) / 2, (a[1] + b[1]) / 2);
    m.rotation.y = Math.atan2(b[0] - a[0], b[1] - a[1]);
  }
  // østveggen: den gamle fasaden mot glassgården, med tre dobbeltdører og vinduer
  {
    const sh = new THREE.Shape();
    sh.moveTo(XS, F);
    for (const x of ORIGO_DOORS) {
      sh.lineTo(x - DOOR.w / 2, F);
      sh.lineTo(x - DOOR.w / 2, F + DOOR.h);
      sh.lineTo(x + DOOR.w / 2, F + DOOR.h);
      sh.lineTo(x + DOOR.w / 2, F);
    }
    sh.lineTo(xN(ZE), F);
    sh.lineTo(xN(ZE), C);
    sh.lineTo(XS, C);
    sh.closePath();
    for (const x of WINDOWS) {
      const h = new THREE.Path();
      const [x0, x1, y0, y1] = [x - WIN.w / 2, x + WIN.w / 2, WIN.y - WIN.h / 2, WIN.y + WIN.h / 2];
      h.moveTo(x0, y0);
      h.lineTo(x1, y0);
      h.lineTo(x1, y1);
      h.lineTo(x0, y1);
      h.closePath();
      sh.holes.push(h);
    }
    extrudeZ(sh, ZE, ZE1, M.wall);
  }
  // himling med åpninger over trappene (samme omriss som i plan 2: buet mot broen), og bjelken over søylene
  {
    flat([[XS, ZE], [XS, ZW], ...stairHole('s', ZW), ...stairHole('n', ZW), [xN(ZW), ZW], [xN(ZE), ZE]], C, M.ceiling, true);
    // trapperommet opp til plan 2: veggene langs åpningene (buen ved broen og kanten mot hallen)
    for (const side of ['n', 's'] as const) {
      const a = stairEdge(side, 0.02);
      const b = stairEdge(side, 0.16).reverse();
      const g = new THREE.ExtrudeGeometry(new THREE.Shape([...a, ...b].map(([x, z]) => new THREE.Vector2(x, -z))), { depth: UP - C, bevelEnabled: false, curveSegments: 1 });
      g.rotateX(-Math.PI / 2);
      g.translate(0, C, 0);
      add(g, M.wall);
    }
    box(M.ceiling, XS, C - 0.4, Z_BEAM - 0.28, xN(Z_BEAM), C, Z_BEAM + 0.28);
    // innfelte spotter i bjelken (over snitthøyden i lokalvisningen, så de ikke svever der)
    const lensGeo = new THREE.CircleGeometry(0.06, 16);
    lensGeo.rotateX(Math.PI / 2);
    for (let x = XS + 1.4; x < xN(Z_BEAM) - 0.8; x += 2.3)
      for (const s of [-1, 1]) add(lensGeo, M.spot, x, C - 0.402, Z_BEAM + s * 0.15, false);
  }

  // ---------- søylene ----------
  {
    const yTop = C - 0.4; // under bjelken
    const capH = 0.62;
    const yCap = yTop - 0.06 - capH;
    const prof = [
      [0.34, 0],
      [0.36, 0.06],
      [0.42, 0.2],
      [0.52, 0.36],
      [0.64, 0.5],
      [0.71, 0.58],
      [0.72, capH],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const capGeo = new THREE.LatheGeometry(prof, 48);
    const shaft = new THREE.CylinderGeometry(0.34, 0.25, yCap - 0.1 - F, 32); // smalest nede
    const collar = new THREE.CylinderGeometry(0.39, 0.39, 0.1, 32);
    const ring = new THREE.TorusGeometry(0.37, 0.025, 8, 40);
    ring.rotateX(Math.PI / 2);
    const abacus = new THREE.CylinderGeometry(0.74, 0.74, 0.06, 48);
    for (const [x, z] of ORIGO_COLUMNS) {
      add(shaft, M.shaft, x, F + (yCap - 0.1 - F) / 2, z);
      add(collar, M.copperBand, x, yCap - 0.05, z);
      add(ring, M.copperBand, x, yCap - 0.13, z);
      add(capGeo, M.copper, x, yCap, z);
      add(abacus, M.copperBand, x, yTop - 0.03, z);
    }
  }

  // ---------- trappene opp til Knausgangen (fra Ryttergangen-hallen, hver sin vei) ----------
  {
    const { z0, z1, north, south } = KNAUS_STAIRS;
    const n = 26;
    const rise = (UP - F) / n;
    for (const fl of [north, south]) {
      const dir = Math.sign(fl.top - fl.bottom);
      const tread = Math.abs(fl.top - fl.bottom) / n;
      for (let k = 0; k < n; k++) {
        const xa = fl.bottom + dir * k * tread;
        const xb = xa + dir * tread;
        const y = F + (k + 1) * rise;
        box(M.tread, Math.min(xa, xb), F, z0, Math.max(xa, xb), y, z1 - 0.01);
        // trinnkant i stål foran på trinnet
        box(M.nosing, Math.min(xa, xa + dir * 0.05), y, z0 + 0.02, Math.max(xa, xa + dir * 0.05), y + 0.008, z1 - 0.03, false);
      }
      // massiv grønn vange mot hallen, fra gulvet til håndlisten
      const xb = fl.bottom - dir * 0.08;
      const xt = fl.top;
      const hr = 0.92;
      // vangen stopper i plan 2 (der tar rekkverket i Knausgangen over)
      const yb = F + rise + hr;
      const yt = UP + hr;
      const xc = xb + ((xt - xb) * (UP - 0.02 - yb)) / (yt - yb);
      const sh = new THREE.Shape();
      sh.moveTo(xb, F);
      sh.lineTo(xt, F);
      sh.lineTo(xt, UP - 0.02);
      sh.lineTo(xc, UP - 0.02);
      sh.lineTo(xb, yb);
      sh.closePath();
      extrudeZ(sh, z1 - 0.01, z1 + 0.14, M.wallDark);
      // håndlist av mørkt tre, og stolpe i bunnen
      slope(M.rail, xb, yb + 0.035, xc, UP - 0.02 + 0.035, z1 - 0.04, z1 + 0.17, 0.07);
      box(M.rail, xb - dir * 0.04 - 0.09, F, z1 - 0.04, xb - dir * 0.04 + 0.09, F + rise + hr + 0.1, z1 + 0.17);
    }
  }

  // ---------- dører og vinduer i østveggen ----------
  {
    const zi = ZE - 0.02; // veggens innside
    for (const x of ORIGO_DOORS) {
      const [x0, x1] = [x - DOOR.w / 2, x + DOOR.w / 2];
      const yT = F + DOOR.h;
      // karm/foring rundt åpningen
      box(M.frame, x0 - 0.11, F, zi - 0.03, x0, yT + 0.11, zi + 0.02);
      box(M.frame, x1, F, zi - 0.03, x1 + 0.11, yT + 0.11, zi + 0.02);
      box(M.frame, x0 - 0.11, yT, zi - 0.03, x1 + 0.11, yT + 0.11, zi + 0.02);
      box(M.frame, x0, F, ZE, x0 + 0.05, yT, ZE1 - 0.1);
      box(M.frame, x1 - 0.05, F, ZE, x1, yT, ZE1 - 0.1);
      box(M.frame, x0, yT - 0.05, ZE, x1, yT, ZE1 - 0.1);
      // to dørblad med glass og skyvestang
      const zl = ZE + 0.14;
      for (const s of [-1, 1]) {
        const cx = x + (s * DOOR.w) / 4;
        const lw = DOOR.w / 2 - 0.06;
        box(M.leaf, cx - lw / 2, F + 0.01, zl, cx + lw / 2, yT - 0.05, zl + 0.05);
        const gl = add(new THREE.PlaneGeometry(lw - 0.24, DOOR.h * 0.62), M.doorGlass, cx, F + 0.35 + (DOOR.h * 0.62) / 2, zl - 0.004, false);
        gl.rotation.y = Math.PI;
        box(M.steel, cx - lw / 2 + 0.08, F + 1.02, zl - 0.07, cx + lw / 2 - 0.08, F + 1.06, zl - 0.04);
      }
      box(M.frame, x - 0.02, F, zl - 0.01, x + 0.02, yT - 0.05, zl + 0.06);
    }
    for (const x of WINDOWS) {
      const [x0, x1] = [x - WIN.w / 2, x + WIN.w / 2];
      const [y0, y1] = [WIN.y - WIN.h / 2, WIN.y + WIN.h / 2];
      const zg = ZE + 0.2;
      const gl = add(new THREE.PlaneGeometry(WIN.w, WIN.h), M.winGlass, x, WIN.y, zg, false);
      gl.rotation.y = Math.PI;
      // karm og sprosser (3 × 4 ruter, som utenpå)
      box(M.white, x0, y0, zg - 0.05, x0 + 0.06, y1, zg);
      box(M.white, x1 - 0.06, y0, zg - 0.05, x1, y1, zg);
      box(M.white, x0, y1 - 0.06, zg - 0.05, x1, y1, zg);
      box(M.white, x0, y0, zg - 0.05, x1, y0 + 0.06, zg);
      for (let k = 1; k < 3; k++) box(M.white, x0 + (WIN.w * k) / 3 - 0.02, y0, zg - 0.04, x0 + (WIN.w * k) / 3 + 0.02, y1, zg);
      for (let k = 1; k < 4; k++) box(M.white, x0, y0 + (WIN.h * k) / 4 - 0.015, zg - 0.04, x1, y0 + (WIN.h * k) / 4 + 0.015, zg);
      // vinduskarm innvendig
      box(M.white, x0 - 0.08, y0 - 0.05, zi - 0.08, x1 + 0.08, y0, zg);
    }
    // akustikkplater, røde infoskjermer og skiltet ved midtdøra
    for (const x of [-2.2, 8.1]) box(M.panel, x - 0.55, F + 1.2, zi - 0.04, x + 0.55, F + 2.3, zi);
    const scr = glow(new THREE.MeshStandardMaterial({ map: screenTex(), emissive: '#ffffff', emissiveMap: screenTex() }), 0.75, 1.1);
    for (const x of [ORIGO_DOORS[0] + DOOR.w / 2 + 0.5, ORIGO_DOORS[1] + DOOR.w / 2 + 0.5]) {
      box(M.black, x - 0.3, F + 1.45, zi - 0.05, x + 0.3, F + 2.47, zi);
      const p = add(new THREE.PlaneGeometry(0.54, 0.95), scr, x, F + 1.96, zi - 0.052, false);
      p.rotation.y = Math.PI;
    }
    const way = add(
      new THREE.PlaneGeometry(0.6, 0.75),
      new THREE.MeshStandardMaterial({ map: wayTex(), transparent: true, roughness: 0.8 }),
      ORIGO_DOORS[1] - DOOR.w / 2 - 0.5,
      F + 1.2,
      zi - 0.01,
      false,
    );
    way.rotation.y = Math.PI;
    // veggvaskere: myke lyskjegler over åpningene
    const pool = new THREE.MeshBasicMaterial({ map: poolTex(), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
    for (const x of [...ORIGO_DOORS, ...WINDOWS]) {
      const p = add(new THREE.PlaneGeometry(2.0, 1.5), pool, x, C - 0.75, zi - 0.015, false);
      p.rotation.y = Math.PI;
    }
    for (const [x, z] of [
      [XS + 0.016, 29.5],
      [XS + 0.016, 34.6],
    ]) {
      const p = add(new THREE.PlaneGeometry(2.0, 1.5), pool, x, C - 0.75, z, false);
      p.rotation.y = Math.PI / 2;
    }
  }

  // ---------- baren i hjørnet mot Daglighallen ----------
  {
    const bar = (x0: number, z0: number, x1: number, z1: number, h: number) => {
      box(M.darkWood, x0, F, z0, x1, F + h, z1);
      box(M.top, x0 - 0.03, F + h, z0 - 0.03, x1 + 0.03, F + h + 0.04, z1 + 0.03);
    };
    bar(-6.55, 32.05, -5.98, ZE, 1.06);
    bar(-8.1, 32.05, -6.55, 32.6, 1.06);
    bar(-9.25, 32.4, -8.75, 37.4, 0.9); // bakdisk
    box(M.shelf, -9.29, F + 1.48, 32.5, -9.17, F + 1.52, 37.3);
    box(M.shelf, -9.29, F + 1.93, 32.5, -9.17, F + 1.97, 37.3);
    const seat = new THREE.CylinderGeometry(0.19, 0.19, 0.06, 20);
    const leg = new THREE.CylinderGeometry(0.03, 0.03, 0.72, 8);
    for (const z of [34.0, 34.9, 35.8, 36.7]) {
      add(seat, M.seat, -5.6, F + 0.75, z);
      add(leg, M.black, -5.6, F + 0.36, z);
    }
  }

  // ---------- sittegrupper i nord (ryddet, uten puffer) ----------
  {
    const sofa = (x0: number, z0: number, x1: number, z1: number, back: 'x0' | 'x1' | 'z0' | 'z1') => {
      box(M.sofa, x0, F, z0, x1, F + 0.44, z1);
      const t = 0.16;
      if (back === 'x0') box(M.sofa, x0, F + 0.44, z0, x0 + t, F + 0.85, z1);
      if (back === 'x1') box(M.sofa, x1 - t, F + 0.44, z0, x1, F + 0.85, z1);
      if (back === 'z0') box(M.sofa, x0, F + 0.44, z0, x1, F + 0.85, z0 + t);
      if (back === 'z1') box(M.sofa, x0, F + 0.44, z1 - t, x1, F + 0.85, z1);
    };
    const table = (x: number, z: number, s = 0.75) => {
      box(M.wood, x - s / 2, F + 0.7, z - s / 2, x + s / 2, F + 0.74, z + s / 2);
      add(new THREE.CylinderGeometry(0.05, 0.05, 0.7, 8), M.black, x, F + 0.35, z);
    };
    const chair = (x: number, z: number) => box(M.seat, x - 0.24, F, z - 0.24, x + 0.24, F + 0.46, z + 0.24);
    // L-sofa med to bord
    sofa(7.8, 32.05, 11.1, 32.6, 'z0');
    sofa(7.8, 32.6, 8.4, 33.65, 'x0');
    table(9.15, 33.0);
    table(10.3, 33.0);
    // benk langs nordveggen med bord og stoler
    const xb = xN(33.4) - 0.08;
    sofa(xb - 0.6, 31.7, xb, 35.0, 'x1');
    table(12.65, 33.1);
    chair(12.65, 32.1);
    chair(11.8, 32.6);
    chair(11.8, 33.6);
    chair(12.65, 34.1);
    // benk langs østveggen under vinduet, med to bord
    sofa(8.25, ZE - 0.62, 10.95, ZE - 0.05, 'z1');
    table(9.0, 36.6);
    table(10.15, 36.6);
  }

  // ---------- lys ----------
  const L = opts.lights ?? {
    at: [
      [-4.5, 33.2],
      [2.5, 33.5],
      [9.5, 34.0],
    ],
    intensity: 6,
    glow: { day: 6, night: 24 },
  };
  for (const [x, z] of L.at) {
    const l = new THREE.PointLight(0xffdcb0, L.intensity, 16, 2);
    if (L.glow) l.userData.glow = L.glow;
    l.position.set(x, C - 0.7, z);
    G.add(l);
  }
  mergeStatic(G);
  return G;
}
