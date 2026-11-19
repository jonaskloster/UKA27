import * as THREE from 'three';
import { PARK_TREES } from '../data/parkTraer';

/*
 * Trærne i Elgeseterparken og Høgskoleparken ved siden av Samfundet (src/data/parkTraer.ts, fra laserdataene), i samme stil som
 * trærne rundt Samfundet i exterior.ts: brun stamme og tre kantete, grønne kroneklumper. Høyde og kronebredde
 * følger det ekte treet. Tegnes instansiert (tre tegnekall for alle trærne).
 */

export function buildParkTrees(heightAt: (x: number, z: number) => number | null) {
  const G = new THREE.Group();
  G.name = 'parktraer';
  const n = PARK_TREES.length;
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.32, 1, 8);
  trunkGeo.translate(0, 0.5, 0);
  const crownGeo = new THREE.IcosahedronGeometry(1, 1);
  const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: '#857668', roughness: 1 }), n);
  const crowns = [
    new THREE.InstancedMesh(crownGeo, new THREE.MeshStandardMaterial({ color: '#8a9a7e', roughness: 1, flatShading: true }), n * 2),
    new THREE.InstancedMesh(crownGeo, new THREE.MeshStandardMaterial({ color: '#788b6c', roughness: 1, flatShading: true }), n * 2),
  ];
  const counts = [0, 0];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  let t = 0;
  PARK_TREES.forEach(([x, z, h, r], i) => {
    // fast «tilfeldighet» per tre
    let seed = Math.abs(Math.floor(x * 73.1 + z * 19.7)) % 2147483646 || 1;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const g = heightAt(x, z) ?? 0;
    const height = Math.min(h, 22);
    const rc = Math.max(1.6, Math.min(4.2, r * 0.75)); // størrelsen på hver kroneklump
    const stem = Math.max(2.5, height - rc * 2.2);
    trunks.setMatrixAt(t++, m.compose(p.set(x, g - 0.2, z), q.identity(), s.set(1 + r * 0.08, stem + 0.2 + rc * 0.6, 1 + r * 0.08)));
    // tre klumper: én høyt i midten, to lavere til sidene (topp omtrent i treets høyde)
    for (let k = 0; k < 3; k++) {
      const a = rnd() * Math.PI * 2;
      const off = k === 0 ? 0 : rc * (0.55 + rnd() * 0.25);
      const rad = rc * (k === 0 ? 1.05 : 0.8 + rnd() * 0.2);
      const y = k === 0 ? g + height - rad * 0.95 : g + stem + rad * 0.7 + rnd() * rc * 0.4;
      const which = (i + k) % 2;
      e.set(rnd() * Math.PI, rnd() * Math.PI, 0);
      crowns[which].setMatrixAt(counts[which]++, m.compose(p.set(x + Math.cos(a) * off, y, z + Math.sin(a) * off), q.setFromEuler(e), s.setScalar(rad)));
    }
  });
  crowns.forEach((c, k) => {
    c.count = counts[k];
    c.castShadow = true;
    c.receiveShadow = true;
    G.add(c);
  });
  trunks.castShadow = true;
  G.add(trunks);
  return G;
}
