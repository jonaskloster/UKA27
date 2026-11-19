import * as THREE from 'three';
import { mergeStatic } from './merge';

/*
 * Trafon i Høgskoleparken: det gamle transformatorhuset (monogrammet «TEV» i dekorfeltene over dørene),
 * modellert etter bilder av fasaden forfra og fra siden. Bare fasaden, ingen innside.
 *
 * Rødpusset hus i to etasjer på en grå sokkel. Nederst er pussen rillet i vannrette bånd; pilastre deler
 * fasadene i felt. Fronten har to dører med halvrunde overlys, trapper i stein, dekorfelt over dørene,
 * et halvrundt vindu i midten og tre vinduer i andre etasje. Over den hvite gesimsen står en buet gavl
 * med hvit buelist, ovalt vindu med strålemønster og to felt med tegl. Langsidene har fem felt med ett
 * vindu oppe og et halvrundt vindu nede. Valmtak med teglstein bak gavlen.
 *
 * Mål fra kartet (fotavtrykk 11,9 × 15,9 m, buen ca. 10,4 m og mønet ca. 12,2 m over bakken foran), og
 * fasadeinndelingen målt i bildet rett forfra.
 *
 * Lokale koordinater: origo midt i fotavtrykket på bakken foran dørene, x på tvers, z bakover (fronten står
 * i z = −D/2 og vender mot −z), y opp. Hver fasade har sin egen u-akse fra venstre mot høyre sett utenfra.
 */

/** Plassen i verden: midten av fotavtrykket og dreiningen. Fronten vender mot vest (litt mot sør). */
export const TRAFON = { x: -91.34, z: 239.81, rot: 0.1308 };

const W = 11.9; // fronten
const D = 15.9; // langsidene
const PLINTH = 1.15; // toppen av sokkelen
const BAND = 3.18; // toppen av den rillede pussen
const CORNICE = 7.6; // underkant gesims
const EAVE = 7.95; // overkant gesims, takfot
const RIDGE = 12.2;
const OV = 0.5; // takutstikk på sidene og bak
const PX = 80; // piksler per meter i fasadeteksturene
const RED = '#b8352c';

// buegavlen: ytre bue gjennom vederlagene (±4,68 m på gesimsen) og toppen; hvit list innenfor
const SPAN = 4.68;
const APEX = 10.45;
const RO = ((APEX - EAVE) ** 2 + SPAN ** 2) / (2 * (APEX - EAVE));
const CY = APEX - RO;
const MOLD = 0.36;
const RI = RO - MOLD;
const archX = (r: number) => Math.sqrt(r * r - (EAVE - CY) ** 2);
const archY = (r: number, x: number) => CY + Math.sqrt(Math.max(0, r * r - x * x));
const OVAL = { y: 9.11, rx: 0.66, ry: 0.475 };

const DOOR = { w: 1.15, y0: 0.73, y1: 3.27 };

type Feat =
  | { kind: 'win'; u: number; w: number; y0: number; y1: number; cols: number; rows: number }
  | { kind: 'lun'; u: number; r: number }
  | { kind: 'door'; u: number }
  | { kind: 'panel'; u: number }
  | { kind: 'vent'; u: number };

interface Face {
  len: number;
  origin: THREE.Vector3;
  u: THREE.Vector3;
  n: THREE.Vector3;
  rotY: number;
  pilasters: [number, number, number][]; // u0, u1, relieff
  feats: Feat[];
}

