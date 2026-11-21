import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Massing } from '../data/types';
import { glow } from './rotunda';
import { monogramGeometry } from './monogram';
import { terrainHeight } from './terrain';
import ukaLogoUrl from '../assets/uka-logo.png';
import { buildNbInterior } from './nbInterior';

/*
 * Nybygget (tilbygget), modellert mot flyfotoet og kveldsbildet:
 *  - perforert teglfasade («hullmur») som to lag: en ytre teglflate der de åpne
 *    stussfugene er gjennomsiktige, og en indre vegg 0,35 m bak. Det gir dybde
 *    gjennom perforeringen, og om kvelden skinner lys gjennom teglen,
 *  - avrundede hjørner og mørk, avrundet takkant,
 *  - søyleetasje med inntrukket glassfasade, sprosser og opplyst interiør,
 *  - kvadrat-i-kvadrat-ornamenter i relieff og smale vertikale vinduer,
 *  - flatt tak med luker og det røde volumet (scenetårn/teknisk) trukket inn.
 * Koordinater: +x = nord, +z = øst.
 */

// Nivåer fra langsnittet (relativt til Rundhallens gulv): nybyggets plan 1 ligger ca. +2,0 (i høyde med
// terrenget på østsiden), plan 2 ca. +6,3. Teglvolumet starter rett under plan 2.
const GROUND = 2.0; // gulvet i søyleetasjen (nybyggets plan 1)
const PIL = 6.0; // underkant teglvolum (søyleetasjen under)
export const NB_LEVELS = { GROUND, PIL };
/** Glassfasadens avstand inn fra teglvolumets ytterkant i søyleetasjen (NB plan 1). */
export const NB_INSET = { south: 1.4, north: 0.75, east: 0.3 };
const CORNER = 2.2; // hjørneradius
const LAYER = 0.35; // avstand mellom ytre tegl og indre vegg

function rng(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Avrundet rektangel som THREE.Shape (shape-y = −z). */
function rrShape(x0: number, z0: number, x1: number, z1: number, r: number) {
  const s = new THREE.Shape();
  const Y0 = -z1;
  const Y1 = -z0;
  s.moveTo(x0 + r, Y0);
  s.lineTo(x1 - r, Y0);
  s.absarc(x1 - r, Y0 + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x1, Y1 - r);
  s.absarc(x1 - r, Y1 - r, r, 0, Math.PI / 2, false);
  s.lineTo(x0 + r, Y1);
  s.absarc(x0 + r, Y1 - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(x0, Y0 + r);
  s.absarc(x0 + r, Y0 + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

function extrude(shape: THREE.Shape, y0: number, y1: number, mats: THREE.Material | THREE.Material[], seg = 16) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false, curveSegments: seg });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0, 0);
  arcLengthUV(g, shape, seg, y0);
  const m = new THREE.Mesh(g, mats);
  m.castShadow = m.receiveShadow = true;
  return m;
}

/**
 * Sideflatene får uv = (buelengde langs omrisset, høyde) i meter, så teglen går
 * jevnt rundt de avrundede hjørnene. Buelengden slås opp fra omrissets punkter.
 */
function arcLengthUV(g: THREE.BufferGeometry, shape: THREE.Shape, seg: number, y0: number) {
  const side = g.groups.find((x) => x.materialIndex === 1);
  if (!side) return;
  const pts = shape.extractPoints(seg).shape;
  const key = (x: number, z: number) => `${x.toFixed(3)},${z.toFixed(3)}`;
  const arc = new Map<string, number>();
  let run = 0;
  for (let i = 0; i < pts.length; i++) {
    if (i > 0) run += pts[i].distanceTo(pts[i - 1]);
    const k = key(pts[i].x, -pts[i].y);
    if (!arc.has(k)) arc.set(k, run);
  }
  const total = run + pts[pts.length - 1].distanceTo(pts[0]);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let t = side.start; t < side.start + side.count; t += 3) {
    const us = [0, 1, 2].map((k) => arc.get(key(pos.getX(t + k), pos.getZ(t + k))) ?? 0);
    const span = Math.max(...us) - Math.min(...us);
    for (let k = 0; k < 3; k++) {
      let u = us[k];
      if (span > total / 2 && u < total / 2) u += total; // trekant over sømmen
      uv.setXY(t + k, u, pos.getY(t + k) - y0);
    }
  }
  uv.needsUpdate = true;
}

