import * as THREE from 'three';

/*
 * Terrenget rundt Samfundet. Bygget står i en skråning som stiger mot øst, så bakken ligger
 * lavest mot Elgeseter gate og høyest ved nybygget.
 *
 * Høyder i meter relativt til Rundhallens gulv (0 = ca. kote 17,7). Kilder:
 *  - situasjonsplanen (Eggen-presentasjonen, side 2): ca. 15,6–16,1 mot Elgeseter gate,
 *    17,8 i sør, 18,7 mot Klostergata og 20,3 i øst
 *  - langsnittet gjennom rundbygget, fløyen og nybygget: gata i vest ca. 2–2,5 m under
 *    Rundhallen, terrenget på østsiden av nybygget i høyde med nybyggets plan 1 (ca. +2,0)
 *
 * Modellen er enkel: høyden følger z (vest → øst) etter tabellen under, og stiger litt mot
 * Klostergata i nord (+x). Usikkerhet ca. ±0,5 m.
 */

/** Rundhallens gulv i kote (meter over havet). */
export const KOTE0 = 17.7;

// [z, høyde] langs vest → øst (z = 0 er Storsalens sentrum, Elgeseter gate ligger ved z ≈ −32)
const ALONG: [number, number][] = [
  [-80, -2.2],
  [-32, -2.0], // Elgeseter gate
  [-24, -1.8], // fortauet
  [-15, -1.3], // ved rundbygget og hovedinngangen
  [0, -0.75], // trappa ved glasstårnet
  [15, -0.35],
  [30, -0.1], // langs Lyche (17,8 i sør)
  [40, 0.3], // forplassen foran foajeen
  [50, 0.85], // stiger langs nybygget (sittetrappene blir lavere østover)
  [62, 1.7],
  [72, 2.05], // øst for nybygget (nybyggets plan 1)
  [90, 2.6], // 20,3 i øst
  [160, 2.8],
];

function along(z: number) {
  if (z <= ALONG[0][0]) return ALONG[0][1];
  for (let i = 1; i < ALONG.length; i++) {
    const [z1, h1] = ALONG[i];
    if (z <= z1) {
      const [z0, h0] = ALONG[i - 1];
      const t = (z - z0) / (z1 - z0);
      return h0 + (h1 - h0) * t;
    }
  }
  return ALONG[ALONG.length - 1][1];
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Bakkens høyde i (x, z), uten hensyn til bygninger. */
export function terrainHeight(x: number, z: number): number {
  return along(z) + 0.8 * smooth(22, 34, x); // Klostergata (18,7) ligger litt høyere
}

export type HeightFn = (x: number, z: number) => number;

/**
 * Terrengflate som rutenett. `height` kan senke bakken inne i bygningene (så den ikke stikker
 * opp gjennom gulvene når bygget snittes).
 */
export function terrainMesh(height: HeightFn, mat: THREE.Material, size = 320, step = 1.25, center: [number, number] = [0, 20]) {
  const n = Math.round(size / step);
  const geo = new THREE.PlaneGeometry(size, size, n, n);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + center[0];
    const z = pos.getZ(i) + center[1];
    pos.setXYZ(i, x, height(x, z), z);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat);
  m.receiveShadow = true;
  m.name = 'terreng';
  return m;
}

/** En flate (gate, fortau, plass) som følger terrenget, løftet litt over bakken. */
export function drape(height: HeightFn, w: number, d: number, cx: number, cz: number, mat: THREE.Material, lift = 0.02, step = 1.25) {
  const geo = new THREE.PlaneGeometry(w, d, Math.max(1, Math.round(w / step)), Math.max(1, Math.round(d / step)));
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + cx;
    const z = pos.getZ(i) + cz;
    pos.setXYZ(i, x, height(x, z) + lift, z);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat);
  m.receiveShadow = true;
  return m;
}