// ---------- tegning ----------
function rng(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  draw(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function speckle(g: CanvasRenderingContext2D, w: number, h: number, amount: number, seed: number) {
  const r = rng(seed);
  const img = g.getImageData(0, 0, w, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (r() - 0.5) * amount;
    img.data[i] += n;
    img.data[i + 1] += n * 0.8;
    img.data[i + 2] += n * 0.8;
  }
  g.putImageData(img, 0, 0);
}
/** Rillene i pussen nederst (samme høyder på vegger og pilastre). */
function grooves(g: CanvasRenderingContext2D, w: number, Y: (y: number) => number) {
  for (let k = 1; k <= 7; k++) {
    const py = Y(PLINTH + (k * (BAND - PLINTH)) / 7);
    g.fillStyle = 'rgba(55,8,6,0.6)';
    g.fillRect(0, py - 1.5, w, 2.5);
    g.fillStyle = 'rgba(255,200,185,0.16)';
    g.fillRect(0, py + 1, w, 1.5);
  }
}
/** Litt mørkere og skitnere ned mot sokkelen. */
function grime(g: CanvasRenderingContext2D, w: number, Y: (y: number) => number) {
  const grad = g.createLinearGradient(0, Y(PLINTH + 1.3), 0, Y(PLINTH));
  grad.addColorStop(0, 'rgba(50,15,10,0)');
  grad.addColorStop(1, 'rgba(50,15,10,0.2)');
  g.fillStyle = grad;
  g.fillRect(0, Y(PLINTH + 1.3), w, 1.3 * PX);
}

/** Dekorfeltet over døra: hvit ramme med perlerad øverst, skjellmønster og «TEV» i en hvit bue nederst. */
function paintPanel(g: CanvasRenderingContext2D, X: (u: number) => number, Y: (y: number) => number, u: number) {
  const x0 = u - 0.78;
  const x1 = u + 0.78;
  const y0 = 4.05;
  const y1 = 5.37;
  const white = '#ece8df';
  // skygge og ramme
  g.fillStyle = 'rgba(40,6,4,0.35)';
  g.fillRect(X(x0) + 3, Y(y1) + 3, X(x1) - X(x0), Y(y0) - Y(y1));
  g.fillStyle = white;
  g.fillRect(X(x0), Y(y1), X(x1) - X(x0), Y(y0) - Y(y1));
  // rødt felt med skjell
  const ix0 = x0 + 0.08;
  const ix1 = x1 - 0.08;
  const iy0 = y0 + 0.1;
  const iy1 = y1 - 0.3;
  g.fillStyle = '#b3332a';
  g.fillRect(X(ix0), Y(iy1), X(ix1) - X(ix0), Y(iy0) - Y(iy1));
  g.save();
  g.beginPath();
  g.rect(X(ix0), Y(iy1), X(ix1) - X(ix0), Y(iy0) - Y(iy1));
  g.clip();
  g.strokeStyle = 'rgba(255,215,205,0.45)';
  g.lineWidth = 1.2;
  const sr = 0.06 * PX;
  for (let row = 0, y = Y(iy1); y < Y(iy0) + sr; y += sr * 0.9, row++) {
    for (let x = X(ix0) - (row % 2) * sr; x < X(ix1) + sr; x += sr * 2) {
      g.beginPath();
      g.arc(x, y, sr, 0, Math.PI);
      g.stroke();
    }
  }
  g.restore();
  // perlerad øverst
  g.fillStyle = white;
  g.fillRect(X(x0), Y(y1), X(x1) - X(x0), 0.3 * PX);
  g.strokeStyle = 'rgba(120,100,90,0.55)';
  g.lineWidth = 1;
  for (let x = x0 + 0.1; x < x1 - 0.05; x += 0.13) {
    g.beginPath();
    g.arc(X(x), Y(y1 - 0.15), 0.055 * PX, 0, Math.PI * 2);
    g.stroke();
  }
  // knotter i hjørnene
  for (const [cx, cy] of [
    [x0, y0],
    [x1, y0],
    [x0, y1],
    [x1, y1],
  ]) {
    g.fillStyle = white;
    g.beginPath();
    g.arc(X(cx), Y(cy), 0.075 * PX, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(120,100,90,0.5)';
    g.stroke();
  }
  // hvit bue med «TEV» nederst
  g.fillStyle = white;
  g.beginPath();
  g.arc(X(u), Y(y0), 0.42 * PX, Math.PI, 0);
  g.fill();
  g.fillStyle = '#b3332a';
  g.beginPath();
  g.arc(X(u), Y(y0), 0.3 * PX, Math.PI, 0);
  g.fill();
  g.fillStyle = white;
  g.font = `bold ${Math.round(0.17 * PX)}px Georgia, "Times New Roman", serif`;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.fillText('TEV', X(u), Y(y0 + 0.06));
}

function paintWall(f: Face, seed: number) {
  const w = Math.round(f.len * PX);
  const h = Math.round((CORNICE - PLINTH) * PX);
  return canvasTex(w, h, (g) => {
    const X = (u: number) => u * PX;
    const Y = (y: number) => (CORNICE - y) * PX;
    g.fillStyle = RED;
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, 16, seed);
    grime(g, w, Y);
    grooves(g, w, Y);
    const reveal = 'rgba(35,6,4,0.6)';
    for (const ft of f.feats) {
      if (ft.kind === 'win') {
        // smyget rundt vinduet (vinduet står litt inne i veggen), og lys kant under
        const e = 0.07;
        g.fillStyle = reveal;
        g.fillRect(X(ft.u - ft.w / 2 - e), Y(ft.y1 + e), (ft.w + 2 * e) * PX, (ft.y1 - ft.y0 + 2 * e) * PX);
        g.fillStyle = 'rgba(255,210,195,0.22)';
        g.fillRect(X(ft.u - ft.w / 2 - e), Y(ft.y0 - e), (ft.w + 2 * e) * PX, 0.04 * PX);
      } else if (ft.kind === 'lun') {
        g.fillStyle = reveal;
        g.beginPath();
        g.arc(X(ft.u), Y(BAND), (ft.r + 0.07) * PX, Math.PI, 0);
        g.fill();
      } else if (ft.kind === 'door') {
        // nisje med rundbue rundt døra og overlyset
        const r = 0.88;
        g.strokeStyle = 'rgba(55,8,6,0.5)';
        g.lineWidth = 0.05 * PX;
        g.beginPath();
        g.moveTo(X(ft.u - r), Y(BAND));
        g.lineTo(X(ft.u - r), Y(DOOR.y1));
        g.arc(X(ft.u), Y(DOOR.y1), r * PX, Math.PI, 0);
        g.lineTo(X(ft.u + r), Y(BAND));
        g.stroke();
        g.fillStyle = 'rgba(70,12,8,0.18)';
        g.beginPath();
        g.moveTo(X(ft.u - r), Y(BAND));
        g.lineTo(X(ft.u - r), Y(DOOR.y1));
        g.arc(X(ft.u), Y(DOOR.y1), r * PX, Math.PI, 0);
        g.lineTo(X(ft.u + r), Y(BAND));
        g.fill();
        g.fillStyle = reveal;
        const e = 0.07;
        g.fillRect(X(ft.u - DOOR.w / 2 - e), Y(DOOR.y1), (DOOR.w + 2 * e) * PX, (DOOR.y1 - PLINTH) * PX);
        g.beginPath();
        g.arc(X(ft.u), Y(DOOR.y1), (DOOR.w / 2 + e) * PX, Math.PI, 0);
        g.fill();
      } else if (ft.kind === 'panel') {
        paintPanel(g, X, Y, ft.u);
      }
    }
  });
}

/** Buegavlen: felt med tegl på hver side, pilastrene videre opp, og strålemønster rundt det ovale vinduet. */
const GX0 = -4.8;
const GX1 = 4.8;
const GY1 = APEX + 0.05;
function paintGable() {
  const w = Math.round((GX1 - GX0) * PX);
  const h = Math.round((GY1 - EAVE) * PX);
  return canvasTex(w, h, (g) => {
    const X = (x: number) => (x - GX0) * PX;
    const Y = (y: number) => (GY1 - y) * PX;
    g.fillStyle = RED;
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, 16, 77);
    // pilastrene fortsetter opp i gavlen
    for (const [a, b] of [
      [-1.85, -0.9],
      [0.9, 1.85],
    ]) {
      g.fillStyle = 'rgba(255,220,210,0.06)';
      g.fillRect(X(a), 0, (b - a) * PX, h);
      g.fillStyle = 'rgba(255,215,200,0.25)';
      g.fillRect(X(a), 0, 2, h);
      g.fillStyle = 'rgba(40,6,4,0.4)';
      g.fillRect(X(b) - 3, 0, 3, h);
    }
    // nedsenkede felt med tegl, med skrå overkant langs buen
    for (const s of [-1, 1]) {
      const xa = s * 1.95;
      const xb = s * 3.55;
      const top = (x: number) => archY(RI, x) - 0.22;
      const poly: [number, number][] = [
        [xa, EAVE + 0.25],
        [xb, EAVE + 0.25],
        [xb, top(xb)],
        [xa, top(xa)],
      ];
      g.save();
      g.beginPath();
      poly.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))));
      g.closePath();
      g.clip();
      g.fillStyle = '#a62f27';
      g.fillRect(0, 0, w, h);
      const r = rng(31 + s);
      const bh = 0.075 * PX;
      const bw = 0.23 * PX;
      for (let row = 0, y = 0; y < h; y += bh, row++) {
        for (let x = -(row % 2) * bw * 0.5; x < w; x += bw) {
          g.fillStyle = `rgba(${150 + r() * 40},${35 + r() * 15},${30 + r() * 10},0.5)`;
          g.fillRect(x + 1, y + 1, bw - 1.5, bh - 1.5);
        }
      }
      g.restore();
      g.strokeStyle = 'rgba(35,5,3,0.55)';
      g.lineWidth = 4;
      g.beginPath();
      poly.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))));
      g.closePath();
      g.stroke();
    }
    // stråler rundt det ovale vinduet
    g.save();
    g.beginPath();
    g.rect(X(-0.9), 0, 1.8 * PX, Y(EAVE + 0.15));
    g.clip();
    for (let a = -0.3; a <= Math.PI + 0.3; a += Math.PI / 16) {
      const c = Math.cos(a);
      const sn = Math.sin(a);
      const x0 = c * (OVAL.rx + 0.12);
      const y0 = OVAL.y + sn * (OVAL.ry + 0.12);
      g.strokeStyle = 'rgba(55,8,6,0.45)';
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(X(x0), Y(y0));
      g.lineTo(X(x0 + c * 2), Y(y0 + sn * 2));
      g.stroke();
      g.strokeStyle = 'rgba(255,205,190,0.18)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(X(x0) + 1.5, Y(y0));
      g.lineTo(X(x0 + c * 2) + 1.5, Y(y0 + sn * 2));
      g.stroke();
    }
    g.restore();
    g.fillStyle = 'rgba(35,6,4,0.6)';
    g.beginPath();
    g.ellipse(X(0), Y(OVAL.y), (OVAL.rx + 0.07) * PX, (OVAL.ry + 0.07) * PX, 0, 0, Math.PI * 2);
    g.fill();
    // skygge under buelista
    g.strokeStyle = 'rgba(40,6,4,0.4)';
    g.lineWidth = 0.08 * PX;
    g.beginPath();
    g.arc(X(0), Y(CY), (RI - 0.04) * PX, Math.PI + 0.2, -0.2);
    g.stroke();
  });
}

