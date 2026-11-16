import * as THREE from 'three';
import { STREETS, type Street } from '../data/streets';
import { glow } from './glow';
import * as Tx from './textures';

/*
 * Gatene rundt Samfundet (src/data/streets.ts, fra OpenStreetMap) som bånd som følger bakken: asfalt for
 * veiene og heller for fortauet, med gatelys langs fortauet. Bakkehøyden kommer fra `heightAt` (prosjektets
 * eget terreng i hullet, kartet over omgivelsene utenfor), så gatene går sømløst ut i kartet.
 */

type HeightAt = (x: number, z: number) => number;

/** Bånd langs en polylinje: punktene tettes til ca. `step` meter, og hjørnene får gjæring. */
function strip(s: Street, heightAt: HeightAt, lift: number, step: number, texRepeat: number) {
  // tett punktene
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i < s.pts.length - 1; i++) {
    const a = new THREE.Vector2(...s.pts[i]);
    const b = new THREE.Vector2(...s.pts[i + 1]);
    const n = Math.max(1, Math.ceil(a.distanceTo(b) / step));
    for (let k = 0; k < n; k++) pts.push(a.clone().lerp(b, k / n));
  }
  pts.push(new THREE.Vector2(...s.pts[s.pts.length - 1]));
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let along = 0;
  const half = s.width / 2;
  pts.forEach((p, i) => {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const t = next.clone().sub(prev).normalize();
    const nrm = new THREE.Vector2(-t.y, t.x);
    if (i > 0) along += p.distanceTo(pts[i - 1]);
    for (const sd of [-1, 1]) {
      const x = p.x + nrm.x * sd * half;
      const z = p.y + nrm.y * sd * half;
      pos.push(x, heightAt(x, z) + lift, z);
      uv.push(((sd + 1) / 2) * (s.width / texRepeat), along / texRepeat);
    }
    if (i < pts.length - 1) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

export function buildStreets(heightAt: HeightAt) {
  const G = new THREE.Group();
  G.name = 'gater';
  const asphalt = Tx.asphalt();
  asphalt.repeat.set(1, 1);
  const pavers = Tx.pavers();
  pavers.repeat.set(1, 1);
  const road = new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.95, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const walk = new THREE.MeshStandardMaterial({ map: pavers, roughness: 0.95, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  // bare fortauet tegnes; kjørebanene vises ikke (de grå veiene er tatt ut), men brukes fortsatt til å
  // holde trær og gatelys ute av gatene
  STREETS.forEach((s, i) => {
    if (s.kind === 'vei') return;
    const sidewalk = s.kind === 'fortau';
    // litt ulik høyde per gate, så de ikke flimrer der de overlapper i kryssene
    const m = new THREE.Mesh(strip(s, heightAt, sidewalk ? 0.1 : 0.04 + i * 0.006, 2.5, sidewalk ? 3 : 6), sidewalk ? walk : road);
    m.receiveShadow = true;
    m.raycast = () => {};
    G.add(m);
  });

  // gatelys langs fortauet foran Samfundet, på siden mot gata
  const poleMat = new THREE.MeshStandardMaterial({ color: '#3a3d42', roughness: 0.5, metalness: 0.5 });
  const lampMat = glow(new THREE.MeshStandardMaterial({ color: '#fff4dc', emissive: '#ffd89a' }), 0.5, 2.4);
  const walkway = STREETS.find((s) => s.kind === 'fortau')!;
  const line = new THREE.CurvePath<THREE.Vector2>();
  for (let i = 0; i < walkway.pts.length - 1; i++) line.add(new THREE.LineCurve(new THREE.Vector2(...walkway.pts[i]), new THREE.Vector2(...walkway.pts[i + 1])));
  const len = line.getLength();
  for (let d = 6; d < len - 3; d += 22) {
    const p = line.getPointAt(d / len);
    const t = line.getTangentAt(d / len);
    // mot gata: venstre side av fortauet sett i tegneretningen (vestover)
    const nx = -t.y;
    const nz = t.x;
    const x = p.x + nx * (walkway.width / 2 - 0.4);
    const z = p.y + nz * (walkway.width / 2 - 0.4);
    const g = heightAt(x, z);
    const ry = Math.atan2(nx, nz); // armen peker ut over gata
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 6.5, 8), poleMat);
    pole.position.set(x, g + 3.25, z);
    pole.castShadow = true;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1.2), poleMat);
    arm.position.set(x + Math.sin(ry) * 0.55, g + 6.35, z + Math.cos(ry) * 0.55);
    arm.rotation.y = ry;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.5), lampMat);
    head.position.set(x + Math.sin(ry) * 1.1, g + 6.28, z + Math.cos(ry) * 1.1);
    head.rotation.y = ry;
    G.add(pole, arm, head);
  }
  return G;
}
