import * as THREE from 'three';
import { beamGeometry, beamMaterial } from './beams';
import { mergeStatic } from './merge';
import { EXIT_STAIR, portalAngle, SAL, sideWallPts, sideWallR, type SalRig } from './storsalen';

/*
 * UKErevyen i Storsalen: scenografien slik den var bygd under en tidligere UKE, lagt oppå salen. Bare
 * kulissene byttes ut; høyttalerne, den åttekantede riggen, trussen foran høyttalerne, blindertrossa og
 * veggene står som de er.
 *
 * Felles for revyene (slik UKA bygger hvert år):
 *  - Scenen bygges ut så kanten buler ut mot salen (i stedet for buen r = 9 m rundt salens sentrum, som
 *    buler inn mot scenen). Det gamle scenegulvet og trappene ned på sidene skjules.
 *  - Trapper på hver side går fra scenen opp til et lite platå over utgangsdørene (dørene står fri under).
 *
 * Alt i salens lokale koordinater (origo midt i salen på gulvnivå, +z mot scenen, +x mot nord). Kulissene
 * tegnes i sceneaksens system: `along` ut fra sentrum langs sceneaksen, `side` på tvers (positiv mot nord,
 * til venstre sett fra salen), og speiles om aksen.
 */

export interface RevyDef {
  id: string;
  name: string;
  uka: string;
}

/** Revyene som kan velges, nyeste først. */
export const REVYER: RevyDef[] = [{ id: 'chaerrity', name: 'Chærrity', uka: 'UKA-25' }];

type P = [number, number];
const rad = (d: number) => (d * Math.PI) / 180;
const AXIS = (SAL.stageGap[0] + SAL.stageGap[1]) / 2; // sceneaksen, 84,5°
const AX: P = [Math.cos(rad(AXIS)), Math.sin(rad(AXIS))];
const SD: P = [AX[1], -AX[0]]; // på tvers, mot nord
/** Punkt `along` ut langs sceneaksen og `side` på tvers (positiv mot nord). */
const ax = (along: number, side: number): P => [along * AX[0] + side * SD[0], along * AX[1] + side * SD[1]];
const toAx = (p: P): P => [p[0] * AX[0] + p[1] * AX[1], p[0] * SD[0] + p[1] * SD[1]];
/** Speilet om sceneaksen (nord <-> sør). */
const mirror = (p: P): P => {
  const [a, s] = toAx(p);
  return ax(a, -s);
};
const polar = (r: number, a: number): P => [r * Math.cos(rad(a)), r * Math.sin(rad(a))];
/** Dreiing som legger lokal +z langs sceneaksen (og lokal +x mot nord). */
const YAW_AX = Math.atan2(AX[0], AX[1]);

// ---------------------------------------------------------------------------------------------------
// Tegnehjelp

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function tex(c: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

function rng(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Farge- og lyskart tegnet med samme funksjon (`em` = lyskartet: det som lyser av seg selv). */
function painted(w: number, h: number, draw: (g: CanvasRenderingContext2D, em: boolean) => void) {
  const [c, g] = canvas(w, h);
  draw(g, false);
  const [ce, ge] = canvas(w, h);
  draw(ge, true);
  return { map: tex(c), em: tex(ce) };
}

function glowMat(p: { map: THREE.Texture; em: THREE.Texture }, ei = 1, opts: THREE.MeshStandardMaterialParameters = {}) {
  return new THREE.MeshStandardMaterial({ map: p.map, emissive: 0xffffff, emissiveMap: p.em, emissiveIntensity: ei, roughness: 0.6, ...opts });
}

function mat(color: THREE.ColorRepresentation, opts: THREE.MeshStandardMaterialParameters = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...opts });
}

// ---------------------------------------------------------------------------------------------------
// Geometrihjelp

/** Loddrett prisme med grunnflate `pts` (x, z) fra y0 til y1. Materialgrupper: 0 topp/bunn, 1 sider. */
function prism(pts: P[], y0: number, y1: number) {
  const s = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
  const g = new THREE.ExtrudeGeometry(s, { depth: y1 - y0, bevelEnabled: false, curveSegments: 1 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0, 0);
  return g;
}

function arcPts(r: number, a0: number, a1: number): P[] {
  const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / 1.2));
  return Array.from({ length: n + 1 }, (_, i) => polar(r, a0 + ((a1 - a0) * i) / n));
}

/**
 * Loddrett bånd langs en polylinje (fronten på scenen, trappene og platåene), litt inn mot salens sentrum.
 * u = lengde i meter langs båndet, v = 0 nederst og 1 øverst.
 */