/** Rillene på pilastrene (alle går fra sokkelen til gesimsen, så én tekstur passer alle). */
function paintPilaster() {
  const h = Math.round((CORNICE - PLINTH) * PX);
  return canvasTex(16, h, (g) => {
    g.fillStyle = RED;
    g.fillRect(0, 0, 16, h);
    speckle(g, 16, h, 16, 5);
    grime(g, 16, (y) => (CORNICE - y) * PX);
    grooves(g, 16, (y) => (CORNICE - y) * PX);
  });
}

/** Teglstein: 1 × 1 m, fire stein i bredden og tre rader. */
function paintTiles() {
  return canvasTex(256, 256, (g) => {
    const r = rng(9);
    g.fillStyle = '#3a1f18';
    g.fillRect(0, 0, 256, 256);
    const th = 256 / 3;
    for (let row = 0; row < 3; row++) {
      for (let k = -1; k < 5; k++) {
        const x = k * 64 + (row % 2) * 32;
        const y = row * th;
        const v = 0.85 + r() * 0.3;
        const grad = g.createLinearGradient(0, y, 0, y + th);
        grad.addColorStop(0, `rgb(${Math.round(112 * v)},${Math.round(62 * v)},${Math.round(48 * v)})`);
        grad.addColorStop(0.85, `rgb(${Math.round(132 * v)},${Math.round(74 * v)},${Math.round(56 * v)})`);
        grad.addColorStop(1, `rgb(${Math.round(70 * v)},${Math.round(36 * v)},${Math.round(28 * v)})`);
        g.fillStyle = grad;
        g.fillRect(x + 2, y + 1, 60, th - 4);
        // runding i steinen
        g.fillStyle = 'rgba(255,220,200,0.08)';
        g.fillRect(x + 20, y + 1, 18, th - 4);
      }
    }
    speckle(g, 256, 256, 12, 21);
  });
}

