import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as T from './textures';
import { monogramGeometry } from './monogram';
import { buildRundhallen } from './rundhallen';
import { gangToLocal } from './gangen';
import { mergeStatic } from './merge';
import { aimYaw, buildLineArrays } from './lineArray';

/*
 * Storsalen, modellert i lokale koordinater: origo i salens sentrum på gulvnivå,
 * +z mot scenen (øst), +x mot nord. Kilder:
 *  - Plan (GB-tegningene for plan 2 og 3, kalibrert): radius, de åtte midtgangene, inngangen i vest
 *    med buede trinn opp til et repos på fløyens nivå, scenekanten som bue (r ≈ 9 m) mellom de to
 *    sidetårnene, sideveggene som snevrer inn mot portalen (ca. 8,6 m), scenerommets bredde og dybde,
 *    og de tolv søylene på galleriet.
 *  - Høyder (amfi til ca. 3,9 m, søyler, frise, tak ca. 7–11 m): originalsnitt, side 8 i
 *    Eggen-presentasjonen (målestokk fra kotene 17,80 og 23,20).
 *  - Farger og detaljer: bilder av salen.
 * Alle mål i meter.
 */
export const SAL = {
  R: 11.5, // innervegg
  parapetR: 7.0, // fremre brystning
  firstRow: 7.25,
  rows: 5,
  rowDepth: 0.75,
  rowRise: 0.66, // 5 rader -> galleri på 3,3 m (sidesnittet: ca. 3,3 m over salgulvet)
  gallery: 3.3,
  pillarTop: 6.1,
  friezeTop: 6.8,
  corniceTop: 6.95,
  ringR: 5.2, // der taket går over fra kjegle til kuppel
  ringY: 9.9,
  apex: 11.2,
  // midtganger (radielle trapper), grader (0 = +x/nord, 90 = +z/øst), lest av plan 2
  aisles: [17, 41, 128, 154, 206, 253, 283, 327],
  stageGap: [41, 128] as const, // ingen amfi her (scenen)
  // utganger på hver side av scenen (ikke amfi): fire amfiblokker igjen, hver med 11 stoler × 5 rader
  exits: [
    [17, 41],
    [128, 154],
  ] as const,
  seatsPerRow: 11,
  // Hovedinngangen fra vest (plan 2): seks buede trinn NED fra salgulvet til en gang som går ut under
  // det tekniske båset til foajeen øverst i de lange trappene fra Rundhallen.
  entrance: [253, 283] as const,
  entranceSteps: 6,
  entranceDepth: 1.1, // gangen ligger ca. 1,1 m under salgulvet
  entranceOuter: 9.07, // nederste trinn
  boothFront: 9.6, // teknisk bås over inngangen, på gallerinivå: front mot salen
  boothTop: 5.8, // båsets tak
  galleryOuter: 13.65, // galleriet bak søylene går ut til rotundaens yttervegg (plan 3)
  opening: [43, 120] as const, // ringveggen er åpen mellom sidetårnene
  stageFrontR: 9.0, // scenekanten er en bue mellom sidetårnene
  stageHeight: 1.0,
  stageBack: 26.1, // scenerommets bakvegg mot Knausgangen (NB plan 2: «scene 162 m²»)
  stageScreen: 19.7, // mellomteppe med lerret; bak det baksceneområdet
  stageX: [-4.0, 8.8] as const, // scenerommet bak portalen er forskjøvet mot nord (plan 2)
  stageNarrow: [20.0, -1.35] as const, // fra z = 20 er rommet smalere mot sør (rommet R 41 m² ligger der)
  portal: [
    [5.4, 11.0],
    [-3.2, 12.0],
  ] as const, // portalåpningen (nord- og sørende), litt skrå
  funnelN: [
    [7.7, 7.2],
    [5.4, 11.0],
  ] as const, // sideveggene fra tårnene inn mot portalen
  funnelS: [
    [-5.2, 9.4],
    [-3.7, 11.7],
  ] as const,
  pillarFirst: 150, // søylene på galleriet: tolv stk. med ca. 21° mellomrom, fra 150° rundt vest til 20°
  pillarCount: 12,
  pillarStep: 20.95,
  aisleHalfWidth: 0.45,
};

const rad = (d: number) => (d * Math.PI) / 180;
const polar = (r: number, deg: number, y = 0) => new THREE.Vector3(r * Math.cos(rad(deg)), y, r * Math.sin(rad(deg)));

/** Punkt i gangen opp til Origo (u på tvers, s langs aksen) i salens lokale koordinater. */
function gangPoint(u: number, y: number, s: number) {
  const p = gangToLocal(u, s);
  return new THREE.Vector3(p.x, y, p.z);
}

export interface Station {
  name: string;
  position: THREE.Vector3;
  target: THREE.Vector3;
}

/** Ringsektor som massivt volum (r1..r2, vinkel a0..a1 i grader, høyde y0..y1). */
function sector(r1: number, r2: number, a0: number, a1: number, y0: number, y1: number): THREE.BufferGeometry {
  const n = Math.max(3, Math.ceil(Math.abs(a1 - a0) / 2));
  const s = new THREE.Shape();
  for (let i = 0; i <= n; i++) {
    const a = rad(a0 + ((a1 - a0) * i) / n);
    const p = [r2 * Math.cos(a), -r2 * Math.sin(a)] as const;
    if (i === 0) s.moveTo(p[0], p[1]);
    else s.lineTo(p[0], p[1]);
  }
  for (let i = n; i >= 0; i--) {
    const a = rad(a0 + ((a1 - a0) * i) / n);
    s.lineTo(r1 * Math.cos(a), -r1 * Math.sin(a));
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: y1 - y0, bevelEnabled: false, curveSegments: 1 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0, 0);
  return g;
}

