import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/*
 * Den åttekantede lysriggen under kransen i Storsalen (etter bilde fra salen): svart firkanttruss i en
 * åttekant med hjørneklosser, en kjettingtalje i hvert hjørne opp til festene i taket, moving heads som
 * henger under trussen, og kabler langs riggen og opp mot taket.
 *
 * Alt bygges i salens lokale koordinater (origo midt i salen på gulvnivå), så riggen kan legges rett inn
 * i Storsal-gruppa. Lampene står fast (riggen slås sammen med resten av salen), men hver lampe er rettet
 * mot sitt eget punkt.
 */

export interface OctoRigOptions {
  /** Avstand fra sentrum ut til midten av hver rette side (meter). */
  apothem: number;
  /** Høyden på midten av trussen. */
  y: number;
  /** Retningen (grader, 0 = +x, 90 = +z) som midten av den første siden peker mot (scenen). */
  facing: number;
  /** Moving heads: side (0–7, 0 = siden mot scenen, så mot klokka sett ovenfra) og plass langs siden (m fra midten). */
  heads: [side: number, t: number][];
  /** Punktet hver moving head peker mot (samme rekkefølge som `heads`). */
  aims: THREE.Vector3[];
  /** Høyden på taket i avstand r fra sentrum (for takfestene og kablene). */
  ceilingAt: (r: number) => number;
}

const rad = (d: number) => (d * Math.PI) / 180;
const UP = new THREE.Vector3(0, 1, 0);

/** Samler rette staver (sylindre) som instanser: én tegning for alle stavene med samme tykkelse. */
class Members {
  private list: THREE.Matrix4[] = [];
  private q = new THREE.Quaternion();
  private d = new THREE.Vector3();
  constructor(private radius: number) {}
  add(a: THREE.Vector3, b: THREE.Vector3) {
    this.d.subVectors(b, a);
    const len = this.d.length();
    this.q.setFromUnitVectors(UP, this.d.divideScalar(len));
    const m = new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), this.q, new THREE.Vector3(1, len, 1));
    this.list.push(m);
  }
  mesh(mat: THREE.Material, radial = 6) {
    const im = new THREE.InstancedMesh(new THREE.CylinderGeometry(this.radius, this.radius, 1, radial), mat, this.list.length);
    this.list.forEach((m, i) => im.setMatrixAt(i, m));
    im.computeBoundingSphere();
    return im;
  }
}