function ribbon(pts: P[], y0: number, y1: number, m: THREE.Material, inset = 0.012) {
  const q = pts.map(([x, z]) => {
    const r = Math.hypot(x, z);
    return [x * (1 - inset / r), z * (1 - inset / r)] as P;
  });
  const pos: number[] = [];
  const uv: number[] = [];
  let s = 0;
  q.forEach((p, i) => {
    if (i) s += Math.hypot(p[0] - q[i - 1][0], p[1] - q[i - 1][1]);
    pos.push(p[0], y0, p[1], p[0], y1, p[1]);
    uv.push(s, 0, s, 1);
  });
  const idx: number[] = [];
  for (let i = 0; i < q.length - 1; i++) {
    const a = i * 2;
    idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return new THREE.Mesh(g, m);
}

/** Boks i sceneaksens system: along a0..a1, side s0..s1, høyde y0..y1. */
function axBox(a0: number, a1: number, s0: number, s1: number, y0: number, y1: number, m: THREE.Material | THREE.Material[]) {
  const b = new THREE.Mesh(new THREE.BoxGeometry(s1 - s0, y1 - y0, a1 - a0), m);
  const c = ax((a0 + a1) / 2, (s0 + s1) / 2);
  b.position.set(c[0], (y0 + y1) / 2, c[1]);
  b.rotation.y = YAW_AX;
  b.castShadow = b.receiveShadow = true;
  return b;
}

/** Flate på tvers av sceneaksen, vendt mot salen (u øker mot høyre sett fra salen, dvs. mot sør). */
function axPlane(along: number, s0: number, s1: number, y0: number, y1: number, m: THREE.Material) {
  const p = new THREE.Mesh(new THREE.PlaneGeometry(s1 - s0, y1 - y0), m);
  const c = ax(along, (s0 + s1) / 2);
  p.position.set(c[0], (y0 + y1) / 2, c[1]);
  p.rotation.y = YAW_AX + Math.PI;
  return p;
}

/**
 * Sideveggen (midtlinja) som kurve fra enden av gelenderet på galleriet (u = 0, ytterst, langs ringen)
 * inn til portalen (u = L), målt i meter
 * langs veggen. `sgn` = 1 for nordsiden, −1 for sørsiden (speilet). `at(u)` gir punktet, tangenten (mot
 * portalen) og normalen inn mot salen.
 */
function wallCurve(sgn: 1 | -1) {
  const n = 240;
  const a0 = SAL.stageGap[0] - 2; // der gelenderet over utgangen slutter
  const a1 = portalAngle(0);
  const pts: P[] = sideWallPts(a0, a1, n).map((p) => (sgn > 0 ? p : mirror(p)));
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = cum[cum.length - 1];
  const at = (u: number) => {
    const uu = Math.min(L, Math.max(0, u));
    let i = 1;
    while (i < cum.length - 1 && cum[i] < uu) i++;
    const f = (uu - cum[i - 1]) / (cum[i] - cum[i - 1]);
    const p0 = pts[i - 1];
    const p1 = pts[i];
    const l = cum[i] - cum[i - 1];
    const t: P = [(p1[0] - p0[0]) / l, (p1[1] - p0[1]) / l];
    const p: P = [p0[0] + (p1[0] - p0[0]) * f, p0[1] + (p1[1] - p0[1]) * f];
    let nn: P = [-t[1], t[0]];
    if (nn[0] * p[0] + nn[1] * p[1] > 0) nn = [-nn[0], -nn[1]]; // inn mot salens sentrum
    return { p, t, n: nn };
  };
  /** Punkt u meter langs veggen og `out` meter inn fra midtlinja. */
  const point = (u: number, out: number): P => {
    const c = at(u);
    return [c.p[0] + c.n[0] * out, c.p[1] + c.n[1] * out];
  };
  return { L, at, point, sgn };
}
type WallCurve = ReturnType<typeof wallCurve>;

/**
 * Bøyer en geometri bygd i veggens plan (x = u langs veggen, y = høyde, z = ut fra veggen) rundt
 * kurven, `off` meter inn fra midtlinja. På sørsiden er kurven speilet, så trekantene snus.
 */
function bendToWall(g: THREE.BufferGeometry, c: WallCurve, off: number) {
  const geo = g.index ? g.toNonIndexed() : g;
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const q = c.point(pos.getX(i), off + pos.getZ(i));
    pos.setXYZ(i, q[0], pos.getY(i), q[1]);
  }
  if (c.sgn < 0) {
    for (const key of Object.keys(geo.attributes)) {
      const a = geo.attributes[key] as THREE.BufferAttribute;
      for (let i = 0; i < a.count; i += 3) {
        for (let k = 0; k < a.itemSize; k++) {
          const t = a.array[(i + 1) * a.itemSize + k];
          (a.array as Float32Array)[(i + 1) * a.itemSize + k] = a.array[(i + 2) * a.itemSize + k];
          (a.array as Float32Array)[(i + 2) * a.itemSize + k] = t;
        }
      }
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/** Plasser et objekt på veggen: lokal +z inn mot salen, lokal x langs veggen, `out` inn fra midtlinja. */
function onWall(o: THREE.Object3D, c: WallCurve, u: number, out: number, y: number) {
  const s = c.at(u);
  const p = c.point(u, out);
  o.position.set(p[0], y, p[1]);
  o.rotation.y = Math.atan2(s.n[0], s.n[1]);
  return o;
}

/** Teppe med loddrette folder (sidetepper, haler): lokal x på tvers, y opp fra 0, folder ut mot +z. */
function foldedCurtain(width: number, height: number, m: THREE.Material, fold = 0.2) {
  const nu = Math.max(8, Math.ceil(width / 0.03));
  const nv = 3;
  const pos: number[] = [];
  const uv: number[] = [];
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const u = i / nu;
      const x = (u - 0.5) * width;
      const z = 0.06 * Math.sin((x / fold) * Math.PI * 2) + 0.02 * Math.sin(x * 9.1 + 0.7);
      pos.push(x, (height * j) / nv, z);
      uv.push(u * (width / 1.0), j / nv);
    }
  const idx: number[] = [];
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i;
      const b = a + nu + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return new THREE.Mesh(g, m);
}

/**
 * Draperi (swag) som henger i en bue mellom to festepunkter: lokal x på tvers, toppen i y = 0, buler ut
 * mot +z. v = 1 øverst og 0 i nederkanten (der kanten med frynser er tegnet).
 */
function swag(width: number, drop: number, m: THREE.Material) {
  const nu = 30;
  const nv = 10;
  const pos: number[] = [];
  const uv: number[] = [];
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const u = i / nu;
      const v = j / nv;
      const su = Math.sin(Math.PI * u);
      const depth = 0.16 + drop * Math.pow(su, 0.9);
      const x = (u - 0.5) * width * (1 - 0.12 * v * (1 - su)); // samlet litt inn i festene
      const y = -v * depth;
      const z = 0.17 * su * Math.sin(Math.PI * Math.min(1, v * 1.1)) + 0.03 * su * Math.sin(v * Math.PI * 7);
      pos.push(x, y, z);
      uv.push(u * 2, 1 - v);
    }
  const idx: number[] = [];
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i;
      const b = a + nu + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return new THREE.Mesh(g, m);
}

// ---------------------------------------------------------------------------------------------------
// Felles for revyene: utbygd scene, trapper og platåer over utgangene

const STAGE_Y = SAL.stageHeight;
/** Innerkanten (mot salen) på trappene og platåene. */
const STEP_R = 9.3;
/**
 * Platået over utgangsdøra (nordsiden; sørsiden er speilet): vinkler, toppen og bakkanten. Det begynner
 * inntil det massive rekkverket på midtgangstrappa, og bæres av en massiv støtte inn mot trappa
 * (fra `solid` til trappa), så døra står fri.
 */
const PLAT = { a1: 38, y: 2.8, under: 2.55, rOut: 11.15, solid: 34.6 };
/** Der trappa møter scenen: ca. 1 m lenger inn på scenen enn det første utkastet, så trinnene blir dype. */
const A_END = 53.8;
const STEPS = 4;
const STEP_DEG = (A_END - PLAT.a1) / STEPS;
const RISE = (PLAT.y - STAGE_Y) / (STEPS + 1);
/** Trinnfronten står litt inn under kanten (nesen), så LED-lyset under kanten lyser ned over fronten. */
const REC = 0.05;
const NOSE = 0.045;
/** Scenekanten midt på sceneaksen (før: 9 m ut fra sentrum). */
const BULGE = 6.8;
/** Bakerst ved ringveggen. */
const R_BACK = SAL.R - 0.05;

/** Der den nordre sideveggen begynner (ringen åpner seg), og portalens nordre kant. */
const A_W0 = SAL.opening[0];
const A_PN = portalAngle(0);

/** Ytterkanten av trappene på nordsiden: ringveggen, eller sideveggen inn mot portalen. */
const outerPt = (a: number): P => (a >= A_W0 ? polar(sideWallR(a), a) : polar(R_BACK, a));

/** Scenekanten: en bue som buler ut mot salen, fra trappa på nordsiden til trappa på sørsiden. */
function stageFront(): P[] {
  const [ae, se] = toAx(polar(STEP_R, A_END));
  const sag = ae - BULGE;
  const rho = (se * se + sag * sag) / (2 * sag);
  const c = BULGE + rho;
  const n = 48;
  return Array.from({ length: n + 1 }, (_, i) => {
    const s = se - (2 * se * i) / n;
    return ax(c - Math.sqrt(rho * rho - s * s), s);
  });
}

interface Common {
  stageTop: THREE.Material;
  stageSide: THREE.Material;
  fascia: THREE.Material;
  riser: THREE.Material;
  nosing: THREE.Material;
  black: THREE.Material;
}

/**
 * Trinnfrontene: loddrette, hvite riller som lyses opp av en LED-list rett under trinnkanten. Sterkest
 * øverst (med en hvit stripe der lista sitter) og fallende mot lilla nederst. 1 m bredt, hele fronten høy.
 */
function riserTextures() {
  return painted(256, 256, (g, em) => {
    const base = g.createLinearGradient(0, 0, 0, 256);
    base.addColorStop(0, em ? '#f2ecff' : '#ffffff');
    base.addColorStop(0.18, em ? '#b6a6f0' : '#e6defc');
    base.addColorStop(0.6, em ? '#4a3a96' : '#b2a4e6');
    base.addColorStop(1, em ? '#150f30' : '#5a4c9a');
    g.fillStyle = base;
    g.fillRect(0, 0, 256, 256);
    // riller: skygge i fuga og høylys på kanten, begge falmer nedover
    for (let x = 0; x < 256; x += 12) {
      const sh = g.createLinearGradient(0, 0, 0, 256);
      sh.addColorStop(0, 'rgba(40,20,90,0.35)');
      sh.addColorStop(1, 'rgba(10,5,30,0.55)');
      g.fillStyle = sh;
      g.fillRect(x, 0, 3, 256);
      const hl = g.createLinearGradient(0, 0, 0, 256);
      hl.addColorStop(0, 'rgba(255,255,255,0.95)');
      hl.addColorStop(0.5, 'rgba(230,220,255,0.35)');
      hl.addColorStop(1, 'rgba(200,190,255,0)');
      g.fillStyle = hl;
      g.fillRect(x + 5, 0, 2, 256);
    }
    // LED-lista helt øverst, under kanten
    const led = g.createLinearGradient(0, 0, 0, 26);
    led.addColorStop(0, 'rgba(255,255,255,1)');
    led.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = led;
    g.fillRect(0, 0, 256, 26);
  });
}

/** Scenefronten: mørk, med en rad små rosa lys like under kanten. 1 m × 1 m. */
function fasciaTextures() {
  return painted(256, 256, (g, em) => {
    g.fillStyle = em ? '#000000' : '#15151b';
    g.fillRect(0, 0, 256, 256);
    if (!em) {
      g.fillStyle = '#26262e';
      g.fillRect(0, 0, 256, 5);
    }
    for (let x = 16; x < 256; x += 32) {
      if (em) {
        const gr = g.createRadialGradient(x, 16, 0, x, 16, 12);
        gr.addColorStop(0, 'rgba(255,90,160,1)');
        gr.addColorStop(0.4, 'rgba(255,40,120,0.6)');
        gr.addColorStop(1, 'rgba(255,40,120,0)');
        g.fillStyle = gr;
        g.fillRect(x - 12, 4, 24, 24);
      }
      g.fillStyle = em ? '#ffd0e6' : '#ff6aa8';
      g.beginPath();
      g.arc(x, 16, 4, 0, Math.PI * 2);
      g.fill();
    }
  });
}

function commonMaterials(): Common {
  const fas = fasciaTextures();
  const ris = riserTextures();
  return {
    stageTop: mat('#0f1015', { roughness: 0.5 }),
    stageSide: mat('#0e0e12', { roughness: 0.8 }),
    fascia: glowMat(fas, 1.6, { roughness: 0.5, side: THREE.DoubleSide }),
    riser: glowMat(ris, 1.15, { roughness: 0.4, side: THREE.DoubleSide }),
    nosing: new THREE.MeshStandardMaterial({ color: '#f6f2ff', emissive: '#e9e0ff', emissiveIntensity: 1.5, roughness: 0.3 }),
    black: mat('#101014', { roughness: 0.6 }),
  };
}

/**
 * Den utbygde scenen (samme bakkant som scenegulvet i storsalen.ts), trappene opp på hver side og
 * platåene over utgangsdørene.
 */
function buildStageAndStairs(m: Common) {
  const G = new THREE.Group();
  const [pN, pS] = SAL.portal;
  const sx = SAL.stageX;
  const [nz, nx] = SAL.stageNarrow;
  const front = stageFront();
  const outline: P[] = [
    ...front,
    ...sideWallPts(A_PN, A_END).map(mirror).reverse(),
    [sx[0], pS[1]],
    [sx[0], nz],
    [nx, nz],
    [nx, SAL.stageBack],
    [sx[1], SAL.stageBack],
    [sx[1], pN[1]],
    ...sideWallPts(A_PN, A_END),
  ];
  const stage = new THREE.Mesh(prism(outline, 0, STAGE_Y), [m.stageTop, m.stageSide]);
  stage.castShadow = stage.receiveShadow = true;
  G.add(stage);
  G.add(ribbon(front, 0, STAGE_Y, m.fascia));

  for (const sgn of [1, -1]) {
    const f = (p: P) => (sgn > 0 ? p : mirror(p));
    const fl = (ps: P[]) => ps.map(f);
    // sokkelen under trappa (fra gulvet opp til scenehøyde), i flukt med scenefronten
    {
      const pts: P[] = [...arcPts(STEP_R, PLAT.a1, A_END), ...arcPts(STEP_R, A_END, PLAT.a1).map((q) => outerPt(Math.atan2(q[1], q[0]) * (180 / Math.PI)))];
      const base = new THREE.Mesh(prism(fl(pts), 0, STAGE_Y), [m.stageTop, m.stageSide]);
      base.receiveShadow = true;
      G.add(base);
    }
    // trinnene: fra platået (øverst) ned mot scenen, dype og slake. Fronten står litt inn under kanten.
    for (let k = 0; k < STEPS; k++) {
      const a0 = PLAT.a1 + k * STEP_DEG;
      const a1 = a0 + STEP_DEG;
      const top = PLAT.y - RISE * (k + 1);
      const pts: P[] = [...arcPts(STEP_R + REC, a0, a1), outerPt(a1), outerPt((a0 + a1) / 2), outerPt(a0)];
      const st = new THREE.Mesh(prism(fl(pts), STAGE_Y, top), [m.stageTop, m.stageSide]);
      st.castShadow = st.receiveShadow = true;
      G.add(st);
    }
    // platået over døra, båret av slanke stolper (dørene og utgangsskiltet står fri under)
    // platået begynner inntil rekkverket på midtgangstrappa (17° i nord, 154° i sør: ikke helt speilet)
    const aisle = sgn > 0 ? SAL.exits[0][0] : 2 * AXIS - SAL.exits[1][1];
    const aStart = (r: number) => aisle + ((0.45 + EXIT_STAIR.extra + EXIT_STAIR.rail) / (r + 0.2)) * (180 / Math.PI) + 0.05;
    const a0 = aStart(STEP_R + REC);
    const plat = new THREE.Mesh(prism(fl([...arcPts(STEP_R + REC, a0, PLAT.a1), polar(PLAT.rOut, PLAT.a1), polar(PLAT.rOut, aStart(PLAT.rOut))]), PLAT.under, PLAT.y), [m.stageTop, m.stageSide]);
    plat.castShadow = plat.receiveShadow = true;
    G.add(plat);
    // massiv støtte under platået inn mot trappa, med scenefronten nederst
    {
      const pts: P[] = [...arcPts(STEP_R + REC, PLAT.solid, PLAT.a1), polar(PLAT.rOut, PLAT.a1), polar(PLAT.rOut, PLAT.solid)];
      const sup = new THREE.Mesh(prism(fl(pts), 0, PLAT.under), [m.stageTop, m.stageSide]);
      sup.castShadow = sup.receiveShadow = true;
      G.add(sup);
      G.add(ribbon(fl(arcPts(STEP_R + REC, PLAT.solid, PLAT.a1)), 0, STAGE_Y, m.fascia, 0.004));
    }
    // fronten: scenefronten med de rosa lysene under trappa, så ett bånd per trinnhøyde (trinnene er
    // stablet, så hvert bånd går fra platået ut til der trinnet slutter), med en lys kant (nesen) øverst
    G.add(ribbon(fl(arcPts(STEP_R, PLAT.a1, A_END)), 0, STAGE_Y, m.fascia));
    const lip = (a0: number, a1: number, y: number) => {
      const n = new THREE.Mesh(prism(fl([...arcPts(STEP_R, a0, a1), ...arcPts(STEP_R + REC + 0.03, a1, a0)]), y - NOSE, y), [m.stageTop, m.nosing]);
      n.castShadow = true;
      G.add(n);
    };
    for (let L = 1; L <= STEPS; L++) {
      const aEnd = A_END - STEP_DEG * (L - 1);
      const y0 = STAGE_Y + RISE * (L - 1);
      const y1 = STAGE_Y + RISE * L;
      G.add(ribbon(fl(arcPts(STEP_R + REC, PLAT.a1, aEnd)), y0, y1 - NOSE, m.riser, 0.004));
      lip(PLAT.a1, aEnd, y1);
    }
    G.add(ribbon(fl(arcPts(STEP_R + REC, a0, PLAT.a1)), PLAT.under, PLAT.y - NOSE, m.riser, 0.004));
    lip(a0, PLAT.a1, PLAT.y);
  }
  return G;
}

// ---------------------------------------------------------------------------------------------------
// Chærrity (UKA-25)

const PINK = '#d4197a';

/** Bueform (rett nede, halvsirkel øverst) i veggens plan: x0..x1, fra yb opp til toppen yt. */
function archShape(x0: number, x1: number, yb: number, yt: number, path: THREE.Path = new THREE.Path()) {
  const r = (x1 - x0) / 2;
  path.moveTo(x0, yb);
  path.lineTo(x1, yb);
  path.lineTo(x1, yt - r);
  path.absarc(x0 + r, yt - r, r, 0, Math.PI, false);
  path.lineTo(x0, yb);
  return path;
}

/** Blyglass: lyseblått og lilla med blyrammer og et symmetrisk mønster av ovaler, lysende. */
function stainedGlassTextures(wm: number, hm: number) {
  const pxm = 220;
  const W = Math.round(wm * pxm);
  const H = Math.round(hm * pxm);
  return painted(W, H, (g, em) => {
    const R = rng(101);
    const pal = ['#5d78f0', '#6a3fd8', '#3c9ef0', '#8f6ae8', '#4fc4ec', '#3a2aa8', '#a58af0', '#4766e0', '#58d0e8'];
    const cell = 0.06 * pxm;
    const xm = W / 2;
    for (let y = 0; y < H; y += cell)
      for (let x = xm; x < W + cell; x += cell) {
        g.fillStyle = pal[Math.floor(R() * pal.length)];
        g.fillRect(x, y, cell + 1, cell + 1);
        g.fillRect(2 * xm - x - cell, y, cell + 1, cell + 1);
      }
    // lyseblå midtfelt (som på bildet) og en lilla bord rundt
    g.fillStyle = em ? 'rgba(120,215,250,0.45)' : 'rgba(120,215,250,0.45)';
    g.beginPath();
    g.ellipse(xm, H * 0.62, W * 0.3, H * 0.3, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#140d2a';
    g.lineWidth = 4;
    for (const [ey, ry] of [
      [H * 0.3, H * 0.13],
      [H * 0.55, H * 0.13],
      [H * 0.8, H * 0.13],
    ]) {
      g.beginPath();
      g.ellipse(xm, ey, W * 0.34, ry, 0, 0, Math.PI * 2);
      g.stroke();
      g.beginPath();
      g.moveTo(xm - W * 0.34, ey);
      g.lineTo(xm, ey - ry);
      g.lineTo(xm + W * 0.34, ey);
      g.lineTo(xm, ey + ry);
      g.closePath();
      g.stroke();
    }
    g.lineWidth = 1.5;
    g.strokeStyle = 'rgba(20,13,42,0.75)';
    for (let y = 0; y < H; y += cell) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(W, y);
      g.stroke();
    }
    for (let x = xm % cell; x < W; x += cell) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, H);
      g.stroke();
    }
    g.lineWidth = 0.07 * pxm;
    g.strokeStyle = em ? '#5a2aa8' : '#7b3fc4';
    g.strokeRect(0, 0, W, H);
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, 'rgba(255,255,255,0.1)');
    gr.addColorStop(1, 'rgba(0,0,40,0.2)');
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
  });
}