/** Bue av en sylindervegg (innsiden synlig). */
function arcWall(r: number, a0: number, a1: number, y0: number, y1: number, mat: THREE.Material, segPerDeg = 0.5) {
  // CylinderGeometry: x = r·sin θ, z = r·cos θ  ->  θ = 90° − vinkel
  const len = rad(a1 - a0);
  const g = new THREE.CylinderGeometry(r, r, y1 - y0, Math.max(4, Math.ceil((a1 - a0) * segPerDeg)), 1, true, Math.PI / 2 - rad(a1), len);
  const m = new THREE.Mesh(g, mat);
  m.position.y = (y0 + y1) / 2;
  return m;
}

/** Rett veggstykke mellom to punkter i planet. */
function wallSeg(p0: [number, number], p1: [number, number], y0: number, y1: number, mat: THREE.Material, t = 0.25) {
  const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
  const m = new THREE.Mesh(new THREE.BoxGeometry(len, y1 - y0, t), mat);
  m.position.set((p0[0] + p1[0]) / 2, (y0 + y1) / 2, (p0[1] + p1[1]) / 2);
  m.rotation.y = -Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** Amfiblokkene mellom midtgangene (uten scenesektoren). */
function seatingBlocks(): [number, number][] {
  const a = [...SAL.aisles].sort((x, y) => x - y);
  const blocks: [number, number][] = [];
  for (let i = 0; i < a.length; i++) {
    const a0 = a[i];
    let a1 = a[(i + 1) % a.length];
    if (a1 <= a0) a1 += 360;
    if (a0 === SAL.stageGap[0] && a1 === SAL.stageGap[1]) continue;
    if (a0 === SAL.entrance[0] && a1 === SAL.entrance[1]) continue;
    if (SAL.exits.some(([e0, e1]) => a0 === e0 && a1 === e1)) continue;
    blocks.push([a0, a1]);
  }
  return blocks;
}

/** Vinkelen en halv midtgang tar ved radius r. */
const gapDeg = (r: number) => (SAL.aisleHalfWidth / r) * (180 / Math.PI);

function mat(color: string | number, opts: THREE.MeshStandardMaterialParameters = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...opts });
}

/** Lyskaster-truss: fire rør med diagonaler, og lamper under. */
function truss(len: number, fixtures: number, aimAt: THREE.Vector3 | null, lensColor = 0xfff1d6) {
  const g = new THREE.Group();
  const black = mat(0x15161a, { roughness: 0.5, metalness: 0.6 });
  const s = 0.32;
  const chord = new THREE.CylinderGeometry(0.025, 0.025, len, 6);
  chord.rotateZ(Math.PI / 2);
  for (const [y, z] of [[0, 0], [s, 0], [0, s], [s, s]]) {
    const m = new THREE.Mesh(chord, black);
    m.position.set(0, y - s / 2, z - s / 2);
    g.add(m);
  }
  const step = 0.45;
  const n = Math.floor(len / step);
  const diagLen = Math.hypot(step, s);
  const diag = new THREE.CylinderGeometry(0.012, 0.012, diagLen, 4);
  const inst = new THREE.InstancedMesh(diag, black, n * 4);
  const o = new THREE.Object3D();
  let k = 0;
  const ang = Math.atan2(s, step);
  for (let i = 0; i < n; i++) {
    const x = -len / 2 + (i + 0.5) * step;
    const dir = i % 2 ? 1 : -1;
    // fire sider: topp, bunn, front, bak
    for (const [py, pz, axis] of [[s / 2, 0, 'z'], [-s / 2, 0, 'z'], [0, s / 2, 'y'], [0, -s / 2, 'y']] as const) {
      o.position.set(x, py, pz);
      o.rotation.set(0, 0, 0);
      if (axis === 'z') {
        o.rotation.set(0, dir * (Math.PI / 2 - ang), Math.PI / 2);
      } else {
        o.rotation.set(0, 0, Math.PI / 2 + dir * (Math.PI / 2 - ang));
      }
      o.updateMatrix();
      inst.setMatrixAt(k++, o.matrix);
    }
  }
  g.add(inst);

  const body = new THREE.CylinderGeometry(0.13, 0.1, 0.38, 12);
  const lensGeo = new THREE.CircleGeometry(0.1, 16);
  const lensMat = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: lensColor, emissiveIntensity: 2.2 });
  for (let i = 0; i < fixtures; i++) {
    const x = -len / 2 + ((i + 0.5) * len) / fixtures;
    const f = new THREE.Group();
    const b = new THREE.Mesh(body, black);
    f.add(b);
    const l = new THREE.Mesh(lensGeo, lensMat);
    l.position.y = -0.2;
    l.rotation.x = Math.PI / 2;
    f.add(l);
    const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.04, 0.04), black);
    yoke.position.y = 0.25;
    f.add(yoke);
    f.position.set(x, -s / 2 - 0.3, 0);
    f.userData.aim = aimAt;
    g.add(f);
  }
  return g;
}

