import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import helvBold from 'three/examples/fonts/helvetiker_bold.typeface.json';
import { glow } from './glow';
import { monogramGeometry } from './monogram';
import { ledMaterial, LED_ASPECT } from './led';

/*
 * Inngangspartiet mot Elgeseter gate, målt fra frontbildet (ca. 36 px per meter, kalibrert mot
 * monogramvinduene i rundbygget). Bredt og grunt: det stikker bare ca. 0,9 m ut foran rotunden.
 * Ovenfra og ned:
 *  - LED-skjerm i svart kasse på gesimsen (nedtelling til UKA-27)
 *  - hvit gesims med en frise av U-buer og små klosser mellom
 *  - monogramvindu som står på et smalt hvitt gesimsbånd
 *  - «STUDENTERSAMFUNDET» i hvite bokstaver
 *  - hvit portalomramming i to trinn: glatt ytre bånd og riflet indre felt
 *  - svart dobbeltdør: overlys i tre ruter, kraftig losholt, fyllinger med runde knotter
 *  - plakatskap på hver side, vegglamper, lufterist og trapp
 * Lokalt system: x langs fasaden, y opp, z ut mot gata. Rotundaveggen tangerer z = 0.
 */

const W = 10.3; // murkroppens bredde
const D = 0.9; // fronten, målt fra rotundaens tangent
const ZB = -1.2; // bakkant (inne i rotundaveggen, som buer bakover mot sidene)
const TOP = 8.7; // murkroppens topp (under gesimslisten)
const DOOR_W = 3.75;
const DOOR_H = 3.98;
const SUR_W = 5.84; // portalomrammingens ytre bredde
const SUR_H = 5.04;
const MONO = 1.75;
const MONO_Y = 6.1; // underkant monogramvinduet (står på gesimsbåndet)

interface Opts {
  cx: number;
  cz: number;
  r: number;
  red: string;
  bump: THREE.Texture;
  /** Bakkens høyde foran trappa (terrenget faller mot Elgeseter gate). */
  ground: number;
  /** Dørterskelen: nær gatenivå. Innenfor går en trapp opp til Rundhallen (0). */
  doorY: number;
}

function box(w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, round = 0) {
  const geo = round > 0 ? new RoundedBoxGeometry(w, h, d, 2, round) : new THREE.BoxGeometry(w, h, d);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** Mange like bokser som én InstancedMesh. */
function boxes(list: [number, number, number, number, number, number][], mat: THREE.Material) {
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, list.length);
  const o = new THREE.Object3D();
  list.forEach(([x, y, z, w, h, d], i) => {
    o.position.set(x, y, z);
    o.scale.set(w, h, d);
    o.updateMatrix();
    im.setMatrixAt(i, o.matrix);
  });
  im.castShadow = true;
  im.receiveShadow = true;
  return im;
}

/** Hvite 3D-bokstaver med jevn sperring over en gitt bredde. */
function letters(text: string, capH: number, width: number, depth: number) {
  const font = new FontLoader().parse(helvBold as never);
  const probe = new TextGeometry('H', { font, size: 1, depth: 1, curveSegments: 1 });
  probe.computeBoundingBox();
  const size = capH / probe.boundingBox!.max.y;
  const glyphs = new Map<string, THREE.BufferGeometry>();
  const geos: THREE.BufferGeometry[] = [];
  let sum = 0;
  for (const ch of text) {
    if (!glyphs.has(ch)) {
      const g = new TextGeometry(ch, { font, size, depth, curveSegments: 4, bevelEnabled: false });
      g.computeBoundingBox();
      g.translate(-g.boundingBox!.min.x, 0, 0);
      glyphs.set(ch, g);
    }
    const g = glyphs.get(ch)!;
    sum += g.boundingBox!.max.x - g.boundingBox!.min.x;
  }
  const gap = Math.max(0.04, (width - sum) / (text.length - 1));
  let x = -width / 2;
  for (const ch of text) {
    const g = glyphs.get(ch)!;
    const w = g.boundingBox!.max.x - g.boundingBox!.min.x;
    geos.push(g.clone().translate(x, 0, 0));
    x += w + gap;
  }
  const merged = mergeGeometries(geos, false)!;
  merged.computeVertexNormals();
  return merged;
}