/** Gyllent rutergitter i en gullramme (de høye panelene nederst i modulene). */
function latticeTextures() {
  return painted(256, 768, (g, em) => {
    const gr = g.createLinearGradient(0, 0, 0, 768);
    gr.addColorStop(0, em ? '#3a2606' : '#efc463');
    gr.addColorStop(1, em ? '#5a3c0a' : '#c99230');
    g.fillStyle = gr;
    g.fillRect(0, 0, 256, 768);
    const s = 64;
    for (const [lw, col, off] of [
      [5, em ? '#140c01' : '#7d5612', 0],
      [2, em ? '#6a4a10' : '#fff0b0', 3],
    ] as const) {
      g.lineWidth = lw;
      g.strokeStyle = col;
      for (let k = -14; k < 18; k++) {
        g.beginPath();
        g.moveTo(k * s + off, 0);
        g.lineTo(k * s + 768 * 0.5 + off, 768);
        g.moveTo(256 - k * s + off, 0);
        g.lineTo(256 - k * s - 768 * 0.5 + off, 768);
        g.stroke();
      }
    }
    g.lineWidth = 14;
    g.strokeStyle = em ? '#4a330a' : '#f5d47c';
    g.strokeRect(0, 0, 256, 768);
  });
}

/** Kremfarget felt med en gullinje innenfor kanten (over gitteret, under nisjen). */
function creamTextures() {
  return painted(256, 256, (g, em) => {
    g.fillStyle = em ? '#2a2210' : '#f3dfa6';
    g.fillRect(0, 0, 256, 256);
    g.lineWidth = 5;
    g.strokeStyle = em ? '#4a360c' : '#a87a22';
    g.strokeRect(26, 34, 204, 188);
    g.lineWidth = 6;
    g.strokeStyle = em ? '#3a2a08' : '#e6c27a';
    g.strokeRect(3, 3, 250, 250);
  });
}