export function buildStorsalen(): { group: THREE.Group; stations: Station[] } {
  const G = new THREE.Group();
  G.name = 'storsalen';

  // ---------- Materialer ----------
  const parquetTex = T.parquet();
  parquetTex.repeat.set(SAL.R / 0.8, SAL.R / 0.8);
  const floorMat = mat('#c49a72', { map: parquetTex, roughness: 0.32, envMapIntensity: 0.9 });
  const navy = mat(T.PAL.navy, { roughness: 0.75 });
  const navyCap = mat('#26324c', { roughness: 0.55 });
  const frontWood = mat('#a97c51', { roughness: 0.6 }); // trefronten foran første rad
  const tierTop = mat('#2a1d22', { roughness: 0.95 }); // mørkt teppe
  const wood = mat(T.PAL.wood, { map: T.plaster('#b98149', 21), roughness: 0.55 });
  const wallMat = mat(0xffffff, { map: T.plaster(T.PAL.wallDark, 3), roughness: 0.9, side: THREE.BackSide });
  const red = mat(T.PAL.red, { map: T.plaster(T.PAL.red, 5), roughness: 0.6 });
  const cream = mat(T.PAL.cream, { roughness: 0.6 });
  const seatMat = mat(T.PAL.seat, { roughness: 0.95 });
  const black = mat(0x111114, { roughness: 0.7 });

  // ---------- Gulv (med åpning der inngangstrinnene går ned) ----------
  const floorShape = new THREE.Shape();
  floorShape.absarc(0, 0, SAL.R, 0, Math.PI * 2, false);
  {
    const [e0, e1] = SAL.entrance;
    const r0 = SAL.parapetR + 0.3;
    const g0 = e0 + gapDeg(SAL.parapetR) * 1.6;
    const g1 = e1 - gapDeg(SAL.parapetR) * 1.6;
    const hole = new THREE.Path();
    const pts: [number, number][] = [];
    for (let i = 0; i <= 16; i++) {
      const a = rad(g0 + ((g1 - g0) * i) / 16);
      pts.push([r0 * Math.cos(a), -r0 * Math.sin(a)]);
    }
    for (let i = 16; i >= 0; i--) {
      const a = rad(g0 + ((g1 - g0) * i) / 16);
      pts.push([(SAL.R - 0.01) * Math.cos(a), -(SAL.R - 0.01) * Math.sin(a)]);
    }
    hole.setFromPoints(pts.map(([x, y]) => new THREE.Vector2(x, y)));
    floorShape.holes.push(hole);
  }
  parquetTex.repeat.set(1 / 1.6, 1 / 1.6);
  const floor = new THREE.Mesh(new THREE.ShapeGeometry(floorShape, 64), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  G.add(floor);

  // ---------- Amfi: trinn, midtganger, brystninger, stoler ----------
  const blocks = seatingBlocks();
  for (const [b0, b1] of blocks) {
    for (let i = 0; i < SAL.rows; i++) {
      const rF = SAL.firstRow + i * SAL.rowDepth;
      const top = SAL.rowRise * (i + 1);
      const gd = gapDeg(rF);
      const m = new THREE.Mesh(sector(rF, SAL.R, b0 + gd, b1 - gd, 0, top), [tierTop, navy]);
      m.receiveShadow = m.castShadow = true;
      G.add(m);
    }
    // fronten foran første rad: ingen opphøyet kant, kanten går rett ned til gulvet (bildet). Trefront
    // med ventilasjonsrister; toppen i flukt med første rads gulv, der bordet står.
    const g7 = gapDeg(SAL.parapetR);
    G.add(new THREE.Mesh(sector(SAL.parapetR, SAL.firstRow, b0 + g7, b1 - g7, 0, SAL.rowRise), [tierTop, frontWood]));
    {
      const t = T.ventFront();
      t.repeat.set((SAL.parapetR * rad(b1 - b0 - 2 * g7)) / 0.6, 1);
      const face = arcWall(SAL.parapetR - 0.004, b0 + g7, b1 - g7, 0, SAL.rowRise, mat(0xffffff, { map: t, roughness: 0.6, side: THREE.BackSide }), 2);
      face.receiveShadow = true;
      G.add(face);
    }
    // midtre brystning (bildene viser et marineblått bånd)
    const rM = SAL.firstRow + 2 * SAL.rowDepth - 0.18;
    const gM = gapDeg(rM);
    const y1 = SAL.rowRise * 2;
    G.add(new THREE.Mesh(sector(rM, rM + 0.18, b0 + gM, b1 - gM, y1, y1 + 0.95), navy));
    G.add(new THREE.Mesh(sector(rM - 0.05, rM + 0.23, b0 + gM, b1 - gM, y1 + 0.95, y1 + 1.02), navyCap));
  }
  // midtganger med tretrinn (to trinn per rad), bare der de grenser mot en amfiblokk
  const usedAisles = SAL.aisles.filter((a) => blocks.some(([b0, b1]) => a === b0 || a === b1 % 360));
  for (const a of usedAisles) {
    const steps = SAL.rows * 2;
    for (let j = 0; j < steps; j++) {
      const r = SAL.parapetR + (j * (SAL.R - 0.5 - SAL.parapetR)) / steps;
      const gd = gapDeg(r + 0.2);
      const m = new THREE.Mesh(sector(r, SAL.R, a - gd, a + gd, 0, (SAL.gallery * (j + 1)) / steps), [wood, navy]);
      m.receiveShadow = true;
      G.add(m);
    }
  }
  // hovedinngangen fra vest: trinn ned fra gulvet, gang ut under det tekniske båset
  {
    const [e0, e1] = SAL.entrance;
    const n = SAL.entranceSteps;
    const r0 = SAL.parapetR + 0.3;
    const tread = (SAL.entranceOuter - r0) / n;
    const rise = SAL.entranceDepth / n;
    const g0 = e0 + gapDeg(SAL.parapetR) * 1.6;
    const g1 = e1 - gapDeg(SAL.parapetR) * 1.6;
    const yB = -SAL.entranceDepth - 0.3;
    for (let k = 0; k < n; k++) {
      const m = new THREE.Mesh(sector(r0 + k * tread, r0 + (k + 1) * tread, g0, g1, yB, -(k + 1) * rise), [wood, navy]);
      m.receiveShadow = true;
      G.add(m);
    }
    G.add(new THREE.Mesh(sector(SAL.entranceOuter, SAL.R + 0.3, g0, g1, yB, -SAL.entranceDepth), [wood, navy])); // gangen
    // sidevegger i gangen (under midtgangstrappene) og kant der trinnene starter
    for (const a of [g0, g1]) G.add(new THREE.Mesh(sector(r0 - 0.05, SAL.R, a - 0.4, a, yB, 0), navy));
    G.add(new THREE.Mesh(sector(r0 - 0.06, r0, g0, g1, -rise, 0), navy));
    // gangen under har galleribroen som tak; det tekniske båset står oppå, på gallerinivå
    const b0 = e0 + gapDeg(SAL.boothFront) * 1.2;
    const b1 = e1 - gapDeg(SAL.boothFront) * 1.2;
    const fr = SAL.boothFront;
    const yF = SAL.gallery;
    G.add(new THREE.Mesh(sector(SAL.entranceOuter, SAL.R, g0, g1, yF - 0.3, yF), [tierTop, navy])); // galleribro = tak over gangen
    G.add(new THREE.Mesh(sector(SAL.entranceOuter, SAL.entranceOuter + 0.15, g0, g1, yF - 0.6, yF - 0.3), navy)); // bjelke langs brokanten
    G.add(new THREE.Mesh(sector(fr, fr + 0.16, b0, b1, yF, yF + 1.0), navy));
    G.add(new THREE.Mesh(sector(fr - 0.03, fr + 0.19, b0, b1, yF + 1.0, yF + 1.07), navyCap));
    const glassB = new THREE.Mesh(sector(fr + 0.05, fr + 0.09, b0, b1, yF + 1.07, SAL.boothTop - 0.3), mat('#1a2633', { roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.45 }));
    G.add(glassB);
    for (const a of [b0, b1]) G.add(new THREE.Mesh(sector(fr, SAL.R, a - (a === b0 ? 0 : 0.6), a + (a === b0 ? 0.6 : 0), yF, SAL.boothTop), navy));
    for (let k = 1; k < 4; k++) {
      const a = b0 + ((b1 - b0) * k) / 4;
      G.add(new THREE.Mesh(sector(fr, fr + 0.12, a - 0.25, a + 0.25, yF + 1.07, SAL.boothTop - 0.3), navy)); // sprosser
    }
    G.add(new THREE.Mesh(sector(fr, fr + 0.16, b0, b1, SAL.boothTop - 0.3, SAL.boothTop), navy)); // overligger
    G.add(new THREE.Mesh(sector(fr, SAL.R, b0, b1, SAL.boothTop, SAL.boothTop + 0.15), navy)); // tak
    // inne i båset: miksebord og skjermer
    const desk = new THREE.Mesh(sector(fr + 0.35, fr + 1.25, b0 + 2, b1 - 2, yF, yF + 0.85), black);
    G.add(desk);
    const screenMat = new THREE.MeshStandardMaterial({ color: '#0b1630', emissive: '#3d7bff', emissiveIntensity: 0.9, roughness: 0.3 });
    for (const a of [262, 268, 274]) {
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.42), screenMat);
      const p = polar(fr + 1.2, a, yF + 1.15);
      scr.position.copy(p);
      scr.rotation.y = Math.atan2(-Math.cos(rad(a)), -Math.sin(rad(a)));
      G.add(scr);
    }
  }
  // stoler (instanser): teaterstoler med setet slått opp (som på bildet), rygg, og sorte armlener/ben
  // mellom stolene
  const seatGeo = new RoundedBoxGeometry(0.43, 0.12, 0.44, 2, 0.04);
  const backGeo = new RoundedBoxGeometry(0.43, 0.6, 0.1, 2, 0.04);
  const legGeo = new THREE.BoxGeometry(0.05, 0.68, 0.5);
  const seatPos: THREE.Matrix4[] = [];
  const backPos: THREE.Matrix4[] = [];
  const legPos: THREE.Matrix4[] = [];
  const o = new THREE.Object3D();
  o.rotation.order = 'YXZ'; // først vipping om stolens tverrakse, så dreiing mot sentrum
  const FOLD = THREE.MathUtils.degToRad(-80); // setet slått opp (forkanten opp)
  for (const [b0, b1] of blocks) {
    for (let i = 0; i < SAL.rows; i++) {
      const rs = SAL.firstRow + i * SAL.rowDepth + 0.36;
      const floorY = SAL.rowRise * (i + 1);
      const gd = gapDeg(rs) + 0.15;
      const span = rad(b1 - b0 - 2 * gd);
      // 11 stoler i hver rad (plantegningen), sentrert med høyst 0,6 m mellom
      const n = SAL.seatsPerRow;
      const step = Math.min(span / n, 0.6 / rs);
      const mid = rad((b0 + b1) / 2);
      for (let k = 0; k < n; k++) {
        const th = mid + (k - (n - 1) / 2) * step;
        const phi = Math.atan2(-Math.cos(th), -Math.sin(th)); // vender mot sentrum
        // dt = sideveis (langs raden), dr = utover fra sentrum
        const put = (list: THREE.Matrix4[], dt: number, dr: number, y: number, fold = 0) => {
          o.position.set((rs + dr) * Math.cos(th) - dt * Math.sin(th), y, (rs + dr) * Math.sin(th) + dt * Math.cos(th));
          o.rotation.set(fold, phi, 0);
          o.updateMatrix();
          list.push(o.matrix.clone());
        };
        put(seatPos, 0, 0.1, floorY + 0.47, FOLD);
        put(backPos, 0, 0.22, floorY + 0.72);
        put(legPos, step * rs * 0.5, 0.08, floorY + 0.34);
        if (k === 0) put(legPos, -step * rs * 0.5, 0.08, floorY + 0.34);
      }
    }
  }
  const seatUnder = mat('#1a1719', { roughness: 0.8 }); // undersiden av de oppslåtte setene
  for (const [geo, list, m] of [[seatGeo, seatPos, seatUnder], [backGeo, backPos, seatMat], [legGeo, legPos, black]] as const) {
    const im = new THREE.InstancedMesh(geo, m, list.length);
    list.forEach((mx, i) => im.setMatrixAt(i, mx));
    im.castShadow = true;
    G.add(im);
  }

  // ---------- Bordet foran første rad (som på bildet) ----------
  // Smal, mørk bordplate rett på kanten, båret av enkle, dreide runde stolper som står på første rad.
  {
    const topMat = mat('#2b2420', { roughness: 0.35 });
    const postMat = mat('#4a4d52', { roughness: 0.3, metalness: 0.7 });
    const y0 = SAL.rowRise; // første rads gulv = toppen av fronten
    const yT = y0 + 0.78;
    const r0 = SAL.parapetR - 0.06;
    const r1 = SAL.parapetR + 0.36;
    const h = yT - y0;
    // dreid profil: fot, slank stamme med svak bue, krage under platen
    const prof = [
      [0.0, 0],
      [0.045, 0],
      [0.045, 0.03],
      [0.026, 0.06],
      [0.022, h * 0.3],
      [0.03, h * 0.55],
      [0.02, h * 0.85],
      [0.035, h - 0.03],
      [0.035, h],
      [0.0, h],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const postGeo = new THREE.LatheGeometry(prof, 16);
    const posts: THREE.Matrix4[] = [];
    const q = new THREE.Object3D();
    for (const [b0, b1] of blocks) {
      const g = gapDeg(SAL.parapetR) + 0.2;
      const top = new THREE.Mesh(sector(r0, r1, b0 + g, b1 - g, yT, yT + 0.045), topMat);
      top.castShadow = top.receiveShadow = true;
      G.add(top);
      const rp = SAL.parapetR + 0.14;
      const span = b1 - b0 - 2 * g;
      const n = Math.max(2, Math.round((rad(span) * rp) / 1.0));
      for (let k = 0; k <= n; k++) {
        const a = rad(b0 + g + 0.8 + ((span - 1.6) * k) / n);
        q.position.set(rp * Math.cos(a), y0, rp * Math.sin(a));
        q.updateMatrix();
        posts.push(q.matrix.clone());
      }
    }
    const im = new THREE.InstancedMesh(postGeo, postMat, posts.length);
    posts.forEach((mx, i) => im.setMatrixAt(i, mx));
    im.castShadow = true;
    G.add(im);
  }

  // ---------- Utgangene på hver side av scenen ----------
  // Der to av de gamle amfiblokkene lå (plantegningen viser bare fire): flatt gulv og dobbeltdør i ringveggen
  {
    const doorMat = mat('#1b1d24', { roughness: 0.5 });
    const frameMat = mat('#d9cdbd', { roughness: 0.6 });
    const exitSign = new THREE.MeshStandardMaterial({ color: '#0d3b1e', emissive: '#22c55e', emissiveIntensity: 1.2 });
    for (const [e0, e1] of SAL.exits) {
      const a = (e0 + e1) / 2;
      const yaw = Math.atan2(-Math.cos(rad(a)), -Math.sin(rad(a))); // vender inn mot salen
      const place = (m: THREE.Mesh, r: number, y: number) => {
        m.position.copy(polar(r, a, y));
        m.rotation.y = yaw;
        G.add(m);
      };
      place(new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.5, 0.12), frameMat), SAL.R - 0.04, 1.25);
      for (const dx of [-0.46, 0.46]) {
        const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.88, 2.25, 0.06), doorMat);
        leaf.position.copy(polar(SAL.R - 0.1, a, 1.125));
        leaf.rotation.y = yaw;
        leaf.translateX(dx);
        G.add(leaf);
      }
      place(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.18, 0.06), exitSign), SAL.R - 0.12, 2.75);
    }
  }

  // ---------- Ringvegg, galleri, søyler, dører ----------
  // Ringveggen bak øverste rad går bare opp til galleriet; over den står søylene, og bak dem går
  // galleriet rundt (plan 3). Ved inngangen er det åpning under båset.
  const [o0, o1] = SAL.opening;
  const [e0, e1] = SAL.entrance;
  const ed = gapDeg(SAL.R) * 1.6;
  G.add(arcWall(SAL.R, o1, e0 + ed, 0, SAL.gallery, wallMat));
  G.add(arcWall(SAL.R, e1 - ed, 360 + o0, 0, SAL.gallery, wallMat));
  G.add(arcWall(SAL.R, e0 + ed, e1 - ed, SAL.gallery - 0.3, SAL.gallery, wallMat)); // kant over gangen
  // ved scenetårnene går ringveggen helt opp
  G.add(arcWall(SAL.R, o1, SAL.stageGap[1] + 2, SAL.gallery, SAL.pillarTop, wallMat));
  G.add(arcWall(SAL.R, SAL.stageGap[0] - 2, o0, SAL.gallery, SAL.pillarTop, wallMat));
  // røde søyler på galleriet
  const pillarGeo = new THREE.BoxGeometry(0.42, SAL.pillarTop - SAL.gallery, 0.42);
  const capGeo = new THREE.BoxGeometry(0.58, 0.14, 0.58);
  const pAngles: number[] = [];
  for (let k = 0; k < SAL.pillarCount; k++) pAngles.push(SAL.pillarFirst + k * SAL.pillarStep);
  for (const a of pAngles) {
    const p = polar(SAL.R, a);
    const pil = new THREE.Mesh(pillarGeo, red);
    pil.position.set(p.x, (SAL.gallery + SAL.pillarTop) / 2, p.z);
    pil.rotation.y = -rad(a);
    pil.castShadow = true;
    G.add(pil);
    const cap = new THREE.Mesh(capGeo, cream);
    cap.position.set(p.x, SAL.pillarTop - 0.07, p.z);
    cap.rotation.y = -rad(a);
    G.add(cap);
  }
  // galleriet bak søylene: gulv, himling, yttervegg med monogramvinduene, endevegger ved scenetårnene
  {
    const gA0 = SAL.stageGap[1] + 2;
    const gA1 = 360 + SAL.stageGap[0] - 2;
    const ro = SAL.galleryOuter;
    G.add(new THREE.Mesh(sector(SAL.R - 0.02, ro, gA0, gA1, SAL.gallery - 0.3, SAL.gallery), [tierTop, navy]));
    const soffit = new THREE.Mesh(sector(SAL.R - 0.25, ro, gA0, gA1, SAL.corniceTop, SAL.corniceTop + 0.15), cream);
    G.add(soffit);
    G.add(arcWall(ro, gA0, gA1, SAL.gallery, SAL.corniceTop, wallMat));
    for (const a of [gA0, gA1]) {
      const p0 = polar(SAL.R, a);
      const p1 = polar(ro, a);
      const w = wallSeg([p0.x, p0.z], [p1.x, p1.z], SAL.gallery, SAL.corniceTop, mat('#d9cdbd', { roughness: 0.9 }), 0.25);
      G.add(w);
    }
    // monogramvinduene i rotundaens yttervegg (samme kolonner som utvendig, der fløyen ikke dekker)
    const sky = new THREE.MeshStandardMaterial({ color: '#cfe0ee', emissive: '#bcd6ee', emissiveIntensity: 0.55, roughness: 0.2 });
    const monoMat = mat('#f1ece2', { roughness: 0.55 });
    const winY = 5.25; // rotundaens monogramrad (kote ca. 28,5) i salens høyde
    for (let k = 0; k <= 8; k++) {
      const a = 180 + k * 22.5;
      const yaw = Math.atan2(-Math.cos(rad(a)), -Math.sin(rad(a)));
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), sky);
      pane.position.copy(polar(ro - 0.03, a, winY));
      pane.rotation.y = yaw;
      const mono = new THREE.Mesh(monogramGeometry(), monoMat);
      mono.scale.set(1.35, 1.35, 0.07);
      mono.position.copy(polar(ro - 0.08, a, winY));
      mono.rotation.y = yaw;
      G.add(pane, mono);
    }
  }

  // ---------- Rundhallen og de lange trappene under salen ----------
  G.add(buildRundhallen());

  // ---------- Frise, gesims og tak ----------
  const frTex = T.frieze();
  frTex.repeat.set(26, 1);
  const friezeMat = mat(0xffffff, { map: frTex, roughness: 0.7, side: THREE.BackSide });
  G.add(arcWall(SAL.R - 0.05, 0, 360, SAL.pillarTop, SAL.friezeTop, friezeMat, 0.4));
  const cornice = new THREE.Mesh(new THREE.CylinderGeometry(SAL.R - 0.25, SAL.R - 0.05, SAL.corniceTop - SAL.friezeTop, 128, 1, true), mat(T.PAL.cream, { side: THREE.DoubleSide }));
  cornice.position.y = (SAL.friezeTop + SAL.corniceTop) / 2;
  G.add(cornice);
  // taket: kjegle fra gesimsen til ringen, så en flat kuppel
  const prof: THREE.Vector2[] = [];
  const N = 40;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    let r: number;
    let y: number;
    if (t < 0.6) {
      const u = t / 0.6;
      r = SAL.R - 0.25 + (SAL.ringR - (SAL.R - 0.25)) * u;
      y = SAL.corniceTop + (SAL.ringY - SAL.corniceTop) * (u * 0.85 + 0.15 * Math.sin((u * Math.PI) / 2));
    } else {
      const u = (t - 0.6) / 0.4;
      r = SAL.ringR * Math.cos((u * Math.PI) / 2);
      y = SAL.ringY + (SAL.apex - SAL.ringY) * Math.sin((u * Math.PI) / 2);
    }
    prof.push(new THREE.Vector2(Math.max(r, 0.001), y));
  }
  const ceilTex = T.tentStripes(28);
  const ceiling = new THREE.Mesh(
    new THREE.LatheGeometry(prof, 140),
    new THREE.MeshStandardMaterial({ map: ceilTex, roughness: 0.85, side: THREE.DoubleSide }),
  );
  ceiling.receiveShadow = true;
  G.add(ceiling);
  const rosette = new THREE.Mesh(new THREE.CircleGeometry(0.7, 48), cream);
  rosette.rotation.x = Math.PI / 2;
  rosette.position.y = SAL.apex - 0.02;
  G.add(rosette);

  // ---------- Scenen ----------
  // Plan 2: scenekanten er en bue (r ≈ 9 m) mellom de to sidetårnene, sideveggene snevrer inn mot
  // portalen (ca. 8,6 m), og bak portalen ligger scenerommet (x −4,0 … 8,8). Det går helt bak til
  // Knausgangen (z ≈ 26,1, NB plan 2) og er smalere mot sør bakerst; mellomteppet med lerretet står
  // ved z ≈ 19,7, med baksceneområdet bak.
  const sx = SAL.stageX;
  const [pN, pS] = SAL.portal;
  const [fN0, fN1] = SAL.funnelN;
  const [fS0, fS1] = SAL.funnelS;
  const aArc0 = SAL.stageGap[0] + gapDeg(SAL.stageFrontR) * 1.1; // ikke inn i midtgangstrappene
  const aArc1 = SAL.stageGap[1] - gapDeg(SAL.stageFrontR) * 1.1;
  const stagePts: [number, number][] = [];
  for (let i = 0; i <= 32; i++) {
    const a = rad(aArc0 + ((aArc1 - aArc0) * i) / 32);
    stagePts.push([SAL.stageFrontR * Math.cos(a), SAL.stageFrontR * Math.sin(a)]);
  }
  const [nz, nx] = SAL.stageNarrow;
  stagePts.push([fS0[0], fS0[1]], [fS1[0], fS1[1]], [sx[0], pS[1]], [sx[0], nz], [nx, nz], [nx, SAL.stageBack], [sx[1], SAL.stageBack], [sx[1], pN[1]], [pN[0], pN[1]], [fN0[0], fN0[1]]);
  const ss = new THREE.Shape(stagePts.map(([x, z]) => new THREE.Vector2(x, -z)));
  const sg = new THREE.ExtrudeGeometry(ss, { depth: SAL.stageHeight, bevelEnabled: false, curveSegments: 1 });
  sg.rotateX(-Math.PI / 2);
  const skirt = T.stageSkirt();
  skirt.repeat.set(0.5, 1);
  const stage = new THREE.Mesh(sg, [mat(0x0c0c0e, { roughness: 0.6 }), mat(0xffffff, { map: skirt, roughness: 0.7 })]);
  stage.castShadow = stage.receiveShadow = true;
  G.add(stage);
  // blå trapp opp til scenen (sørsiden av scenekanten, venstre på bildene)
  const blueMat = new THREE.MeshStandardMaterial({ color: '#2c55c9', emissive: '#1b3fd0', emissiveIntensity: 0.35, roughness: 0.6 });
  {
    const a = 112;
    const g = new THREE.Group();
    g.position.copy(polar(SAL.stageFrontR - 0.02, a));
    g.rotation.y = Math.atan2(-Math.cos(rad(a)), -Math.sin(rad(a))); // lokal +z mot salens sentrum
    for (let k = 0; k < 3; k++) {
      const d = 1.2 - 0.4 * k;
      const st = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.33 * (k + 1), d), blueMat);
      st.position.set(0, (0.33 * (k + 1)) / 2, d / 2);
      g.add(st);
    }
    G.add(g);
  }
  // line arrays (samme som i Dødens dal, men mindre) på hver side av portalen, like innenfor sideveggene
  // inn mot scenen og fri av frisen bak. Hengt i kjettinger fra taket (ca. 7,6 m her) og rettet ut mot salen.
  {
    const ceilAt = (r: number) => {
      const u = (SAL.R - 0.25 - r) / (SAL.R - 0.25 - SAL.ringR);
      return SAL.corniceTop + (SAL.ringY - SAL.corniceTop) * (u * 0.85 + 0.15 * Math.sin((u * Math.PI) / 2));
    };
    const spots: [number, number, number, number][] = [
      [5.62, 8.35, 1.0, -4.0], // nord: posisjon og punktet den peker mot
      [-3.79, 9.31, 1.0, -4.0], // sør (speilet om sceneaksen)
    ];
    G.add(
      buildLineArrays(
        spots.map(([x, z, tx, tz]) => ({ x, y: ceilAt(Math.hypot(x, z)) - 0.05, z, yaw: aimYaw(x, z, tx, tz) })),
        { scale: 0.65, drop: 0.9 },
      ),
    );
  }
  // scenerommet: sidevegger, bakvegg, portalvegg og tak
  const dark = mat('#0c0e14', { roughness: 0.9 });
  const H = 9.5;
  const portalTop = 6.0;
  G.add(wallSeg([sx[0], pS[1]], [sx[0], nz], 0, H, dark));
  G.add(wallSeg([sx[0], nz], [nx, nz], 0, H, dark));
  G.add(wallSeg([nx, nz], [nx, SAL.stageBack], 0, H, dark));
  G.add(wallSeg([sx[1], pN[1]], [sx[1], SAL.stageBack], 0, H, dark));
  G.add(wallSeg([nx, SAL.stageBack], [sx[1], SAL.stageBack], 0, H, dark));
  G.add(wallSeg([pN[0], pN[1]], [sx[1], pN[1]], 0, H, dark)); // portalvegg nord for åpningen
  G.add(wallSeg([fS1[0], fS1[1]], [sx[0], pS[1]], 0, H, dark)); // og sør
  G.add(wallSeg([pN[0], pN[1]], [pS[0], pS[1]], portalTop, H, dark)); // over portalen
  {
    const cs = new THREE.Shape(
      ([[sx[0], pS[1]], [sx[0], nz], [nx, nz], [nx, SAL.stageBack], [sx[1], SAL.stageBack], [sx[1], pN[1]]] as [number, number][]).map(([x, z]) => new THREE.Vector2(x, -z)),
    );
    const cg = new THREE.ShapeGeometry(cs);
    cg.rotateX(-Math.PI / 2);
    const sceneCeil = new THREE.Mesh(cg, mat('#0c0e14', { roughness: 0.9, side: THREE.BackSide }));
    sceneCeil.position.y = H;
    G.add(sceneCeil);
  }
  // baksceneområdet: lyse arbeidslamper og et par flightcaser bak mellomteppet
  for (const [x, z, w, d] of [
    [6.8, 23.5, 1.2, 0.8],
    [6.8, 24.6, 1.2, 0.8],
    [0.4, 25.2, 1.6, 0.8],
  ]) {
    const fc = new THREE.Mesh(new THREE.BoxGeometry(w, 0.9, d), black);
    fc.position.set(x, SAL.stageHeight + 0.45, z);
    G.add(fc);
  }
  // sideveggene inn mot portalen med blå lyspaneler (som på bildene), og korte vegger mot ringen
  const blueTex = T.bluePanel();
  const panelMat = new THREE.MeshStandardMaterial({ map: blueTex, emissive: 0xffffff, emissiveMap: blueTex, emissiveIntensity: 0.9, roughness: 0.7 });
  G.add(wallSeg([fS0[0], fS0[1]], [fS1[0], fS1[1]], 0, SAL.pillarTop, panelMat, 0.3));
  G.add(wallSeg([fN0[0], fN0[1]], [fN1[0], fN1[1]], 0, SAL.pillarTop, panelMat, 0.3));
  const ringN = polar(SAL.R, SAL.opening[0]);
  const ringS = polar(SAL.R, SAL.opening[1]);
  G.add(wallSeg([ringN.x, ringN.z], [fN0[0], fN0[1]], 0, SAL.pillarTop, wallMat.clone(), 0.3));
  G.add(wallSeg([ringS.x, ringS.z], [fS0[0], fS0[1]], 0, SAL.pillarTop, wallMat.clone(), 0.3));
  for (const m of G.children.slice(-2) as THREE.Mesh[]) (m.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  // mørkerøde gardiner og ramme rundt lerretet ved bakveggen (selve lerretet er en synlighetsflate)
  const curtain = mat('#4a0f14', { roughness: 1 });
  for (const x of [sx[0] + 1.3, sx[1] - 1.3]) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(1.6, H - SAL.stageHeight - 0.5, 0.15), curtain);
    c.position.set(x, SAL.stageHeight + (H - SAL.stageHeight - 0.5) / 2, SAL.stageScreen - 0.35);
    G.add(c);
  }
  const frame = new THREE.Mesh(new THREE.BoxGeometry(8.5, 5.0, 0.08), black);
  frame.position.set((sx[0] + sx[1]) / 2, 4.6, SAL.stageScreen - 0.32);
  G.add(frame);

  // ---------- Riggen ----------
  const stageAim = new THREE.Vector3(2.2, SAL.stageHeight, 12.5);
  const floorAim = new THREE.Vector3(0, 0, 1);
  const trusses: [number, number, number, number, THREE.Vector3][] = [
    [-3.4, 8.7, 17, 9, floorAim],
    [2.8, 8.45, 17, 9, stageAim],
    [8.2, 7.7, 13, 7, stageAim],
  ];
  const cable = new THREE.CylinderGeometry(0.008, 0.008, 1, 4);
  for (const [z, y, len, n, aim] of trusses) {
    const tr = truss(len, n, aim);
    tr.position.set(z > 7 ? 2.2 : 0.4, y, z);
    G.add(tr);
    for (const dx of [-len / 2 + 0.4, len / 2 - 0.4]) {
      const x = tr.position.x + dx;
      const r = Math.hypot(x, z);
      const top = r < SAL.ringR ? SAL.ringY : SAL.corniceTop + ((SAL.R - r) / (SAL.R - SAL.ringR)) * (SAL.ringY - SAL.corniceTop);
      const c = new THREE.Mesh(cable, black);
      c.scale.y = top - y;
      c.position.set(x, (top + y) / 2, z);
      G.add(c);
    }
  }
  G.updateMatrixWorld(true);
  G.traverse((obj) => {
    const aim = obj.userData.aim as THREE.Vector3 | undefined;
    if (!aim) return;
    const wp = obj.getWorldPosition(new THREE.Vector3());
    const local = G.worldToLocal(wp.clone());
    const dir = aim.clone().sub(local).normalize();
    obj.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
  });

  // ---------- Lys ----------
  const lights = new THREE.Group();
  lights.name = 'storsalen-lys';
  lights.add(new THREE.HemisphereLight(0xffe9cc, 0x1a1c28, 0.9));
  for (let i = 0; i < 4; i++) {
    const p = polar(6.2, i * 90 + 20, 7.6);
    const pl = new THREE.PointLight(0xffd6a0, 40, 0, 2);
    pl.position.copy(p);
    lights.add(pl);
  }
  const stageSpot = new THREE.SpotLight(0xfff0dc, 650, 0, 0.42, 0.65, 2);
  stageSpot.position.set(1.5, 8.3, 2.8);
  stageSpot.target.position.copy(stageAim);
  stageSpot.castShadow = true;
  stageSpot.shadow.mapSize.set(1024, 1024);
  stageSpot.shadow.bias = -0.0005;
  lights.add(stageSpot, stageSpot.target);
  const houseSpot = new THREE.SpotLight(0xffe2b8, 380, 0, 0.7, 0.8, 2);
  houseSpot.position.set(0, 8.6, -3.4);
  houseSpot.target.position.set(0, 0, 1.5);
  lights.add(houseSpot, houseSpot.target);
  for (const [x, z] of [[-4.4, 10.5], [6.5, 9.1]]) {
    const bl = new THREE.PointLight(0x3a62ff, 18, 10, 2);
    bl.position.set(x * 0.9, 3, z - 1);
    lights.add(bl);
  }
  const galleryWarm = new THREE.PointLight(0xffc98a, 14, 0, 2);
  galleryWarm.position.set(0, 5.5, -9);
  lights.add(galleryWarm);
  G.add(lights);

  // ---------- Kamerastasjoner (lokale koordinater) ----------
  const stations: Station[] = [
    { name: 'Galleriet', position: new THREE.Vector3(5.2, 5.0, -8.9), target: new THREE.Vector3(2.2, 2.0, 9.0) },
    { name: 'Sidegalleriet', position: new THREE.Vector3(9.0, 4.9, 4.6), target: new THREE.Vector3(-3.5, 2.2, -1.5) },
    { name: 'Gulvet', position: new THREE.Vector3(0.4, 1.65, -3.6), target: new THREE.Vector3(2.0, 3.2, 12) },
    { name: 'Scenen', position: new THREE.Vector3(2.2, 2.8, 10.8), target: new THREE.Vector3(0, 3.6, -8) },
    { name: 'Rundhallen', position: new THREE.Vector3(-1.2, -3.85, 4.2), target: new THREE.Vector3(0.6, -3.1, -11) },
    { name: 'Gangen', position: gangPoint(0, -3.85, 12.4), target: gangPoint(0, -2.75, 25.5) },
  ];
  // alt utenom Rundhallen-delen i én gruppe («salen»), slått sammen for færre tegnekall
  const salen = new THREE.Group();
  salen.name = 'salen';
  for (const c of [...G.children]) if (c.name !== 'rundhallen') salen.add(c);
  G.add(salen);
  mergeStatic(salen);
  return { group: G, stations };
}
