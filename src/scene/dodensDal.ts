import * as THREE from 'three';
import { glow } from './glow';
import { instBoxes, instCyl, type Box } from './nbInterior';
import { ledImageMaterial } from './led';
import { buildLineArrays } from './lineArray';
import { buildConcert } from './concert';
import { buildSkybeams } from './skybeams';
import visualUrl from '../assets/led-visual.png';

/*
 * Dødens dal: UKAs store konserttelt i dalen ved Gløshaugen. Et eget sted, ikke ved Samfundet: det vises i
 * stedet for Samfundet når det velges i lokalvelgeren.
 *
 * Etter bildet: svart hallelt med saltak (80 m dypt, 40 m bredt, plass til 6400), lyse takflater med
 * mørke sperrer, aluminiumsstolper langs sidene og åpne porter med oppknytte forheng i gavlen. Foran teltet
 * ligger et svart dekke med rader av blå toaletter og grå urinaler, tre svarte pyramidetelt med røde
 * gjerder, byggegjerder med svart duk, en lysmast og en rød container; dalsidene er gress med trær.
 * Innsiden (svart gulv, sølvfarget fagverk under svart tak)
 * synes gjennom portene. Scenen i bakenden er grunn, med en LED-vegg bak, rette sideskjermer midt på brede
 * svarte draperier og line arrays som henger fra taket mellom LED-veggen og sideskjermene (bilder fra
 * innsiden og av PA-en); skjermene viser visuals (led-visual.png).
 *
 * Stedet bygges i egne koordinater (x langs teltet, fra porten i x = −40 til scenen i x = +40; z på tvers)
 * og legges ut ved SITE.origin i verden (samme område som Samfundet, men bare ett av stedene vises).
 */

/** UKA-skiltet i skråningen bak toalettene på høyre side (sett fra inngangen), vendt mot plassen. */
const SIGN = { x: -58, z: 43, yaw: -2.75 };

export const SITE = {
  origin: [0, 25] as [number, number],
  tent: { x0: -40, x1: 40, z0: -20, z1: 20, eave: 8.5, ridge: 14 },
};
/** Teltets omriss i verdenskoordinater (for lokalvelgeren). */
export function tentRectWorld(): [number, number, number, number] {
  const [ox, oz] = SITE.origin;
  const t = SITE.tent;
  return [ox + t.x0, oz + t.z0, ox + t.x1, oz + t.z1];
}

type Cyl = [number, number, number, number, number];

/** Dalbunnen er flat rundt teltet og plassen foran; dalsidene stiger mot nord og sør og bak scenen. */
function groundY(x: number, z: number) {
  const side = Math.max(0, Math.abs(z) - 34) * 0.34;
  const back = Math.max(0, x - 62) * 0.22;
  const front = Math.max(0, -110 - x) * 0.15;
  const wobble = Math.sin(x * 0.05) * Math.cos(z * 0.07) * 0.8 * THREE.MathUtils.clamp((Math.abs(z) - 30) / 20, 0, 1);
  return Math.min(22, side + back + front + Math.max(0, wobble));
}