/** Gylne, loddrette lameller (under blyglassvinduet). */
function slatTextures() {
  return painted(256, 512, (g, em) => {
    g.fillStyle = em ? '#3a2604' : '#dcaa48';
    g.fillRect(0, 0, 256, 512);
    for (let x = 0; x < 256; x += 16) {
      g.fillStyle = em ? '#120a01' : '#8f6118';
      g.fillRect(x, 0, 3, 512);
      g.fillStyle = em ? '#5c420e' : '#ffe39a';
      g.fillRect(x + 6, 0, 2, 512);
    }
    g.lineWidth = 10;
    g.strokeStyle = em ? '#4a330a' : '#f5d47c';
    g.strokeRect(0, 0, 256, 512);
  });
}

/** Lysestake i gull med tre lys: fot, stamme med kuler, to buede armer. Står i origo, armene langs x. */
function candelabra(gold: THREE.Material, wax: THREE.Material, flame: THREE.Material, glow: THREE.SpriteMaterial) {
  const G = new THREE.Group();
  const foot = new THREE.LatheGeometry(
    [[0.0, 0], [0.062, 0], [0.062, 0.01], [0.038, 0.028], [0.02, 0.05], [0.014, 0.075], [0.0, 0.075]].map(([r, y]) => new THREE.Vector2(r, y)),
    20,
  );
  G.add(new THREE.Mesh(foot, gold));
  const top = 0.46;
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.012, top - 0.075, 10), gold);
  stem.position.y = (top + 0.075) / 2;
  G.add(stem);
  for (const [y, r] of [
    [0.13, 0.02],
    [0.27, 0.017],
  ]) {
    const k = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), gold);
    k.position.y = y;
    G.add(k);
  }
  const cups: [number, number][] = [[0, top]];
  for (const s of [-1, 1]) {
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0.3, 0), new THREE.Vector3(s * 0.17, 0.25, 0), new THREE.Vector3(s * 0.15, 0.41, 0));
    G.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.007, 6, false), gold));
    cups.push([s * 0.15, 0.41]);
  }
  for (const [x, y] of cups) {
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.012, 0.025, 12), gold);
    cup.position.set(x, y + 0.012, 0);
    G.add(cup);
    const h = x === 0 ? 0.11 : 0.09;
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, h, 10), wax);
    c.position.set(x, y + 0.025 + h / 2, 0);
    G.add(c);
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.01, 8, 6), flame);
    f.scale.set(1, 2.4, 1);
    f.position.set(x, y + 0.025 + h + 0.02, 0);
    G.add(f);
    const s = new THREE.Sprite(glow);
    s.scale.setScalar(0.16);
    s.position.copy(f.position);
    G.add(s);
  }
  return G;
}

