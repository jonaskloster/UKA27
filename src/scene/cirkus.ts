import * as THREE from 'three';
import { mergeStatic } from './merge';

/*
 * «Cirkus» i Prinsens gate: sirkusbygget fra 1887 der Studentersamfundet holdt til fra 1912 til huset i
 * Elgeseter gate sto ferdig i 1929 (senere kino, «Biografteatret»; revet i januar 1951). Bare et enkelt skall,
 * modellert etter to fotografier fra gata: et lavt mangekantet rundbygg med pusset, lys mur og pilastre,
 * et slakt kjegleformet tak med en lanterne (lysåpning med vinduer) på toppen, og et inngangsparti med gavl
 * som vender skrått ut mot midten av krysset (omtrent mot Gløshaugen).
 *
 * Målene er anslått fra bildene med døra som målestokk (ca. 2,6 × 2,9 m): ca. 19 m i diameter, takfot ca.
 * 4,6 m, gavltoppen over inngangen ca. 6,6 m og lanternen opp til ca. 10,5 m.
 *
 * Lokale koordinater: origo midt i rundbygget på bakken, inngangen vender mot −z, y opp.
 */

/**
 * Plassen i verden: koordinatet 63°25'36,0"N 10°23'33,5"E (x 387, z −284 i prosjektet), flyttet 10 m mot midten
 * av krysset sørøst for bygget, så inngangen står nær krysset som på bildene. Inngangen vender mot krysset
 * (fra koordinatet ca. 9 m sør og 35 m øst i prosjektets akser).
 */
const MOT_KRYSSET = new THREE.Vector2(-8.7, 34.7).normalize(); // [x, z]
const FLYTT = 10;
export const CIRKUS = {
  x: 387 + MOT_KRYSSET.x * FLYTT,
  z: -284 + MOT_KRYSSET.y * FLYTT,
  rot: Math.atan2(-MOT_KRYSSET.x, -MOT_KRYSSET.y),
};

const N = 16; // antall sider i rundbygget og lanternen
const T0 = Math.PI / N; // en flat side midt foran (mot −z)
const R = 9.6; // rundbygget, ytre radius til hjørnene
const AP = R * Math.cos(Math.PI / N); // avstanden til midten av sidene
const H = 4.6; // takfot
const LR = 3.9; // lanternen
const L0 = 7.3; // lanternens fot (der taket møter den)
const L1 = 9.3; // lanternens takfot
const PW = 6.8; // inngangspartiet: bredden
const ZF = -AP - 1.8; // inngangspartiets front
const SINK = 1; // murene går 1 m ned i bakken, så bygget ikke svever der bakken heller

const mat = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, flatShading: true });
const MUR = mat('#ebe6dc');
const SOKKEL = mat('#d2ccc0');
const LIST = mat('#f4f1ea');
const TAK = mat('#74777b');
const GLASS = new THREE.MeshStandardMaterial({ color: '#c3ccd2', roughness: 0.35, metalness: 0.1, flatShading: true });
const DOR = mat('#5b4a3b');
const VINDU = mat('#3d4349');