// ---------- modellen ----------
export function buildTrafon(): THREE.Group {
  const G = new THREE.Group();
  G.name = 'trafon';
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.9, ...o });
  const pilasterMat = std({ map: paintPilaster() });
  const plainRed = std({ color: RED });
  const white = std({ color: '#ebe7df', roughness: 0.7 });
  const plinthMat = std({ color: '#74716a', roughness: 0.95 });
  const stone = std({ color: '#a29f97', roughness: 0.85 });
  const frame = std({ color: '#16191b', roughness: 0.5 });
  const glass = std({ color: '#2b3338', roughness: 0.15, metalness: 0.35 });
  const doorMat = std({ color: '#1c1f22', roughness: 0.6 });
  const vent = std({ color: '#2a2c2e', roughness: 0.8 });
  const pipe = std({ color: '#9e2c25', roughness: 0.6, metalness: 0.2 });
  const lamp = std({ color: '#f4efe4', emissive: '#ffe9c4', emissiveIntensity: 0.35, roughness: 0.3 });
  const tilesTex = paintTiles();
  tilesTex.wrapS = tilesTex.wrapT = THREE.RepeatWrapping;
  const roofMat = std({ map: tilesTex, side: THREE.DoubleSide, roughness: 0.8 });
  const ridgeMat = std({ color: '#5a3127', roughness: 0.8 });

  // fasadene; u fra venstre mot høyre sett utenfra
  const sideBays = (() => {
    const out: number[] = [];
    const corner = 0.9;
    const pil = 0.75;
    const bay = (D - 2 * corner - 4 * pil) / 5;
    for (let i = 0; i < 5; i++) out.push(corner + i * (bay + pil) + bay / 2);
    return { centers: out, corner, pil, bay };
  })();
  const sidePilasters: [number, number, number][] = [
    [0, sideBays.corner, 0.07],
    [D - sideBays.corner, D, 0.07],
  ];
  for (let i = 0; i < 4; i++) {
    const a = sideBays.corner + (i + 1) * sideBays.bay + i * sideBays.pil;
    sidePilasters.push([a, a + sideBays.pil, 0.06]);
  }
  const sideFeats: Feat[] = sideBays.centers.flatMap((u): Feat[] => [
    { kind: 'win', u, w: 1.05, y0: 5.5, y1: 7.05, cols: 2, rows: 3 },
    { kind: 'lun', u, r: 0.5 },
    { kind: 'vent', u },
  ]);
  const endPilasters: [number, number, number][] = [
    [0, 1.4, 0.07],
    [1.4, 2.35, 0.035],
    [4.1, 5.05, 0.07],
    [W - 5.05, W - 4.1, 0.07],
    [W - 2.35, W - 1.4, 0.035],
    [W - 1.4, W, 0.07],
  ];
  const doorU = [3.225, W - 3.225];
  const upper = (u: number): Feat => ({ kind: 'win', u, w: 1.22, y0: 6.15, y1: 7.08, cols: 3, rows: 2 });
  const center: Feat = { kind: 'win', u: W / 2, w: 1.22, y0: 5.33, y1: 7.07, cols: 3, rows: 3 };
  const faces: Record<'front' | 'back' | 'left' | 'right', Face> = {
    front: {
      len: W,
      origin: V(W / 2, 0, -D / 2),
      u: V(-1, 0, 0),
      n: V(0, 0, -1),
      rotY: Math.PI,
      pilasters: endPilasters,
      feats: [
        ...doorU.flatMap((u): Feat[] => [{ kind: 'door', u }, { kind: 'panel', u }, upper(u)]),
        center,
        { kind: 'lun', u: W / 2, r: 0.63 },
      ],
    },
    back: {
      len: W,
      origin: V(-W / 2, 0, D / 2),
      u: V(1, 0, 0),
      n: V(0, 0, 1),
      rotY: 0,
      pilasters: endPilasters,
      feats: [...doorU.flatMap((u): Feat[] => [upper(u), { kind: 'lun', u, r: 0.55 }]), center, { kind: 'lun', u: W / 2, r: 0.63 }],
    },
    left: { len: D, origin: V(-W / 2, 0, -D / 2), u: V(0, 0, 1), n: V(-1, 0, 0), rotY: -Math.PI / 2, pilasters: sidePilasters, feats: sideFeats },
    right: { len: D, origin: V(W / 2, 0, D / 2), u: V(0, 0, -1), n: V(1, 0, 0), rotY: Math.PI / 2, pilasters: sidePilasters, feats: sideFeats },
  };

  const put = (f: Face, geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], u: number, y: number, d: number) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(f.origin).addScaledVector(f.u, u).addScaledVector(f.n, d).setY(y);
    m.rotation.y = f.rotY;
    m.castShadow = true;
    m.receiveShadow = true;
    G.add(m);
    return m;
  };
  const box = (f: Face, u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, mat: THREE.Material) =>
    put(f, new THREE.BoxGeometry(u1 - u0, y1 - y0, d1 - d0), mat, (u0 + u1) / 2, (y0 + y1) / 2, (d0 + d1) / 2);
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    G.add(m);
    return m;
  };

  /** Vindu: svart karm og sprosser foran mørkt glass. */
  const win = (f: Face, ft: Extract<Feat, { kind: 'win' }>) => {
    const { u, w, y0, y1, cols, rows } = ft;
    const t = 0.06;
    box(f, u - w / 2, u + w / 2, y0, y1, -0.03, 0.005, glass);
    box(f, u - w / 2, u - w / 2 + t, y0, y1, 0, 0.05, frame);
    box(f, u + w / 2 - t, u + w / 2, y0, y1, 0, 0.05, frame);
    box(f, u - w / 2, u + w / 2, y0, y0 + t, 0, 0.05, frame);
    box(f, u - w / 2, u + w / 2, y1 - t, y1, 0, 0.05, frame);
    for (let i = 1; i < cols; i++) {
      const x = u - w / 2 + (i * w) / cols;
      box(f, x - 0.02, x + 0.02, y0, y1, 0, 0.035, frame);
    }
    for (let j = 1; j < rows; j++) {
      const y = y0 + (j * (y1 - y0)) / rows;
      box(f, u - w / 2, u + w / 2, y - 0.02, y + 0.02, 0, 0.035, frame);
    }
  };
  /** Halvrundt vindu (stående sprosser), med bunnen på `yb`. */
  const halfRound = (f: Face, u: number, yb: number, r: number, bars: number, d = 0) => {
    put(f, new THREE.CircleGeometry(r, 24, 0, Math.PI), glass, u, yb, d + 0.005);
    put(f, new THREE.RingGeometry(r - 0.06, r, 24, 1, 0, Math.PI), frame, u, yb, d + 0.04);
    box(f, u - r, u + r, yb - 0.03, yb + 0.04, d, d + 0.05, frame);
    for (let i = 0; i < bars; i++) {
      const x = r * (-0.6 + (1.2 * i) / Math.max(1, bars - 1));
      const h = Math.sqrt(r * r - x * x);
      box(f, u + x - 0.018, u + x + 0.018, yb, yb + h, d, d + 0.03, frame);
    }
  };

  // sokkel, rød vannbrett-list på toppen av den, vegger og gesims
  add(new THREE.BoxGeometry(W + 0.08, PLINTH + 1.6, D + 0.08), plinthMat, 0, (PLINTH - 1.6) / 2, 0);
  let seed = 3;
  for (const f of Object.values(faces)) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(f.len, CORNICE - PLINTH), std({ map: paintWall(f, seed++) }));
    wall.position.copy(f.origin).addScaledVector(f.u, f.len / 2).setY((PLINTH + CORNICE) / 2);
    wall.rotation.y = f.rotY;
    wall.receiveShadow = true;
    G.add(wall);
    for (const [a, b, r] of f.pilasters) box(f, a, b, PLINTH, CORNICE, 0, r, pilasterMat);
    // vannbrett; avbrutt ved dørene
    const doors = f.feats.filter((ft) => ft.kind === 'door').map((ft) => ft.u);
    const cuts = [-0.1, ...doors.flatMap((u) => [u - DOOR.w / 2 - 0.08, u + DOOR.w / 2 + 0.08]), f.len + 0.1];
    for (let i = 0; i < cuts.length; i += 2) box(f, cuts[i], cuts[i + 1], PLINTH - 0.03, PLINTH + 0.07, 0, 0.09, plainRed);
    for (const ft of f.feats) {
      if (ft.kind === 'win') win(f, ft);
      else if (ft.kind === 'lun') halfRound(f, ft.u, BAND, ft.r, 4);
      else if (ft.kind === 'vent') box(f, ft.u - 0.25, ft.u + 0.25, 0.42, 0.66, 0.03, 0.06, vent);
      else if (ft.kind === 'door') {
        const { w, y0, y1 } = DOOR;
        const u = ft.u;
        box(f, u - w / 2, u + w / 2, y0, y1, 0.02, 0.07, doorMat);
        box(f, u - w / 2 - 0.06, u - w / 2, y0, y1, 0.02, 0.1, frame);
        box(f, u + w / 2, u + w / 2 + 0.06, y0, y1, 0.02, 0.1, frame);
        box(f, u - w / 2 - 0.06, u + w / 2 + 0.06, y1 - 0.03, y1 + 0.04, 0.02, 0.1, frame);
        for (const k of [-1, 1]) box(f, u + k * 0.22 - 0.012, u + k * 0.22 + 0.012, y0 + 0.1, y1 - 0.1, 0.07, 0.075, frame);
        halfRound(f, u, y1 + 0.04, w / 2, 3, 0.03);
        put(f, new THREE.SphereGeometry(0.08, 14, 10), lamp, u, y1 + w / 2 - 0.04, 0.13); // i toppen av dørbuen
        // trapp i stein: fire trinn, de nederste bredere til sidene og lenger ut
        for (let k = 0; k < 4; k++) {
          const sw = 2.0 + 0.6 * k;
          box(f, u - sw / 2, u + sw / 2, -0.4, ((4 - k) * y0) / 4, 0.04, 0.04 + 0.55 + 0.32 * k, stone);
        }
      }
    }
    // nedløp ved hjørnene på langsidene, og ett midt på
    if (f.len === D) for (const u of [0.25, D / 2, D - 0.25]) put(f, new THREE.CylinderGeometry(0.055, 0.055, CORNICE + 0.3, 10), pipe, u, (CORNICE - 0.3) / 2, 0.13);
  }
  // hvit gesims rundt hele huset, med en smalere list under
  add(new THREE.BoxGeometry(W + 0.5, EAVE - CORNICE, D + 0.5), white, 0, (CORNICE + EAVE) / 2, 0);
  add(new THREE.BoxGeometry(W + 0.24, 0.12, D + 0.24), white, 0, CORNICE - 0.06, 0);

  // ---------- buegavlen over gesimsen ----------
  const front = faces.front;
  {
    const gTex = paintGable();
    gTex.repeat.set(1 / (GX1 - GX0), 1 / (GY1 - EAVE));
    gTex.offset.set(-GX0 / (GX1 - GX0), -EAVE / (GY1 - EAVE));
    const capMat = std({ map: gTex });
    // selve gavlveggen, 35 cm tykk
    const rp = RI + 0.05;
    const wall = new THREE.Shape();
    wall.moveTo(archX(rp), EAVE);
    wall.absarc(0, CY, rp, Math.atan2(EAVE - CY, archX(rp)), Math.PI - Math.atan2(EAVE - CY, archX(rp)), false);
    wall.closePath();
    const wg = new THREE.ExtrudeGeometry(wall, { depth: 0.35, bevelEnabled: false, curveSegments: 48 });
    wg.translate(0, 0, -0.35);
    put(front, wg, [capMat, plainRed], W / 2, 0, 0);
    // hvit buelist: bred ytre list og en smal list innenfor
    const moulding = (r0: number, r1: number, front0: number, depth: number) => {
      const s = new THREE.Shape();
      const ao = Math.atan2(EAVE - CY, archX(r1));
      const ai = Math.atan2(EAVE - CY, archX(r0));
      s.moveTo(archX(r1), EAVE);
      s.absarc(0, CY, r1, ao, Math.PI - ao, false);
      s.lineTo(-archX(r0), EAVE);
      s.absarc(0, CY, r0, Math.PI - ai, ai, true);
      s.closePath();
      const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2, curveSegments: 64 });
      g.translate(0, 0, front0 - depth);
      put(front, g, white, W / 2, 0, 0);
    };
    moulding(RI, RO, 0.14, 0.5);
    moulding(RI - 0.09, RI, 0.06, 0.4);
    // ovalt vindu
    const oval = new THREE.Shape();
    oval.absellipse(0, 0, OVAL.rx, OVAL.ry, 0, Math.PI * 2, false, 0);
    const hole = new THREE.Path();
    hole.absellipse(0, 0, OVAL.rx - 0.09, OVAL.ry - 0.09, 0, Math.PI * 2, true, 0);
    oval.holes.push(hole);
    const og = new THREE.ExtrudeGeometry(oval, { depth: 0.07, bevelEnabled: false, curveSegments: 40 });
    put(front, og, frame, W / 2, OVAL.y, 0);
    const glassOval = new THREE.Shape();
    glassOval.absellipse(0, 0, OVAL.rx - 0.05, OVAL.ry - 0.05, 0, Math.PI * 2, false, 0);
    put(front, new THREE.ShapeGeometry(glassOval, 32), glass, W / 2, OVAL.y, 0.01);
  }

  // ---------- valmtak med teglstein ----------
  {
    const a = W / 2 + OV;
    const zb = D / 2 + OV;
    const zf = -D / 2 + 0.36; // takfoten foran står rett bak gavlveggen
    const Lf = zf + a; // mønet går så langt fram at valmen foran har samme helling
    const Lb = zb - a;
    const P = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    const tris: [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3][] = []; // a, b, c, eave-origo, eave-retning
    const face = (pts: THREE.Vector3[], e: THREE.Vector3) => {
      const o = pts[0];
      tris.push([pts[0], pts[1], pts[2], o, e]);
      if (pts.length === 4) tris.push([pts[0], pts[2], pts[3], o, e]);
    };
    face([P(-a, EAVE, zf), P(-a, EAVE, zb), P(0, RIDGE, Lb), P(0, RIDGE, Lf)], P(0, 0, 1));
    face([P(a, EAVE, zb), P(a, EAVE, zf), P(0, RIDGE, Lf), P(0, RIDGE, Lb)], P(0, 0, -1));
    face([P(a, EAVE, zf), P(-a, EAVE, zf), P(0, RIDGE, Lf)], P(-1, 0, 0));
    face([P(-a, EAVE, zb), P(a, EAVE, zb), P(0, RIDGE, Lb)], P(1, 0, 0));
    const pos: number[] = [];
    const uv: number[] = [];
    const n = new THREE.Vector3();
    const s = new THREE.Vector3();
    const tmp = new THREE.Vector3();
    for (const [p0, p1, p2, o, e] of tris) {
      n.subVectors(p1, p0).cross(tmp.subVectors(p2, p0)).normalize();
      s.crossVectors(n, e).normalize(); // oppover langs takflaten
      if (s.y < 0) s.negate();
      for (const p of [p0, p1, p2]) {
        pos.push(p.x, p.y, p.z);
        tmp.subVectors(p, o);
        uv.push(tmp.dot(e), tmp.dot(s));
      }
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    rg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    rg.computeVertexNormals();
    add(rg, roofMat, 0, 0, 0);
    // møne og grater
    const beam = (p: THREE.Vector3, q: THREE.Vector3) => {
      const m = add(new THREE.BoxGeometry(0.22, 0.12, p.distanceTo(q)), ridgeMat, (p.x + q.x) / 2, (p.y + q.y) / 2 + 0.05, (p.z + q.z) / 2);
      m.lookAt(q.x, q.y + 0.05, q.z);
    };
    beam(P(0, RIDGE, Lf), P(0, RIDGE, Lb));
    for (const sx of [-1, 1]) {
      beam(P(sx * a, EAVE, zf), P(0, RIDGE, Lf));
      beam(P(sx * a, EAVE, zb), P(0, RIDGE, Lb));
    }
  }

  mergeStatic(G);
  return G;
}

/** Bygger Trafon og setter den på plass, med bakken foran dørene fra `heightAt` (verdens høyde). */
export function placeTrafon(heightAt: (x: number, z: number) => number | null) {
  const t = buildTrafon();
  t.rotation.y = TRAFON.rot;
  t.position.set(TRAFON.x, 0, TRAFON.z);
  t.updateMatrixWorld(true);
  const p = new THREE.Vector3(0, 0, -D / 2 - 1.2).applyMatrix4(t.matrixWorld);
  t.position.y = heightAt(p.x, p.z) ?? 5.2;
  return t;
}
