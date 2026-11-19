import * as THREE from 'three';
import { placeTrafon } from './trafon';

/*
 * Bygg i kartet over omgivelsene (public/kontekst/omgivelser*.glb) som hører til Samfundet og har egne
 * modeller her. Kartbyggene ligger slått sammen i få store mesher, så trekantene med tyngdepunkt innenfor
 * fotavtrykket tas ut av indeksen, og modellen settes inn i stedet.
 */

/** Fotavtrykk i prosjektets koordinater (x nord, z øst, meter) for kartbygg som byttes ut. */
const ERSTATTES: { navn: string; x: [number, number]; z: [number, number] }[] = [
  { navn: 'Trafon', x: [-99.5, -83.5], z: [230.5, 249.5] }, // i Høgskoleparken, øst-sørøst for Samfundet
];

/** Fjerner kartets versjon av byggene i ERSTATTES. */
function removeFromMap(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.name.startsWith('omgivelser_bygg') || !m.geometry.index) return;
    const idx = m.geometry.index;
    const pos = m.geometry.attributes.position;
    const keep: number[] = [];
    for (let t = 0; t < idx.count; t += 3) {
      let x = 0;
      let z = 0;
      for (let k = 0; k < 3; k++) {
        v.fromBufferAttribute(pos, idx.getX(t + k)).applyMatrix4(m.matrixWorld);
        x += v.x / 3;
        z += v.z / 3;
      }
      if (!ERSTATTES.some((s) => x > s.x[0] && x < s.x[1] && z > s.z[0] && z < s.z[1])) keep.push(idx.getX(t), idx.getX(t + 1), idx.getX(t + 2));
    }
    if (keep.length < idx.count) m.geometry.setIndex(keep);
  });
}

/**
 * Setter inn Samfundets egne bygg i kartet (Trafon), i stedet for kartets hvite klosser. `heightAt` gir
 * kartets bakkehøyde i verden. Kalles når kartet er lastet og lagt i scenen.
 */
export function addSamfundetsBygg(root: THREE.Object3D, heightAt: (x: number, z: number) => number | null) {
  removeFromMap(root);
  root.add(placeTrafon(heightAt));
}