function buildCirkus() {
  const G = new THREE.Group();
  G.name = 'cirkus';
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, ry = 0) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.rotation.y = ry;
    o.castShadow = true;
    o.receiveShadow = true;
    G.add(o);
    return o;
  };
  const prism = (r0: number, r1: number, y0: number, y1: number, m: THREE.Material, open = true) =>
    add(new THREE.CylinderGeometry(r1, r0, y1 - y0, N, 1, open, T0), m, 0, (y0 + y1) / 2, 0);

  // rundbygget: sokkel, mur, gesims
  prism(R + 0.08, R + 0.08, -SINK, 0.5, SOKKEL);
  prism(R, R, 0.5, H - 0.4, MUR);
  prism(R + 0.25, R + 0.25, H - 0.4, H, LIST);
  // pilastre i hjørnene (ikke der inngangspartiet står)
  for (let k = 0; k < N; k++) {
    const a = T0 + (k * 2 * Math.PI) / N;
    if (Math.abs(Math.sin(a)) < 0.4 && Math.cos(a) < 0) continue;
    add(new THREE.BoxGeometry(0.55, H - 0.9, 0.22), LIST, Math.sin(a) * (R + 0.05), 0.5 + (H - 0.9) / 2, Math.cos(a) * (R + 0.05), a);
  }

  // det slake taket opp til lanternen, lanternen med vinduer, og en lav kjegle øverst
  prism(R + 0.6, LR + 0.15, H - 0.05, L0 + 0.15, TAK);
  prism(LR, LR, L0 - 0.3, L0 + 0.3, MUR);
  prism(LR - 0.05, LR - 0.05, L0 + 0.3, L1 - 0.22, GLASS);
  prism(LR + 0.1, LR + 0.1, L1 - 0.22, L1, LIST);
  for (let k = 0; k < N; k++) {
    const a = T0 + (k * 2 * Math.PI) / N;
    add(new THREE.BoxGeometry(0.18, L1 - L0, 0.18), MUR, Math.sin(a) * LR, (L0 + L1) / 2, Math.cos(a) * LR, a);
  }
  add(new THREE.CylinderGeometry(0.01, LR + 0.45, 1.2, N, 1, false, T0), TAK, 0, L1 + 0.6, 0);
  // pipe på taket (til venstre for inngangen, som på bildene)
  add(new THREE.BoxGeometry(0.6, 2.6, 0.6), SOKKEL, 4.4, H + 1.5, -5.4);

  // inngangspartiet: gavlhus ut mot gata, med pilastre, gavllist, et lite tak over døra og døra
  const PE = 4.9; // takfoten
  const PA = 6.6; // gavltoppen
  const zB = -AP + 4; // bakover inn i taket
  const gable = new THREE.Shape();
  gable.moveTo(-PW / 2, -SINK);
  gable.lineTo(PW / 2, -SINK);
  gable.lineTo(PW / 2, PE);
  gable.lineTo(0, PA);
  gable.lineTo(-PW / 2, PE);
  gable.closePath();
  const porch = new THREE.ExtrudeGeometry(gable, { depth: zB - ZF, bevelEnabled: false });
  add(porch, MUR, 0, 0, ZF);
  const slope = Math.atan2(PA - PE, PW / 2);
  const rafter = Math.hypot(PW / 2, PA - PE) + 0.5;
  for (const s of [-1, 1]) {
    // takflatene, litt utenfor gavlen
    const roof = add(new THREE.BoxGeometry(rafter, 0.18, zB - ZF + 0.4), TAK, (s * PW) / 4, (PE + PA) / 2 + 0.12, (ZF + zB) / 2 - 0.2);
    roof.rotation.z = -s * slope;
    // gavllisten foran
    const rake = add(new THREE.BoxGeometry(rafter, 0.45, 0.35), LIST, (s * PW) / 4, (PE + PA) / 2 - 0.05, ZF - 0.15);
    rake.rotation.z = -s * slope;
    // pilastrene på hjørnene
    add(new THREE.BoxGeometry(0.75, PE + SINK, 0.35), LIST, s * (PW / 2 - 0.3), (PE - SINK) / 2, ZF - 0.1);
  }
  add(new THREE.BoxGeometry(PW + 0.3, 0.4, 0.45), LIST, 0, PE - 0.1, ZF - 0.15); // gesimsen under gavlen
  add(new THREE.BoxGeometry(PW + 0.2, 0.5, 0.45), SOKKEL, 0, -SINK + (SINK + 0.5) / 2, ZF - 0.05); // sokkel
  // det lille taket over døra, skrått ut mot gata
  const canopy = add(new THREE.BoxGeometry(5.2, 0.12, 1.6), TAK, 0, 3.45, ZF - 0.7);
  canopy.rotation.x = -0.3;
  add(new THREE.BoxGeometry(2.6, 2.9, 0.12), DOR, 0, 1.45, ZF - 0.04);
  add(new THREE.BoxGeometry(0.55, 0.6, 0.1), VINDU, 0, 4.25, ZF - 0.04); // lite vindu over taket ved døra
  {
    const a = Math.PI + (2 * Math.PI) / N; // vinduet til høyre for inngangen, på siden ved siden av
    add(new THREE.BoxGeometry(0.6, 0.75, 0.1), VINDU, Math.sin(a) * (AP + 0.03), 1.6, Math.cos(a) * (AP + 0.03), a);
  }

  mergeStatic(G);
  return G;
}