/** Myk, rund lysflekk til flammene. */
function softGlow() {
  const [c, g] = canvas(64, 64);
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,220,150,1)');
  gr.addColorStop(0.3, 'rgba(255,170,80,0.45)');
  gr.addColorStop(1, 'rgba(255,150,60,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/**
 * Kulissene foran de blå sideveggene (etter bilde fra Chærrity): fire moduler på hver side, ytterst et
 * blyglassvindu over gylne lameller, så tre buede nisjer med rødt fløyelsteppe og en ekte lysestake,
 * kremfarget felt og gyllent gitter under. Mellom modulene rosa pilastre med en hvit LED-list, og innerst
 * en kraftig portalsøyle. Den rosa veggflata er bøyd etter den buede sideveggen og har nisjene og vinduet
 * skåret ut, så de ligger inne i veggen.
 */
function chaerritySideWalls() {
  const G = new THREE.Group();
  const TOP = SAL.pillarTop;
  const OFF = 0.32; // baksida av den rosa veggflata, målt inn fra midtlinja i den blå veggen
  const DF = 0.14; // tykkelsen på veggflata (dybden i nisjene)
  const FRONT = OFF + DF;
  const pink = mat(PINK, { roughness: 0.55, emissive: '#3a0620' });
  const reveal = mat('#a30f5a', { roughness: 0.6, emissive: '#1e020f' });
  const ledMat = new THREE.MeshStandardMaterial({ color: '#fff2fa', emissive: '#ffd0ea', emissiveIntensity: 2.4, roughness: 0.3 });
  const gold = new THREE.MeshStandardMaterial({ color: '#e6b650', roughness: 0.28, metalness: 0.85, emissive: '#3a2604' });
  const wax = mat('#fff3dc', { roughness: 0.6, emissive: '#3a2a18' });
  const flame = new THREE.MeshBasicMaterial({ color: '#ffe2a0' });
  const glow = new THREE.SpriteMaterial({ map: softGlow(), color: '#ffc070', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const velvet = velvetTexture('#7c0c1a');
  velvet.repeat.set(1.4, 1);
  const velvetMat = new THREE.MeshStandardMaterial({ map: velvet, roughness: 0.9, side: THREE.DoubleSide, emissive: '#2a0206' });
  const box = (w: number, h: number, d: number, m: THREE.Material | THREE.Material[]) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.castShadow = b.receiveShadow = true;
    return b;
  };
  const panel = (t: { map: THREE.Texture; em: THREE.Texture }, ei = 1) => {
    const face = glowMat(t, ei, { roughness: 0.5 });
    const side = mat('#b8862a', { roughness: 0.4, metalness: 0.5 });
    return [side, side, side, side, face, side];
  };
  const lattice = panel(latticeTextures(), 0.9);
  const cream = panel(creamTextures(), 0.9);
  const slats = panel(slatTextures(), 0.9);

  const c0 = wallCurve(1);
  // modulene fra ytterst (u = 0) inn mot portalen, skalert til veggens lengde
  const spec: [kind: 'edge' | 'win' | 'niche' | 'pil' | 'col', w: number][] = [
    // vinduet er litt bredere enn nisjene, og den innerste nisjen er bredere enn de to utenfor
    ['edge', 0.2], ['win', 0.92], ['pil', 0.3], ['niche', 0.8], ['pil', 0.3], ['niche', 0.8], ['pil', 0.3], ['niche', 0.98], ['pil', 0.22], ['col', 0.42],
  ];
  const k = c0.L / spec.reduce((a, s) => a + s[1], 0);
  const segs: { kind: string; u0: number; u1: number }[] = [];
  {
    let u = 0;
    for (const [kind, w] of spec) {
      segs.push({ kind, u0: u, u1: u + w * k });
      u += w * k;
    }
  }
  const NICHE = { yb: 4.55, yt: 5.95, m: 0.05 };
  const WIN = { yb: 3.7, yt: 6.0, m: 0.07, slats: 3.6 };

  // den rosa veggflata: lyst rosa med lys fra LED-listene, mørkere rundt hullene
  const faceTex = (() => {
    const pxm = 120;
    const W = Math.ceil(c0.L * pxm);
    const H = Math.ceil((TOP - STAGE_Y) * pxm);
    const t = painted(W, H, (g, em) => {
      const bg = g.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, em ? '#1c0410' : '#b0125f');
      bg.addColorStop(0.5, em ? '#2c0619' : PINK);
      bg.addColorStop(1, em ? '#3a0a22' : '#e4378b');
      g.fillStyle = bg;
      g.fillRect(0, 0, W, H);
      for (const s of segs) {
        if (s.kind !== 'pil' && s.kind !== 'col') continue;
        for (const ux of s.kind === 'pil' ? [(s.u0 + s.u1) / 2] : [s.u0]) {
          const m = ux * pxm;
          const wsh = g.createLinearGradient(m - 0.55 * pxm, 0, m + 0.55 * pxm, 0);
          wsh.addColorStop(0, 'rgba(255,170,215,0)');
          wsh.addColorStop(0.5, em ? 'rgba(255,150,205,0.45)' : 'rgba(255,200,230,0.45)');
          wsh.addColorStop(1, 'rgba(255,170,215,0)');
          g.fillStyle = wsh;
          g.fillRect(m - 0.55 * pxm, 0, 1.1 * pxm, H);
        }
      }
    });
    for (const x of [t.map, t.em]) {
      x.wrapS = x.wrapT = THREE.ClampToEdgeWrapping;
      x.repeat.set(1 / c0.L, 1 / (TOP - STAGE_Y));
      x.offset.set(0, -STAGE_Y / (TOP - STAGE_Y));
    }
    return t;
  })();
  const faceMat = glowMat(faceTex, 1.0, { roughness: 0.6 });
  const winSeg = segs.find((x) => x.kind === 'win')!;
  const glassTex = stainedGlassTextures(winSeg.u1 - winSeg.u0 - 2 * WIN.m + 0.1, WIN.yt - WIN.yb + 0.1);
  const glassMat = new THREE.MeshStandardMaterial({ map: glassTex.map, emissive: 0xffffff, emissiveMap: glassTex.em, emissiveIntensity: 0.95, roughness: 0.2 });

  for (const sgn of [1, -1] as const) {
    const c = wallCurve(sgn);
    for (const s of segs) {
      const um = (s.u0 + s.u1) / 2;
      const w = s.u1 - s.u0;
      if (s.kind === 'col') {
        // portalsøylen: kraftig, rosa, med LED i begge forkantene
        G.add(onWall(box(w, TOP - STAGE_Y, 0.6, pink), c, um, 0.15 + 0.3, (TOP + STAGE_Y) / 2));
        for (const du of [-w / 2 + 0.03, w / 2 - 0.03]) G.add(onWall(box(0.035, TOP - STAGE_Y - 0.1, 0.03, ledMat), c, um + du, 0.15 + 0.6, (TOP + STAGE_Y) / 2));
        continue;
      }
      // veggflata (med hull for nisjen eller vinduet), bøyd etter veggen
      const shape = new THREE.Shape();
      shape.moveTo(s.u0, STAGE_Y);
      shape.lineTo(s.u1, STAGE_Y);
      shape.lineTo(s.u1, TOP);
      shape.lineTo(s.u0, TOP);
      shape.lineTo(s.u0, STAGE_Y);
      const hole = s.kind === 'niche' ? NICHE : s.kind === 'win' ? WIN : null;
      if (hole) shape.holes.push(archShape(s.u0 + hole.m, s.u1 - hole.m, hole.yb, hole.yt));
      const g = new THREE.ExtrudeGeometry(shape, { depth: DF, bevelEnabled: false, curveSegments: 14 });
      const mesh = new THREE.Mesh(bendToWall(g, c, OFF), [faceMat, reveal]);
      mesh.castShadow = mesh.receiveShadow = true;
      G.add(mesh);

      if (s.kind === 'pil') {
        // pilaster: litt fram fra veggen, med en hvit LED-list
        G.add(onWall(box(w * 0.62, TOP - STAGE_Y, 0.08, pink), c, um, FRONT + 0.04, (TOP + STAGE_Y) / 2));
        G.add(onWall(box(0.04, TOP - STAGE_Y - 0.06, 0.03, ledMat), c, um, FRONT + 0.095, (TOP + STAGE_Y) / 2));
      }
      if (s.kind === 'niche') {
        const hw = w - 2 * NICHE.m;
        // rødt fløyelsteppe bakerst i nisjen, lysestaken på bunnen, kremfelt og gitter under
        const cur = foldedCurtain(hw + 0.12, NICHE.yt - NICHE.yb + 0.15, velvetMat, 0.09);
        G.add(onWall(cur, c, um, 0.24, NICHE.yb - 0.05));
        const cand = candelabra(gold, wax, flame, glow);
        G.add(onWall(cand, c, um, OFF + 0.07, NICHE.yb));
        G.add(onWall(box(hw + 0.06, 0.035, 0.2, gold), c, um, FRONT - 0.05, NICHE.yb - 0.0175)); // gullkant i bunnen
        G.add(onWall(box(hw, 0.78, 0.03, cream), c, um, FRONT + 0.015, 3.72 + 0.39));
        G.add(onWall(box(hw, 3.6 - 1.08, 0.03, lattice), c, um, FRONT + 0.015, 1.08 + (3.6 - 1.08) / 2));
      }
      if (s.kind === 'win') {
        const hw = w - 2 * WIN.m;
        const glass = new THREE.Mesh(new THREE.PlaneGeometry(hw + 0.1, WIN.yt - WIN.yb + 0.1), glassMat);
        G.add(onWall(glass, c, um, 0.22, (WIN.yb + WIN.yt) / 2));
        G.add(onWall(box(hw + 0.08, 0.06, 0.12, cream[4]), c, um, FRONT + 0.02, WIN.yb - 0.03)); // vinduskarm
        G.add(onWall(box(hw, WIN.slats - 1.1, 0.03, slats), c, um, FRONT + 0.015, 1.1 + (WIN.slats - 1.1) / 2));
      }
    }
  }
  return G;
}

type V = [number, number];

/**
 * Billettformet omriss (rektangel med innbuede hjørner) med bredde W og høyde H rundt origo, trukket
 * `inset` inn fra kanten: hjørnebuene har sentrum i rektangelets hjørner og radius rc + inset.
 */
function ticket(W: number, H: number, rc: number, inset = 0, n = 8): V[] {
  const r = rc + inset;
  const k = Math.sqrt(r * r - inset * inset);
  const al = Math.atan2(inset, k);
  const be = Math.PI / 2 - al;
  const out: V[] = [];
  const corner = (sx: number, sy: number, t0: number, t1: number) => {
    for (let i = 0; i <= n; i++) {
      const t = t0 + ((t1 - t0) * i) / n;
      out.push([sx * (W / 2 - r * Math.cos(t)), sy * (H / 2 - r * Math.sin(t))]);
    }
  };
  corner(1, 1, al, be);
  corner(1, -1, be, al);
  corner(-1, -1, al, be);
  corner(-1, 1, be, al);
  return out;
}

/**
 * Bokstavene i CHÆRRITY som flater (enhet: versalhøyden = 1, grunnlinja i y = 0), geometrisk art deco
 * med jevn strektykkelse `w`. Hver bokstav er én eller flere polygoner som ikke overlapper.
 */
function glyph(ch: string, w = 0.155): { polys: V[][]; width: number } {
  const ring = (cx: number, cy: number, ro: number, ri: number, a0: number, a1: number, n = 28): V[] => {
    const out: V[] = [];
    for (let i = 0; i <= n; i++) {
      const a = rad(a0 + ((a1 - a0) * i) / n);
      out.push([cx + ro * Math.cos(a), cy + ro * Math.sin(a)]);
    }
    for (let i = n; i >= 0; i--) {
      const a = rad(a0 + ((a1 - a0) * i) / n);
      out.push([cx + ri * Math.cos(a), cy + ri * Math.sin(a)]);
    }
    return out;
  };
  switch (ch) {
    case 'C':
      return { polys: [ring(0.5, 0.5, 0.5, 0.5 - w, 42, 318)], width: 0.88 };
    case 'H': {
      const W = 0.66;
      return {
        polys: [[[0, 0], [w, 0], [w, 0.5 - w / 2], [W - w, 0.5 - w / 2], [W - w, 0], [W, 0], [W, 1], [W - w, 1], [W - w, 0.5 + w / 2], [w, 0.5 + w / 2], [w, 1], [0, 1]]],
        width: W,
      };
    }
    case 'Æ': {
      const s = 0.42; // E-ens stamme (og A-ens høyre bein)
      const lw = w * 1.06; // beinets bredde målt vannrett
      const leg: V[] = [[0, 0], [lw, 0], [s, (s - lw) / 0.36], [s, 1], [0.36, 1]];
      const e: V[] = [[s, 0], [0.95, 0], [0.95, w], [s + w, w], [s + w, 0.5 - w / 2], [0.86, 0.5 - w / 2], [0.86, 0.5 + w / 2], [s + w, 0.5 + w / 2], [s + w, 1 - w], [0.95, 1 - w], [0.95, 1], [s, 1]];
      const y0 = 0.3 - w / 2;
      const y1 = 0.3 + w / 2;
      const bar: V[] = [[lw + 0.36 * y0, y0], [s, y0], [s, y1], [lw + 0.36 * y1, y1]];
      return { polys: [leg, e, bar], width: 0.95 };
    }
    case 'R': {
      const bx = 0.32;
      const ro = 0.25;
      const bowl: V[] = [[w, 1], [bx, 1]];
      for (let i = 0; i <= 20; i++) {
        const a = Math.PI / 2 - (Math.PI * i) / 20;
        bowl.push([bx + ro * Math.cos(a), 0.75 + ro * Math.sin(a)]);
      }
      bowl.push([w, 0.5], [w, 0.5 + w]);
      for (let i = 0; i <= 20; i++) {
        const a = -Math.PI / 2 + (Math.PI * i) / 20;
        bowl.push([bx + (ro - w) * Math.cos(a), 0.75 + (ro - w) * Math.sin(a)]);
      }
      bowl.push([w, 1 - w]);
      const stem: V[] = [[0, 0], [w, 0], [w, 1], [0, 1]];
      const leg: V[] = [[0.24, 0.5], [0.4, 0.5], [0.64, 0], [0.48, 0]];
      return { polys: [stem, bowl, leg], width: 0.64 };
    }
    case 'I':
      return { polys: [[[0, 0], [w, 0], [w, 1], [0, 1]]], width: w };
    case 'T':
      return { polys: [[[0, 1], [0.62, 1], [0.62, 1 - w], [0.31 + w / 2, 1 - w], [0.31 + w / 2, 0], [0.31 - w / 2, 0], [0.31 - w / 2, 1 - w], [0, 1 - w]]], width: 0.62 };
    case 'Y': {
      const k = 0.55 / 0.33; // armenes stigning
      const wa = w * Math.hypot(1, 1 / k); // armens bredde målt vannrett
      const apex = 1 - (0.33 - wa) * k;
      const x0 = 0.33 - w / 2;
      const yj = 1 - x0 * k;
      return { polys: [[[0, 1], [wa, 1], [0.33, apex], [0.66 - wa, 1], [0.66, 1], [0.66 - x0, yj], [0.66 - x0, 0], [x0, 0], [x0, yj]]], width: 0.66 };
    }
  }
  return { polys: [], width: 0.5 };
}

/**
 * Hodet over sceneåpningen (etter bilde fra Chærrity): rosa plater på ulike nivå i dybden med LED-lys i
 * kantene, som gløder på platene bak. Fremst den høye midtplata med gavl, bak den de skrå platene på
 * hver side, og bakerst de lave platene ytterst. Foran midtplata står skiltet: en mørk bakplate med
 * trappede hjørner, den røde, billettformede skiltplata med opphøyd gullramme, og gullbokstaver i 3D som
 * stikker ut fra plata.
 *
 * Bygd i en gruppe der lokal +x er mot høyre sett fra salen (sør), y er høyden i salen og lokal +z peker
 * ut mot salen; `along` (avstand ut langs sceneaksen) blir z = A0 − along.
 */
function chaerrityHeader() {
  const G = new THREE.Group();
  const A0 = 9.85;
  const o = ax(A0, 0);
  G.position.set(o[0], 0, o[1]);
  G.rotation.y = YAW_AX + Math.PI;
  const zOf = (along: number) => A0 - along;

  interface Plate {
    pts: V[];
    /** along for forsida av plata */
    front: number;
    thick: number;
    /** fargen øverst og nederst */
    tone?: [string, string];
    /** hvor mye LED-ene i kantene på platene foran lyser opp denne */
    glow?: number;
  }
  const mx = (ps: V[]) => ps.map(([x, y]) => [-x, y] as V).reverse();
  // platene, fra bildet (venstre side; høyre er speilet). De ytterste står bakerst (ellers stikker de
  // gjennom frisen) og midtplata fremst, så hodet trapper seg fram mot midten.
  const C: V[] = [[-1.65, 5.47], [1.65, 5.47], [1.65, 7.22], [0, 7.4], [-1.65, 7.22]];
  const B: V[] = [[-3.2, 5.47], [-1.5, 5.47], [-1.5, 7.0], [-3.2, 6.82]];
  const A: V[] = [[-4.68, 5.47], [-3.0, 5.47], [-3.0, 6.66], [-4.68, 6.66]];
  // skiltet: mindre og mer avlangt enn midtplata er bred
  const SIGN = { y: 6.25, w: 4.3, h: 0.66, rc: 0.1 };
  const sw = SIGN.w / 2 + 0.11;
  const sh = SIGN.h / 2 + 0.085;
  const st = 0.075;
  const shadow: V[] = (
    [
      [-sw + st, -sh], [sw - st, -sh], [sw - st, -sh + st], [sw, -sh + st], [sw, sh - st], [sw - st, sh - st], [sw - st, sh],
      [-sw + st, sh], [-sw + st, sh - st], [-sw, sh - st], [-sw, -sh + st], [-sw + st, -sh + st],
    ] as V[]
  ).map(([x, y]) => [x, y + SIGN.y] as V);
  const plates: Plate[] = [
    { pts: A, front: 10.28, thick: 0.06, tone: ['#6a083b', '#a0125f'], glow: 1 },
    { pts: mx(A), front: 10.28, thick: 0.06, tone: ['#6a083b', '#a0125f'], glow: 1 },
    { pts: B, front: 10.08, thick: 0.08, tone: ['#560631', '#850e4c'], glow: 1 },
    { pts: mx(B), front: 10.08, thick: 0.08, tone: ['#560631', '#850e4c'], glow: 1 },
    { pts: C, front: 9.88, thick: 0.1, tone: ['#a3105f', '#cf1c7c'], glow: 0.8 },
  ];
  const SIGN_FRONT = 9.7;
  const SIGN_T = 0.1;
  const back: Plate = { pts: shadow, front: SIGN_FRONT + SIGN_T + 0.005, thick: 0.05 };
  const glowFrom = [...plates, back];

  const led = new THREE.MeshStandardMaterial({ color: '#ff8cc8', emissive: '#ff3fa8', emissiveIntensity: 2.2, roughness: 0.4 });
  const extrude = (pts: V[], front: number, thick: number, holes: V[][] = []) => {
    const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
    for (const h of holes) s.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
    const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false, curveSegments: 1 });
    g.translate(0, 0, zOf(front) - thick); // forsida i z = A0 − front
    return g;
  };
  const bounds = (pts: V[]) => {
    const xs = pts.map((v) => v[0]);
    const ys = pts.map((v) => v[1]);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  };
  /** Teksturen følger formens koordinater (meter), så den må skaleres til omrisset. */
  const fit = (t: { map: THREE.Texture; em: THREE.Texture }, b: ReturnType<typeof bounds>) => {
    for (const x of [t.map, t.em]) {
      x.wrapS = x.wrapT = THREE.ClampToEdgeWrapping;
      x.repeat.set(1 / (b.x1 - b.x0), 1 / (b.y1 - b.y0));
      x.offset.set(-b.x0 / (b.x1 - b.x0), -b.y0 / (b.y1 - b.y0));
    }
    return t;
  };
  const pathIn = (g: CanvasRenderingContext2D, pts: V[], px: (v: V) => V) => {
    g.beginPath();
    pts.forEach((v, i) => {
      const [a, c] = px(v);
      if (i) g.lineTo(a, c);
      else g.moveTo(a, c);
    });
    g.closePath();
  };

  // de rosa platene, med glød fra LED-ene bak kantene på platene foran
  for (const p of plates) {
    const b = bounds(p.pts);
    const pxm = 160;
    const W = Math.ceil((b.x1 - b.x0) * pxm);
    const H = Math.ceil((b.y1 - b.y0) * pxm);
    const px = ([x, y]: V): V => [(x - b.x0) * pxm, (b.y1 - y) * pxm];
    const t = painted(W, H, (g, em) => {
      const [top, bot] = p.tone ?? ['#850a49', '#ad1360'];
      const gr = g.createLinearGradient(W * 0.15, 0, W * 0.35, H);
      gr.addColorStop(0, top);
      gr.addColorStop(1, bot);
      g.fillStyle = gr;
      g.fillRect(0, 0, W, H);
      if (em) {
        g.fillStyle = 'rgba(0,0,0,0.85)'; // lyskartet: platas egen farge, dempet
        g.fillRect(0, 0, W, H);
      }
      const hl = g.createRadialGradient(W * 0.6, H * 0.7, 0, W * 0.6, H * 0.7, Math.max(W, H) * 0.7);
      hl.addColorStop(0, em ? 'rgba(255,80,170,0.12)' : 'rgba(255,140,200,0.18)');
      hl.addColorStop(1, 'rgba(255,140,200,0)');
      g.fillStyle = hl;
      g.fillRect(0, 0, W, H);
      // tynne skjøter mellom platene som platene er satt sammen av
      if (!em) {
        g.strokeStyle = 'rgba(40,0,20,0.35)';
        g.lineWidth = 2;
        for (let x = 1.22; x < b.x1 - b.x0 - 0.1; x += 1.22) {
          g.beginPath();
          g.moveTo(x * pxm, 0);
          g.lineTo(x * pxm, H);
          g.stroke();
        }
      }
      g.save();
      pathIn(g, p.pts, px);
      g.clip();
      for (const q of glowFrom) {
        if (q.front >= p.front - 1e-3 || !p.glow) continue;
        for (const [blur, lw, a0] of [
          [0.4, 0.1, 0.9],
          [0.4, 0.1, 0.9],
          [0.12, 0.04, 1.0],
        ] as const) {
          const a = a0 * p.glow;
          g.shadowColor = em ? `rgba(255,40,160,${a})` : `rgba(255,110,200,${a})`;
          g.shadowBlur = blur * pxm;
          g.lineWidth = lw * pxm;
          g.strokeStyle = em ? `rgba(255,120,205,${a})` : `rgba(255,185,232,${a})`;
          pathIn(g, q.pts, px);
          g.stroke();
        }
      }
      g.restore();
    });
    const mesh = new THREE.Mesh(extrude(p.pts, p.front, p.thick), [glowMat(fit(t, b), 1.4, { roughness: 0.55 }), led]);
    mesh.castShadow = mesh.receiveShadow = true;
    G.add(mesh);
  }

  // mørk bakplate bak skiltet, med LED i kanten
  G.add(new THREE.Mesh(extrude(back.pts, back.front, back.thick), [mat('#3e0614', { roughness: 0.6, emissive: '#12020a' }), led]));

  // ---- bokstavene: plassert sperret over ca. 84 % av skiltet ----
  const text = [...'CHÆRRITY'];
  const cap = 0.36;
  const gl = text.map((ch) => glyph(ch));
  const sumW = gl.reduce((a, g) => a + g.width * cap, 0);
  const span = 0.84 * SIGN.w;
  const gap = (span - sumW) / (text.length - 1);
  const letters: V[][] = [];
  let iMid = 0;
  {
    let x = -span / 2;
    gl.forEach((g, i) => {
      for (const poly of g.polys) letters.push(poly.map(([u, v]) => [x + u * cap, SIGN.y - cap / 2 + v * cap] as V));
      if (text[i] === 'I') iMid = x + (g.width * cap) / 2;
      x += g.width * cap + gap;
    });
  }

  // ---- skiltplata: rød, med baket skygge fra bokstavene og fine linjer innenfor rammen ----
  const pxm = 360;
  const W = Math.round(SIGN.w * pxm);
  const H = Math.round(SIGN.h * pxm);
  const sx = ([x, y]: V): V => [(x + SIGN.w / 2) * pxm, (SIGN.y + SIGN.h / 2 - y) * pxm];
  const ticketAt = (inset: number) => ticket(SIGN.w, SIGN.h, SIGN.rc, inset).map(([x, y]) => [x, y + SIGN.y] as V);
  const face = painted(W, H, (g, em) => {
    const red = g.createLinearGradient(0, 0, 0, H);
    red.addColorStop(0, em ? '#5a0606' : '#ee2f22');
    red.addColorStop(0.55, em ? '#4a0505' : '#d81d1a');
    red.addColorStop(1, em ? '#300303' : '#a90f16');
    g.fillStyle = red;
    g.fillRect(0, 0, W, H);
    const vg = g.createRadialGradient(W / 2, H / 2, H * 0.2, W / 2, H / 2, W * 0.55);
    vg.addColorStop(0, 'rgba(255,120,60,0.18)');
    vg.addColorStop(1, 'rgba(60,0,0,0.3)');
    g.fillStyle = vg;
    g.fillRect(0, 0, W, H);
    // skygge under rammen og bokstavene (lyset kommer ovenfra, fra riggen)
    if (!em) {
      g.save();
      g.filter = `blur(${Math.round(0.014 * pxm)}px)`;
      g.fillStyle = 'rgba(40,0,0,0.55)';
      g.translate(0.012 * pxm, 0.03 * pxm);
      for (const p of letters) {
        pathIn(g, p, sx);
        g.fill();
      }
      g.restore();
      g.save();
      g.filter = `blur(${Math.round(0.012 * pxm)}px)`;
      g.strokeStyle = 'rgba(40,0,0,0.5)';
      g.lineWidth = 0.02 * pxm;
      g.translate(0, 0.02 * pxm);
      pathIn(g, ticketAt(0.075), sx);
      g.stroke();
      g.restore();
    }
    // en tynn gullinje innenfor rammen
    g.lineWidth = 0.006 * pxm;
    g.strokeStyle = em ? '#6a4a10' : '#e9b949';
    pathIn(g, ticketAt(0.1), sx);
    g.stroke();
  });
  const signPts = ticketAt(0);
  const goldFace = new THREE.MeshStandardMaterial({ color: '#f0c25a', roughness: 0.28, metalness: 0.85, emissive: '#5a3a08', emissiveIntensity: 1 });
  const goldSide = new THREE.MeshStandardMaterial({ color: '#b98224', roughness: 0.35, metalness: 0.85, emissive: '#2a1804', emissiveIntensity: 1 });
  G.add(new THREE.Mesh(extrude(signPts, SIGN_FRONT, SIGN_T), [glowMat(fit(face, bounds(signPts)), 1.0, { roughness: 0.45 }), goldSide]));

  // opphøyd gullramme (to lister) langs kanten av skiltet
  G.add(new THREE.Mesh(extrude(ticketAt(0.018), SIGN_FRONT - 0.022, 0.024, [ticketAt(0.06).reverse()]), [goldFace, goldSide]));
  G.add(new THREE.Mesh(extrude(ticketAt(0.072), SIGN_FRONT - 0.012, 0.014, [ticketAt(0.084).reverse()]), [goldFace, goldSide]));
  // den lille gulltrekanten i overkanten, over I-en
  {
    const yT = SIGN.y + SIGN.h / 2 - 0.035;
    const tri: V[] = [[iMid - 0.065, yT], [iMid, yT - 0.075], [iMid + 0.065, yT]];
    G.add(new THREE.Mesh(extrude(tri, SIGN_FRONT - 0.026, 0.03), [goldFace, goldSide]));
  }

  // bokstavene i 3D: stikker 6 cm ut fra plata, med skrå kant som tar lyset
  {
    const geos: THREE.BufferGeometry[] = [];
    const depth = 0.05;
    for (const p of letters) {
      const s = new THREE.Shape(p.map(([x, y]) => new THREE.Vector2(x, y)));
      const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.005, bevelSegments: 2, curveSegments: 1 });
      g.translate(0, 0, zOf(SIGN_FRONT) + 0.008);
      geos.push(g);
    }
    for (const g of geos) {
      const m = new THREE.Mesh(g, [goldFace, goldSide]);
      m.castShadow = true;
      G.add(m);
    }
  }

  // svart himling under platene og en svart bakvegg bak dem, så man ikke ser gjennom glippene
  const blk = mat('#0b0b0e', { roughness: 0.85 });
  const soffit = new THREE.Mesh(new THREE.BoxGeometry(9.36, 0.08, 0.5), blk);
  soffit.position.set(0, 5.43, zOf(10.15));
  G.add(soffit);
  const wall = new THREE.Mesh(new THREE.BoxGeometry(9.36, 1.15, 0.04), blk);
  wall.position.set(0, 5.47 + 0.57, zOf(10.38));
  G.add(wall);
  return G;
}