/** Fagverk: gitter med diagonaler (alfa), til søyler og sperrer inne i teltet. */
function trussTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 64, 256);
  g.strokeStyle = '#ffffff';
  g.lineWidth = 6;
  g.strokeRect(3, -4, 58, 264);
  g.lineWidth = 4;
  for (let y = 0; y < 256; y += 64) {
    g.beginPath();
    g.moveTo(3, y);
    g.lineTo(61, y + 32);
    g.lineTo(3, y + 64);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function buildDodensDal() {
  const G = new THREE.Group();
  G.name = 'dodensdal';
  G.position.set(SITE.origin[0], 0, SITE.origin[1]);
  const T = SITE.tent;
  const boxes = new Map<THREE.Material, Box[]>();
  const cyls = new Map<THREE.Material, Cyl[]>();
  const box = (m: THREE.Material, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number) => {
    const l = boxes.get(m) ?? [];
    l.push([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.abs(x1 - x0), y1 - y0, Math.abs(z1 - z0)]);
    boxes.set(m, l);
  };
  const cyl = (m: THREE.Material, x: number, z: number, r: number, y0: number, y1: number) => {
    const l = cyls.get(m) ?? [];
    l.push([x, (y0 + y1) / 2, z, r, y1 - y0]);
    cyls.set(m, l);
  };
  const M = {
    pvc: new THREE.MeshStandardMaterial({ color: '#161618', roughness: 0.55, metalness: 0.05 }),
    roof: new THREE.MeshStandardMaterial({ color: '#c3c7cc', roughness: 0.6, side: THREE.DoubleSide }),
    alu: new THREE.MeshStandardMaterial({ color: '#a9adb2', roughness: 0.35, metalness: 0.7 }),
    cover: new THREE.MeshStandardMaterial({ color: '#141416', roughness: 0.9 }),
    path: new THREE.MeshStandardMaterial({ color: '#8b8c8c', roughness: 0.85 }),
    blue: new THREE.MeshStandardMaterial({ color: '#2b7fd1', roughness: 0.5 }),
    white: new THREE.MeshStandardMaterial({ color: '#eef1f4', roughness: 0.5 }),
    grey: new THREE.MeshStandardMaterial({ color: '#b5b9be', roughness: 0.5 }),
    red: new THREE.MeshStandardMaterial({ color: '#c8202b', roughness: 0.6 }),
    fence: new THREE.MeshStandardMaterial({ color: '#1b1c1e', roughness: 0.9, transparent: true, opacity: 0.85 }),
    plywood: new THREE.MeshStandardMaterial({ color: '#c49a62', roughness: 0.8 }),
    trunk: new THREE.MeshStandardMaterial({ color: '#5b4636', roughness: 1 }),
    leaves: [
      new THREE.MeshStandardMaterial({ color: '#4f7a3a', roughness: 1, flatShading: true }),
      new THREE.MeshStandardMaterial({ color: '#c08a2e', roughness: 1, flatShading: true }),
      new THREE.MeshStandardMaterial({ color: '#3f6a33', roughness: 1, flatShading: true }),
    ],
    lamp: glow(new THREE.MeshStandardMaterial({ color: '#fff6e6', emissive: '#ffe9c4' }), 0.4, 2.2),
  };

  // ---------- dalen ----------
  {
    const geo = new THREE.PlaneGeometry(380, 300, 120, 96);
    geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) p.setY(i, groundY(p.getX(i), p.getZ(i)) - 0.05);
    geo.computeVertexNormals();
    const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#5f8a3f', roughness: 1 }));
    ground.receiveShadow = true;
    G.add(ground);
  }
  // svart dekke foran teltet og en gangvei inn fra sørvest
  box(M.cover, -78, -26, T.x0, 26, -0.05, 0.02);
  box(M.path, -118, -31, -78, -25, -0.05, 0.03);
  box(M.path, -82, -25, -78, -8, -0.05, 0.03);

  // ---------- teltet ----------
  const { x0, x1, z0, z1, eave, ridge } = T;
  box(M.pvc, x0, z0 - 0.15, x1, z0, 0, eave); // langveggene
  box(M.pvc, x0, z1, x1, z1 + 0.15, 0, eave);
  box(M.pvc, x1, z0, x1 + 0.15, z1, 0, eave); // bakveggen
  // gavlen med fem porter: stolper, overkant og oppknytte forheng
  const bays = 5;
  const bw = (z1 - z0) / bays;
  for (let b = 0; b <= bays; b++) box(M.alu, x0 - 0.3, z0 + b * bw - 0.15, x0, z0 + b * bw + 0.15, 0, eave);
  box(M.pvc, x0 - 0.15, z0, x0, z1, 5.4, eave);
  for (let b = 0; b < bays; b++) {
    const za = z0 + b * bw;
    box(M.pvc, x0 - 0.12, za + 0.15, x0, za + 0.75, 0.6, 5.4);
    box(M.pvc, x0 - 0.12, za + bw - 0.75, x0, za + bw - 0.15, 0.6, 5.4);
    cyl(M.alu, x0 - 0.2, za + 0.45, 0.05, 2.6, 2.75);
    cyl(M.alu, x0 - 0.2, za + bw - 0.45, 0.05, 2.6, 2.75);
  }
  // gavltrekantene
  for (const [x, dir] of [
    [x0, -1],
    [x1, 1],
  ] as const) {
    const s = new THREE.Shape([new THREE.Vector2(z0, eave), new THREE.Vector2(z1, eave), new THREE.Vector2(0, ridge)]);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.15, bevelEnabled: false });
    g.rotateY(Math.PI / 2);
    const m = new THREE.Mesh(g, M.pvc);
    m.position.set(x + (dir < 0 ? -0.15 : 0), 0, 0);
    m.castShadow = m.receiveShadow = true;
    G.add(m);
  }
  // taket: to lyse flater med mørke sperrer over hver stolpe (hver 5. meter)
  {
    const half = z1 - z0;
    const slope = Math.hypot(half / 2, ridge - eave);
    const pitch = Math.atan2(ridge - eave, half / 2);
    for (const side of [-1, 1]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 + 1.2, 0.08, slope + 0.6), [M.roof, M.roof, M.roof, M.pvc, M.roof, M.roof]);
      r.position.set((x0 + x1) / 2, (eave + ridge) / 2 + 0.05, (side * half) / 4);
      r.rotation.x = side * pitch;
      r.castShadow = r.receiveShadow = true;
      G.add(r);
      for (let x = x0; x <= x1 + 0.01; x += 5) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, slope + 0.6), M.pvc);
        b.position.set(x, (eave + ridge) / 2 + 0.15, (side * half) / 4);
        b.rotation.x = side * pitch;
        G.add(b);
      }
    }
    // stolper langs sidene
    for (let x = x0; x <= x1 + 0.01; x += 5) {
      box(M.alu, x - 0.12, z0 - 0.45, x + 0.12, z0 - 0.15, 0, eave + 0.1);
      box(M.alu, x - 0.12, z1 + 0.15, x + 0.12, z1 + 0.45, 0, eave + 0.1);
    }
    // lyskastere på gavlen
    for (const z of [-12, 0, 12]) box(M.lamp, x0 - 0.5, z - 0.25, x0 - 0.2, z + 0.25, eave + 0.6, eave + 0.95);
  }

  // ---------- fagverk inne i teltet (synes gjennom portene) ----------
  {
    const tt = trussTexture();
    const truss = new THREE.MeshStandardMaterial({ color: '#8f959b', map: tt, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.4, metalness: 0.6 });
    const slope = Math.hypot((z1 - z0) / 2, ridge - eave);
    const pitch = Math.atan2(ridge - eave, (z1 - z0) / 2);
    const colGeo = new THREE.BoxGeometry(0.5, eave - 0.2, 0.7);
    const rafGeo = new THREE.BoxGeometry(0.5, 0.9, slope);
    for (let x = x0 + 5; x <= x1 - 4.99; x += 5) {
      for (const side of [-1, 1]) {
        const col = new THREE.Mesh(colGeo, truss);
        col.position.set(x, (eave - 0.2) / 2, side * (z1 - 0.7));
        G.add(col);
        const raf = new THREE.Mesh(rafGeo, truss);
        raf.position.set(x, (eave + ridge) / 2 - 0.75, (side * (z1 - z0)) / 4);
        raf.rotation.x = side * pitch;
        G.add(raf);
      }
    }
    // langsgående fagverk ved mønet og takfoten
    for (const [z, y] of [
      [0, ridge - 1.1],
      [z0 + 1.2, eave - 0.2],
      [z1 - 1.2, eave - 0.2],
    ]) {
      const lg = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 - 1, 0.7, 0.5), truss);
      lg.position.set((x0 + x1) / 2, y, z);
      G.add(lg);
    }
  }

  // ---------- toaletter, urinaler, pyramidetelt, gjerder, mast ----------
  const toilet = (x: number, z: number) => {
    box(M.blue, x - 0.55, z - 0.55, x + 0.55, z + 0.55, 0, 2.2);
    box(M.white, x - 0.6, z - 0.6, x + 0.6, z + 0.6, 2.2, 2.32);
  };
  for (let z = -22; z <= 2; z += 1.2) toilet(-74.5, z); // langs fronten
  for (let x = -66; x <= -50; x += 1.2) {
    toilet(x, -16.6);
    toilet(x, -15.4);
    toilet(x, 15.4);
    toilet(x, 16.6);
  }
  for (let x = -64; x <= -52; x += 2) {
    cyl(M.grey, x, -11.5, 0.6, 0, 1.9);
    cyl(M.grey, x, 11.5, 0.6, 0, 1.9);
  }
  for (const z of [10, 15.5, 21]) {
    const pyr = new THREE.Mesh(new THREE.ConeGeometry(3.6, 4.6, 4, 1), M.pvc);
    pyr.rotation.y = Math.PI / 4;
    pyr.position.set(-73, 2.3 + 1.6, z);
    pyr.castShadow = true;
    G.add(pyr);
    box(M.pvc, -75.4, z - 2.4, -70.6, z + 2.4, 0, 1.6);
  }
  box(M.red, -69.9, 7.2, -69.7, 23.8, 0, 1.2); // røde gjerdeduker
  // byggegjerder med svart duk rundt plassen (åpning der gangveien kommer inn)
  box(M.fence, -78.1, -26, -77.9, -9, 0, 2.0);
  box(M.fence, -78.1, -7, -77.9, 26, 0, 2.0);
  box(M.fence, -78, -26.1, T.x0, -25.9, 0, 2.0);
  box(M.fence, -78, 25.9, T.x0, 26.1, 0, 2.0);
  for (let z = -26; z <= 26; z += 3.5) box(M.alu, -78.15, z - 0.03, -77.85, z + 0.03, 0, 2.05);
  for (let x = -78; x <= T.x0; x += 3.5) {
    box(M.alu, x - 0.03, -26.15, x + 0.03, -25.85, 0, 2.05);
    box(M.alu, x - 0.03, 25.85, x + 0.03, 26.15, 0, 2.05);
  }
  // lysmast og rød container
  cyl(M.alu, -46, 28, 0.18, 0, 18);
  box(M.alu, -46.9, 27.9, -45.1, 28.1, 17.6, 17.75);
  box(M.lamp, -46.8, 27.7, -46.3, 28.3, 17.3, 17.6);
  box(M.lamp, -45.7, 27.7, -45.2, 28.3, 17.3, 17.6);
  box(M.red, -44, 21.5, -38.5, 24, 0, 2.6);
  // trebukker i skråningen (som på bildet)
  for (let k = 0; k < 5; k++) {
    const x = -66 + k * 4.5;
    const z = 36.5;
    const y = groundY(x, z);
    for (const s of [-1, 1]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.6, 1.2), M.plywood);
      b.position.set(x + s * 0.45, y + 1.2, z);
      b.rotation.z = s * 0.38;
      G.add(b);
    }
  }
  // trær i dalsidene
  {
    let s = 41;
    const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 70; i++) {
      const x = -150 + R() * 260;
      const side = R() < 0.5 ? -1 : 1;
      const z = side * (40 + R() * 90);
      if (Math.abs(x - SIGN.x) < 16 && z > 34 && z < 56) continue; // fritt foran og rundt UKA-skiltet
      const y = groundY(x, z);
      const h = 3 + R() * 2.5;
      cyl(M.trunk, x, z, 0.28, y, y + h);
      for (let k = 0; k < 3; k++) {
        const c = new THREE.Mesh(new THREE.IcosahedronGeometry(2.4 + R() * 1.6, 1), M.leaves[(i + k) % 3]);
        c.position.set(x + (R() - 0.5) * 2.4, y + h + 1.6 + R() * 1.8, z + (R() - 0.5) * 2.4);
        c.castShadow = true;
        G.add(c);
      }
    }
  }
  // ---------- UKA-skiltet i skråningen bak toalettene (høyre side sett fra inngangen) ----------
  {
    const H = 6;
    const W = 4.2;
    const S = 1.15; // strektykkelse
    const red = glow(new THREE.MeshStandardMaterial({ color: '#c8101f', emissive: '#e0101c', roughness: 0.5 }), 0.03, 0.55);
    const quad = (pts: [number, number][]) => new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
    const u = new THREE.Shape();
    u.moveTo(0, H);
    u.lineTo(0, W / 2);
    u.absarc(W / 2, W / 2, W / 2, Math.PI, 0, false);
    u.lineTo(W, H);
    u.lineTo(W - S, H);
    u.lineTo(W - S, W / 2);
    u.absarc(W / 2, W / 2, W / 2 - S, 0, Math.PI, true);
    u.lineTo(S, H);
    const letters: [THREE.Shape[], number][] = [
      [[u], 0],
      [
        [
          quad([[0, 0], [S, 0], [S, H], [0, H]]),
          quad([[S * 0.6, H * 0.38], [W - S * 0.9, H], [W + 0.25, H], [S * 0.6 + S * 1.3, H * 0.38]]),
          quad([[S * 0.9, H * 0.55], [S * 0.9 + S * 1.2, H * 0.55], [W + 0.25, 0], [W - S * 0.9, 0]]),
        ],
        W + 1.4,
      ],
      [
        [
          quad([[0, 0], [S * 1.1, 0], [W / 2 + S * 0.45, H], [W / 2 - S * 0.55, H]]),
          quad([[W - S * 1.1, 0], [W, 0], [W / 2 + S * 0.55, H], [W / 2 - S * 0.45, H]]),
        ],
        2 * (W + 1.4),
      ],
    ];
    const sign = new THREE.Group();
    const span = 3 * W + 2 * 1.4;
    for (const [shapes, x] of letters)
      for (const sh of shapes) {
        const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.5, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 1, curveSegments: 16 });
        const m = new THREE.Mesh(geo, red);
        m.position.set(x - span / 2, 0.8, 0);
        m.castShadow = true;
        sign.add(m);
      }
    // stillas bak bokstavene og lyskastere foran
    for (let x = -span / 2 + 1; x <= span / 2 - 1; x += 2.6) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, H + 1.5, 6), M.alu);
      leg.position.set(x, (H + 1.5) / 2 - 0.4, -0.5);
      sign.add(leg);
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, H, 6), M.alu);
      strut.position.set(x, H / 2 - 0.2, -2.1);
      strut.rotation.x = 0.5;
      sign.add(strut);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.3, 0.35), M.lamp);
      lamp.position.set(x + 1.3, 0.2, 2.2);
      sign.add(lamp);
    }
    sign.position.set(SIGN.x, groundY(SIGN.x, SIGN.z) - 0.2, SIGN.z);
    sign.rotation.y = SIGN.yaw; // mot plassen og inngangen
    G.add(sign);
  }

  // ---------- lys utenfor teltet (om kvelden) ----------
  {
    // fargede lysflater fra bakken opp langs teltveggene (uplights), og lampene som lager dem
    const washTex = (() => {
      // gråtoner (emissiveMap leser fargen): lyst nederst, borte øverst, mykt mot sidene
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 128;
      const g = c.getContext('2d')!;
      const gr = g.createLinearGradient(0, 128, 0, 0);
      gr.addColorStop(0, '#ffffff');
      gr.addColorStop(0.3, '#6a6a6a');
      gr.addColorStop(1, '#000000');
      g.fillStyle = gr;
      g.fillRect(0, 0, 64, 128);
      const side = g.createLinearGradient(0, 0, 64, 0);
      side.addColorStop(0, '#000000');
      side.addColorStop(0.5, '#ffffff');
      side.addColorStop(1, '#000000');
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = side;
      g.fillRect(0, 0, 64, 128);
      return new THREE.CanvasTexture(c);
    })();
    const washCols = ['#ff2fa8', '#3a5bff', '#8a3bff', '#ff6a1a'];
    const washMats = washCols.map((c) =>
      glow(new THREE.MeshStandardMaterial({ color: '#000000', emissive: c, emissiveMap: washTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, roughness: 1 }), 0, 0.7),
    );
    const washGeo = new THREE.PlaneGeometry(3.4, eave + 0.5);
    let k = 0;
    for (let x = x0 + 2.5; x < x1 - 2; x += 5)
      for (const sd of [-1, 1]) {
        const m = new THREE.Mesh(washGeo, washMats[k++ % washMats.length]);
        m.position.set(x, (eave + 0.5) / 2, sd * (z1 + 0.24)); // like utenfor veggduken
        m.rotation.y = sd > 0 ? 0 : Math.PI;
        m.renderOrder = 3;
        m.raycast = () => {};
        G.add(m);
        box(M.cover, x - 0.25, sd * (z1 + 0.6) - 0.2, x + 0.25, sd * (z1 + 0.6) + 0.2, 0, 0.35); // lampen på bakken
      }
    // lysslynger (festoon) over plassen foran teltet, mellom master
    const bulbs: [number, number, number, number, number][] = [];
    const wire = new THREE.MeshStandardMaterial({ color: '#111', roughness: 0.6 });
    const masts = [-46, -56, -66].flatMap((x) => [[x, -24], [x, 24]] as [number, number][]);
    for (const [mx, mz] of masts) cyl(M.alu, mx, mz, 0.08, 0, 6.5);
    const strings: [[number, number], [number, number]][] = [
      [[-46, -24], [-56, 24]],
      [[-56, -24], [-46, 24]],
      [[-56, -24], [-66, 24]],
      [[-66, -24], [-56, 24]],
      [[-46, -24], [-46, 24]],
      [[-66, -24], [-66, 24]],
    ];
    for (const [[ax, az], [bx, bz]] of strings) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 24; i++) {
        const t = i / 24;
        const y = 6.3 - 1.6 * Math.sin(Math.PI * t); // henger ned på midten
        pts.push(new THREE.Vector3(ax + (bx - ax) * t, y, az + (bz - az) * t));
        if (i > 0 && i < 24) bulbs.push([ax + (bx - ax) * t, y - 0.12, az + (bz - az) * t, 0.09, 0.14]);
      }
      G.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.012, 4), wire));
    }
    G.add(instCyl(bulbs, glow(new THREE.MeshStandardMaterial({ color: '#fff3d6', emissive: '#ffcf7a', roughness: 0.4 }), 0.1, 3.0), 8));
    // LED-list langs takfoten utenpå teltet
    const strip = glow(new THREE.MeshStandardMaterial({ color: '#220018', emissive: '#ff2fa8', roughness: 0.5 }), 0, 1.8);
    for (const sd of [-1, 1]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.08, 0.06), strip);
      m.position.set(0, eave - 0.05, sd * (z1 + 0.15));
      G.add(m);
    }
  }

  for (const [m, l] of boxes) G.add(instBoxes(l, m));
  for (const [m, l] of cyls) G.add(instCyl(l, m, 16));

  // ---------- to skybeams bak teltet (som på Samfundet), om kvelden ----------
  const sky = buildSkybeams(
    [
      [x1 + 7, -7],
      [x1 + 7, 7],
    ],
    groundY(x1 + 7, 0),
    'z',
  );
  G.add(sky.group);

  // ---------- inne i teltet (vises i røntgen når Dødens dal er valgt) ----------
  const I = new THREE.Group();
  I.name = 'dodensdal-inne';
  const ib = new Map<THREE.Material, Box[]>();
  const ic = new Map<THREE.Material, Cyl[]>();
  const ibox = (m: THREE.Material, xa: number, za: number, xb: number, zb: number, ya: number, yb: number) => {
    const l = ib.get(m) ?? [];
    l.push([(xa + xb) / 2, (ya + yb) / 2, (za + zb) / 2, Math.abs(xb - xa), yb - ya, Math.abs(zb - za)]);
    ib.set(m, l);
  };
  const floorMat = new THREE.MeshStandardMaterial({ color: '#141416', roughness: 0.85 });
  const black = new THREE.MeshStandardMaterial({ color: '#111113', roughness: 0.6 });
  const drape = new THREE.MeshStandardMaterial({ color: '#0b0b0d', roughness: 1 });
  const barrier = new THREE.MeshStandardMaterial({ color: '#d9dcdf', roughness: 0.4, metalness: 0.5 });
  const barWood = new THREE.MeshStandardMaterial({ color: '#4a2f22', roughness: 0.5 });
  const deck = new THREE.MeshStandardMaterial({ color: '#7d8187', roughness: 0.7 });
  // svart gulv i hele teltet
  ibox(floorMat, x0 + 0.2, z0 + 0.2, x1 - 0.2, z1 - 0.2, 0, 0.03);
  // grunn scene i bakenden
  const sx0 = 31.4;
  const sx1 = 38.9;
  const sz = 9.0;
  ibox(black, sx0, -sz, sx1, sz, 0, 1.6);
  // line arrayene henger mellom LED-veggen og sideskjermene, over scenens hjørner
  const paZ = 8.6;
  const sideZ = 14.6;
  // svarte draperier langs hele bakveggen og brede maskeringsflater på hver side av scenen (bak
  // sideskjermene), opp mot taket
  {
    const drapeDS = drape.clone();
    drapeDS.side = THREE.DoubleSide;
    const roofY = (z: number) => ridge - ((ridge - eave) * Math.abs(z)) / ((z1 - z0) / 2) - 0.3;
    const sheet = (pts: [number, number][], x: number) => {
      const m = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(pts.map(([u, v]) => new THREE.Vector2(u, v)))), drapeDS);
      m.rotation.y = -Math.PI / 2; // (u, v) → (z, y), flaten vender mot salen
      m.position.x = x;
      I.add(m);
    };
    const zb = z1 - 0.25;
    sheet([[-zb, 0], [zb, 0], [zb, roofY(zb)], [0, ridge - 0.6], [-zb, roofY(zb)]], 39.55);
    for (const s of [-1, 1]) {
      const za = s * 10.2;
      const zw = s * (z1 - 0.3);
      sheet([[za, 0], [zw, 0], [zw, roofY(zw)], [za, roofY(za)]], 37.0);
    }
  }
  // bass på gulvet foran scenen, under line arrayene
  for (const z of [-paZ, paZ]) ibox(black, sx0 - 1.4, z - 1.1, sx0 + 0.2, z + 1.1, 0, 1.2);
  // frontgjerde, miksebu midt i salen, to barer langs sideveggene og rullestolpodium med rampe
  ibox(barrier, 29.6, -sz - 2, 29.75, sz + 2, 0, 1.15);
  ibox(black, -6, -3.2, 0, 3.2, 0, 1.0);
  ibox(black, -5.6, -2.6, -4.6, 2.6, 1.0, 2.0);
  for (const s of [-1, 1]) {
    const zc = s * 18.4;
    ibox(barWood, -30, zc - 0.4, -8, zc + 0.4, 0, 1.08);
    ibox(black, -30, zc - 0.45, -8, zc + 0.45, 1.08, 1.12);
  }
  ibox(deck, 8, 11, 15, 16.5, 0, 1.0);
  ibox(barrier, 8, 10.95, 15, 11.05, 1.0, 2.1);
  ibox(barrier, 7.95, 11, 8.05, 16.5, 1.0, 2.1);
  ibox(barrier, 8, 16.45, 15, 16.55, 1.0, 2.1);
  for (const [m, l] of ib) I.add(instBoxes(l, m));
  for (const [m, l] of ic) I.add(instCyl(l, m, 16));
  {
    // rampe ned fra podiet
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.08, 1.4), deck);
    ramp.position.set(4.0, 0.5, 15.6);
    ramp.rotation.z = Math.atan2(1.0, 8.0);
    I.add(ramp);
  }
  const leds: THREE.MeshStandardMaterial[] = [];
  const led = () => {
    const m = ledImageMaterial(visualUrl, 128, 72, 1.0, 1.3);
    leds.push(m);
    return m;
  };
  // LED-vegg bak scenen og rette sideskjermer midt på maskeringen, med visuals (samme diodeoppløsning, så
  // de deler skyggelegger)
  {
    const W = 12.8;
    const H = 7.2;
    const yc = 1.6 + 0.7 + H / 2;
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(W, H), led());
    wall.rotation.y = -Math.PI / 2;
    wall.position.set(39.3, yc, 0);
    I.add(wall);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.15, H + 0.3, W + 0.3), black);
    back.position.set(39.4, yc, 0);
    I.add(back);
    for (const s of [-1, 1]) {
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 3.15), led());
      scr.rotation.y = -Math.PI / 2; // rett mot salen
      scr.position.set(36.8, 6.2, s * sideZ);
      I.add(scr);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.12, 3.35, 5.8), black);
      frame.position.set(36.86, 6.2, s * sideZ);
      I.add(frame);
    }
  }
  // line arrays (lineArray.ts), hengt i motorer fra en bjelke rett under sperrene, én på hver side
  {
    const pitch = Math.atan2(ridge - eave, (z1 - z0) / 2);
    const rafterBottom = (eave + ridge) / 2 - 0.75 - 0.45 * Math.cos(pitch) - Math.tan(pitch) * (paZ - (z1 - z0) / 4);
    const beamY = rafterBottom - 0.22;
    I.add(buildLineArrays([-paZ, paZ].map((z) => ({ x: 31.2, y: beamY, z, yaw: 0 }))));
    const beamMat = new THREE.MeshStandardMaterial({ color: '#3b3e42', roughness: 0.4, metalness: 0.7 });
    for (const z of [-paZ, paZ]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.2, 0.2), beamMat);
      beam.position.set(32.5, beamY + 0.1, z);
      I.add(beam);
    }
  }
  // konsertmodus: publikum, lys, røyk og visuals (skjult til den slås på)
  const concert = buildConcert({
    area: { x0: x0 + 3.5, x1: 29.0, z0: z0 + 1.1, z1: z1 - 1.1 },
    exclude: [
      [-31, 17.2, -7, 20], // barene langs sideveggene
      [-31, -20, -7, -17.2],
      [-6.6, -3.8, 0.6, 3.8], // miksebua
      [7.4, 10.4, 15.6, 17.1], // rullestolpodiet og rampa
      [-0.3, 14.6, 8, 16.6],
    ],
    stage: { x: sx0, y: 1.6, halfZ: sz },
    leds,
    max: 6400,
  });
  I.add(concert.group);
  G.add(I);
  return { group: G, interior: I, concert, sky };
}
