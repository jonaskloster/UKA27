import * as THREE from 'three';
import { placeTrafon } from './trafon';
import { placeCirkus, splitRoadsUnderCirkus } from './cirkus';

/*
 * Bygg i kartet over omgivelsene (public/kontekst/omgivelser*.glb) som hører til Samfundet og har egne
 * modeller her. Kartbyggene ligger slått sammen i få store mesher, så trekantene med tyngdepunkt innenfor
 * fotavtrykket tas ut av indeksen, og modellen settes inn i stedet.
 */

/** Fotavtrykk i prosjektets koordinater (x nord, z øst, meter) for kartbygg som byttes ut. */
const ERSTATTES: { navn: string; x: [number, number]; z: [number, number] }[] = [
  { navn: 'Trafon', x: [-99.5, -83.5], z: [230.5, 249.5] }, // i Høgskoleparken, øst-sørøst for Samfundet
];

/**
 * Fjerner kartets versjon av byggene i ERSTATTES. Trekantene som tas ut legges i en egen, skjult mesh
 * (`<navn>-kart`, samme geometri og materiale), så historien kan vise kartets hvite kloss i stedet for
 * modellen før Samfundet eide bygget.
 */
function removeFromMap(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => meshes.push(o as THREE.Mesh));
  for (const o of meshes) {
    const m = o;
    if (!m.isMesh || !m.name.startsWith('omgivelser_bygg') || !m.geometry.index) continue;
    const idx = m.geometry.index;
    const pos = m.geometry.attributes.position;
    const keep: number[] = [];
    const removed = new Map<string, number[]>();
    for (let t = 0; t < idx.count; t += 3) {
      let x = 0;
      let z = 0;
      for (let k = 0; k < 3; k++) {
        v.fromBufferAttribute(pos, idx.getX(t + k)).applyMatrix4(m.matrixWorld);
        x += v.x / 3;
        z += v.z / 3;
      }
      const tri = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)];
      const s = ERSTATTES.find((s) => x > s.x[0] && x < s.x[1] && z > s.z[0] && z < s.z[1]);
      if (!s) keep.push(...tri);
      else removed.set(s.navn, [...(removed.get(s.navn) ?? []), ...tri]);
    }
    if (keep.length === idx.count) continue;
    m.geometry.setIndex(keep);
    for (const [navn, tris] of removed) {
      const g = new THREE.BufferGeometry();
      for (const [k, a] of Object.entries(m.geometry.attributes)) g.setAttribute(k, a);
      g.setIndex(tris);
      const kloss = new THREE.Mesh(g, m.material);
      kloss.name = `${navn.toLowerCase()}-kart`;
      kloss.visible = false;
      kloss.castShadow = m.castShadow;
      kloss.receiveShadow = m.receiveShadow;
      kloss.position.copy(m.position);
      kloss.quaternion.copy(m.quaternion);
      kloss.scale.copy(m.scale);
      m.parent?.add(kloss);
    }
  }
}

/**
 * Setter inn Samfundets egne bygg i kartet (Trafon), i stedet for kartets hvite klosser, og Cirkus i Prinsens
 * gate (skjult, for historien; tomta er tom i kartet). `heightAt` gir kartets bakkehøyde i verden. Kalles når
 * kartet er lastet og lagt i scenen.
 */
export function addSamfundetsBygg(root: THREE.Object3D, heightAt: (x: number, z: number) => number | null) {
  removeFromMap(root);
  root.add(placeTrafon(heightAt));
  root.add(placeCirkus(heightAt));
  splitRoadsUnderCirkus(root);
}
