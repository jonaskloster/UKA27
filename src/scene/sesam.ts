import * as THREE from 'three';
import { glow } from './glow';

/*
 * Sesam (restauranten i rundbygget), etter bildet av fronten:
 *  - åpning i muren med grå steinomramming
 *  - rødt skiltbånd øverst med «stedet for god mat» i hvitt
 *  - rundt, rødt «sesam»-skilt med hvit kant oppe til venstre, som overlapper båndet
 *  - svart aluminiumsfront: dør til venstre, utstillingsvindu med midtpost og svart brystning
 *    til høyre, plakat i vinduet
 *  - menytavle, vegglampe og lufterist til venstre for åpningen, rød søppelbøtte
 * Lokalt system: x langs fasaden (seerens høyre), y = høyde, z ut fra muren (z = 0 er tangenten
 * til rotunden midt i åpningen). Åpningen i muren lages av rotunda.ts (bredde OPEN_W, y fra
 * OPEN_Y0 til OPEN_Y1, smyg REVEAL).
 */

/** Åpningen i muren, relativt til butikkens gulv (som følger fortauet utenfor). */
export const SESAM = { OPEN_W: 2.9, OPEN_H: 3.35 };

function discTexture() {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f4f1ea';
  g.beginPath();
  g.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#d3202b';
  g.beginPath();
  g.arc(S / 2, S / 2, S * 0.46, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#ffffff';
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.font = '700 150px "Avenir Next Condensed", "Arial Narrow", Arial, sans-serif';
  g.fillText('sesam', S / 2, S / 2 + 48);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function fasciaTexture(wM: number, hM: number) {
  const H = 128;
  const W = Math.round((wM / hM) * H);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#c71f29';
  g.fillRect(0, 0, W, H);
  // litt mørkere kant nederst (skiltkassens list)
  g.fillStyle = 'rgba(0,0,0,0.18)';
  g.fillRect(0, H - 10, W, 10);
  g.fillStyle = '#ffffff';
  // teksten står til høyre for det runde skiltet (som på bildet)
  g.font = '400 46px "Avenir Next", "Helvetica Neue", Arial, sans-serif';
  g.textBaseline = 'middle';
  g.textAlign = 'right';
  g.fillText('stedet for god mat', W - 34, H / 2 + 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function menuTexture() {
  const c = document.createElement('canvas');
  c.width = 200;
  c.height = 290;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f3f2ee';
  g.fillRect(0, 0, 200, 290);
  g.fillStyle = '#b81f2a';
  g.fillRect(8, 10, 184, 26);
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(100, 23, 10, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#9a9a9a';
  for (let i = 0; i < 26; i++) {
    const y = 50 + i * 8.6;
    if (i % 7 === 0) continue;
    g.fillRect(14, y, 70 + ((i * 37) % 60), 3);
    g.fillRect(168, y, 18, 3);
  }
  g.fillStyle = '#c9b25a';
  g.beginPath();
  g.arc(160, 265, 10, 0, Math.PI * 2);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function posterTexture() {
  const c = document.createElement('canvas');
  c.width = 140;
  c.height = 200;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f2f4f7';
  g.fillRect(0, 0, 140, 200);
  g.fillStyle = '#1d4f9c';
  g.fillRect(8, 8, 124, 26);
  g.fillStyle = '#e8402f';
  g.fillRect(70, 30, 62, 28);
  g.fillStyle = '#8a5a3a';
  g.beginPath();
  g.ellipse(70, 112, 52, 30, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#d9a35b';
  g.fillRect(22, 92, 96, 10);
  g.fillStyle = '#1d4f9c';
  g.fillRect(14, 156, 112, 18);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Sesam-fronten. `r` er rotundaens radius (for å legge ting på den buede muren). */
export function sesamFront(r: number, floorY: number): THREE.Group {
  const G = new THREE.Group();
  G.name = 'sesam';
  const zWall = (x: number) => -(r - Math.sqrt(r * r - x * x)); // murens flate i lokal z
  const { OPEN_W } = SESAM;
  const OPEN_Y0 = floorY;
  const OPEN_Y1 = floorY + SESAM.OPEN_H;
  const up = floorY + 0.55; // forskyvning for ting som var tegnet med gulvet på −0,55
  const hw = OPEN_W / 2;
  const stone = new THREE.MeshStandardMaterial({ color: '#8c8882', roughness: 0.9 });
  const alu = new THREE.MeshStandardMaterial({ color: '#16171a', roughness: 0.45, metalness: 0.5 });
  const steel = new THREE.MeshStandardMaterial({ color: '#9a9ea3', roughness: 0.3, metalness: 0.85 });
  const red = new THREE.MeshStandardMaterial({ color: '#b81d27', roughness: 0.5 });
  const white = new THREE.MeshStandardMaterial({ color: '#f2f0ea', roughness: 0.5 });
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    G.add(m);
    return m;
  };

  // ---------- grå steinomramming ----------
  const sw = 0.22;
  const top = OPEN_Y1 + 0.25;
  for (const sx of [-1, 1]) {
    const x = sx * (hw + sw / 2);
    add(new THREE.BoxGeometry(sw, top - OPEN_Y0, 0.2), stone, x, (top + OPEN_Y0) / 2, zWall(x) + 0.04);
  }
  add(new THREE.BoxGeometry(OPEN_W + 2 * sw, top - OPEN_Y1, 0.2), stone, 0, (OPEN_Y1 + top) / 2, zWall(hw) + 0.06);

  // ---------- rødt skiltbånd med «stedet for god mat» ----------
  const fy0 = OPEN_Y1 - 0.5;
  const fasciaTex = fasciaTexture(OPEN_W, 0.5);
  const fasciaFront = glow(new THREE.MeshStandardMaterial({ map: fasciaTex, emissive: 0xffffff, emissiveMap: fasciaTex, roughness: 0.5 }), 0.12, 0.9);
  const fascia = add(new THREE.BoxGeometry(OPEN_W, 0.5, 0.2), [red, red, red, red, fasciaFront, red], 0, (fy0 + OPEN_Y1) / 2, 0.0);
  // før Sesam (historien, før 1991): et enkelt bånd i samme stein som omrammingen i stedet for skiltene
  const plain = add(new THREE.BoxGeometry(OPEN_W, 0.5, 0.2), stone, 0, (fy0 + OPEN_Y1) / 2, -0.02);
  plain.visible = false;
  const signs: THREE.Object3D[] = [fascia];

  // ---------- rundt «sesam»-skilt oppe til venstre ----------
  {
    const R = 0.47;
    const x = -hw + 0.62;
    const y = OPEN_Y1 + 0.02;
    const body = add(new THREE.CylinderGeometry(R, R, 0.1, 48), white, x, y, 0.16);
    body.rotation.x = Math.PI / 2;
    const tex = discTexture();
    const face = new THREE.Mesh(new THREE.CircleGeometry(R, 48), glow(new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, roughness: 0.4 }), 0.15, 1.0));
    face.position.set(x, y, 0.215);
    G.add(face);
    signs.push(body, face);
  }
  /** Skiltene på (vanlig) eller av (historien, før Sesam kom i 1991). */
  G.userData.setSigns = (on: boolean) => {
    for (const o of signs) o.visible = on;
    plain.visible = !on;
  };

  // ---------- svart aluminiumsfront (inne i smygen) ----------
  const zf = -0.2;
  const y0 = OPEN_Y0 + 0.02;
  const y1 = fy0;
  const doorX1 = -0.3; // døra til venstre for denne
  const rail = up + 0.85; // brystning under utstillingsvinduet
  const parts: [number, number, number, number, number][] = [
    // x, y, w, h, d
    [-hw + 0.05, (y0 + y1) / 2, 0.1, y1 - y0, 0.12],
    [hw - 0.05, (y0 + y1) / 2, 0.1, y1 - y0, 0.12],
    [0, y1 - 0.05, OPEN_W, 0.1, 0.12],
    [0, y0 + 0.04, OPEN_W, 0.08, 0.12],
    [doorX1, (y0 + y1) / 2, 0.1, y1 - y0, 0.12],
    [(doorX1 + hw) / 2, (y1 + rail) / 2, 0.08, y1 - rail, 0.1], // midtpost i vinduet
    [(doorX1 + hw) / 2, rail, hw - doorX1, 0.1, 0.12], // losholt over brystningen
    [(-hw + doorX1) / 2, up + 2.15, doorX1 + hw - 0.1, 0.08, 0.1], // overlys over døra
    [(-hw + doorX1) / 2, y0 + 0.16, doorX1 + hw - 0.1, 0.2, 0.08], // sparkeplate
  ];
  for (const [x, y, w, h, d] of parts) add(new THREE.BoxGeometry(w, h, d), alu, x, y, zf);
  add(new THREE.BoxGeometry(hw - doorX1 - 0.1, rail - y0 - 0.1, 0.06), alu, (doorX1 + hw) / 2, (y0 + rail) / 2, zf - 0.02); // brystning
  for (const dy of [up + 0.95, up + 1.35]) add(new THREE.BoxGeometry(0.03, 0.03, 0.08), steel, doorX1 - 0.18, dy, zf + 0.09);
  add(new THREE.BoxGeometry(0.035, 0.6, 0.035), steel, doorX1 - 0.18, up + 1.15, zf + 0.13); // dørhåndtak
  // glass (gjennomsiktig nok til at det varme rommet bak synes)
  const glassMat = new THREE.MeshStandardMaterial({ color: '#10161b', roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.3, envMapIntensity: 2.0, depthWrite: false });
  for (const [x0, x1, gy0, gy1] of [
    [-hw + 0.1, doorX1 - 0.05, y0 + 0.26, y1 - 0.1],
    [doorX1 + 0.05, hw - 0.1, rail + 0.05, y1 - 0.1],
  ] as const) {
    const gm = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, gy1 - gy0), glassMat);
    gm.position.set((x0 + x1) / 2, (gy0 + gy1) / 2, zf - 0.01);
    gm.renderOrder = 2;
    G.add(gm);
  }
  // plakat nederst i høyre rute
  const poster = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.72), new THREE.MeshStandardMaterial({ map: posterTexture(), roughness: 0.6 }));
  poster.position.set(hw - 0.42, rail + 0.45, zf - 0.03);
  G.add(poster);

  // ---------- menytavle, vegglampe, lufterist og søppelbøtte til venstre ----------
  {
    const x = -hw - 0.95;
    const zw = zWall(x);
    add(new THREE.BoxGeometry(0.78, 1.12, 0.05), white, x, up + 1.55, zw + 0.03);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 1.02), new THREE.MeshStandardMaterial({ map: menuTexture(), roughness: 0.4 }));
    m.position.set(x, up + 1.55, zw + 0.06);
    G.add(m);
    const lampX = x - 0.1;
    add(new THREE.BoxGeometry(0.08, 0.08, 0.2), white, lampX, up + 2.45, zWall(lampX) + 0.1);
    const head = add(new THREE.CylinderGeometry(0.07, 0.09, 0.2, 16), white, lampX, up + 2.4, zWall(lampX) + 0.25);
    head.rotation.x = 0.7;
    const ventX = x - 0.25;
    add(new THREE.BoxGeometry(0.26, 0.2, 0.03), new THREE.MeshStandardMaterial({ color: '#3a1714', roughness: 0.9 }), ventX, up + 2.95, zWall(ventX) + 0.005);
    const binX = -hw - 0.45;
    const bin = add(new THREE.CylinderGeometry(0.22, 0.2, 0.78, 20), new THREE.MeshStandardMaterial({ color: '#c8232c', roughness: 0.6 }), binX, floorY + 0.39, zWall(binX) + 0.35);
    bin.castShadow = true;
  }
  return G;
}