/** Hullmur: tegl med åpne stussfuger (gjennomsiktig) og mørtel i liggefugene. */
function brickTextures() {
  const W = 528;
  const H = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const b = document.createElement('canvas');
  b.width = W;
  b.height = H;
  const gb = b.getContext('2d')!;
  gb.fillStyle = '#000';
  gb.fillRect(0, 0, W, H);
  g.clearRect(0, 0, W, H);
  const R = rng(41);
  const course = 32; // 0,075 m
  const brickL = 100;
  const gap = 32;
  for (let row = 0; row < H / course; row++) {
    const y = row * course;
    // liggefuge (mørtel)
    g.fillStyle = '#6f5a50';
    g.fillRect(0, y + course - 6, W, 6);
    gb.fillStyle = '#555';
    gb.fillRect(0, y + course - 6, W, 6);
    const off = row % 2 ? (brickL + gap) / 2 : 0;
    for (let x = -brickL - gap + off; x < W + brickL; x += brickL + gap) {
      const k = R();
      const r = 150 + k * 40 - (R() < 0.15 ? 30 : 0);
      g.fillStyle = `rgb(${r | 0},${(62 + k * 22) | 0},${(44 + k * 14) | 0})`;
      g.fillRect(x, y + 1, brickL, course - 7);
      // brente kanter
      g.fillStyle = 'rgba(40,10,6,0.25)';
      g.fillRect(x, y + course - 9, brickL, 3);
      gb.fillStyle = '#fff';
      gb.fillRect(x + 2, y + 2, brickL - 4, course - 10);
    }
  }
  // fin struktur
  const img = g.getImageData(0, 0, W, H);
  for (let i = 0; i < img.data.length; i += 4) {
    if (img.data[i + 3] === 0) continue;
    const n = (R() - 0.5) * 22;
    img.data[i] += n;
    img.data[i + 1] += n * 0.7;
    img.data[i + 2] += n * 0.6;
  }
  g.putImageData(img, 0, 0);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  const bump = new THREE.CanvasTexture(b);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  const rep = [1 / 1.24, 1 / 1.2] as const;
  map.repeat.set(...rep);
  bump.repeat.set(...rep);
  return { map, bump };
}

/** Den indre veggen bak teglen: mørk, med varme lysflekker som gløder om kvelden. */
function innerTextures() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#2a1712';
  g.fillRect(0, 0, 1024, 256);
  const e = document.createElement('canvas');
  e.width = 1024;
  e.height = 256;
  const ge = e.getContext('2d')!;
  // jevn grunnglød (mest øverst, der salene er) og mykere flekker oppå
  const base = ge.createLinearGradient(0, 0, 0, 256);
  base.addColorStop(0, 'rgb(150,95,55)');
  base.addColorStop(1, 'rgb(70,40,22)');
  ge.fillStyle = base;
  ge.fillRect(0, 0, 1024, 256);
  const R = rng(57);
  for (let i = 0; i < 26; i++) {
    const x = R() * 1024;
    const y = 30 + R() * 200;
    const rx = 40 + R() * 120;
    const ry = 30 + R() * 60;
    const gr = ge.createRadialGradient(x, y, 0, x, y, rx);
    const a = 0.2 + R() * 0.45;
    gr.addColorStop(0, `rgba(255,190,120,${a})`);
    gr.addColorStop(1, 'rgba(255,170,100,0)');
    ge.fillStyle = gr;
    ge.save();
    ge.translate(x, y);
    ge.scale(1, ry / rx);
    ge.translate(-x, -y);
    ge.fillRect(x - rx, y - rx, rx * 2, rx * 2);
    ge.restore();
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const em = new THREE.CanvasTexture(e);
  em.colorSpace = THREE.SRGBColorSpace;
  for (const t of [map, em]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / 24, 1 / 9);
  }
  return { map, em };
}

