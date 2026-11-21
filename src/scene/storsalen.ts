import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as T from './textures';
import { monogramGeometry } from './monogram';
import { buildRundhallen } from './rundhallen';
import { gangToLocal, SAL_ORIGIN } from './gangen';
import { SCENE_DOOR, WING2 } from './wingPlan2';
import { mergeStatic } from './merge';
import { aimYaw, buildLineArrays } from './lineArray';
import { buildOctoRig } from './lysrigg';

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
  ringR: 5.2, // kransen: der duken slutter og det runde båndet går opp til den hvite takflata
  ringY: 9.9,
  kransH: 0.75, // båndet
  apex: 11.2, // midt på den hvite takflata (svakt hvelvet)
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
  // Teknikken over inngangen (bilde fra salen): to åpne nivåer uten tak. Øverst et bord på gallerinivå
  // der teknikerne står bak og ser ut over salen; rett under og litt nærmere scenen en lavere, svart
  // boks, høyt nok over trinnene til at folk går inn under.
  boothFront: 9.6, // kanten på galleribroen (det øverste nivået); bordet står litt innenfor
  boothLower: [8.0, 2.4] as const, // det nederste nivået: fronten (radius) og gulvhøyden (ca. 3 m fri høyde under)
  galleryOuter: 13.65, // galleriet bak søylene går ut til rotundaens yttervegg (plan 3)
  opening: [40.5, 128.5] as const, // ringveggen er åpen mellom sideveggene (symmetrisk om sceneaksen, 84,5°)
  stageFrontR: 9.0, // scenekanten er en bue mellom sidetårnene
  stageHeight: 1.0,
  stageBack: 26.1, // scenerommets bakvegg mot Knausgangen (NB plan 2: «scene 162 m²»)
  stageScreen: 19.7, // mellomteppe med lerret; bak det baksceneområdet
  stageX: [-4.0, 8.8] as const, // scenerommet bak portalen er forskjøvet mot nord (plan 2)
  stageNarrow: [20.0, -1.35] as const, // fra z = 20 er rommet smalere mot sør (rommet R 41 m² ligger der)
  portal: [
    [5.4, 11.0],
    [-3.2, 11.83],
  ] as const, // portalåpningen (nord- og sørende), speilet om sceneaksen (84,5°)
  pillarFirst: 150, // søylene på galleriet: tolv stk. med ca. 21° mellomrom, fra 150° rundt vest til 20°
  pillarCount: 12,
  pillarStep: 20.95,
  aisleHalfWidth: 0.45,
};

const rad = (d: number) => (d * Math.PI) / 180;
/** Midtgangstrappene ved utgangene: ekstra bredde mot utgangen, og rekkverkets tykkelse og høyde over trinnene. */
export const EXIT_STAIR = { extra: 0.35, rail: 0.12, railH: 0.95 };
const polar = (r: number, deg: number, y = 0) => new THREE.Vector3(r * Math.cos(rad(deg)), y, r * Math.sin(rad(deg)));

/** Punkt i gangen opp til Origo (u på tvers, s langs aksen) i salens lokale koordinater. */
function gangPoint(u: number, y: number, s: number) {
  const p = gangToLocal(u, s);
  return new THREE.Vector3(p.x, y, p.z);
}

/** Høyden på den hvite takflata inne i kransen (r < ringR): svakt hvelvet opp mot midten. */
export function kransCeilingY(r: number) {
  const rim = SAL.ringY + SAL.kransH;
  return rim + (SAL.apex - rim) * (1 - Math.min(1, (r / SAL.ringR) ** 2));
}

/**
 * De blå sideveggene inn mot portalen: svakt buet som resten av salen, fra ringveggen (r = R der ringen
 * åpner seg) og glidende ut til portalen (r ≈ 12,25 m), så de stikker lite ut i salen. Radius for vinkel
 * `a` (grader) mellom ringåpningen og portalen, symmetrisk om sceneaksen.
 */
export function sideWallR(a: number) {
  const axis = (SAL.stageGap[0] + SAL.stageGap[1]) / 2;
  const [px, pz] = SAL.portal[0];
  const dP = axis - (Math.atan2(pz, px) * 180) / Math.PI; // portalen, målt fra sceneaksen
  const d0 = axis - SAL.opening[0];
  const t = Math.min(1, Math.max(0, (Math.abs(a - axis) - dP) / (d0 - dP)));
  return Math.hypot(px, pz) + (SAL.R - Math.hypot(px, pz)) * t;
}

/** Punkter (x, z) langs midtlinja i sideveggen fra vinkel a0 til a1. */
export function sideWallPts(a0: number, a1: number, n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / 1.5))): [number, number][] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / n;
    const r = sideWallR(a);
    return [r * Math.cos(rad(a)), r * Math.sin(rad(a))] as [number, number];
  });
}

/** Vinkelen (grader) til portalens nordre (0) og søndre (1) kant. */
export const portalAngle = (i: 0 | 1) => (Math.atan2(SAL.portal[i][1], SAL.portal[i][0]) * 180) / Math.PI;

/** Høyden på duken (kjeglen fra gesimsen opp til kransen) i avstand r fra sentrum (ringR ≤ r ≤ R). */
export function tentCeilingY(r: number) {
  const u = (SAL.R - 0.25 - r) / (SAL.R - 0.25 - SAL.ringR);
  return SAL.corniceTop + (SAL.ringY - SAL.corniceTop) * (u * 0.85 + 0.15 * Math.sin((u * Math.PI) / 2));
}

/**
 * Det konsertmodusen (storsalKonsert.ts) trenger fra salen: moving heads i lysriggen (åk og hode, ikke
 * slått sammen), parkannene på trussen foran høyttalerne, blinderne i trossa foran teppet, sceneteppet,
 * projektorlerretene og stolene (setene kan felles ned for dem som sitter). Alt i salens lokale koordinater.
 */