/** Stoff til draperiene: farge, folder på tvers og en gullkant med frynser nederst. */
function swagTexture(base: string, dark: string) {
  const [c, g] = canvas(256, 256);
  g.fillStyle = base;
  g.fillRect(0, 0, 256, 256);
  const foldEnd = 256 * 0.84;
  for (let y = 0; y < foldEnd; y += 2) {
    const f = 0.5 + 0.5 * Math.sin((y / foldEnd) * Math.PI * 2 * 4.5);
    g.fillStyle = `rgba(0,0,0,${0.32 * f})`;
    g.fillRect(0, 256 - y - 2, 256, 2);
  }
  g.fillStyle = dark;
  g.fillRect(0, 256 - foldEnd - 6, 256, 6);
  // kanten: gull med mørke linjer, frynser under (nederst i teksturen = nederkanten av draperiet)
  g.fillStyle = '#e2b24a';
  g.fillRect(0, 256 - 256 * 0.95, 256, 256 * 0.09);
  g.fillStyle = '#8a5f14';
  g.fillRect(0, 256 - 256 * 0.95, 256, 2);
  g.fillRect(0, 256 - 256 * 0.86, 256, 2);
  for (let x = 0; x < 256; x += 4) {
    g.fillStyle = x % 8 ? '#c99a3a' : '#f5d47c';
    g.fillRect(x, 256 - 256 * 0.05, 2, 256 * 0.05);
  }
  return tex(c);
}

