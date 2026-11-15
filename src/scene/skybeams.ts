import * as THREE from 'three';
import { glow } from './glow';
import { beamMaterial } from './beams';

/*
 * To skybeams (utendørs beam-moving heads) på det flate taket på gamlebygget. Om kvelden lyser de opp
 * himmelen og veksler mellom de vanlige «sky motion»-mønstrene på slike lamper:
 *  - kryss («Hollywood»): fram og tilbake i planet gjennom begge lampene, speilvendt, så strålene krysser
 *  - sirkel («Sky Tracer»): hver stråle tegner en kjegle, speilvendt, så de møtes over taket
 *  - vifte («Sweep»): parallelle stråler som feier øst–vest
 *  - søkelys («Searchlight»): langsomme ovaler i motsatt fase
 * Mønstrene glir over i hverandre. Retningen omregnes til pan (åket rundt loddaksen) og tilt (hodet i
 * åket), og pan holdes sammenhengende, så åket ikke snurrer når strålen går over loddlinja.
 *
 * Lampen etter bildet: sokkel med ventilasjonsrister og display, grått åk og mørkt hode med stor linse,
 * stående på en ballastramme.
 */

const deg = THREE.MathUtils.degToRad;
const BEAM_LENGTH = 320;
const PATTERN_TIME = 18; // sekunder per mønster
const BLEND = 3.5; // overgang mellom mønstre
const LEVEL = 0.9; // strålenes styrke (additiv)

/** Retning med vinkel `ax` mot nord (x) og `az` mot øst (z) fra loddlinja. */
function lean(ax: number, az: number, o: THREE.Vector3) {
  return o.set(Math.tan(ax), 1, Math.tan(az)).normalize();
}

/** s = −1 for lampen i sør, +1 for lampen i nord. */
const PATTERNS: ((t: number, s: number, o: THREE.Vector3) => THREE.Vector3)[] = [
  // kryss: lener mot hverandre (X) og fra hverandre (V)
  (t, s, o) => lean(-s * deg(10 + 22 * Math.sin(t * 0.75)), deg(5), o),
  // sirkel: speilvendte kjegler
  (t, s, o) => {
    const a = deg(24);
    const w = t * 0.6;
    return o.set(-s * Math.sin(a) * Math.cos(w), Math.cos(a), Math.sin(a) * Math.sin(w));
  },
  // vifte: parallelle stråler som feier øst–vest
  (t, s, o) => lean(s * deg(8), deg(34) * Math.sin(t * 0.5), o),
  // søkelys: langsomme ovaler i motsatt fase
  (t, s, o) => lean(s * deg(6) + deg(18) * Math.sin(t * 0.42 + (s > 0 ? Math.PI : 0)), deg(26) * Math.sin(t * 0.29 + (s > 0 ? 1.3 : 0)), o),
];

function ventTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#2b2d31';
  g.fillRect(0, 0, 128, 64);
  g.fillStyle = '#0c0d0f';
  for (const x0 of [6, 84]) for (let y = 8; y < 58; y += 6) g.fillRect(x0, y, 38, 3);
  // display og knapper i midten
  g.fillStyle = '#101418';
  g.fillRect(50, 14, 28, 22);
  g.fillStyle = '#3d6fd8';
  g.fillRect(53, 17, 22, 16);
  g.fillStyle = '#9aa0a6';
  for (let k = 0; k < 4; k++) g.fillRect(62, 40 + k * 5, 4, 3);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

interface Head {
  pan: THREE.Group;
  tilt: THREE.Group;
  s: number;
  panAngle: number;
}