export function buildOctoRig(o: OctoRigOptions): THREE.Group {
  const G = new THREE.Group();
  G.name = 'lysrigg';
  const black = new THREE.MeshStandardMaterial({ color: 0x141518, roughness: 0.5, metalness: 0.55 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x6b6e73, roughness: 0.4, metalness: 0.85 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.9 });

  const w = 0.3; // trussbredde (F34-aktig), senter til senter mellom rørene
  const h = w / 2;
  const half = rad(22.5);
  const cornerR = (off: number) => (o.apothem + off) / Math.cos(half);

  const chords = new Members(0.024);
  const braces = new Members(0.011);
  const cables = new Members(0.014);

  /** Punkt på side k: t langs siden, n utover fra sentrum, dy opp fra trussens midtlinje. */
  const sidePoint = (k: number, t: number, n: number, dy: number) => {
    const phi = rad(o.facing + 45 * k);
    const nx = Math.cos(phi);
    const nz = Math.sin(phi);
    return new THREE.Vector3((o.apothem + n) * nx - t * nz, o.y + dy, (o.apothem + n) * nz + t * nx);
  };
  const cornerPoint = (k: number, n: number, dy: number) => {
    // hjørnet mellom side k og k+1
    const a = rad(o.facing + 45 * k + 22.5);
    const r = cornerR(n);
    return new THREE.Vector3(r * Math.cos(a), o.y + dy, r * Math.sin(a));
  };
  const block = w + 0.07; // hjørneklossen
  const cornerTrim = block / 2 + 0.02;

  // ---------- Trussen: fire rør per side, gjæret i hjørnene, og diagonaler på alle fire sider ----------
  for (let k = 0; k < 8; k++) {
    for (const [n, dy] of [[-h, -h], [-h, h], [h, -h], [h, h]]) chords.add(cornerPoint(k - 1, n, dy), cornerPoint(k, n, dy));
    // diagonaler i sikksakk mellom hjørneklossene
    const tMax = (o.apothem - h) * Math.tan(half) - cornerTrim;
    const panels = Math.max(2, Math.round((2 * tMax) / 0.5));
    const faces: [[number, number], [number, number]][] = [
      [[-h, h], [h, h]], // topp
      [[-h, -h], [h, -h]], // bunn
      [[-h, -h], [-h, h]], // innside
      [[h, -h], [h, h]], // utside
    ];
    for (const [c1, c2] of faces) {
      for (let i = 0; i < panels; i++) {
        const t0 = -tMax + (2 * tMax * i) / panels;
        const t1 = -tMax + (2 * tMax * (i + 1)) / panels;
        const [p, q] = i % 2 ? [c2, c1] : [c1, c2];
        braces.add(sidePoint(k, t0, p[0], p[1]), sidePoint(k, t1, q[0], q[1]));
      }
      // tverrstag ved hver ende, inntil hjørneklossen
      for (const t of [-tMax, tMax]) braces.add(sidePoint(k, t, c1[0], c1[1]), sidePoint(k, t, c2[0], c2[1]));
    }
  }

  // hjørneklosser (svarte bokser der to sider møtes)
  const blockGeo = new RoundedBoxGeometry(block, block, block, 1, 0.02);
  for (let k = 0; k < 8; k++) {
    const c = cornerPoint(k, 0, 0);
    const b = new THREE.Mesh(blockGeo, black);
    b.position.copy(c);
    b.rotation.y = -rad(o.facing + 45 * k + 22.5);
    G.add(b);
  }

  // ---------- Takfester: rundsling, sjakkel, kjettingtalje og kjetting opp til festet i taket ----------
  const motorGeo = new RoundedBoxGeometry(0.22, 0.34, 0.2, 2, 0.03);
  const bagGeo = new THREE.CylinderGeometry(0.09, 0.08, 0.32, 10);
  const plateGeo = new THREE.CylinderGeometry(0.1, 0.1, 0.03, 12);
  const hookGeo = new THREE.TorusGeometry(0.035, 0.01, 6, 12);
  const chain = new Members(0.011);
  const slings = new Members(0.016);
  for (let k = 0; k < 8; k++) {
    const c = cornerPoint(k, 0, 0);
    const r = Math.hypot(c.x, c.z);
    const top = o.y + block / 2;
    const hook = new THREE.Vector3(c.x, top + 0.22, c.z);
    // rundslingen rundt hjørnet: to bein fra overkanten av klossen opp til kroken
    const a = rad(o.facing + 45 * k + 22.5);
    const tx = -Math.sin(a) * (block / 2 - 0.03);
    const tz = Math.cos(a) * (block / 2 - 0.03);
    slings.add(new THREE.Vector3(c.x + tx, top, c.z + tz), hook);
    slings.add(new THREE.Vector3(c.x - tx, top, c.z - tz), hook);
    const sh = new THREE.Mesh(hookGeo, steel);
    sh.position.copy(hook).add(new THREE.Vector3(0, 0.03, 0));
    sh.rotation.y = -a;
    G.add(sh);
    // taljen (motoren henger rett over kroken, kjettingposen på siden)
    const motor = new THREE.Mesh(motorGeo, black);
    motor.position.set(c.x, hook.y + 0.05 + 0.17, c.z);
    motor.rotation.y = -a;
    G.add(motor);
    const bag = new THREE.Mesh(bagGeo, rubber);
    bag.position.set(c.x + Math.cos(a) * 0.17, top + 0.38, c.z + Math.sin(a) * 0.17);
    G.add(bag);
    // kjettingen opp til festeplaten i taket
    const ceil = o.ceilingAt(r);
    chain.add(new THREE.Vector3(c.x, motor.position.y + 0.17, c.z), new THREE.Vector3(c.x, ceil - 0.03, c.z));
    const plate = new THREE.Mesh(plateGeo, black);
    plate.position.set(c.x, ceil - 0.015, c.z);
    G.add(plate);
    // styrekabelen til taljen henger i en bue ned til trussen
    const ctl = new THREE.CatmullRomCurve3([
      new THREE.Vector3(c.x, motor.position.y - 0.12, c.z).addScaledVector(new THREE.Vector3(-Math.cos(a), 0, -Math.sin(a)), 0.11),
      new THREE.Vector3(c.x, top + 0.05, c.z).addScaledVector(new THREE.Vector3(-Math.cos(a), 0, -Math.sin(a)), 0.28),
      cornerPoint(k, -h, h + 0.02),
    ]);
    G.add(new THREE.Mesh(new THREE.TubeGeometry(ctl, 10, 0.008, 4, false), rubber));
  }

  // ---------- Moving heads ----------
  const lensMat = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xe9f1ff, emissiveIntensity: 2.4, roughness: 0.2 });
  const baseGeo = new RoundedBoxGeometry(0.4, 0.16, 0.3, 2, 0.03);
  const armGeo = new RoundedBoxGeometry(0.06, 0.34, 0.13, 2, 0.02);
  const crossGeo = new RoundedBoxGeometry(0.42, 0.06, 0.14, 2, 0.02);
  const headGeo = new THREE.CylinderGeometry(0.135, 0.11, 0.36, 18);
  const bezelGeo = new THREE.TorusGeometry(0.115, 0.018, 6, 20);
  const lensGeo = new THREE.CircleGeometry(0.105, 20);
  // åket (pan) og hodet (tilt) til hver lampe: slås ikke sammen med resten, så konsertmodusen kan styre dem
  const movers: THREE.Group[] = [];
  const barGeo = new THREE.BoxGeometry(0.05, 0.015, w + 0.12);
  const clampGeo = new THREE.BoxGeometry(0.07, 0.07, 0.05);
  o.heads.forEach(([k, t], idx) => {
    const phi = o.facing + 45 * k;
    const bottom = o.y - h - 0.024;
    // omega-brakett på tvers av de to underste rørene, med en klemme på hvert rør
    const mount = new THREE.Group();
    mount.position.copy(sidePoint(k, t, 0, 0)).setY(bottom);
    mount.rotation.y = -rad(phi); // lokal x langs normalen ut, lokal z langs siden
    const bar = new THREE.Mesh(barGeo, black);
    bar.rotation.y = Math.PI / 2;
    bar.position.y = -0.008;
    mount.add(bar);
    for (const n of [-h, h]) {
      const cl = new THREE.Mesh(clampGeo, steel);
      cl.position.set(n, 0.015, 0);
      mount.add(cl);
    }
    G.add(mount);
    // lampen: base, åk (pan) og hode (tilt), alt i salens koordinater
    const pivot = mount.position.clone();
    const base = new THREE.Mesh(baseGeo, black);
    base.position.copy(pivot).add(new THREE.Vector3(0, -0.015 - 0.08, 0));
    base.rotation.y = -rad(phi) + Math.PI / 2;
    G.add(base);
    const aim = o.aims[idx];
    const yoke = new THREE.Group();
    yoke.position.copy(pivot).add(new THREE.Vector3(0, -0.015 - 0.16 - 0.035, 0));
    const toAim = aim.clone().sub(yoke.position);
    yoke.rotation.y = Math.atan2(toAim.x, toAim.z); // lokal +z mot målet sett ovenfra
    const cross = new THREE.Mesh(crossGeo, black);
    yoke.add(cross);
    for (const s of [-1, 1]) {
      const arm = new THREE.Mesh(armGeo, black);
      arm.position.set(s * 0.18, -0.17, 0);
      yoke.add(arm);
    }
    const head = new THREE.Group();
    head.position.y = -0.27;
    const horiz = Math.hypot(toAim.x, toAim.z);
    const tilt = Math.atan2(horiz, -(aim.y - yoke.position.y - head.position.y)); // fra rett ned mot målet
    head.rotation.x = -tilt;
    const body = new THREE.Mesh(headGeo, black);
    body.position.y = 0.02;
    head.add(body);
    const bezel = new THREE.Mesh(bezelGeo, black);
    bezel.rotation.x = Math.PI / 2;
    bezel.position.y = -0.16;
    head.add(bezel);
    const lens = new THREE.Mesh(lensGeo, lensMat);
    lens.rotation.x = Math.PI / 2; // vender ned (−y)
    lens.position.y = -0.165;
    head.add(lens);
    yoke.add(head);
    yoke.userData.mover = { head, lens };
    movers.push(yoke);
    G.add(yoke);
    // strøm/DMX fra lampebasen i en løkke opp til trussen
    const back = new THREE.Vector3(Math.cos(rad(phi + 90)), 0, Math.sin(rad(phi + 90)));
    const start = base.position.clone().addScaledVector(back, 0.2);
    const loop = new THREE.CatmullRomCurve3([
      start,
      start.clone().addScaledVector(back, 0.12).add(new THREE.Vector3(0, -0.14, 0)),
      start.clone().addScaledVector(back, 0.32).add(new THREE.Vector3(0, -0.06, 0)),
      sidePoint(k, t + 0.55, -h, -h - 0.03),
    ]);
    G.add(new THREE.Mesh(new THREE.TubeGeometry(loop, 16, 0.009, 4, false), rubber));
  });

  // ---------- Kabler: en bunt langs innsiden av riggen, og hovedføringen opp i taket og ut mot gesimsen ----------
  for (let k = 0; k < 8; k++) cables.add(cornerPoint(k - 1, -h - 0.03, -h + 0.02), cornerPoint(k, -h - 0.03, -h + 0.02));
  {
    // fra hjørnet bak (mot det tekniske båset) opp langs kjettingen og ut langs duken
    const k = 3;
    const c = cornerPoint(k, -h - 0.03, -h + 0.02);
    const a = rad(o.facing + 45 * k + 22.5);
    const pts: THREE.Vector3[] = [c, new THREE.Vector3(c.x, o.ceilingAt(Math.hypot(c.x, c.z)) - 0.12, c.z)];
    const r0 = cornerR(0);
    for (let i = 1; i <= 8; i++) {
      const r = r0 + (i / 8) * (11.0 - r0);
      pts.push(new THREE.Vector3(r * Math.cos(a), o.ceilingAt(r) - 0.04, r * Math.sin(a)));
    }
    G.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), 48, 0.022, 5, false), rubber));
  }

  G.add(chords.mesh(black, 8), braces.mesh(black, 5), cables.mesh(rubber, 5), chain.mesh(steel, 4), slings.mesh(rubber, 5));
  G.userData.movers = movers;
  return G;
}