/** Glassfasade med mørke sprosser (alfa = glass). */
function curtainTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 256, 512);
  g.fillStyle = 'rgba(60,78,88,0.35)';
  g.fillRect(0, 0, 256, 512);
  g.fillStyle = '#1b1d21';
  g.fillRect(0, 0, 10, 512);
  g.fillRect(246, 0, 10, 512);
  g.fillRect(0, 0, 256, 8);
  g.fillRect(0, 300, 256, 8);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / 1.5, 1 / 4.4);
  return t;
}

/**
 * Lysende UKA-logo bak hullmuren på sørfasaden: hvit logo på gjennomsiktig flate, vendt mot sør (−x).
 * `x` er flatens plass mellom teglen og den indre veggen, (`z`, `y`) midten, `w` bredden i meter.
 */
function facadeLogo(x: number, z: number, y: number, w: number) {
  const src = { x: 12, y: 15, w: 118, h: 33 }; // selve bokstavene i uka-logo.png (som led.ts)
  const k = 8;
  const pad = 6; // litt luft rundt, så glorien ikke klippes
  const c = document.createElement('canvas');
  c.width = (src.w + pad * 2) * k;
  c.height = (src.h + pad * 2) * k;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const img = new Image();
  img.onload = () => {
    const g = c.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, src.x, src.y, src.w, src.h, pad * k, pad * k, src.w * k, src.h * k);
    const d = g.getImageData(0, 0, c.width, c.height);
    const px = d.data;
    for (let i = 0; i < px.length; i += 4) {
      // de røde bokstavene blir hvitt lys (bakgrunnen er hvit/gjennomsiktig i fila)
      const t = Math.min(1, Math.max(0, (255 - px[i + 1]) / 235)) * (px[i + 3] / 255);
      px[i] = 255;
      px[i + 1] = 246;
      px[i + 2] = 232;
      px[i + 3] = Math.round(255 * t);
    }
    g.putImageData(d, 0, 0);
    tex.needsUpdate = true;
  };
  img.src = ukaLogoUrl;
  const h = (w * c.height) / c.width;
  const mat = glow(
    new THREE.MeshStandardMaterial({ color: '#fff6e8', map: tex, emissive: 0xffffff, emissiveMap: tex, transparent: true, alphaTest: 0.05, depthWrite: false, roughness: 1, side: THREE.DoubleSide }),
    0.15,
    3.2,
  );
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.name = 'nybygg-logo';
  m.position.set(x, y, z);
  m.rotation.y = -Math.PI / 2; // flatens forside (+z lokalt) mot −x (sør, mot parken)
  m.castShadow = m.receiveShadow = false;
  m.raycast = () => {};
  return m;
}