export interface SalRig {
  movers: THREE.Group[];
  pars: { pos: THREE.Vector3; dir: THREE.Vector3 }[];
  blinders: { pos: THREE.Vector3; dir: THREE.Vector3 }[];
  blinderMat: THREE.MeshStandardMaterial;
  /** Det selvlysende glasset i parkannene (felles for alle sju). */
  parLens: THREE.MeshStandardMaterial;
  /** De blå, selvlysende veggpanelene på hver side av scenen. */
  bluePanels: THREE.MeshStandardMaterial;
  drape: THREE.Mesh;
  projector: THREE.MeshStandardMaterial;
  seats: {
    mesh: THREE.InstancedMesh;
    /** Setet slått opp (som vanlig) og felt ned, per stol. */
    up: THREE.Matrix4[];
    down: THREE.Matrix4[];
    /** Stolens plass: vinkel (radianer), radius, gulvhøyden i raden, retningen den vender (yaw) og raden. */
    at: { th: number; rs: number; y: number; phi: number; row: number }[];
  };
  /** Scenegulvet (buen r = 9 m) og de små trappene ned på hver side: revyene skjuler dem og bygger ut scenen. */
  stage: THREE.Mesh;
  stageStairs: THREE.Mesh[];
  /** Den tekniske riggen (høyttalerne, trossene, åttekanten og infoskjermene): skjult i historien før den kom. */
  teknikk: THREE.Group;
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

export function buildStorsalen(): { group: THREE.Group; stations: Station[]; rig: SalRig } {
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

  let projectorMat: THREE.MeshStandardMaterial | null = null;
  // den tekniske riggen i én gruppe, så historien kan ta den bort (Storsalen før 1977 hadde ingen)
  const rigG = new THREE.Group();
  rigG.name = 'teknisk-rigg';
  const blinderFix: THREE.Object3D[] = [];
  let blinderMat: THREE.MeshStandardMaterial | null = null;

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
  // midtganger med tretrinn (to trinn per rad), bare der de grenser mot en amfiblokk. Trappene ved
  // utgangene ved siden av scenen er litt bredere og har et massivt, trappet rekkverk mot utgangen (bilde).
  const usedAisles = SAL.aisles.filter((a) => blocks.some(([b0, b1]) => a === b0 || a === b1 % 360));
  const deg = 180 / Math.PI;
  for (const a of usedAisles) {
    const steps = SAL.rows * 2;
    // utgangssida: +1 om utgangen ligger på større vinkler, −1 på mindre, 0 om trappa ligger mellom amfiblokker
    const side = SAL.exits.some(([e0]) => e0 === a) ? 1 : SAL.exits.some(([, e1]) => e1 === a) ? -1 : 0;
    // rekkverket trapper seg én gang per rad (to trinn), ikke for hvert trinn: start på hver kant
    let railFrom = { r: 0, lo: 0, hi: 0, t: 0 };
    for (let j = 0; j < steps; j++) {
      const r = SAL.parapetR + (j * (SAL.R - 0.5 - SAL.parapetR)) / steps;
      const rNext = j === steps - 1 ? SAL.R : SAL.parapetR + ((j + 1) * (SAL.R - 0.5 - SAL.parapetR)) / steps;
      const gd = gapDeg(r + 0.2);
      const ex = side ? (EXIT_STAIR.extra / (r + 0.2)) * deg : 0;
      const lo = a - gd - (side < 0 ? ex : 0);
      const hi = a + gd + (side > 0 ? ex : 0);
      const h = (SAL.gallery * (j + 1)) / steps;
      const m = new THREE.Mesh(sector(r, SAL.R, lo, hi, 0, h), [wood, navy]);
      m.receiveShadow = true;
      G.add(m);
      if (side && j % 2 === 0) railFrom = { r: j === 0 ? SAL.parapetR - 0.02 : r, lo, hi, t: (EXIT_STAIR.rail / (r + 0.2)) * deg };
      if (side && j % 2 === 1) {
        // rekkverket: en marineblå vegg fra gulvet som trapper seg med radene, ca. 0,95 m over det
        // øverste trinnet i raden (fem kanter nedover)
        // inntil det trinnet i raden som ligger lengst inn (kanten flytter seg litt med radien), så det ikke blir en sprekk
        const { r: r0, t } = railFrom;
        const h0 = Math.min(railFrom.hi, hi);
        const l0 = Math.max(railFrom.lo, lo);
        const rail = new THREE.Mesh(sector(r0, rNext, side > 0 ? h0 : l0 - t, side > 0 ? h0 + t : l0, 0, h + EXIT_STAIR.railH), [navyCap, navy]);
        rail.castShadow = rail.receiveShadow = true;
        G.add(rail);
      }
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
    // gangen under har galleribroen som tak; øverste teknikkplass står oppå, på gallerinivå
    const fr = SAL.boothFront;
    const yF = SAL.gallery;
    const techBlack = mat('#121316', { roughness: 0.75 });
    const screenMat = new THREE.MeshStandardMaterial({ color: '#0b1630', emissive: '#3d7bff', emissiveIntensity: 0.9, roughness: 0.3 });
    const exitSign = new THREE.MeshStandardMaterial({ color: '#0d3b1e', emissive: '#22c55e', emissiveIntensity: 1.2 });
    const inward = (a: number) => Math.atan2(-Math.cos(rad(a)), -Math.sin(rad(a))); // lokal +z mot sentrum
    /** Skjermer på et bord, vendt utover mot teknikerne (bort fra scenen). */
    const screens = (r: number, y: number, angles: number[], w = 0.6, h = 0.36) => {
      for (const a of angles) {
        const back = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, h + 0.04, 0.04), techBlack);
        back.position.copy(polar(r, a, y));
        back.rotation.y = inward(a) + Math.PI;
        back.rotation.x = -0.12;
        G.add(back);
        const scr = new THREE.Mesh(new THREE.PlaneGeometry(w, h), screenMat);
        scr.position.copy(polar(r + 0.025, a, y));
        scr.rotation.copy(back.rotation);
        G.add(scr);
        const foot = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.05), techBlack);
        foot.position.copy(polar(r - 0.02, a, y - h / 2 - 0.12));
        G.add(foot);
      }
    };

    // --- øverste nivå: galleribroen med et åpent teknikkbord langs kanten ---
    G.add(new THREE.Mesh(sector(fr, SAL.R, g0, g1, yF - 0.3, yF), [tierTop, techBlack])); // galleribro = tak over gangen
    G.add(new THREE.Mesh(sector(fr, fr + 0.15, g0, g1, yF - 0.45, yF), navy)); // kanten på broen
    {
      const d0 = g0 + 0.6;
      const d1 = g1 - 0.6;
      const fr = SAL.boothFront + 0.4; // bordet står litt inn på broen, teknikerne bak det
      G.add(new THREE.Mesh(sector(fr, fr + 0.08, d0, d1, yF, yF + 0.95), techBlack)); // front
      G.add(new THREE.Mesh(sector(fr + 0.08, fr + 0.62, d0, d1, yF, yF + 0.88), techBlack)); // bordkroppen
      G.add(new THREE.Mesh(sector(fr - 0.03, fr + 0.68, d0, d1, yF + 0.88, yF + 0.93), mat('#2b2420', { roughness: 0.35 }))); // bordplate
      // lys- og lydpult: skrå, svart flate med små lysende knapper
      for (const [a, wd] of [[263.5, 1.5], [272.5, 1.1]] as const) {
        const desk = new THREE.Mesh(new THREE.BoxGeometry(wd, 0.07, 0.5), techBlack);
        desk.position.copy(polar(fr + 0.4, a, yF + 0.97));
        desk.rotation.set(0, inward(a) + Math.PI, 0);
        desk.rotateX(0.18); // fremkanten (mot scenen) høyest, flaten vendt mot teknikerne bak
        G.add(desk);
        const lamps = new THREE.Mesh(new THREE.PlaneGeometry(wd * 0.85, 0.3), new THREE.MeshStandardMaterial({ color: '#141414', emissive: '#ff9a3c', emissiveIntensity: 0.35, roughness: 0.6 }));
        lamps.position.set(0, 0.036, 0);
        lamps.rotation.x = -Math.PI / 2;
        desk.add(lamps);
      }
    }

    // tynn, lav vegg bak det øverste nivået, mellom de to røde søylene bak broen (i pulthøyde, så
    // man kan stå bak og se over)
    {
      const ps = Array.from({ length: SAL.pillarCount }, (_, k) => SAL.pillarFirst + k * SAL.pillarStep).filter((a) => a > e0 - 3 && a < e1);
      if (ps.length >= 2) {
        const half = (0.21 / SAL.R) * (180 / Math.PI); // halve søylebredden
        G.add(new THREE.Mesh(sector(SAL.R - 0.04, SAL.R + 0.04, ps[0] + half, ps[ps.length - 1] - half, yF, yF + 0.95), navy));
      }
    }

    // --- nederste nivå: svart boks rett under, litt nærmere scenen og lavere ---
    {
      const [lr, ly] = SAL.boothLower;
      const top = ly + 1.05; // overkanten på brystningen
      // vegger mellom inngangen og midtgangstrappene på hver side (ingen luft mellom trapp og bås):
      // langs trinnene i rekkverkshøyde over trappa, og helt opp til brystningen der boksen står.
      // Inne i boksen er sideveggene tynne (stående inntil trappa) og boksen går helt ut til dem;
      // under boksgulvet er veggen full bredde. Til venstre (sett mot scenen, nord) er det en åpning
      // bakerst i sideveggen, rett ut på midtgangstrappa.
      const steps = SAL.rows * 2;
      const stepR = (j: number) => SAL.parapetR + (j * (SAL.R - 0.5 - SAL.parapetR)) / steps;
      const stepGd = (r: number) => {
        const j = Math.min(steps - 1, Math.max(0, Math.floor(((r - SAL.parapetR) * steps) / (SAL.R - 0.5 - SAL.parapetR))));
        return gapDeg(stepR(j) + 0.2);
      };
      const thin = 0.12; // tykkelsen på sideveggene inne i boksen
      const thinDeg = (r: number) => (thin / r) * (180 / Math.PI);
      /** Innsiden av de tynne sideveggene i avstand r (høyre/sør, venstre/nord). */
      const inner = (r: number) => [e0 + stepGd(r) + thinDeg(r), e1 - stepGd(r) - thinDeg(r)] as const;
      const door: [number, number] = [fr - 0.08 - 0.75, fr - 0.08]; // åpningen i venstre vegg (radielt)
      const [f0, f1] = inner(lr);
      G.add(new THREE.Mesh(sector(lr, lr + 0.1, f0, f1, ly - 0.3, top), techBlack)); // front
      G.add(new THREE.Mesh(sector(lr - 0.04, lr + 0.14, e0 + stepGd(lr), e1 - stepGd(lr), top, top + 0.05), wood)); // håndlist i tre
      const [k0, k1] = inner(fr - 0.01);
      G.add(new THREE.Mesh(sector(fr - 0.08, fr, k0, k1, ly, yF - 0.3), navy)); // bakvegg opp til broen
      for (let j = 0; j < steps; j++) {
        const ra = Math.max(stepR(j), r0 - 0.05);
        const rb = j === steps - 1 ? SAL.R : stepR(j + 1);
        if (rb <= ra) continue;
        const gd = gapDeg(stepR(j) + 0.2);
        const stair = (SAL.gallery * (j + 1)) / steps;
        // der boksen står (lr..fr)
        const ba = Math.max(ra, lr);
        const bb = Math.min(rb, fr);
        if (bb > ba) {
          const td = thinDeg(ba);
          G.add(new THREE.Mesh(sector(ba, bb, e0 + gd + td, e1 - gd - td, ly - 0.3, ly), techBlack)); // gulv (undersiden er taket over inngangen)
        }
        for (const [a0, a1, side] of [[e0 + gd, g0, 1], [g1, e1 - gd, -1]] as const) {
          // foran boksen: rekkverkshøyde over trappa
          if (ra < lr) G.add(new THREE.Mesh(sector(ra, Math.min(rb, lr), a0, a1, 0, Math.min(stair + 0.95, top)), navy));
          if (bb > ba) {
            // full bredde under boksgulvet, tynn vegg over
            G.add(new THREE.Mesh(sector(ba, bb, a0, a1, 0, ly - 0.3), navy));
            const ta = side === 1 ? a0 : a1 - thinDeg(ba);
            const tb = side === 1 ? a0 + thinDeg(ba) : a1;
            // venstre vegg: åpning (bare opp til gulvet) i door-spennet
            const cuts = side === -1 ? [ba, Math.max(ba, Math.min(bb, door[0])), Math.max(ba, Math.min(bb, door[1])), bb] : [ba, bb];
            for (let c = 0; c < cuts.length - 1; c++) {
              if (cuts[c + 1] <= cuts[c]) continue;
              const isDoor = cuts.length > 2 && c === 1;
              G.add(new THREE.Mesh(sector(cuts[c], cuts[c + 1], ta, tb, ly - 0.3, isDoor ? ly : top), navy));
            }
          }
          // bak boksen (under broen): full bredde opp til brystningen
          if (rb > fr) G.add(new THREE.Mesh(sector(Math.max(ra, fr), rb, a0, a1, 0, top), navy));
        }
      }
      G.add(new THREE.Mesh(sector(lr + 0.1, lr + 0.5, g0 + 1, g1 - 1, ly, ly + 0.78), techBlack)); // bord innenfor fronten
      G.add(new THREE.Mesh(sector(lr + 0.08, lr + 0.56, g0 + 1, g1 - 1, ly + 0.78, ly + 0.82), mat('#2b2420', { roughness: 0.35 })));
      screens(lr + 0.32, ly + 1.04, [264, 271], 0.5, 0.3);
      // utskiltet midt på fronten (som på bildet)
      const sign = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.04), exitSign);
      sign.position.copy(polar(lr - 0.02, (e0 + e1) / 2, ly + 0.15));
      sign.rotation.y = inward((e0 + e1) / 2);
      G.add(sign);
      // downlights i undersiden av boksen og broen, over trinnene og gangen inn
      const down = new THREE.MeshStandardMaterial({ color: '#2a2622', emissive: '#ffe0b0', emissiveIntensity: 1.6 });
      const discGeo = new THREE.CircleGeometry(0.07, 14);
      for (const [r, y, angles] of [
        [(lr + fr) / 2, ly - 0.302, [264, 271]],
        [fr + 0.9, yF - 0.302, [262, 268, 274]],
      ] as const) {
        for (const a of angles) {
          const d = new THREE.Mesh(discGeo, down);
          d.position.copy(polar(r, a, y));
          d.rotation.x = Math.PI / 2; // vender ned
          G.add(d);
        }
      }
    }

    // --- to store, svarte dører bakerst i gangen, mot gangen bak salen ---
    {
      const yD = -SAL.entranceDepth;
      const rD = SAL.R - 0.05;
      G.add(new THREE.Mesh(sector(rD, SAL.R + 0.15, g0, g1, yD, yF - 0.3), navy)); // veggen rundt dørene
      const mid = (g0 + g1) / 2;
      const span = ((rD - 0.02) * rad(g1 - g0 - 1.6)) / 2; // bredden på hver dør
      const hD = 2.8;
      const doorMat = mat('#0d0e11', { roughness: 0.45 });
      const steel = mat('#8a8d92', { roughness: 0.3, metalness: 0.85 });
      for (const s of [-1, 1]) {
        const a = mid + s * (((span / 2 + 0.01) / rD) * (180 / Math.PI));
        const door = new THREE.Mesh(new THREE.BoxGeometry(span - 0.02, hD, 0.07), doorMat);
        door.position.copy(polar(rD - 0.06, a, yD + hD / 2));
        door.rotation.y = inward(a);
        G.add(door);
        // panikkbeslag og dørkarm
        const bar = new THREE.Mesh(new THREE.BoxGeometry(span * 0.7, 0.05, 0.06), steel);
        bar.position.copy(polar(rD - 0.12, a, yD + 1.05));
        bar.rotation.y = inward(a);
        bar.translateX(s * -0.05);
        G.add(bar);
      }
      const frame = new THREE.Mesh(sector(rD - 0.12, rD, g0 + 0.3, g1 - 0.3, yD + hD, yD + hD + 0.1), steel);
      G.add(frame);
      const exitD = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.15, 0.04), exitSign);
      exitD.position.copy(polar(rD - 0.08, mid, yD + hD + 0.3));
      exitD.rotation.y = inward(mid);
      G.add(exitD);
    }
  }
  // stoler (instanser): teaterstoler med setet slått opp (som på bildet), rygg, og sorte armlener/ben
  // mellom stolene
  const seatGeo = new RoundedBoxGeometry(0.43, 0.12, 0.44, 2, 0.04);
  const backGeo = new RoundedBoxGeometry(0.43, 0.6, 0.1, 2, 0.04);
  const legGeo = new THREE.BoxGeometry(0.05, 0.68, 0.5);
  const seatPos: THREE.Matrix4[] = [];
  const seatDown: THREE.Matrix4[] = [];
  const seatAt: SalRig['seats']['at'] = [];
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
        put(seatDown, 0, -0.04, floorY + 0.42);
        seatAt.push({ th, rs, y: floorY, phi, row: i });
        put(backPos, 0, 0.22, floorY + 0.72);
        put(legPos, step * rs * 0.5, 0.08, floorY + 0.34);
        if (k === 0) put(legPos, -step * rs * 0.5, 0.08, floorY + 0.34);
      }
    }
  }
  const seatUnder = mat('#1a1719', { roughness: 0.8 }); // undersiden av de oppslåtte setene
  let seatMesh: THREE.InstancedMesh | null = null;
  for (const [geo, list, m] of [[seatGeo, seatPos, seatUnder], [backGeo, backPos, seatMat], [legGeo, legPos, black]] as const) {
    const im = new THREE.InstancedMesh(geo, m, list.length);
    list.forEach((mx, i) => im.setMatrixAt(i, mx));
    im.castShadow = true;
    G.add(im);
    seatMesh ??= im;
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
  // lite rekkverk på gallerikanten over utgangene: mellom den ytterste røde søylen og veggen ved scenetårnet,
  // og over det et projektorlerret (som på bildet fra salen)
  {
    const half = (0.21 / SAL.R) * (180 / Math.PI); // halve søylebredden
    const railMat = mat('#1d2130', { roughness: 0.4, metalness: 0.6 });
    const y0 = SAL.gallery;
    const yT = y0 + 0.95;
    const spans: [number, number][] = [
      [pAngles[pAngles.length - 1] - 360 + half, SAL.stageGap[0] - 2], // nord, over utgangen 17–41°
      [SAL.stageGap[1] + 2, pAngles[0] - half], // sør, over utgangen 128–154°
    ];
    const bars: THREE.Matrix4[] = [];
    const o = new THREE.Object3D();
    for (const [a0, a1] of spans) {
      G.add(new THREE.Mesh(sector(SAL.R - 0.06, SAL.R + 0.06, a0, a1, yT, yT + 0.06), wood)); // håndlist
      // ingen spiler: åtte runde, dreide søyler bærer håndlista, jevnt fordelt fra søylen til veggen
      const n = 7;
      const inset = (0.05 / SAL.R) * (180 / Math.PI);
      for (let k = 0; k <= n; k++) {
        const a = a0 + inset + ((a1 - a0 - 2 * inset) * k) / n;
        o.position.copy(polar(SAL.R, a, y0));
        o.rotation.set(0, -rad(a), 0);
        o.scale.set(1, 1, 1);
        o.updateMatrix();
        bars.push(o.matrix.clone());
      }
    }
    const h = yT - y0;
    const prof = [
      [0.0, 0],
      [0.06, 0],
      [0.06, 0.05],
      [0.04, 0.08],
      [0.032, h * 0.22],
      [0.048, h * 0.42],
      [0.03, h * 0.62],
      [0.026, h * 0.85],
      [0.045, h - 0.05],
      [0.05, h],
      [0.0, h],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const im = new THREE.InstancedMesh(new THREE.LatheGeometry(prof, 18), railMat, bars.length);
    bars.forEach((mx, i) => im.setMatrixAt(i, mx));
    im.castShadow = true;
    G.add(im);

    // projektorlerretene: 16:9 i svart ramme, hengt i wirer fra duken, rett foran gallerikanten
    const slide = T.projectorSlide();
    const screenMat = new THREE.MeshStandardMaterial({ map: slide, emissive: 0xffffff, emissiveMap: slide, emissiveIntensity: 0.75, roughness: 0.9 });
    projectorMat = screenMat;
    const frameMat = mat(0x0c0c0e, { roughness: 0.5 });
    const steel = mat(0x55585e, { roughness: 0.4, metalness: 0.8 });
    const sw = 3.0;
    const sh = sw * (9 / 16);
    const sy = yT + 0.25 + sh / 2;
    const sr = SAL.R - 0.45;
    for (const [a0, a1] of spans) {
      const a = (a0 + a1) / 2;
      const yaw = Math.atan2(-Math.cos(rad(a)), -Math.sin(rad(a))); // vender inn mot salen
      const scr = new THREE.Group();
      const fr = new THREE.Mesh(new THREE.BoxGeometry(sw + 0.12, sh + 0.12, 0.06), frameMat);
      fr.castShadow = true;
      const face = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), screenMat);
      face.position.z = 0.032;
      const valance = new THREE.Mesh(new THREE.BoxGeometry(sw + 0.2, 0.14, 0.14), frameMat); // kassetten øverst
      valance.position.y = sh / 2 + 0.13;
      scr.add(fr, face, valance);
      for (const dx of [-sw / 2 + 0.2, sw / 2 - 0.2]) {
        const top = tentCeilingY(sr);
        const len = top - (sy + sh / 2 + 0.2);
        const c = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, len, 4), steel);
        c.position.set(dx, sh / 2 + 0.2 + len / 2, 0);
        scr.add(c);
      }
      scr.position.copy(polar(sr, a, sy));
      scr.rotation.y = yaw;
      rigG.add(scr); // teknikk: skjult i historien sammen med riggen
    }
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
    // endeveggene der galleriet slutter ved scenen: svarte, så de ikke skiller seg ut
    const endWall = mat('#111114', { roughness: 0.9 });
    for (const a of [gA0, gA1]) {
      const p0 = polar(SAL.R, a);
      const p1 = polar(ro, a);
      const w = wallSeg([p0.x, p0.z], [p1.x, p1.z], SAL.gallery, SAL.corniceTop, endWall, 0.25);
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
  // taket: duken går som en kjegle fra gesimsen opp til kransen
  const prof: THREE.Vector2[] = [];
  const N = 30;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const r = SAL.R - 0.25 + (SAL.ringR - (SAL.R - 0.25)) * u;
    const y = SAL.corniceTop + (SAL.ringY - SAL.corniceTop) * (u * 0.85 + 0.15 * Math.sin((u * Math.PI) / 2));
    prof.push(new THREE.Vector2(r, y));
  }
  const ceilTex = T.tentStripes(28);
  const ceiling = new THREE.Mesh(
    new THREE.LatheGeometry(prof, 140),
    new THREE.MeshStandardMaterial({ map: ceilTex, roughness: 0.85, side: THREE.DoubleSide }),
  );
  ceiling.receiveShadow = true;
  G.add(ceiling);
  // kransen (etter bilde fra salen): et rundt, loddrett bånd med mørkerød meander på krem, en list nederst,
  // tagget kant øverst og små spotter langs innsiden; inni er taket hvitt og svakt hvelvet
  {
    const R = SAL.ringR;
    const y0 = SAL.ringY;
    const y1 = y0 + SAL.kransH;
    const bandTex = T.kransBand();
    bandTex.repeat.set(7, 1);
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(R, R, SAL.kransH, 140, 1, true),
      new THREE.MeshStandardMaterial({ map: bandTex, roughness: 0.6, side: THREE.DoubleSide }),
    );
    band.position.y = (y0 + y1) / 2;
    G.add(band);
    // listen nederst, der duken møter båndet
    const lip = new THREE.Mesh(new THREE.TorusGeometry(R - 0.02, 0.07, 8, 140), cream);
    lip.rotation.x = Math.PI / 2;
    lip.position.y = y0 + 0.02;
    G.add(lip);
    // tagget kant øverst: blokker på innsiden av båndet
    const teeth = 56;
    const tooth = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.24, 0.32), cream, teeth);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    for (let i = 0; i < teeth; i++) {
      const a = (i / teeth) * Math.PI * 2;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a);
      m.compose(new THREE.Vector3((R - 0.09) * Math.cos(a), y1 - 0.05, (R - 0.09) * Math.sin(a)), q, new THREE.Vector3(1, 1, 1));
      tooth.setMatrixAt(i, m);
    }
    G.add(tooth);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.2, R, 0.08, 140, 1, true), mat(T.PAL.cream, { roughness: 0.6, side: THREE.DoubleSide }));
    rim.position.y = y1 - 0.18;
    G.add(rim);
    // spotter langs innsiden øverst, rettet ned i salen
    const spots = 14;
    const spot = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 0.26, 0.2), mat(0x15161a, { roughness: 0.5, metalness: 0.4 }), spots);
    for (let i = 0; i < spots; i++) {
      const a = ((i + 0.5) / spots) * Math.PI * 2;
      q.setFromEuler(new THREE.Euler(0, -a, 0.35));
      m.compose(new THREE.Vector3((R - 0.4) * Math.cos(a), y1 - 0.42, (R - 0.4) * Math.sin(a)), q, new THREE.Vector3(1, 1, 1));
      spot.setMatrixAt(i, m);
    }
    G.add(spot);
    // den hvite takflata
    const dome: THREE.Vector2[] = [];
    for (let i = 0; i <= 16; i++) {
      const r = R * (1 - i / 16);
      dome.push(new THREE.Vector2(Math.max(r, 0.001), kransCeilingY(r)));
    }
    const white = new THREE.Mesh(new THREE.LatheGeometry(dome, 96), mat('#ecebe6', { roughness: 0.9, side: THREE.DoubleSide }));
    white.receiveShadow = true;
    G.add(white);
  }

  // ---------- Scenen ----------
  // Plan 2: scenekanten er en bue (r ≈ 9 m) mellom de to sideveggene, som buer svakt inn mot portalen
  // (ca. 8,6 m), og bak portalen ligger scenerommet (x −4,0 … 8,8). Det går helt bak til
  // Knausgangen (z ≈ 26,1, NB plan 2) og er smalere mot sør bakerst; mellomteppet med lerretet står
  // ved z ≈ 19,7, med baksceneområdet bak.
  const sx = SAL.stageX;
  const [pN, pS] = SAL.portal;
  const aPN = portalAngle(0);
  const aPS = portalAngle(1);
  // Helt ytterst går scenen ned i trapper mot hver side (tangentielt, bort fra sceneaksen), innenfor
  // de blå veggene. Selve scenekanten (buen) stopper der trappene begynner.
  const aEdge0 = SAL.stageGap[0] + gapDeg(SAL.stageFrontR) * 1.1; // ikke inn i midtgangstrappene
  const aEdge1 = SAL.stageGap[1] - gapDeg(SAL.stageFrontR) * 1.1;
  const stairLen = 1.2; // tre trinn à 0,4 m
  const stairDeg = (stairLen / (SAL.stageFrontR + 0.7)) * (180 / Math.PI);
  const aArc0 = aEdge0 + stairDeg;
  const aArc1 = aEdge1 - stairDeg;
  /** Der strålen fra sentrum i vinkel a treffer midtlinja i den blå sideveggen. */
  const toWall = (a: number): [number, number] => [sideWallR(a) * Math.cos(rad(a)), sideWallR(a) * Math.sin(rad(a))];
  const stagePts: [number, number][] = [];
  for (let i = 0; i <= 32; i++) {
    const a = rad(aArc0 + ((aArc1 - aArc0) * i) / 32);
    stagePts.push([SAL.stageFrontR * Math.cos(a), SAL.stageFrontR * Math.sin(a)]);
  }
  const [nz, nx] = SAL.stageNarrow;
  stagePts.push(...sideWallPts(aArc1, aPS), [sx[0], pS[1]], [sx[0], nz], [nx, nz], [nx, SAL.stageBack], [sx[1], SAL.stageBack], [sx[1], pN[1]], ...sideWallPts(aPN, aArc0));
  const ss = new THREE.Shape(stagePts.map(([x, z]) => new THREE.Vector2(x, -z)));
  const sg = new THREE.ExtrudeGeometry(ss, { depth: SAL.stageHeight, bevelEnabled: false, curveSegments: 1 });
  sg.rotateX(-Math.PI / 2);
  const skirt = T.stageSkirt();
  skirt.repeat.set(0.5, 1);
  const stageMats = [mat(0x0c0c0e, { roughness: 0.6 }), mat(0xffffff, { map: skirt, roughness: 0.7 })];
  const stage = new THREE.Mesh(sg, stageMats);
  stage.castShadow = stage.receiveShadow = true;
  stage.name = 'scenegulv'; // ikke slått sammen: revyene (revy.ts) bytter den ut med en utbygd scene
  G.add(stage);
  const stageStairs: THREE.Mesh[] = [];
  // trapper i samme utførelse som scenen (svart topp, rødt skjørt med meander nederst): hvert trinn er
  // en ringsektor fra scenekanten og ut til den blå veggen
  const stepGeo = (b0: number, b1: number, h: number) => {
    const pts: [number, number][] = [];
    for (let i = 0; i <= 4; i++) {
      const a = rad(b0 + ((b1 - b0) * i) / 4);
      pts.push([SAL.stageFrontR * Math.cos(a), SAL.stageFrontR * Math.sin(a)]);
    }
    pts.push(toWall(b1), toWall((b0 + b1) / 2), toWall(b0));
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z))), { depth: h, bevelEnabled: false, curveSegments: 1 });
    g.rotateX(-Math.PI / 2);
    return g;
  };
  for (let k = 0; k < 3; k++) {
    const h = (SAL.stageHeight * (k + 1)) / 3;
    const d = (stairDeg * k) / 3; // nederste trinn lengst ut mot siden
    for (const g of [stepGeo(aEdge0 + d, aArc0, h), stepGeo(aArc1, aEdge1 - d, h)]) {
      const st = new THREE.Mesh(g, stageMats);
      st.castShadow = st.receiveShadow = true;
      G.add(st);
      stageStairs.push(st);
    }
  }
  // line arrays (samme som i Dødens dal, men mindre) på hver side av portalen, like innenfor sideveggene
  // inn mot scenen og fri av frisen bak. Hengt i kjettinger fra taket (ca. 7,6 m her) og rettet ut mot salen.
  {
    const ceilAt = tentCeilingY;
    const spots: [number, number, number, number][] = [
      [5.62, 8.35, 1.0, -4.0], // nord: posisjon og punktet den peker mot
      [-3.79, 9.31, 1.0, -4.0], // sør (speilet om sceneaksen)
    ];
    rigG.add(
      buildLineArrays(
        spots.map(([x, z, tx, tz]) => ({ x, y: ceilAt(Math.hypot(x, z)) - 0.05, z, yaw: aimYaw(x, z, tx, tz) })),
        { scale: 0.65, drop: 0.9, fields: 2 }, // to grillfelt per kasse, så hengen ser mindre ut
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
  // bakveggen mot Knausgangen, med den svarte dobbeltdøra fra gangbroen (wingPlan2.ts). Døra ligger på
  // platånivå i Knausgangen, så bak scenen er det en repos og en kort trapp ned til scenegulvet.
  const door = {
    x0: SCENE_DOOR.x0 - SAL_ORIGIN.x,
    x1: SCENE_DOOR.x1 - SAL_ORIGIN.x,
    yb: WING2.floor + WING2.plateau - SAL_ORIGIN.y,
  };
  const doorTop = door.yb + SCENE_DOOR.h;
  const sb = SAL.stageBack;
  G.add(wallSeg([nx, sb], [door.x0, sb], 0, H, dark));
  G.add(wallSeg([door.x1, sb], [sx[1], sb], 0, H, dark));
  G.add(wallSeg([door.x0, sb], [door.x1, sb], 0, door.yb, dark));
  G.add(wallSeg([door.x0, sb], [door.x1, sb], doorTop, H, dark));
  {
    const doorMat = mat('#121214', { roughness: 0.45, metalness: 0.25 });
    const steel = mat('#a7aaad', { roughness: 0.3, metalness: 0.8 });
    const stepMat = mat(0x0c0c0e, { roughness: 0.6 });
    const bx = (m: THREE.Material, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), m);
      b.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      b.castShadow = b.receiveShadow = true;
      G.add(b);
    };
    const zf = sb - 0.125; // veggens forside (mot scenen)
    const mid = (door.x0 + door.x1) / 2;
    for (const [xa, xb] of [
      [door.x0 + 0.01, mid - 0.006],
      [mid + 0.006, door.x1 - 0.01],
    ]) {
      bx(doorMat, xa, door.yb + 0.01, zf + 0.02, xb, doorTop - 0.01, zf + 0.08);
      bx(steel, xa + 0.1, door.yb + 1.0, zf - 0.03, xb - 0.1, door.yb + 1.05, zf + 0.02);
    }
    // repos foran døra og trapp ned til scenen (fem opptrinn)
    const lz = zf - 1.2;
    bx(stepMat, door.x0 - 0.25, SAL.stageHeight, lz, door.x1 + 0.25, door.yb, zf);
    const rise = (door.yb - SAL.stageHeight) / 5;
    for (let k = 0; k < 4; k++) bx(stepMat, door.x0 - 0.25, SAL.stageHeight, lz - (k + 1) * 0.3, door.x1 + 0.25, door.yb - (k + 1) * rise, lz - k * 0.3);
    // trinnkanter som hvit tape, så trappa synes i mørket
    const tape = mat('#e9e6df', { roughness: 0.7 });
    for (let k = 0; k <= 4; k++) bx(tape, door.x0 - 0.25, door.yb - k * rise, lz - k * 0.3 - 0.04, door.x1 + 0.25, door.yb - k * rise + 0.004, lz - k * 0.3);
  }
  G.add(wallSeg([pN[0], pN[1]], [sx[1], pN[1]], 0, H, dark)); // portalvegg nord for åpningen
  G.add(wallSeg([pS[0], pS[1]], [sx[0], pS[1]], 0, H, dark)); // og sør
  {
    // over portalen: rett vegg langs korden mellom portalhjørnene. Midt på ligger korden nesten på frisen
    // (r ≈ 11,47 mot 11,45), så veggen skyves inn mot scenen; ellers stikker den ut som en svart boks i frisen.
    const ux = pS[0] - pN[0];
    const uz = pS[1] - pN[1];
    const ul = Math.hypot(ux, uz);
    const off = 0.125 + 0.1; // halve tykkelsen + klaring
    const nx2 = (uz / ul) * off; // normalen inn mot scenen (bort fra salens sentrum)
    const nz2 = (-ux / ul) * off;
    const sgn = Math.sign(nx2 * (pN[0] + pS[0]) + nz2 * (pN[1] + pS[1])) || 1;
    G.add(wallSeg([pN[0] + sgn * nx2, pN[1] + sgn * nz2], [pS[0] + sgn * nx2, pS[1] + sgn * nz2], portalTop, H, dark));
  }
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
    [-0.4, 25.2, 1.6, 0.8],
  ]) {
    const fc = new THREE.Mesh(new THREE.BoxGeometry(w, 0.9, d), black);
    fc.position.set(x, SAL.stageHeight + 0.45, z);
    G.add(fc);
  }
  // sideveggene inn mot portalen med blå lyspaneler (som på bildene): svakt buet som resten av salen,
  // fra ringveggen og ut til portalen
  const blueTex = T.bluePanel();
  const panelMat = new THREE.MeshStandardMaterial({ map: blueTex, emissive: 0xffffff, emissiveMap: blueTex, emissiveIntensity: 0.9, roughness: 0.7 });
  for (const [a0, a1] of [
    [SAL.opening[0], aPN],
    [aPS, SAL.opening[1]],
  ]) {
    const mid = sideWallPts(a0, a1, 24);
    const inner = mid.map(([x, z]) => [x * (1 - 0.15 / Math.hypot(x, z)), z * (1 - 0.15 / Math.hypot(x, z))] as [number, number]);
    const outer = mid.map(([x, z]) => [x * (1 + 0.15 / Math.hypot(x, z)), z * (1 + 0.15 / Math.hypot(x, z))] as [number, number]).reverse();
    const wg = new THREE.ExtrudeGeometry(new THREE.Shape([...inner, ...outer].map(([x, z]) => new THREE.Vector2(x, -z))), { depth: SAL.pillarTop, bevelEnabled: false, curveSegments: 1 });
    wg.rotateX(-Math.PI / 2);
    // lysgradienten i panelene går fra gulvet til toppen
    const pos = wg.attributes.position;
    const uv = wg.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, pos.getY(i) / SAL.pillarTop);
    const w = new THREE.Mesh(wg, panelMat);
    w.castShadow = w.receiveShadow = true;
    G.add(w);
  }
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
  // sceneteppet: mørkerød fløyel som henger helt ned til scenegulvet bak portalen og skjuler alt bak,
  // med en krem firkantbølge like over nederkanten (som på bildet). Mellom teppet og portalen henger
  // en trosse med fire blindere (2×2-lys) jevnt fordelt, vendt ut mot salen.
  {
    const p0 = new THREE.Vector2(pN[0], pN[1]);
    const p1 = new THREE.Vector2(pS[0], pS[1]);
    const dir = p1.clone().sub(p0);
    const span = dir.length();
    dir.normalize();
    const nrm = new THREE.Vector2(dir.y, -dir.x); // inn mot scenen
    const yaw = -Math.atan2(dir.y, dir.x);
    const at = (u: number, back: number) => p0.clone().addScaledVector(dir, u).addScaledVector(nrm, back);

    // teppet
    const W = span + 0.6;
    const back = 1.1;
    const y0 = SAL.stageHeight + 0.01;
    const y1 = portalTop + 0.4;
    const tex = T.stageCurtain();
    tex.repeat.set(W / 2, 1);
    const nu = 260;
    const nv = 8;
    const pos: number[] = [];
    const uvs: number[] = [];
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const s = (i / nu) * W - 0.3;
        const x = s / 0.3; // folder ca. hver 0,3 m, litt ujevne
        const off = 0.055 * Math.sin(x * Math.PI * 2) + 0.02 * Math.sin(x * 1.7 + 1.3) + 0.015 * Math.sin(x * 4.3);
        const p = at(s, back + off);
        pos.push(p.x, y0 + ((y1 - y0) * j) / nv, p.y);
        uvs.push(i / nu, j / nv);
      }
    const idx: number[] = [];
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = j * (nu + 1) + i;
        const b = a + nu + 1;
        idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    cg.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    cg.setIndex(idx);
    cg.computeVertexNormals();
    const velvet = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: tex,
      roughness: 0.85,
      sheen: 1,
      sheenColor: new THREE.Color('#c23a50'),
      sheenRoughness: 0.5,
      side: THREE.DoubleSide,
    });
    const drape = new THREE.Mesh(cg, velvet);
    drape.receiveShadow = true;
    drape.name = 'sceneteppe';
    drape.userData.konsert = 'skjules'; // ikke slått sammen: teppet går opp i konsertmodus
    G.add(drape);

    // trossen med blinderne
    const tY = portalTop - 0.05;
    const tr = truss(span - 0.2, 0, null);
    const mid = at(span / 2, 0.5);
    tr.position.set(mid.x, tY, mid.y);
    tr.rotation.y = yaw;
    rigG.add(tr);
    const cable = new THREE.CylinderGeometry(0.008, 0.008, H - tY, 4);
    const steel = mat(0x55585e, { roughness: 0.4, metalness: 0.8 });
    for (const u of [0.15, 0.85]) {
      const c = new THREE.Mesh(cable, steel);
      const p = at(span * u, 0.5);
      c.position.set(p.x, (tY + H) / 2, p.y);
      rigG.add(c);
    }
    const housing = mat(0x141518, { roughness: 0.45, metalness: 0.5 });
    const lamp = new THREE.MeshStandardMaterial({ color: 0x2a2620, emissive: 0xffd9a0, emissiveIntensity: 0.25, roughness: 0.2, metalness: 0.3 });
    blinderMat = lamp;
    const cellGeo = new THREE.CircleGeometry(0.1, 20);
    const boxGeo = new THREE.BoxGeometry(0.56, 0.56, 0.22);
    const len = span - 0.2;
    for (let k = 0; k < 4; k++) {
      const f = new THREE.Group();
      f.add(new THREE.Mesh(boxGeo, housing));
      for (const [cx, cy] of [[-0.135, 0.135], [0.135, 0.135], [-0.135, -0.135], [0.135, -0.135]]) {
        const cell = new THREE.Mesh(cellGeo, lamp);
        cell.position.set(cx, cy, 0.112);
        f.add(cell);
      }
      const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.04, 0.05), housing);
      yoke.position.y = 0.36;
      f.add(yoke);
      for (const sx2 of [-0.31, 0.31]) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.36, 0.05), housing);
        arm.position.set(sx2, 0.18, 0);
        f.add(arm);
      }
      f.position.set(-len / 2 + ((k + 0.5) * len) / 4, -0.16 - 0.4, 0);
      f.rotation.x = 0.22; // litt ned mot salen
      tr.add(f);
      blinderFix.push(f);
    }
  }

  // ---------- Riggen ----------
  const stageAim = new THREE.Vector3(2.2, SAL.stageHeight, 12.5);
  const AXIS = (SAL.stageGap[0] + SAL.stageGap[1]) / 2; // sceneaksen (84,5°)
  /** Punkt på sceneaksen: `along` ut fra sentrum, `side` på tvers (positiv mot nord, +x). */
  const onAxis = (along: number, side: number, y: number) =>
    polar(along, AXIS, y).add(polar(side, AXIS - 90));
  // Den åttekantede riggen under kransen: én rett side mot scenen. Ingen lamper på den sida eller de to
  // skrå sidene ved siden av; én moving head på hver av de to neste sidene på hver kant, og to på den
  // bakerste sida (over båset). Rettet mot ulike punkter på scenen, så strålene krysser.
  const rigHeads: [number, number][] = [[2, 0], [3, 0], [4, -1.0], [4, 1.0], [5, 0], [6, 0]];
  const octo = buildOctoRig({
      apothem: 5.0,
      y: 8.6,
      facing: AXIS,
      heads: rigHeads,
      aims: [
        onAxis(10.5, 2.6, SAL.stageHeight), // side 2 (sør): på skrå over til nordsiden
        onAxis(12.0, 1.2, SAL.stageHeight),
        onAxis(13.5, 0.8, SAL.stageHeight), // bakerste side, sørlige lampe
        onAxis(13.5, -0.8, SAL.stageHeight), // og den nordlige
        onAxis(12.0, -1.2, SAL.stageHeight),
        onAxis(10.5, -2.6, SAL.stageHeight), // side 6 (nord): over til sørsiden
      ],
      ceilingAt: (r) => (r < SAL.ringR ? kransCeilingY(r) : tentCeilingY(r)),
  });
  rigG.add(octo);
  // Den rette trussen foran høyttalerne: på tvers av sceneaksen, litt ut fra scenen
  {
    const len = 11;
    const along = 7.6;
    const y = 7.55;
    const tr = truss(len, 7, stageAim);
    tr.position.copy(onAxis(along, 0, y));
    tr.rotation.y = rad(90 - AXIS); // trussens lokale x på tvers av sceneaksen
    rigG.add(tr);
    const cable = new THREE.CylinderGeometry(0.008, 0.008, 1, 4);
    for (const s of [-len / 2 + 0.4, len / 2 - 0.4]) {
      const p = onAxis(along, s, y);
      const top = tentCeilingY(Math.hypot(p.x, p.z));
      const c = new THREE.Mesh(cable, black);
      c.scale.y = top - y;
      c.position.set(p.x, (top + y) / 2, p.z);
      rigG.add(c);
    }
  }
  G.add(rigG);
  G.updateMatrixWorld(true);
  G.traverse((obj) => {
    const aim = obj.userData.aim as THREE.Vector3 | undefined;
    if (!aim) return;
    const wp = obj.getWorldPosition(new THREE.Vector3());
    const local = G.worldToLocal(wp.clone());
    const dir = aim.clone().sub(local).normalize();
    obj.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
  });
  // konsertmodusen: parkannene (linsen under hver lampe på trussen foran høyttalerne) og blinderne
  G.updateMatrixWorld(true);
  const pars: SalRig['pars'] = [];
  let parLens: THREE.MeshStandardMaterial | null = null;
  G.traverse((obj) => {
    const aim = obj.userData.aim as THREE.Vector3 | undefined;
    if (!aim) return;
    const pos = G.worldToLocal(obj.localToWorld(new THREE.Vector3(0, -0.21, 0)));
    obj.traverse((m) => {
      const mm = (m as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (mm && (m as THREE.Mesh).geometry.type === 'CircleGeometry') parLens = mm;
    });
    pars.push({ pos, dir: aim.clone().sub(pos).normalize() });
  });
  const blinders = blinderFix.map((f) => {
    const pos = G.worldToLocal(f.localToWorld(new THREE.Vector3(0, 0, 0.12)));
    const q = f.getWorldQuaternion(new THREE.Quaternion());
    return { pos, dir: new THREE.Vector3(0, 0, 1).applyQuaternion(q) };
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
  const galleryWarm = new THREE.PointLight(0xffc98a, 14, 0, 2);
  galleryWarm.position.set(0, 5.5, -9);
  lights.add(galleryWarm);
  G.add(lights);

  // ---------- Kamerastasjoner (lokale koordinater) ----------
  const stations: Station[] = [
    { name: 'Galleriet', position: new THREE.Vector3(5.2, 5.0, -8.9), target: new THREE.Vector3(2.2, 2.0, 9.0) },
    { name: 'Sidegalleriet', position: new THREE.Vector3(9.0, 4.9, 4.6), target: new THREE.Vector3(-3.5, 2.2, -1.5) },
    // bak teknikkbordet på det øverste nivået over inngangen, ut over salen mot scenen
    { name: 'Teknikken', position: polar(10.95, 271, SAL.gallery + 1.7), target: new THREE.Vector3(1.6, 2.4, 8.5) },
    { name: 'Gulvet', position: new THREE.Vector3(0.4, 1.65, -3.6), target: new THREE.Vector3(2.0, 3.2, 12) },
    // rett opp i kransen midt i taket (kontrollene tillater ikke helt loddrett, så litt på skrå mot scenen)
    { name: 'Kransen', position: new THREE.Vector3(0, 1.7, -2.0), target: new THREE.Vector3(0, SAL.apex, 0) },
    { name: 'Scenen', position: new THREE.Vector3(2.2, 2.8, 10.8), target: new THREE.Vector3(0, 3.6, -8) },
    { name: 'Rundhallen', position: new THREE.Vector3(-0.9, -3.75, -9.4), target: new THREE.Vector3(0.1, -4.3, 2.5) }, // fra inngangen mot Rundbaren
    { name: 'Ryttergangen', position: gangPoint(0, -3.85, 12.4), target: gangPoint(0, -2.75, 27.5) },
  ];
  // alt utenom Rundhallen-delen i én gruppe («salen»), slått sammen for færre tegnekall
  const salen = new THREE.Group();
  salen.name = 'salen';
  for (const c of [...G.children]) if (c.name !== 'rundhallen') salen.add(c);
  G.add(salen);
  const movers = octo.userData.movers as THREE.Group[];
  mergeStatic(salen, [...movers, stage, ...stageStairs, rigG]);
  mergeStatic(rigG, movers); // riggen slås sammen for seg, så den kan skjules
  const rig: SalRig = {
    movers,
    pars,
    blinders,
    blinderMat: blinderMat!,
    parLens: parLens!,
    bluePanels: panelMat,
    drape: salen.getObjectByName('sceneteppe') as THREE.Mesh,
    projector: projectorMat!,
    seats: { mesh: seatMesh!, up: seatPos, down: seatDown, at: seatAt },
    stage,
    stageStairs,
    teknikk: rigG,
  };
  return { group: G, stations, rig };
}