/**
 * Cirkus på plass i kartet, skjult (historien viser det på stoppene før det ble revet i 1951). `heightAt`
 * gir kartets bakkehøyde i verden.
 */
export function placeCirkus(heightAt: (x: number, z: number) => number | null) {
  const c = buildCirkus();
  c.rotation.y = CIRKUS.rot;
  c.position.set(CIRKUS.x, 0, CIRKUS.z);
  c.updateMatrixWorld(true);
  const p = new THREE.Vector3(0, 0, -AP - 3).applyMatrix4(c.matrixWorld);
  c.position.y = heightAt(p.x, p.z) ?? heightAt(CIRKUS.x, CIRKUS.z) ?? -7;
  c.visible = false;
  return c;
}

/**
 * Gangveisløyfa på plassen der Cirkus sto (kartet er fra i dag), i prosjektets koordinater [x, z]. Slutter
 * like før gata i sør, så fortauene langs gatene står.
 */
const PLASSEN: [number, number][] = [
  [367.2, -305.8], [389.3, -305.3], [403.8, -294.3], [406.6, -286.4], [402.5, -276.7],
  [389.3, -267], [374.3, -266.1], [369.8, -282], [363.1, -299.6],
];
function inPolygon(x: number, z: number, poly: [number, number][]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
/** Ligger punktet (verden) under Cirkus: rundbygget, inngangspartiet eller gangveisløyfa på plassen. */
function underCirkus(x: number, z: number) {
  const dx = x - CIRKUS.x;
  const dz = z - CIRKUS.z;
  if (Math.hypot(dx, dz) < R + 0.4) return true;
  const c = Math.cos(CIRKUS.rot);
  const s = Math.sin(CIRKUS.rot);
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  if (Math.abs(lx) < PW / 2 + 0.4 && lz > ZF - 0.4 && lz < 0) return true;
  return inPolygon(x, z, PLASSEN);
}

/**
 * Kartets veier under Cirkus: trekantene med tyngdepunkt under bygget eller på gangveisløyfa på plassen tas
 * ut av veimeshen og legges i en egen mesh, «cirkus-veier», som er synlig når Cirkus ikke står der. Kalles
 * når kartet er lastet.
 */
export function splitRoadsUnderCirkus(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    const name = (o: THREE.Object3D) => o.name.startsWith('omgivelser_veier');
    if (m.isMesh && m.geometry.index && (name(m) || (m.parent && name(m.parent)))) meshes.push(m);
  });
  for (const m of meshes) {
    const idx = m.geometry.index!;
    const pos = m.geometry.attributes.position;
    const keep: number[] = [];
    const under: number[] = [];
    for (let t = 0; t < idx.count; t += 3) {
      let x = 0;
      let z = 0;
      for (let k = 0; k < 3; k++) {
        v.fromBufferAttribute(pos, idx.getX(t + k)).applyMatrix4(m.matrixWorld);
        x += v.x / 3;
        z += v.z / 3;
      }
      (underCirkus(x, z) ? under : keep).push(idx.getX(t), idx.getX(t + 1), idx.getX(t + 2));
    }
    if (!under.length) continue;
    m.geometry.setIndex(keep);
    const g = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(m.geometry.attributes)) g.setAttribute(k, a);
    g.setIndex(under);
    const bit = new THREE.Mesh(g, m.material);
    bit.name = 'cirkus-veier';
    bit.castShadow = m.castShadow;
    bit.receiveShadow = m.receiveShadow;
    bit.position.copy(m.position);
    bit.quaternion.copy(m.quaternion);
    bit.scale.copy(m.scale);
    m.parent?.add(bit);
  }
}