/** `axis` er retningen lampene står etter hverandre langs (mønstrene speiles om midten langs den). */
export function buildSkybeams(spots: [x: number, z: number][], roofY: number, axis: 'x' | 'z' = 'x') {
  const G = new THREE.Group();
  G.name = 'skybeams';
  const body = new THREE.MeshStandardMaterial({ color: '#2a2c30', roughness: 0.5, metalness: 0.3 });
  const base = new THREE.MeshStandardMaterial({ color: '#ffffff', map: ventTexture(), roughness: 0.55, metalness: 0.2 });
  const yokeMat = new THREE.MeshStandardMaterial({ color: '#5b5f65', roughness: 0.45, metalness: 0.35 });
  const headMat = new THREE.MeshStandardMaterial({ color: '#1d1f23', roughness: 0.35, metalness: 0.4 });
  const bezel = new THREE.MeshStandardMaterial({ color: '#8c9198', roughness: 0.25, metalness: 0.8 });
  const lens = glow(new THREE.MeshStandardMaterial({ color: '#9fb2c8', emissive: '#e4eeff', roughness: 0.05, metalness: 0.2 }), 0, 6);
  const steel = new THREE.MeshStandardMaterial({ color: '#17181a', roughness: 0.6, metalness: 0.5 });
  const ballast = new THREE.MeshStandardMaterial({ color: '#8a8780', roughness: 0.9 });
  const beamMat = beamMaterial('#d6e4ff', 2.6, 1.3);
  const beamGeo = new THREE.CylinderGeometry(5.5, 0.17, BEAM_LENGTH, 32, 1, true);
  beamGeo.translate(0, BEAM_LENGTH / 2, 0);

  const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  const heads: Head[] = [];
  const beams: THREE.Mesh[] = [];
  const along = (x: number, z: number) => (axis === 'x' ? x : z);
  const xs = spots.map(([x, z]) => along(x, z));
  const xMid = (Math.min(...xs) + Math.max(...xs)) / 2;
  for (const [x, z] of spots) {
    const F = new THREE.Group();
    F.position.set(x, roofY, z);
    F.scale.setScalar(1.25);
    G.add(F);
    // ballastramme med fire lodd
    add(F, new THREE.BoxGeometry(1.3, 0.08, 1.3), steel, 0, 0.04, 0);
    for (const [bx, bz] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) add(F, new THREE.BoxGeometry(0.3, 0.2, 0.3), ballast, bx, 0.18, bz);
    // sokkel: rister og display på langsidene, mørk topp og bunn, fire føtter
    const sockelMats = [body, body, body, body, base, base];
    add(F, new THREE.BoxGeometry(0.62, 0.26, 0.42), sockelMats, 0, 0.29, 0);
    for (const [fx, fz] of [[-0.24, -0.15], [0.24, -0.15], [-0.24, 0.15], [0.24, 0.15]]) add(F, new THREE.CylinderGeometry(0.03, 0.03, 0.08, 8), body, fx, 0.12, fz);
    // åket (pan) og hodet (tilt)
    const pan = new THREE.Group();
    pan.position.y = 0.42;
    F.add(pan);
    add(pan, new THREE.CylinderGeometry(0.12, 0.14, 0.06, 20), body, 0, 0.03, 0);
    add(pan, new THREE.BoxGeometry(0.62, 0.08, 0.26), yokeMat, 0, 0.1, 0);
    for (const sx of [-1, 1]) {
      add(pan, new THREE.BoxGeometry(0.09, 0.5, 0.26), yokeMat, sx * 0.27, 0.37, 0);
      add(pan, new THREE.CylinderGeometry(0.07, 0.07, 0.03, 16), body, sx * 0.32, 0.5, 0).rotation.z = Math.PI / 2;
    }
    const tilt = new THREE.Group();
    tilt.position.y = 0.5;
    pan.add(tilt);
    // hodet: kort, bred sylinder med blank ring og stor linse i fronten (+y er strålens retning)
    add(tilt, new THREE.CylinderGeometry(0.2, 0.17, 0.42, 28), headMat, 0, 0.02, 0);
    add(tilt, new THREE.CylinderGeometry(0.215, 0.205, 0.07, 28), bezel, 0, 0.25, 0);
    const disk = add(tilt, new THREE.CircleGeometry(0.17, 28), lens, 0, 0.29, 0);
    disk.rotation.x = -Math.PI / 2;
    disk.castShadow = false;
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.y = 0.29;
    beam.castShadow = false;
    beam.raycast = () => {};
    beam.frustumCulled = false;
    beam.visible = false;
    tilt.add(beam);
    beams.push(beam);
    heads.push({ pan, tilt, s: along(x, z) < xMid ? -1 : 1, panAngle: 0 });
  }

  let target = 0;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const wrap = (v: number) => Math.atan2(Math.sin(v), Math.cos(v));
  return {
    group: G,
    /** Skrur strålene på (kveld) eller av (dag); de toner inn og ut. */
    setOn(on: boolean, instant = false) {
      target = on ? 1 : 0;
      if (instant) {
        beamMat.uniforms.intensity.value = target * LEVEL;
        for (const m of beams) m.visible = on;
      }
    },
    update(dt: number, t: number) {
      const u = beamMat.uniforms.intensity;
      u.value += (target * LEVEL - u.value) * (1 - Math.exp(-dt * 2.5));
      const lit = u.value > 0.002 || target > 0;
      for (const m of beams) m.visible = lit;
      if (!lit) return; // av: lampene står i ro
      const n = PATTERNS.length;
      const i = Math.floor(t / PATTERN_TIME) % n;
      const local = t % PATTERN_TIME;
      const k = THREE.MathUtils.smoothstep(local, PATTERN_TIME - BLEND, PATTERN_TIME);
      for (const h of heads) {
        PATTERNS[i](t, h.s, a);
        if (k > 0) a.lerp(PATTERNS[(i + 1) % n](t, h.s, b), k).normalize();
        if (axis === 'z') a.set(a.z, a.y, a.x); // mønstrene er laget langs x
        let tl = Math.acos(THREE.MathUtils.clamp(a.y, -1, 1));
        let pn = Math.atan2(a.x, a.z);
        // samme retning med åket snudd og hodet vippet andre veien: velg det som ligger nærmest
        if (Math.abs(wrap(pn + Math.PI - h.panAngle)) < Math.abs(wrap(pn - h.panAngle))) {
          pn += Math.PI;
          tl = -tl;
        }
        h.panAngle += wrap(pn - h.panAngle);
        h.pan.rotation.y = h.panAngle;
        h.tilt.rotation.x = tl;
      }
    },
  };
}