function velvetTexture(base: string) {
  const [c, g] = canvas(128, 64);
  g.fillStyle = base;
  g.fillRect(0, 0, 128, 64);
  const R = rng(57);
  for (let i = 0; i < 26; i++) {
    g.fillStyle = R() < 0.5 ? 'rgba(0,0,0,0.14)' : 'rgba(170,150,255,0.06)';
    g.fillRect(R() * 128, 0, 2 + R() * 6, 64);
  }
  return tex(c);
}

/** Bakveggen: blå, lysende paneler med lys fra spottene. */
function backdropTextures() {
  return painted(256, 512, (g, em) => {
    const gr = g.createLinearGradient(0, 0, 0, 512);
    gr.addColorStop(0, em ? '#0a2280' : '#0d2c9a');
    gr.addColorStop(0.55, em ? '#1d4ce0' : '#2356e6');
    gr.addColorStop(1, em ? '#2f6cff' : '#3b78ff');
    g.fillStyle = gr;
    g.fillRect(0, 0, 256, 512);
    const sp = g.createRadialGradient(128, 230, 0, 128, 230, 230);
    sp.addColorStop(0, 'rgba(170,205,255,0.45)');
    sp.addColorStop(1, 'rgba(170,205,255,0)');
    g.fillStyle = sp;
    g.fillRect(0, 0, 256, 512);
    g.fillStyle = em ? '#061245' : '#081a5c';
    g.fillRect(0, 0, 4, 512);
    g.fillRect(252, 0, 4, 512);
  });
}

/** Innsamlingsbøssa (det grønne huset ved scenen): lite hus med saltak og tre røde, buede vinduer. */
function donationHouse() {
  const G = new THREE.Group();
  const green = mat('#9cc63c', { roughness: 0.45 });
  const dark = mat('#5f7f1e', { roughness: 0.6 });
  const red = mat('#c4161c', { roughness: 0.5, emissive: '#4a0406' });
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.castShadow = true;
    G.add(o);
    return o;
  };
  add(new THREE.BoxGeometry(0.92, 0.08, 0.6), dark, 0, 0.04, 0);
  add(new THREE.BoxGeometry(0.82, 0.5, 0.5), green, 0, 0.33, 0);
  const tri = new THREE.Shape([new THREE.Vector2(-0.5, 0), new THREE.Vector2(0.5, 0), new THREE.Vector2(0, 0.34)]);
  const roof = new THREE.ExtrudeGeometry(tri, { depth: 0.6, bevelEnabled: false });
  roof.translate(0, 0, -0.3);
  add(roof, green, 0, 0.58, 0);
  add(new THREE.BoxGeometry(1.0, 0.03, 0.64), dark, 0, 0.59, 0);
  add(new THREE.BoxGeometry(0.22, 0.02, 0.04), mat('#1b1b1b'), 0, 0.84, 0); // sprekken til pengene
  const win = new THREE.Shape();
  win.moveTo(-0.07, 0);
  win.lineTo(0.07, 0);
  win.lineTo(0.07, 0.16);
  win.absarc(0, 0.16, 0.07, 0, Math.PI, false);
  win.lineTo(-0.07, 0);
  const wg = new THREE.ExtrudeGeometry(win, { depth: 0.02, bevelEnabled: false });
  for (const x of [-0.25, 0, 0.25]) add(wg, red, x, 0.15, 0.25);
  return G;
}