/** Plakat i plakatskapet: fargeflater og «tekstlinjer» (ingen ekte tekst). */
function posterTexture(seed: number) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 192;
  const g = c.getContext('2d')!;
  const pal = seed === 0 ? ['#1b1f3a', '#e8463b', '#f4d35e'] : ['#f2efe6', '#951418', '#1f2a33'];
  g.fillStyle = pal[0];
  g.fillRect(0, 0, 128, 192);
  g.fillStyle = pal[1];
  if (seed === 0) {
    g.beginPath();
    g.arc(64, 70, 42, 0, Math.PI * 2);
    g.fill();
  } else g.fillRect(14, 20, 100, 84);
  g.fillStyle = pal[2];
  for (let i = 0; i < 5; i++) g.fillRect(14, 124 + i * 12, i === 0 ? 100 : 60 + ((i * 23) % 40), 6);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildEntrance({ cx, cz, r, red, bump, ground, doorY }: Opts) {
  const Y0 = Math.min(ground, doorY) - 0.4; // underkant mur og trapp (under bakken)
  const DY = doorY; // dørterskel
  const bay = new THREE.Group();
  bay.name = 'inngangsparti';
  bay.position.set(cx, 0, cz - r);
  bay.rotation.y = Math.PI; // lokal +z = ut mot vest (Elgeseter gate)
  const enter: THREE.Object3D[] = [];

  const b = bump.clone();
  b.repeat.set(1 / 1.6, 1 / 1.6);
  b.needsUpdate = true;
  const redMat = new THREE.MeshStandardMaterial({ color: red, roughness: 0.9, bumpMap: b, bumpScale: 1.2 });
  const white = new THREE.MeshStandardMaterial({ color: '#f1ece2', roughness: 0.55 });
  const whiteShade = new THREE.MeshStandardMaterial({ color: '#d3cbbd', roughness: 0.7 });
  const grey = new THREE.MeshStandardMaterial({ color: '#4d4844', roughness: 0.85 });
  const stone = new THREE.MeshStandardMaterial({ color: '#bdb7ae', roughness: 0.9 });
  const black = new THREE.MeshStandardMaterial({ color: '#121314', roughness: 0.6, metalness: 0.05 });
  const blackPanel = new THREE.MeshStandardMaterial({ color: '#18191c', roughness: 0.5, metalness: 0.05 });
  const steel = new THREE.MeshStandardMaterial({ color: '#8d9196', roughness: 0.3, metalness: 0.85 });
  const darkGlass = glow(new THREE.MeshStandardMaterial({ color: '#0e1418', roughness: 0.06, metalness: 0.4, envMapIntensity: 1.8, emissive: '#ffb36b' }), 0, 0.2);

  // ---------- Murkroppen: frontvegg med hull for døra og monogramvinduet ----------
  const zw = D - 0.45; // dørplanet / bakkant frontveggen
  {
    const s = new THREE.Shape([new THREE.Vector2(-W / 2, Y0), new THREE.Vector2(W / 2, Y0), new THREE.Vector2(W / 2, TOP), new THREE.Vector2(-W / 2, TOP)]);
    const dw = DOOR_W / 2 + 0.115; // hullet er litt større; hvit foring tar resten
    s.holes.push(new THREE.Path([new THREE.Vector2(-dw, DY), new THREE.Vector2(dw, DY), new THREE.Vector2(dw, DOOR_H + 0.12), new THREE.Vector2(-dw, DOOR_H + 0.12)]));
    const m = MONO / 2;
    s.holes.push(new THREE.Path([new THREE.Vector2(-m, MONO_Y), new THREE.Vector2(m, MONO_Y), new THREE.Vector2(m, MONO_Y + MONO), new THREE.Vector2(-m, MONO_Y + MONO)]));
    const g = new THREE.ExtrudeGeometry(s, { depth: D - zw, bevelEnabled: false });
    g.translate(0, 0, zw);
    const front = new THREE.Mesh(g, redMat);
    front.castShadow = front.receiveShadow = true;
    // murkroppen bak frontveggen, med passasje bak døra inn til vestibylen
    const pw = DOOR_W / 2 + 0.115;
    const dz = zw - ZB;
    const zc = (zw + ZB) / 2;
    const ph = DOOR_H + 0.12;
    bay.add(
      front,
      box(W / 2 - pw, TOP - Y0, dz, redMat, -(W / 2 + pw) / 2, (TOP + Y0) / 2, zc),
      box(W / 2 - pw, TOP - Y0, dz, redMat, (W / 2 + pw) / 2, (TOP + Y0) / 2, zc),
      box(2 * pw, TOP - ph, dz, redMat, 0, (TOP + ph) / 2, zc),
      box(2 * pw, DY - Y0, dz, redMat, 0, (DY + Y0) / 2, zc),
    );
    // passasjens gulv og himling
    bay.add(box(2 * pw, 0.05, dz, stone, 0, DY + 0.02, zc), box(2 * pw, 0.05, dz, white, 0, ph - 0.03, zc));
  }
  // sokkel på hver side av trappa
  for (const sx of [-1, 1]) {
    const x0 = SUR_W / 2 + 0.05;
    const x1 = W / 2 + 0.04;
    bay.add(box(x1 - x0, 0.55 - Y0, D + 0.05 - ZB, grey, sx * (x0 + x1) / 2, (0.55 + Y0) / 2, (D + 0.05 + ZB) / 2));
  }

  // ---------- Portalomrammingen ----------
  {
    const zf = D;
    const ow = SUR_W / 2; // 2,92
    const band = 0.42;
    const iw = ow - band; // 2,50: riflet felt starter
    const rib = DOOR_W / 2 + 0.115; // 1,99: riflet felt slutter
    // glatt ytre bånd (stikker 0,14 ut)
    bay.add(
      box(band, SUR_H - DY, 0.14, white, -ow + band / 2, (SUR_H + DY) / 2, zf + 0.07, 0.02),
      box(band, SUR_H - DY, 0.14, white, ow - band / 2, (SUR_H + DY) / 2, zf + 0.07, 0.02),
      box(SUR_W, band, 0.14, white, 0, SUR_H - band / 2, zf + 0.07, 0.02),
    );
    // riflet indre felt (litt inntrukket): bunnplate og ribber
    const lintel0 = DOOR_H + 0.12;
    const lintel1 = SUR_H - band;
    bay.add(
      box(iw - rib, lintel1 - DY, 0.07, whiteShade, -(iw + rib) / 2, (lintel1 + DY) / 2, zf + 0.035),
      box(iw - rib, lintel1 - DY, 0.07, whiteShade, (iw + rib) / 2, (lintel1 + DY) / 2, zf + 0.035),
      box(2 * iw, lintel1 - lintel0, 0.07, whiteShade, 0, (lintel0 + lintel1) / 2, zf + 0.035),
    );
    const ribs: [number, number, number, number, number, number][] = [];
    for (let y = DY + 0.1; y < lintel0 - 0.05; y += 0.14) for (const sx of [-1, 1]) ribs.push([sx * (iw + rib) / 2, y, zf + 0.085, iw - rib - 0.04, 0.085, 0.035]);
    for (let x = -iw + 0.08; x <= iw - 0.07; x += 0.12) ribs.push([x, (lintel0 + lintel1) / 2, zf + 0.085, 0.06, lintel1 - lintel0 - 0.06, 0.035]);
    bay.add(boxes(ribs, white));
    // hvit foring i døråpningen (fra dørplanet og ut)
    const lw = 0.115;
    const ld = D + 0.07 - zw;
    bay.add(
      box(lw, lintel0 - DY, ld, white, -(DOOR_W / 2 + lw / 2), (lintel0 + DY) / 2, zw + ld / 2),
      box(lw, lintel0 - DY, ld, white, DOOR_W / 2 + lw / 2, (lintel0 + DY) / 2, zw + ld / 2),
      box(DOOR_W + 2 * lw, 0.12, ld, white, 0, DOOR_H + 0.06, zw + ld / 2),
    );
    // vegglamper i øvre hjørner av det ytre båndet
    const lampMat = glow(new THREE.MeshStandardMaterial({ color: '#fff3dc', emissive: '#ffe2b0' }), 0.2, 2.2);
    for (const sx of [-1, 1]) {
      bay.add(box(0.17, 0.26, 0.16, white, sx * (ow - band / 2), DY + 3.75, zf + 0.22, 0.03));
      bay.add(box(0.12, 0.04, 0.11, lampMat, sx * (ow - band / 2), DY + 3.6, zf + 0.22));
    }
  }

  // ---------- Svart dobbeltdør ----------
  {
    const zd = zw + 0.01;
    const hw = DOOR_W / 2;
    const f = 0.12;
    const parts: [number, number, number, number, number, number][] = [
      [-hw + f / 2, (DOOR_H + DY) / 2, zd + 0.06, f, DOOR_H - DY, 0.12], // karm
      [hw - f / 2, (DOOR_H + DY) / 2, zd + 0.06, f, DOOR_H - DY, 0.12],
      [0, DOOR_H - f / 2, zd + 0.06, DOOR_W, f, 0.12],
      [0, 2.54, zd + 0.08, DOOR_W - 2 * f, 0.28, 0.16], // losholt
    ];
    // overlys: tre ruter, den midterste bredest
    const side = 0.85;
    for (const sx of [-1, 1]) parts.push([sx * (hw - f - side - 0.05), 3.27, zd + 0.05, 0.1, 1.18, 0.1]);
    const glassT = new THREE.Mesh(new THREE.PlaneGeometry(DOOR_W - 2 * f, 1.2), darkGlass);
    glassT.position.set(0, 3.28, zd);
    bay.add(glassT);
    // dørbladene: bakplate, midtpost, rammetre og fyllinger med runde knotter
    const leafTop = 2.4;
    const back = box(DOOR_W - 2 * f, leafTop - DY, 0.06, black, 0, (leafTop + DY) / 2, zd + 0.03);
    back.userData.enter = 'storsalen';
    enter.push(back);
    bay.add(back);
    parts.push([0, (leafTop + DY) / 2, zd + 0.08, 0.08, leafTop - DY, 0.06]);
    const leafW = hw - f - 0.04;
    const pw = (leafW - 0.12 - 0.12 - 0.1) / 2;
    // tre rader fyllinger (dørbladene går ned til terskelen nær gatenivå)
    const rows: [number, number][] = [
      [DY + 0.2, (DY + 1.28) / 2 + 0.1],
      [(DY + 1.28) / 2 + 0.22, 1.28],
      [1.4, 2.28],
    ];
    const knobs: THREE.Vector3[] = [];
    for (const sx of [-1, 1]) {
      const x0 = sx < 0 ? -hw + f : 0.04;
      for (let c = 0; c < 2; c++) {
        const px = x0 + 0.12 + pw / 2 + c * (pw + 0.1);
        for (const [y0, y1] of rows) {
          const p = box(pw, y1 - y0, 0.05, blackPanel, px, (y0 + y1) / 2, zd + 0.075, 0.015);
          bay.add(p);
          knobs.push(new THREE.Vector3(px, (y0 + y1) / 2, zd + 0.11));
        }
      }
    }
    bay.add(boxes(parts, black));
    const knobGeo = new THREE.SphereGeometry(0.085, 16, 10);
    knobGeo.scale(1, 1, 0.45);
    for (const p of knobs) {
      const k = new THREE.Mesh(knobGeo, black);
      k.position.copy(p);
      bay.add(k);
    }
    // stålhåndtak ved midtposten
    for (const sx of [-1, 1]) {
      bay.add(box(0.035, 0.7, 0.035, steel, sx * 0.2, DY + 1.15, zd + 0.2));
      for (const y of [DY + 0.85, DY + 1.45]) bay.add(box(0.025, 0.025, 0.1, steel, sx * 0.2, y, zd + 0.14));
    }
  }

  // ---------- Bokstavene ----------
  {
    const geo = letters('STUDENTERSAMFUNDET', 0.47, 8.7, 0.06);
    const m = new THREE.Mesh(geo, white);
    m.position.set(0, 5.22, D);
    m.castShadow = true;
    bay.add(m);
  }

  // ---------- Gesimsbånd og monogramvinduet ----------
  {
    bay.add(box(W + 0.06, 0.1, 0.16, white, 0, MONO_Y - 0.05, D - 0.01));
    const mono = new THREE.Mesh(monogramGeometry(), white);
    mono.scale.set(MONO, MONO, 0.08);
    mono.position.set(0, MONO_Y + MONO / 2, D - 0.05);
    mono.castShadow = true;
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(MONO, MONO), darkGlass);
    glass.position.set(0, MONO_Y + MONO / 2, D - 0.16);
    const c = 0.1;
    bay.add(
      mono,
      glass,
      box(c, MONO + c, 0.08, white, -(MONO + c) / 2, MONO_Y + (MONO + c) / 2, D + 0.03),
      box(c, MONO + c, 0.08, white, (MONO + c) / 2, MONO_Y + (MONO + c) / 2, D + 0.03),
    );
  }

  // ---------- Gesimsen: frise med U-buer ----------
  const fy0 = 7.87;
  const fy1 = 8.67;
  {
    const fw = W + 0.5;
    const fd = D + 0.35 - ZB;
    bay.add(box(fw, fy1 - fy0, fd, white, 0, (fy0 + fy1) / 2, (D + 0.35 + ZB) / 2));
    const bead = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, fw, 12), white);
    bead.rotation.z = Math.PI / 2;
    bead.position.set(0, fy0 + 0.03, D + 0.36);
    bay.add(bead);
    const n = 14;
    const p = fw / n;
    const arcGeo = new THREE.TorusGeometry(0.26, 0.04, 8, 20, Math.PI);
    arcGeo.rotateZ(Math.PI);
    const cupGeo = new THREE.CircleGeometry(0.24, 20, Math.PI, Math.PI);
    const blocks: [number, number, number, number, number, number][] = [];
    for (let k = 0; k < n; k++) {
      const x = -fw / 2 + (k + 0.5) * p;
      const a = new THREE.Mesh(arcGeo, white);
      a.position.set(x, 8.5, D + 0.36);
      a.castShadow = true;
      const cup = new THREE.Mesh(cupGeo, whiteShade);
      cup.position.set(x, 8.5, D + 0.352);
      bay.add(a, cup);
      if (k > 0) blocks.push([x - p / 2, 8.55, D + 0.38, 0.1, 0.22, 0.06]);
    }
    bay.add(boxes(blocks, white));
    // overliggende list og mørk beslagkant
    bay.add(box(W + 0.75, 0.14, D + 0.42 - ZB, white, 0, fy1 + 0.07, (D + 0.42 + ZB) / 2, 0.02));
    bay.add(box(W + 0.75, 0.07, D + 0.42 - ZB, new THREE.MeshStandardMaterial({ color: '#2b2b2c', roughness: 0.8 }), 0, fy1 + 0.175, (D + 0.42 + ZB) / 2));
  }

  // ---------- LED-skjermen ----------
  {
    const lw = 9.6;
    const lh = lw / LED_ASPECT;
    const y0 = fy1 + 0.21;
    const zc = D - 0.12;
    const caseMat = new THREE.MeshStandardMaterial({ color: '#121314', roughness: 0.5, metalness: 0.3 });
    const led = new THREE.Group();
    led.name = 'led-skjerm'; // skjules i historien før 2018 (main.ts: histScene)
    bay.add(led);
    led.add(box(lw + 0.16, lh + 0.14, 0.28, caseMat, 0, y0 + (lh + 0.14) / 2, zc, 0.02));
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(lw, lh),
      ledMaterial(0.85, 1.25),
    );
    screen.position.set(0, y0 + 0.07 + lh / 2, zc + 0.16); // 2 cm foran kassen (1 mm ga z-flimmer på avstand)
    led.add(screen);
  }

  // ---------- Plakatskap, lufterist ----------
  {
    const posterMats = [0, 1].map((i) => {
      const t = posterTexture(i);
      return glow(new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, roughness: 0.2 }), 0.08, 0.8);
    });
    [-1, 1].forEach((sx, i) => {
      const x = sx * 3.8;
      bay.add(box(0.76, 1.1, 0.1, white, x, DY + 1.95, D + 0.05, 0.02));
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.95), posterMats[i]);
      p.position.set(x, DY + 1.95, D + 0.115);
      bay.add(p);
    });
    // lufterist til venstre (sett fra gata)
    const lx = -4.6;
    const ly = 4.25;
    const recess = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.66), new THREE.MeshStandardMaterial({ color: '#2a0f0c', roughness: 1 }));
    recess.position.set(lx, ly, D + 0.012);
    bay.add(recess);
    const slatMat = new THREE.MeshStandardMaterial({ color: '#9c2f25', roughness: 0.8 });
    for (let k = 0; k < 6; k++) {
      const s = box(0.44, 0.06, 0.05, slatMat, lx, ly - 0.27 + k * 0.108, D + 0.03);
      s.rotation.x = -0.6;
      bay.add(s);
    }
    // ramme rundt risten (fire lister, så risten synes)
    for (const [x, y, w, h] of [[lx - 0.25, ly, 0.04, 0.74], [lx + 0.25, ly, 0.04, 0.74], [lx, ly + 0.35, 0.54, 0.04], [lx, ly - 0.35, 0.54, 0.04]] as const) bay.add(box(w, h, 0.04, redMat, x, y, D + 0.02));
  }

  // ---------- Trapp og rekkverk ----------
  {
    // Døra står nær gatenivå; trappa opp til Rundhallen er innenfor (rundhallen.ts). Ute bare noen få
    // trinn fra fortauet opp til terskelen.
    bay.add(box(DOOR_W + 0.23, DY + 0.015 - Y0, D + 0.35 - zw, stone, 0, (Y0 + DY + 0.015) / 2, (D + 0.35 + zw) / 2));
    const sw = SUR_W + 0.3;
    bay.add(box(sw, DY - Y0, 0.35, stone, 0, (DY + Y0) / 2, D + 0.175)); // repos foran døra
    const drop = Math.max(0, DY - ground);
    const n = Math.max(1, Math.round(drop / 0.16));
    const rise = drop / n;
    const T = 0.34;
    for (let k = 1; k < n; k++) {
      const top = DY - k * rise;
      bay.add(box(sw, top - Y0, T, stone, 0, (top + Y0) / 2, D + 0.35 + (k - 0.5) * T));
    }
  }

  return { group: bay, enter };
}