export function buildNewBuilding(m: Massing, tekn: Massing | undefined, link?: Massing) {
  const G = new THREE.Group();
  G.name = 'nybygget';
  const xs = m.outline!.map((p) => p[0]);
  const zs = m.outline!.map((p) => p[1]);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const z0 = Math.min(...zs);
  const z1 = Math.max(...zs);
  const base = GROUND;
  const eave = m.eave;
  const R = rng(77);

  // ---------- Teglvolumet: ytre hullmur + indre vegg ----------
  const brick = brickTextures();
  const outerMat = new THREE.MeshStandardMaterial({ map: brick.map, bumpMap: brick.bump, bumpScale: 2.5, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.95 });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#34343a', roughness: 0.95 });
  const soffitMat = new THREE.MeshStandardMaterial({ color: '#3a3330', roughness: 0.9, side: THREE.DoubleSide });
  const outer = extrude(rrShape(x0, z0, x1, z1, CORNER), PIL, eave, [roofMat, outerMat], 24);
  outer.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: brick.map, alphaTest: 0.5 });
  G.add(outer);
  const inner = innerTextures();
  const innerMat = glow(new THREE.MeshStandardMaterial({ map: inner.map, emissive: 0xffffff, emissiveMap: inner.em, roughness: 0.95 }), 0.0, 0.75);
  G.add(extrude(rrShape(x0 + LAYER, z0 + LAYER, x1 - LAYER, z1 - LAYER, CORNER - LAYER), PIL, eave - 0.05, [roofMat, innerMat], 24));
  // UKA-logoen i hullmuren mot parken (sør, over den røde veggen med monogrammet): en lysende flate mellom
  // teglen og den indre veggen, så logoen bare synes som lys gjennom de åpne stussfugene (kveldsillustrasjonen)
  G.add(facadeLogo(x0 + LAYER * 0.55, 53.2, PIL + 4.1, 12.6));
  // underside av teglvolumet (over søyleetasjen)
  const soff = new THREE.ShapeGeometry(rrShape(x0, z0, x1, z1, CORNER), 24);
  soff.rotateX(-Math.PI / 2);
  soff.translate(0, PIL - 0.01, 0);
  G.add(new THREE.Mesh(soff, soffitMat));
  // mørk, avrundet takkant
  {
    const s = rrShape(x0 - 0.15, z0 - 0.15, x1 + 0.15, z1 + 0.15, CORNER + 0.15);
    s.holes.push(new THREE.Path(rrShape(x0 + 0.5, z0 + 0.5, x1 - 0.5, z1 - 0.5, CORNER - 0.5).getPoints(24)));
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.6, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2, curveSegments: 24 });
    g.rotateX(-Math.PI / 2);
    g.translate(0, eave - 0.1, 0);
    const fascia = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#2b2b2e', roughness: 0.6, metalness: 0.3 }));
    fascia.castShadow = true;
    G.add(fascia);
  }

  // ---------- Søyleetasjen ----------
  // Glassfasaden står 1,6 m inne under teglvolumet. Mot vest starter den der foajeen (glass-
  // forbindelsen) slutter, ca. 4 m inn under teglvolumet (NB plan 1); sørvest for foajeen er det
  // åpen forplass under utkragingen.
  const inset = 1.6;
  // fasadelinjen i søyleetasjen etter NB plan 1: ca. 1,4 m inne mot sør, 0,75 m mot nord, 0,3 m mot øst
  const gxS = x0 + NB_INSET.south;
  const gxN = x1 - NB_INSET.north;
  const gzE = z1 - NB_INSET.east;
  const gzW = link?.outline ? Math.max(...link.outline.map((p) => p[1])) : z0 + inset;
  const curtain = curtainTexture();
  const glassMat = new THREE.MeshStandardMaterial({ map: curtain, transparent: true, depthWrite: false, roughness: 0.05, metalness: 0.2, envMapIntensity: 1.5, side: THREE.DoubleSide });
  const gl = extrude(rrShape(gxS, gzW, gxN, gzE, 0.8), base, PIL - 0.02, [soffitMat, glassMat], 16);
  gl.castShadow = false;
  gl.renderOrder = 2;
  G.add(gl);
  // interiøret i plan 1 (vegger og møbler fra NB plan 1), synlig gjennom glasset og når bygget snittes
  G.add(buildNbInterior(GROUND, PIL));
  // gulv innenfor glasset
  const floor = new THREE.ShapeGeometry(rrShape(gxS, gzW, gxN, gzE, 0.8), 16);
  floor.rotateX(-Math.PI / 2);
  floor.translate(0, GROUND + 0.02, 0);
  G.add(new THREE.Mesh(floor, new THREE.MeshStandardMaterial({ color: '#b9b2a6', roughness: 0.6 })));
  // betongsokkel under glassetasjen, ned til terrenget (bakken faller mot vest og sør)
  {
    const plinth = extrude(rrShape(gxS - 0.05, gzW - 0.05, gxN + 0.05, gzE + 0.05, 0.85), m.base, GROUND, [soffitMat, new THREE.MeshStandardMaterial({ color: '#8f8b85', roughness: 0.9 })], 16);
    plinth.receiveShadow = true;
    G.add(plinth);
  }
  // den røde veggen mot gata (bildet fra gata): fra rett etter glassgårdens siste dør til reposet
  const wallZ0 = gzW - 1.1;
  const wallZ1 = gzW + 3.2;
  // slanke betongsøyler langs kanten. Ingen foran den røde veggen; i stedet én under teglvolumets
  // sørvestre hjørne, foran glassgårdens fasade (bildet fra gata)
  {
    const cc = new THREE.Vector2(x0 + CORNER, -(z0 + CORNER)); // hjørnebuens sentrum (formens y = −z)
    const corner = cc.clone().add(new THREE.Vector2(-1, 1).normalize().multiplyScalar(CORNER - 0.55));
    const pts = rrShape(x0 + 0.55, z0 + 0.55, x1 - 0.55, z1 - 0.55, CORNER - 0.55)
      .getSpacedPoints(20)
      .slice(0, -1) // første og siste punkt er det samme
      .filter((p) => !(p.x < x0 + 1 && -p.y > wallZ0 - 0.6 && -p.y < wallZ1 + 0.6) && p.distanceTo(corner) > 2.2);
    pts.push(corner);
    const colGeo = new THREE.CylinderGeometry(0.28, 0.3, 1, 20);
    const colMat = new THREE.MeshStandardMaterial({ color: '#d2ccc2', roughness: 0.8 });
    const im = new THREE.InstancedMesh(colGeo, colMat, pts.length);
    const M4 = new THREE.Matrix4();
    pts.forEach((p, i) => {
      // hjørnesøylen står ute foran glassgården og går helt ned i bakken
      const y0 = p === corner ? terrainHeight(p.x, -p.y) - 0.1 : base;
      im.setMatrixAt(i, M4.makeScale(1, PIL - y0, 1).setPosition(p.x, (y0 + PIL) / 2, -p.y));
    });
    im.castShadow = im.receiveShadow = true;
    G.add(im);
  }

  // ---------- Overgangen mot glassgården og trappene mot sør (bildet fra gata) ----------
  // Glassgårdens sørfasade og den røde pussveggen står i samme plan som glassfasaden under teglvolumet.
  // Veggen vender mot gata, med monogrammet. Langs foten av den går en vanlig trapp østover opp til
  // reposet foran nybyggets glassfasade, med rekkverk festet på veggen. Utenfor går sittetrappene rundt
  // hjørnet: ned mot gata i sør og mot glassgårdens dører i vest.
  {
    const gx0 = gxS;
    const xWall = gx0 - 0.28; // veggens forside (mot gata)
    const zR0 = wallZ0;
    const zT = wallZ1; // der reposet begynner
    const conc = new THREE.MeshStandardMaterial({ color: '#cfcac2', roughness: 0.85 });
    const wood = new THREE.MeshStandardMaterial({ color: '#8a6a4a', roughness: 0.8 });
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
      const mm = new THREE.Mesh(geo, mat);
      mm.position.set(x, y, z);
      mm.castShadow = mm.receiveShadow = true;
      G.add(mm);
      return mm;
    };
    // rød pussvegg med monogrammet i svart, mot gata
    const yb = terrainHeight(xWall, zR0) - 0.4;
    add(new THREE.BoxGeometry(0.3, PIL - yb, zT - zR0), new THREE.MeshStandardMaterial({ color: '#b5362b', roughness: 0.9 }), xWall + 0.15, (yb + PIL) / 2, (zR0 + zT) / 2);
    const mono = add(monogramGeometry(), new THREE.MeshStandardMaterial({ color: '#1e1c1c', roughness: 0.7 }), xWall - 0.02, PIL - 1.8, (zR0 + zT) / 2);
    mono.scale.set(1.3, 1.3, 0.06);
    mono.rotation.y = -Math.PI / 2; // vender mot sør (−x)

    const terrace = x0 - 0.5; // ytterkant av reposet, 0,5 m utenfor teglvolumet
    const zb = z1 + 1.5;
    // reposet foran glassfasaden
    add(new THREE.BoxGeometry(gx0 - terrace, GROUND + 1.2, zb - zT), conc, (gx0 + terrace) / 2, (GROUND - 1.2) / 2, (zT + zb) / 2);
    // vanlig trapp langs veggen: stiger østover fra bakken ved glassgården opp til reposet
    const gW = terrainHeight(xWall - 0.8, zR0 + 1);
    const nW = Math.max(3, Math.round((GROUND - gW) / 0.17));
    const riseW = (GROUND - gW) / nW;
    const treadW = 0.46;
    for (let k = 1; k < nW; k++) {
      const top = GROUND - k * riseW;
      const z = zT - (k - 0.5) * treadW;
      add(new THREE.BoxGeometry(xWall - terrace, top - (gW - 0.4), treadW), conc, (terrace + xWall) / 2, (top + gW - 0.4) / 2, z);
    }
    // sittetrapper rundt hjørnet: hvert trinn er en L (ned mot sør og mot vest), med trebenker
    const RISE = 0.4;
    const TREAD = 0.9;
    for (let k = 1; k <= 3; k++) {
      const top = GROUND - k * RISE;
      const xa = terrace - k * TREAD;
      const za = zT - k * TREAD;
      add(new THREE.BoxGeometry(terrace - xa, top + 1.2, zb - za), conc, (xa + terrace) / 2, (top - 1.2) / 2, (za + zb) / 2);
      if (k <= 2) for (let z = zT + 1.2 + k * 1.6; z < zb - 3; z += 6.5) add(new THREE.BoxGeometry(0.42, 0.07, 2.4), wood, xa + TREAD - 0.3, top + 0.035, z + 1.2);
    }
    // rekkverk på veggen langs trappa, med tre braketter
    const railMat = new THREE.MeshStandardMaterial({ color: '#9a9ea3', roughness: 0.3, metalness: 0.8 });
    const xr = xWall - 0.08;
    const zBot = zT - (nW - 1) * treadW - 0.15;
    const yBot = gW + riseW + 0.9;
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(xr, yBot, zBot), new THREE.Vector3(xr, GROUND + 0.9, zT), new THREE.Vector3(xr, GROUND + 0.9, zT + 0.35)]);
    G.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.025, 6), railMat));
    for (const t of [0.05, 0.5, 0.9]) {
      const p = curve.getPoint(t);
      const br = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.08, 6), railMat);
      br.rotation.z = Math.PI / 2;
      br.position.set(xWall - 0.04, p.y - 0.03, p.z);
      G.add(br);
    }
  }

  // ---------- Ornamenter og smale vinduer ----------
  const brickSolid = new THREE.MeshStandardMaterial({ color: '#9c4a36', roughness: 0.9, bumpMap: brick.bump, bumpScale: 1.5 });
  const darkCore = new THREE.MeshStandardMaterial({ color: '#160f0d', roughness: 0.9 });
  const slotMat = glow(new THREE.MeshStandardMaterial({ color: '#1d1a19', emissive: '#ffb470', roughness: 0.2, metalness: 0.2 }), 0.08, 1.1);
  const frameMat = new THREE.MeshStandardMaterial({ color: '#2a2a2c', roughness: 0.6, metalness: 0.4 });
  // fire rette fasader: [startpunkt, retning langs, utovernormal, lengde]
  const faces: { o: THREE.Vector3; t: THREE.Vector3; n: THREE.Vector3; len: number; name: string }[] = [
    { o: new THREE.Vector3(x0 + CORNER, 0, z0), t: new THREE.Vector3(1, 0, 0), n: new THREE.Vector3(0, 0, -1), len: x1 - x0 - 2 * CORNER, name: 'vest' },
    { o: new THREE.Vector3(x1 - CORNER, 0, z1), t: new THREE.Vector3(-1, 0, 0), n: new THREE.Vector3(0, 0, 1), len: x1 - x0 - 2 * CORNER, name: 'øst' },
    { o: new THREE.Vector3(x0, 0, z1 - CORNER), t: new THREE.Vector3(0, 0, -1), n: new THREE.Vector3(-1, 0, 0), len: z1 - z0 - 2 * CORNER, name: 'sør' },
    { o: new THREE.Vector3(x1, 0, z0 + CORNER), t: new THREE.Vector3(0, 0, 1), n: new THREE.Vector3(1, 0, 0), len: z1 - z0 - 2 * CORNER, name: 'nord' },
  ];
  const at = (f: (typeof faces)[number], s: number, y: number, d: number) => f.o.clone().addScaledVector(f.t, s).addScaledVector(f.n, d).setY(y);
  const yawOf = (n: THREE.Vector3) => Math.atan2(n.x, n.z);
  for (const f of faces) {
    if (f.name === 'vest') continue; // mot glassgården og gammelt bygg
    const yaw = yawOf(f.n);
    // kvadrat-i-kvadrat: tre rammer i tegl som trapper utover, mørk kjerne
    const count = Math.max(2, Math.floor(f.len / 6.5));
    for (let k = 0; k < count; k++) {
      const s = ((k + 0.25 + R() * 0.5) / count) * f.len;
      const y = PIL + 1.6 + R() * (eave - PIL - 3.4);
      const grp = new THREE.Group();
      grp.position.copy(at(f, s, y, 0));
      grp.rotation.y = yaw;
      const core = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.4), darkCore);
      core.position.z = -0.1;
      grp.add(core);
      for (const [size, depth] of [[1.1, 0.06], [0.82, 0.12], [0.56, 0.18]] as const) {
        const w = 0.11;
        for (const [x, yy, sx, sy] of [[0, size / 2 - w / 2, size, w], [0, -size / 2 + w / 2, size, w], [-size / 2 + w / 2, 0, w, size - 2 * w], [size / 2 - w / 2, 0, w, size - 2 * w]] as const) {
          const bx = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, 0.1), brickSolid);
          bx.position.set(x, yy, depth - 0.05);
          bx.castShadow = true;
          grp.add(bx);
        }
      }
      G.add(grp);
    }
    // smale vertikale vinduer øverst mot nordenden av østfasaden (og noen mot nord)
    if (f.name === 'øst' || f.name === 'nord') {
      const n = f.name === 'øst' ? 6 : 3;
      const start = f.name === 'øst' ? 1.5 : f.len - 6;
      for (let k = 0; k < n; k++) {
        const s = start + k * 0.95;
        const grp = new THREE.Group();
        grp.position.copy(at(f, s, eave - 2.5, 0));
        grp.rotation.y = yaw;
        const frame = new THREE.Mesh(new THREE.BoxGeometry(0.6, 2.4, 0.5), frameMat);
        frame.position.z = -0.18;
        const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 2.26), slotMat);
        pane.position.z = 0.075;
        grp.add(frame, pane);
        G.add(grp);
      }
    }
  }

  // ---------- Taket: membran, luker og det røde volumet ----------
  const hatchMat = new THREE.MeshStandardMaterial({ color: '#8d9094', roughness: 0.6, metalness: 0.3 });
  for (let k = 0; k < 9; k++) {
    const h = new THREE.Mesh(new RoundedBoxGeometry(0.9, 0.45, 0.9, 2, 0.05), hatchMat);
    h.position.set(x0 + 3 + R() * (x1 - x0 - 6), eave + 0.22, z0 + 3 + R() * (z1 - z0 - 6));
    h.castShadow = true;
    G.add(h);
  }
  if (tekn?.outline) {
    const tx = tekn.outline.map((p) => p[0]);
    const tz = tekn.outline.map((p) => p[1]);
    const [a0, a1, b0, b1] = [Math.min(...tx), Math.max(...tx), Math.min(...tz), Math.max(...tz)];
    const panel = (() => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const g = c.getContext('2d')!;
      g.fillStyle = '#a8432f';
      g.fillRect(0, 0, 256, 256);
      g.fillStyle = 'rgba(40,10,6,0.35)';
      for (let x = 0; x < 256; x += 64) g.fillRect(x, 0, 3, 256);
      g.fillStyle = 'rgba(255,200,180,0.08)';
      for (let x = 3; x < 256; x += 64) g.fillRect(x, 0, 2, 256);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(1 / 4.8, 1 / 4.8);
      return t;
    })();
    const redMat = new THREE.MeshStandardMaterial({ map: panel, roughness: 0.7 });
    const box = extrude(rrShape(a0, b0, a1, b1, 0.6), eave, tekn.eave, [roofMat, redMat], 8);
    G.add(box);
    const cap = extrude(rrShape(a0 - 0.08, b0 - 0.08, a1 + 0.08, b1 + 0.08, 0.68), tekn.eave - 0.05, tekn.eave + 0.35, [roofMat, new THREE.MeshStandardMaterial({ color: '#2b2b2e', roughness: 0.6 })], 8);
    G.add(cap);
    for (let k = 0; k < 4; k++) {
      const v = new THREE.Mesh(new RoundedBoxGeometry(0.7, 0.35, 0.7, 2, 0.04), hatchMat);
      v.position.set(a0 + 2 + R() * (a1 - a0 - 4), tekn.eave + 0.5, b0 + 2 + R() * (b1 - b0 - 4));
      G.add(v);
    }
  }
  return G;
}