function buildChaerrity(m: Common) {
  const G = new THREE.Group();
  G.name = 'revy-chaerrity';
  G.add(buildStageAndStairs(m));

  // ---- sideveggene inn mot portalen: fire moduler på hver side ----
  G.add(chaerritySideWalls());

  // ---- hodet over åpningen: plater på ulike nivå med LED mellom, og skiltet foran frisen ----
  G.add(chaerrityHeader());

  // ---- draperier, haler og sidetepper i portalen (bak blindertrossa) ----
  {
    const blue = swagTexture('#1f3296', '#14205e');
    const plum = swagTexture('#7b1442', '#4a0a27');
    const blueMat = new THREE.MeshStandardMaterial({ map: blue, roughness: 0.85, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: blue, emissiveIntensity: 0.18 });
    const plumMat = new THREE.MeshStandardMaterial({ map: plum, roughness: 0.85, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: plum, emissiveIntensity: 0.18 });
    const TOP = 6.05;
    const A = 12.35;
    const place = (o: THREE.Object3D, along: number, side: number, y: number) => {
      const c = ax(along, side);
      o.position.set(c[0], y, c[1]);
      o.rotation.y = YAW_AX + Math.PI; // lokal +z mot salen
      G.add(o);
    };
    [-3.5, -1.75, 0, 1.75, 3.5].forEach((s, i) => {
      const front = i % 2 === 1;
      place(swag(front ? 1.95 : 2.15, front ? 0.55 : 0.75, front ? plumMat : blueMat), A - (front ? 0.08 : 0), s, TOP);
    });
    const legTex = velvetTexture('#2a1c6e');
    const legMat = new THREE.MeshStandardMaterial({ map: legTex, roughness: 0.9, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: legTex, emissiveIntensity: 0.12 });
    for (const s of [-1, 1]) {
      place(foldedCurtain(0.95, TOP - STAGE_Y, legMat), A + 0.2, s * 3.95, STAGE_Y);
      place(foldedCurtain(0.62, 2.1, blueMat, 0.12), A - 0.12, s * 4.15, TOP - 2.1); // halene
    }
  }

  // ---- bakveggen: blå, lysende paneler i sikksakk med gavl på midten ----
  {
    const bd = backdropTextures();
    const bdMat = new THREE.MeshStandardMaterial({ map: bd.map, emissive: 0xffffff, emissiveMap: bd.em, emissiveIntensity: 0.9, roughness: 0.8, side: THREE.DoubleSide });
    const n = 6;
    const half = 4.5;
    const topAt = (s: number) => 5.5 + 0.95 * (1 - Math.abs(s) / half);
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i < n; i++) {
      const s0 = half - (2 * half * i) / n;
      const s1 = half - (2 * half * (i + 1)) / n;
      const a0 = i % 2 ? 16.15 : 16.5;
      const a1 = i % 2 ? 16.5 : 16.15;
      const b = pos.length / 3;
      const yMax = topAt(0);
      for (const [s, a, y, u] of [
        [s0, a0, STAGE_Y, 0],
        [s1, a1, STAGE_Y, 1],
        [s1, a1, topAt(s1), 1],
        [s0, a0, topAt(s0), 0],
      ] as const) {
        const p = ax(a, s);
        pos.push(p[0], y, p[1]);
        uv.push(u, (y - STAGE_Y) / (yMax - STAGE_Y));
      }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    G.add(new THREE.Mesh(g, bdMat));
  }

  // ---- trappa midt på scenen og de lave platåene på hver side, med LED-fronter ----
  {
    const body = mat('#16161c', { roughness: 0.45 });
    const n = 5;
    const rise = 0.19;
    const back = 15.95;
    for (let k = 0; k < n; k++) {
      const front = 13.55 + 0.4 * k;
      const w = 4.6 - 0.55 * k;
      const y0 = STAGE_Y + rise * k;
      const y1 = y0 + rise;
      G.add(axBox(front, back, -w / 2, w / 2, STAGE_Y, y1, body));
      const led = axPlane(front - 0.006, -w / 2, w / 2, y0, y1, m.riser);
      (led.geometry.attributes.uv as THREE.BufferAttribute).array.forEach((_, i, arr) => {
        if (i % 2 === 0) (arr as Float32Array)[i] *= w;
      });
      G.add(led);
    }
    for (const sgn of [-1, 1]) {
      const s0 = 2.65;
      const s1 = 4.55;
      G.add(axBox(14.75, 16.1, sgn > 0 ? s0 : -s1, sgn > 0 ? s1 : -s0, STAGE_Y, STAGE_Y + 0.55, body));
      const led = axPlane(14.744, sgn > 0 ? s0 : -s1, sgn > 0 ? s1 : -s0, STAGE_Y, STAGE_Y + 0.55, m.riser);
      (led.geometry.attributes.uv as THREE.BufferAttribute).array.forEach((_, i, arr) => {
        if (i % 2 === 0) (arr as Float32Array)[i] *= s1 - s0;
      });
      G.add(led);
    }
  }

  // ---- innsamlingsbøssa på platået på sørsiden ----
  {
    const h = donationHouse();
    const p = mirror(polar(10.05, 34.5));
    h.position.set(p[0], PLAT.y, p[1]);
    h.rotation.y = Math.atan2(-p[0], -p[1]); // fronten mot salen
    G.add(h);
  }

  // ---- blå spotter bak draperiene, med synlige stråler ned mot trappa ----
  const beams = new THREE.Group();
  {
    const bm = beamMaterial('#5a86ff', 2.2, 1.0);
    bm.uniforms.intensity.value = 0.5;
    const lens = new THREE.MeshStandardMaterial({ color: '#223', emissive: '#a9c2ff', emissiveIntensity: 2.5 });
    const can = mat('#111114', { roughness: 0.5, metalness: 0.5 });
    const up = new THREE.Vector3(0, 1, 0);
    for (const s of [-2.6, -0.85, 0.85, 2.6]) {
      const lp = ax(12.8, s);
      const tp = ax(15.1, s * 1.18);
      const from = new THREE.Vector3(lp[0], 5.95, lp[1]);
      const to = new THREE.Vector3(tp[0], STAGE_Y, tp[1]);
      const dir = to.clone().sub(from);
      const len = dir.length();
      dir.normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(up, dir);
      const b = new THREE.Mesh(beamGeometry(len, 0.07, len * 0.13), bm);
      b.position.copy(from);
      b.quaternion.copy(q);
      beams.add(b);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.28, 12), can);
      body.position.copy(from).addScaledVector(dir, -0.14);
      body.quaternion.copy(q);
      G.add(body);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(0.08, 14), lens);
      disc.position.copy(from).addScaledVector(dir, 0.005);
      disc.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
      G.add(disc);
    }
  }
  G.add(beams);
  mergeStatic(G, [beams]);
  return G;
}

// ---------------------------------------------------------------------------------------------------

/**
 * Revyene i salen. `set(id)` viser revyen (eller den vanlige salen med null): scenegulvet, trappene ned
 * og sceneteppet skjules mens en revy står. Under konserten (`suspend(true)`) vises den vanlige scenen, og
 * konsertmodusen styrer teppet selv.
 */
export function buildRevyer(rig: SalRig) {
  const root = new THREE.Group();
  root.name = 'revy';
  const common = commonMaterials();
  const sets = new Map<string, THREE.Group>([['chaerrity', buildChaerrity(common)]]);
  for (const g of sets.values()) {
    g.visible = false;
    root.add(g);
  }
  let current: string | null = null;
  let suspended = false;
  const apply = () => {
    const show = suspended ? null : current;
    for (const [id, g] of sets) g.visible = id === show;
    rig.stage.visible = !show;
    for (const s of rig.stageStairs) s.visible = !show;
    if (!suspended) rig.drape.visible = !show; // teppet er oppe mens revyen står
  };
  return {
    group: root,
    get current() {
      return current;
    },
    set(id: string | null) {
      current = id && sets.has(id) ? id : null;
      apply();
    },
    /** Konserten tar over scenen (true) eller gir den tilbake (false). */
    suspend(on: boolean) {
      suspended = on;
      apply();
    },
    /** Vis alle kulissene (for å kompilere skyggeleggerne mens siden laster), eller gå tilbake. */
    warm(on: boolean) {
      if (on) for (const g of sets.values()) g.visible = true;
      else apply();
    },
  };
}
