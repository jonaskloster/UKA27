import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { beamGeometry, beamMaterial, instancedBeamMaterial, type TentClip } from './beams';
import ukaLogoUrl from '../assets/uka-logo.png';

/*
 * Konsertmodus i Dødens dal: fullt telt, lys og visuals i takt med musikken (128 slag i minuttet).
 *
 *  - Publikum: ca. 5–6000 enkle figurer (instansiert), tettest foran scenen, noen med hendene i været.
 *    De hopper i takt (i skyggeleggeren, hver med sin egen fase) og fanger opp fargen fra scenen.
 *  - Lys: en rigg av gittertrusser i trinn over scenen (som på bildet fra teltet): moving heads, smale
 *    beams, spotter, par-lamper mot artistene, wash rett ned på scenen og to tårn i bakkant, pluss
 *    ballyhoo-lamper på scenekanten. Mønstrene skifter med frasene (16 slag) i musikken.
 *  - Dynamikk: delene i låta (Drive.part: rolig, driv, oppbygging, blackout, dropp, break) styrer hvor mye
 *    lyset gir, og hver frase bruker bare noen av lampegruppene (aldri alle samtidig). Rolig: få lamper, sakte
 *    bevegelser, dypt blått, ingen blinking. Oppbygging: blinking som blir stadig tettere. Dropp: strobe,
 *    blindere og raske bevegelser. Få farger: ett fargeskjema per del. Laserne går alltid alene.
 *  - Røyk langs scenekanten (sprites), og UKA-logoen på LED-veggen og sideskjermene, som pulserer på
 *    slagene (med en tekst under når det er satt, f.eks. «100 ÅR» i historien).
 *
 * Ingen nye lyskilder (antallet lys holdes fast, så ingen skyggeleggere kompileres på nytt): alt lys her
 * er additivt eller selvlysende. Koordinater er teltets egne (x mot scenen, z på tvers).
 */

const BPM = 128;
/** CO2-søylene i hjørnene av scenen er av foreløpig (til de ser mer ekte ut); koden står klar. */
const CO2_ON = false;
const SECTION = 16; // slag per del (mønster, farge og visual skifter)
const PALETTE = ['#ff2638', '#ff3fd2', '#3a6bff', '#ffb02e', '#2ff0ff', '#a24bff'].map((c) => new THREE.Color(c));
export const CLOTHES = ['#1b1c20', '#2a2d33', '#3a3f47', '#47362d', '#5b1f24', '#1f3150', '#6d6a64', '#2c3b2a', '#8a8a86', '#4a2b4f', '#b9b2a6', '#24262b'];

/** Pyro når knappen holdes inne: annenhver (`alt`) eller én og én fram og tilbake (`chase`). */
export type PyroMode = 'alt' | 'chase';

/**
 * Det som driver showet: demo-takten (128 BPM) eller musikken i en video (se aftermovie.ts).
 * `beat` er antall slag så langt (desimaldelen er fasen i slaget), `kick` slagets styrke (1 på slaget,
 * dør ut), `level` lydstyrken 0–1, `hype` de kraftigste partiene (strobe), `pyro` utløser flammer nå.
 */
export interface Drive {
  beat: number;
  kick: number;
  level: number;
  hype: boolean;
  pyro: boolean;
  /** Laserpartier: bare lasere, alt annet lys er av. */
  laser?: boolean;
  /** Blinderne lyser opp publikum (slutten av aftermovien), 0–1: toner ut med lyden når videoen slutter. */
  blind?: number;
  /** Fargen i videoen akkurat nå (lyset følger den), og om videoen nettopp klippet (nytt lysmønster). */
  tint?: THREE.Color | null;
  cut?: boolean;
  /**
   * Delen av låta vi er i (fra aftermovie.ts eller demo-takten): hvor mye showet skal gi. `energy` 0–1
   * (stiger gjennom en oppbygging), `progress` 0–1 gjennom delen, `start` slagnummeret der delen startet
   * (frasene på 16 slag regnes derfra) og `index` delens nummer.
   */
  part?: { kind: PartKind; energy: number; progress: number; start: number; index: number };
}

/** calm: rolig · groove: jevnt driv · build: oppbygging · blackout: stillheten før droppet · peak: droppet · break: bassen ut. */
export type PartKind = 'calm' | 'groove' | 'build' | 'blackout' | 'peak' | 'break';

export interface ConcertSite {
  /** Gulvet publikum kan stå på (x fra bakerst til frontgjerdet, z på tvers). */
  area: { x0: number; x1: number; z0: number; z1: number };
  /** Rektangler uten publikum (barer, miksebu, rullestolpodium …): x0, z0, x1, z1. */
  exclude: [number, number, number, number][];
  /** Scenekanten (x), scenegulvet (y) og halv scenebredde. */
  stage: { x: number; y: number; halfZ: number };
  /** Høyden på trussen over scenen (moving heads, blindere, strober og lasere). */
  rigY: number;
  /** Lysradene i taket over publikum: fra x0 (bakerst) til x1 (ved scenen), og hver rads z og høyde. */
  rows: { x0: number; x1: number; lines: [z: number, y: number][] };
  /** Teltet (teltets koordinater): strålene klippes til innsiden, så de ikke stikker ut gjennom duken. */
  tent: { x0: number; x1: number; halfZ: number; eave: number; ridge: number };
  /** LED-materialene (veggen og sideskjermene) som får konsertvisuals. */
  leds: THREE.MeshStandardMaterial[];
  max: number;
}

function rng(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

/** En enkel, stående publikumsfigur (føttene i origo), eventuelt med hendene i været. */
export function figure(handsUp: boolean) {
  const parts: THREE.BufferGeometry[] = [];
  const legs = new THREE.CylinderGeometry(0.16, 0.13, 0.85, 6);
  legs.translate(0, 0.425, 0);
  const torso = new THREE.CylinderGeometry(0.2, 0.17, 0.6, 6);
  torso.translate(0, 1.15, 0);
  const head = new THREE.SphereGeometry(0.11, 6, 4);
  head.translate(0, 1.58, 0);
  parts.push(legs, torso, head);
  if (handsUp)
    for (const s of [-1, 1]) {
      const a = new THREE.CylinderGeometry(0.04, 0.04, 0.62, 4);
      a.rotateZ(-s * 0.35);
      a.translate(s * 0.3, 1.7, 0);
      parts.push(a);
    }
  return mergeGeometries(parts.map((p) => p.toNonIndexed()))!;
}

function smokeTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.5, 'rgba(255,255,255,0.35)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/** Det bevegelsesmønstrene trenger om en lampe: plass i rekka (`u` −1 … 1 på tvers, `i` nummeret) og om den står på gulvet. */
interface Aim {
  u: number;
  i: number;
  floor: boolean;
}

interface Head extends Aim {
  beam: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  dir: THREE.Vector3;
}

/**
 * Firkanttruss som de ekte: fire rør i hjørnene og skråstag på alle fire sider. Ligger langs z, `w` bred.
 * Én geometri, så en hel truss er ett tegnekall.
 */
function trussGeometry(len: number, w = 0.42) {
  const parts: THREE.BufferGeometry[] = [];
  const h = w / 2;
  for (const [x, y] of [
    [-h, -h],
    [h, -h],
    [-h, h],
    [h, h],
  ]) {
    const c = new THREE.CylinderGeometry(0.028, 0.028, len, 6);
    c.rotateX(Math.PI / 2);
    c.translate(x, y, 0);
    parts.push(c);
  }
  const n = Math.max(1, Math.round(len / w));
  const step = len / n;
  const diag = Math.hypot(step, w);
  const ang = Math.atan2(w, step);
  for (let k = 0; k < n; k++) {
    const zc = -len / 2 + (k + 0.5) * step;
    const a = k % 2 ? ang : -ang;
    for (const off of [-h, h]) {
      // sidene (x = ±h): staget går i y–z-planet
      const d1 = new THREE.CylinderGeometry(0.014, 0.014, diag, 4);
      d1.rotateX(Math.PI / 2 + a);
      d1.translate(off, 0, zc);
      // topp og bunn (y = ±h): staget går i x–z-planet
      const d2 = new THREE.CylinderGeometry(0.014, 0.014, diag, 4);
      d2.rotateX(Math.PI / 2);
      d2.rotateY(a);
      d2.translate(0, off, zc);
      parts.push(d1, d2);
    }
  }
  return mergeGeometries(parts)!;
}

export function buildConcert(site: ConcertSite) {
  const G = new THREE.Group();
  G.name = 'konsert';
  G.visible = false;
  const R = rng(4242);
  // alle strålene klippes til innsiden av teltet (litt innenfor duken); matrisen oppdateres i update()
  const tent = site.tent;
  const clip: TentClip = {
    uToLocal: { value: new THREE.Matrix4() },
    uTent: { value: new THREE.Vector4(tent.x0 + 0.2, tent.x1 - 0.2, tent.halfZ - 0.2, tent.ridge - 0.4) },
    uSlope: { value: (tent.ridge - tent.eave) / tent.halfZ },
  };

  // ---------- publikum ----------
  const { area, exclude, stage } = site;
  const spots: [number, number][] = [];
  for (let x = area.x1; x > area.x0 && spots.length < site.max; ) {
    const s = x > 18 ? 0.56 : x > 0 ? 0.62 : x > -18 ? 0.7 : 0.82; // tettest foran
    for (let z = area.z0 + R() * s; z < area.z1 && spots.length < site.max; z += s) {
      const px = x + (R() - 0.5) * s * 0.7;
      const pz = z + (R() - 0.5) * s * 0.7;
      if (exclude.some(([a, b, c, d]) => px > a && px < c && pz > b && pz < d)) continue;
      spots.push([px, pz]);
    }
    x -= s;
  }
  const crowdU = { uBeat: { value: 0 }, uAmp: { value: 0 }, uSpill: { value: new THREE.Color() } };
  const crowdMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
  crowdMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, crowdU);
    sh.vertexShader =
      'uniform float uBeat;\nuniform float uAmp;\nvarying float vFront;\n' +
      sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec2 ip = vec2(instanceMatrix[3].x, instanceMatrix[3].z);
          float h = fract(sin(dot(ip, vec2(12.9898, 78.233))) * 43758.5453);
          float j = max(0.0, sin(uBeat + h * 1.4));
          transformed.y += uAmp * j * j * (0.5 + 0.7 * h);
          vFront = smoothstep(-36.0, 30.0, ip.x);
        #else
          vFront = 0.0;
        #endif`,
      );
    sh.fragmentShader =
      'uniform vec3 uSpill;\nvarying float vFront;\n' +
      sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uSpill * (0.2 + 0.8 * vFront * vFront);');
  };
  crowdMat.customProgramCacheKey = () => 'konsert-publikum';
  {
    const raised = spots.map(() => R() < 0.18);
    const up = spots.filter((_, k) => raised[k]);
    const down = spots.filter((_, k) => !raised[k]);
    const o = new THREE.Object3D();
    const col = new THREE.Color();
    for (const [list, geo] of [
      [down, figure(false)],
      [up, figure(true)],
    ] as const) {
      const im = new THREE.InstancedMesh(geo, crowdMat, list.length);
      list.forEach(([x, z], k) => {
        o.position.set(x, 0.03, z);
        o.rotation.set(0, -Math.PI / 2 + (R() - 0.5) * 0.9, 0);
        const sxz = 0.92 + R() * 0.16;
        o.scale.set(sxz, 0.9 + R() * 0.18, sxz);
        o.updateMatrix();
        im.setMatrixAt(k, o.matrix);
        im.setColorAt(k, col.set(CLOTHES[Math.floor(R() * CLOTHES.length)]));
      });
      im.frustumCulled = false;
      G.add(im);
    }
  }

  // ---------- lys: truss med moving heads over scenen og ballyhoo på scenekanten ----------
  const heads: Head[] = [];
  const black = new THREE.MeshStandardMaterial({ color: '#141416', roughness: 0.5, metalness: 0.4 });
  const trussX = stage.x + 2.1;
  const trussY = site.rigY;
  const trussMat = new THREE.MeshStandardMaterial({ color: '#2b2d31', roughness: 0.45, metalness: 0.75 });
  const motorGeo = new THREE.BoxGeometry(0.3, 0.38, 0.3);
  const chainGeo = new THREE.CylinderGeometry(0.02, 0.02, 1.6, 4);
  /** En truss på tvers av scenen (langs z) i (x, y), `half` halv lengde, med kjettingmotorer opp mot taket. */
  const addTruss = (x: number, y: number, half: number) => {
    const t = new THREE.Mesh(trussGeometry(half * 2), trussMat);
    t.position.set(x, y, 0);
    t.raycast = () => {};
    G.add(t);
    for (const z of [-half * 0.75, 0, half * 0.75]) {
      const m = new THREE.Mesh(motorGeo, black);
      m.position.set(x, y + 0.45, z);
      G.add(m);
      const c = new THREE.Mesh(chainGeo, trussMat);
      c.position.set(x, y + 1.4, z);
      G.add(c);
    }
  };
  // Riggen over scenen (som på bildet fra teltet): fire trusser i trinn bakover og oppover, pluss en lavere
  // truss for par-lampene, og to tårn i bakkant av scenen. Trussene holder seg under sperrene ytterst.
  addTruss(trussX, trussY + 0.25, stage.halfZ + 1.5); // A: moving heads, blindere, strober og lasere
  const parX = stage.x + 3.2;
  const parY = trussY - 1.3;
  addTruss(parX, parY, stage.halfZ - 0.5); // P: par-lamper mot scenen
  const beamX = stage.x + 3.9;
  const beamY = trussY + 0.35;
  const spotX = stage.x + 5.3;
  const spotY = trussY + 0.75;
  addTruss(beamX, beamY + 0.5, stage.halfZ + 0.5); // B: smale beam-lamper
  const midX = (beamX + spotX) / 2;
  const midY = trussY + 0.55;
  addTruss(midX, midY + 0.5, stage.halfZ); // M: moving heads mellom B og C, følger bevegelsene til B
  addTruss(spotX, spotY + 0.5, stage.halfZ - 0.5); // C: spotter med bredere stråler
  const washX = stage.x + 5.9;
  const washY = trussY - 0.6;
  addTruss(washX, washY + 0.45, stage.halfZ - 0.5); // W: wash rett ned på scenen (søylene foran LED-veggen)
  const towerX = stage.x + 6.9;
  const towerZ = stage.halfZ - 0.6;
  for (const s of [-1, 1]) {
    const h = trussY + 0.6 - stage.y;
    const t = new THREE.Mesh(trussGeometry(h, 0.36), trussMat);
    t.rotation.x = Math.PI / 2; // står loddrett
    t.position.set(towerX, stage.y + h / 2, s * towerZ);
    t.raycast = () => {};
    G.add(t);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 0.9), trussMat);
    foot.position.set(towerX, stage.y + 0.03, s * towerZ);
    G.add(foot);
  }
  const longGeo = beamGeometry(60, 0.1, 1.6);
  const shortGeo = beamGeometry(11, 0.08, 0.6); // slutter under taket
  const fixtureGeo = new THREE.BoxGeometry(0.34, 0.42, 0.34);
  const addHead = (x: number, y: number, z: number, i: number, n: number, floor: boolean) => {
    const body = new THREE.Mesh(fixtureGeo, black);
    body.position.set(x, y + (floor ? -0.25 : 0.2), z);
    G.add(body);
    const mat = beamMaterial(PALETTE[0], 2.0, 1.0, clip);
    const beam = new THREE.Mesh(floor ? shortGeo : longGeo, mat);
    beam.position.set(x, y, z);
    beam.frustumCulled = false;
    beam.raycast = () => {};
    G.add(beam);
    heads.push({ beam, mat, i, u: (i / (n - 1)) * 2 - 1, floor, dir: new THREE.Vector3(0, -1, 0) });
  };
  const nTop = 10;
  for (let i = 0; i < nTop; i++) addHead(trussX, trussY, -stage.halfZ + 1 + (i * (stage.halfZ * 2 - 2)) / (nTop - 1), i, nTop, false);
  const nFloor = 6;
  for (let i = 0; i < nFloor; i++) addHead(stage.x + 0.4, stage.y + 0.3, -7.5 + i * 3, i, nFloor, true);

  // ---------- flere lamper i riggen: hver rad er én InstancedMesh for strålene, linsene og lampehusene ----------
  interface Fix extends Aim {
    p: THREE.Vector3;
    dir: THREE.Vector3;
    side: number;
  }
  interface Bank {
    fix: Fix[];
    beams: THREE.InstancedMesh;
    lens: THREE.InstancedMesh;
    /** Hvor fort lampene snur seg (per sekund): rolig i rolige partier, kjapt i kraftige. */
    turn: number;
  }
  const bodyHang = new THREE.BoxGeometry(0.36, 0.44, 0.36);
  const bodyPar = new THREE.CylinderGeometry(0.15, 0.13, 0.32, 10);
  const makeBank = (pts: [number, number, number][], beamGeo: THREE.BufferGeometry, edge: number, falloff: number, lensR: number, body: THREE.BufferGeometry, bodyDy: number, floor = false): Bank => {
    const n = pts.length;
    const beams = new THREE.InstancedMesh(beamGeo, instancedBeamMaterial(edge, falloff, clip), n);
    const lens = new THREE.InstancedMesh(new THREE.SphereGeometry(lensR, 10, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), n);
    const bodies = new THREE.InstancedMesh(body, black, n);
    const m4 = new THREE.Matrix4();
    const off = new THREE.Color(0, 0, 0);
    const fix = pts.map(([x, y, z], i) => {
      bodies.setMatrixAt(i, m4.makeTranslation(x, y + bodyDy, z));
      lens.setMatrixAt(i, m4.makeTranslation(x, y, z));
      beams.setMatrixAt(i, m4.makeTranslation(x, y, z));
      beams.setColorAt(i, off);
      lens.setColorAt(i, off);
      return { p: new THREE.Vector3(x, y, z), dir: new THREE.Vector3(0, -1, 0), i, u: n > 1 ? (i / (n - 1)) * 2 - 1 : 0, floor, side: Math.sign(z) || 1 };
    });
    for (const im of [beams, lens, bodies]) {
      im.frustumCulled = false;
      im.raycast = () => {};
      G.add(im);
    }
    return { fix, beams, lens, turn: 8 };
  };
  const across = (n: number, half: number, x: number, y: number) => Array.from({ length: n }, (_, i) => [x, y, -half + (i * half * 2) / (n - 1)] as [number, number, number]);
  // B: 14 smale beam-lamper (tynne, skarpe stråler langt ut i salen)
  const beamBank = makeBank(across(14, stage.halfZ - 0.2, beamX, beamY), beamGeometry(62, 0.05, 0.75, 12), 2.6, 0.9, 0.09, bodyHang, 0.32);
  // M: 12 moving heads mellom B og C, litt bredere stråler enn B, som peker ut over publikum
  const midBank = makeBank(across(12, stage.halfZ - 0.7, midX, midY), beamGeometry(58, 0.08, 1.2, 14), 2.3, 1.0, 0.11, bodyHang, 0.32);
  // C: 12 spotter med bredere stråler
  const spotBank = makeBank(across(12, stage.halfZ - 1.2, spotX, spotY), beamGeometry(48, 0.12, 2.3, 16), 2.0, 1.1, 0.13, bodyHang, 0.32);
  // W: 12 wash-lamper som lyser rett ned på scenen (søyler av lys foran LED-veggen)
  const washBank = makeBank(across(12, stage.halfZ - 1.2, washX, washY), beamGeometry(washY - stage.y + 0.4, 0.14, 0.75, 16), 1.6, 0.35, 0.13, bodyPar, 0.2);
  // P: 16 par-lamper som lyser på artistene (varmt hvitt i rolige partier)
  const parBank = makeBank(across(16, stage.halfZ - 1.0, parX, parY - 0.3), beamGeometry(14, 0.1, 1.3, 14), 1.6, 1.3, 0.1, bodyPar, 0.15);
  // tårnene: fire lamper i høyden på hvert, som lyser ut over publikum
  const towerPts: [number, number, number][] = [];
  for (const s of [-1, 1]) for (let k = 0; k < 4; k++) towerPts.push([towerX - 0.3, stage.y + 1.6 + k * 2.6, s * towerZ]);
  const towerBank = makeBank(towerPts, beamGeometry(55, 0.06, 1.1, 12), 2.4, 1.0, 0.1, bodyHang, 0, true);
  towerBank.fix.forEach((f, k) => {
    f.i = k % 4; // høyden i tårnet
    f.u = f.side;
  });
  const banks = [beamBank, midBank, spotBank, washBank, parBank, towerBank];

  // ---------- blindere, strobe-lister og LED-bars ----------
  // Selvlysende flater og additive glorier: ingen ekte lyskilder (antallet lys holdes fast).
  const glowTex = smokeTexture();
  interface Lamp {
    mat: THREE.MeshBasicMaterial;
    halo: THREE.SpriteMaterial;
    k: number;
  }
  // blinderfront: 2 × 4 runde lamper
  const blinderTex = (() => {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 64;
    const g = c.getContext('2d')!;
    g.fillStyle = '#0a0a0a';
    g.fillRect(0, 0, 128, 64);
    for (let r = 0; r < 2; r++)
      for (let k = 0; k < 4; k++) {
        const gr = g.createRadialGradient(16 + k * 32, 16 + r * 32, 2, 16 + k * 32, 16 + r * 32, 14);
        gr.addColorStop(0, '#fff');
        gr.addColorStop(0.7, '#ddd');
        gr.addColorStop(1, '#222');
        g.fillStyle = gr;
        g.beginPath();
        g.arc(16 + k * 32, 16 + r * 32, 13, 0, Math.PI * 2);
        g.fill();
      }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const lampFace = (x: number, y: number, z: number, w: number, h: number, color: THREE.ColorRepresentation, haloSize: number, k: number, map?: THREE.Texture): Lamp => {
    const mat = new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false, map: map ?? null });
    const halo = new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    face.rotation.y = -Math.PI / 2; // mot salen
    face.position.set(x - 0.13, y, z);
    face.raycast = () => {};
    G.add(face);
    const sp = new THREE.Sprite(halo);
    sp.position.set(x - 0.3, y, z);
    sp.scale.set(haloSize, haloSize * Math.max(0.5, h / w), 1);
    sp.raycast = () => {};
    G.add(sp);
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.24, h + 0.12, w + 0.12), black);
    box.position.set(x, y, z);
    G.add(box);
    return { mat, halo, k };
  };
  // blindere (2 × 4 varme lamper): fire på trussen og fire på scenekanten
  const blinders: Lamp[] = [];
  const BLIND = new THREE.Color('#ffc677');
  [-7.5, -2.5, 2.5, 7.5].forEach((z, k) => blinders.push(lampFace(trussX - 0.4, trussY - 0.45, z, 1.0, 0.5, BLIND, 3.2, k, blinderTex)));
  [-stage.halfZ + 0.7, -stage.halfZ + 2.0, stage.halfZ - 2.0, stage.halfZ - 0.7].forEach((z, k) => blinders.push(lampFace(stage.x + 0.35, stage.y + 0.45, z, 1.0, 0.5, BLIND, 3.0, k + 4, blinderTex)));
  // strobe-lister: tre på trussen, fire på scenekanten
  const strobes: Lamp[] = [];
  [-5, 0, 5].forEach((z, k) => strobes.push(lampFace(trussX - 0.4, trussY + 0.35, z, 1.4, 0.16, '#ffffff', 3.4, k)));
  [-6.5, -2.2, 2.2, 6.5].forEach((z, k) => strobes.push(lampFace(stage.x + 0.3, stage.y + 0.12, z, 1.2, 0.14, '#ffffff', 2.6, k + 3)));
  // LED-bars stående på scenen foran LED-veggen
  const bars: Lamp[] = [];
  for (let k = 0; k < 12; k++) bars.push(lampFace(stage.x + 6.9, stage.y + 0.8, -7.7 + k * 1.4, 0.12, 1.5, '#ffffff', 1.2, k));
  const setLamp = (l: Lamp, c: THREE.Color, v: number, halo = 0.6) => {
    l.mat.color.copy(c).multiplyScalar(Math.max(0.03, v * 2.2));
    l.halo.color.copy(c);
    l.halo.opacity = Math.min(1, v * halo);
  };

  // ---------- lasere: vifter fra trussen og scenegulvet ----------
  interface Laser {
    g: THREE.Group;
    mat: THREE.ShaderMaterial;
    beams: THREE.Mesh[];
    k: number;
    floor: boolean;
  }
  const lasers: Laser[] = [];
  const laserGeo = beamGeometry(60, 0.008, 0.05, 6);
  const FAN = 9;
  const addLaser = (x: number, y: number, z: number, k: number, floor: boolean) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    G.add(g);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.22, 0.36), black);
    body.position.set(x, y + (floor ? -0.15 : 0.15), z);
    G.add(body);
    const mat = beamMaterial('#4fd0ff', 1.4, 0.45, clip);
    const beams: THREE.Mesh[] = [];
    for (let b = 0; b < FAN; b++) {
      const m = new THREE.Mesh(laserGeo, mat);
      m.frustumCulled = false;
      m.raycast = () => {};
      g.add(m);
      beams.push(m);
    }
    lasers.push({ g, mat, beams, k, floor });
  };
  [-8, -4, 0, 4, 8].forEach((z, k) => addLaser(trussX - 0.3, trussY - 0.1, z, k, false));
  [-5.5, 5.5].forEach((z, k) => addLaser(stage.x + 0.5, stage.y + 0.25, z, k + 5, true));
  const LASER_COLS = ['#4fd0ff', '#ffffff', '#3bff6a', '#7a5bff'].map((c) => new THREE.Color(c));

  // ---------- seks lysrader i taket over publikum (som på bildet fra teltet) ----------
  // Én truss per rad langs hele salen, med lamper hver 2,5. meter som lyser ned i røyken. Strålene, linsene
  // og lampehusene er hver sin InstancedMesh, så hele taket er noen få tegnekall.
  const SPACING = 2.5;
  const rowFix: { x: number; y: number; z: number; row: number; k: number }[] = [];
  site.rows.lines.forEach(([z, y], row) => {
    const t = new THREE.Mesh(new THREE.BoxGeometry(site.rows.x1 - site.rows.x0 + 1, 0.35, 0.35), black);
    t.position.set((site.rows.x0 + site.rows.x1) / 2, y + 0.35, z);
    G.add(t);
    // k = 0 nærmest scenen, så jakter går fra scenen og bakover
    for (let x = site.rows.x1, k = 0; x >= site.rows.x0; x -= SPACING, k++) rowFix.push({ x, y, z, row, k });
  });
  const ROW_LEN = Math.max(...rowFix.map((f) => f.k)) + 1;
  const rowBeams = new THREE.InstancedMesh(beamGeometry(16, 0.07, 0.7, 16), instancedBeamMaterial(2.4, 0.9, clip), rowFix.length);
  const rowLens = new THREE.InstancedMesh(new THREE.CircleGeometry(0.16, 12), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), rowFix.length);
  const rowBody = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.17, 0.4, 10), black, rowFix.length);
  {
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI); // strålen peker ned
    const qLens = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
    const one = new THREE.Vector3(1, 1, 1);
    rowFix.forEach((f, i) => {
      rowBody.setMatrixAt(i, m4.makeTranslation(f.x, f.y, f.z));
      rowLens.setMatrixAt(i, m4.compose(new THREE.Vector3(f.x, f.y - 0.21, f.z), qLens, one));
      rowBeams.setMatrixAt(i, m4.compose(new THREE.Vector3(f.x, f.y - 0.22, f.z), q, one));
      rowBeams.setColorAt(i, new THREE.Color(0, 0, 0));
      rowLens.setColorAt(i, new THREE.Color(0, 0, 0));
    });
    for (const im of [rowBeams, rowLens, rowBody]) {
      im.frustumCulled = false;
      im.raycast = () => {};
      G.add(im);
    }
  }
  const rq = new THREE.Quaternion();
  const re = new THREE.Euler();
  const rm = new THREE.Matrix4();
  const rp = new THREE.Vector3();
  const rOne = new THREE.Vector3(1, 1, 1);
  const rc = new THREE.Color();
  const lq = new THREE.Quaternion();
  const le = new THREE.Euler();

  // ---------- røyk langs scenekanten ----------
  const smokeMat = new THREE.SpriteMaterial({ map: smokeTexture(), color: 0xffffff, transparent: true, opacity: 0.07, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const smoke: { s: THREE.Sprite; x: number; z: number; y: number; ph: number }[] = [];
  for (let k = 0; k < 28; k++) {
    const s = new THREE.Sprite(smokeMat);
    const x = stage.x - 1 - R() * 7;
    const z = (R() - 0.5) * stage.halfZ * 2.4;
    const y = 0.8 + R() * 2.2;
    s.scale.setScalar(4 + R() * 4);
    s.position.set(x, y, z);
    s.raycast = () => {};
    G.add(s);
    smoke.push({ s, x, z, y, ph: R() * 10 });
  }

  // ---------- pyro (flammekastere) og CO2 langs scenekanten ----------
  // Pyroen går bare når man trykker på knappen: et kort trykk fyrer alle åtte, og holder man inne, fyrer
  // annenhver (partall, oddetall, partall …). Hver flamme er en flate som alltid vender mot kameraet
  // (rundt loddaksen) og tegnes i en egen skyggelegger. Som flammene i aftermovien (f.eks. 73,1 s og 59,8 s):
  // smal stråle fra dysen som vider seg litt ut oppover, hvit-gul kjerne og frynsete oransje kanter. Mens
  // ventilen er åpen står søylen; når den stenger, slipper bunnen dysen og stiger fortere og fortere opp til
  // toppen (som selv fortsetter litt opp), så det til slutt bare er en kort, kjøligere tunge igjen øverst som
  // brenner ut og etterlater en sky av mørk røyk. CO2-kanonene i hjørnene går fortsatt på droppene i musikken.
  const FLAME_H = 11; // flaten; søylen står ca. 9,5 m, og det som slipper stiger et stykke til
  const FLAME_BURN = 0.7; // et enkelt skudd: ventilen står åpen 0,7 s
  const FLAME_REL = 0.55; // fra ventilen stenger til bunnen har nådd toppen og flammen er borte
  const flameMat = () =>
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uAge: { value: 0 },
        uBurn: { value: 1 },
        uRel: { value: FLAME_REL },
        uSeed: { value: Math.random() * 10 },
        uGain: { value: 0 },
      },
      vertexShader: /* glsl */ `
        #include <common>
        #include <clipping_planes_pars_vertex>
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 center = (modelMatrix * vec4(0.0, position.y, 0.0, 1.0)).xyz;
          vec3 up = normalize((modelMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
          vec3 right = normalize(cross(up, normalize(cameraPosition - center)));
          vec4 mvPosition = viewMatrix * vec4(center + right * position.x, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <clipping_planes_vertex>
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uAge; // s siden ventilen åpnet
        uniform float uBurn; // s ventilen står åpen
        uniform float uRel; // s fra ventilen stenger til flammen er borte
        uniform float uSeed;
        uniform float uGain;
        varying vec2 vUv;
        #include <clipping_planes_pars_fragment>
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
        }
        float fbm(vec2 p) {
          float v = 0.0, a = 0.5;
          for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
          return v;
        }
        void main() {
          #include <clipping_planes_fragment>
          float y = vUv.y;
          float x = vUv.x - 0.5;
          float t = uTime * 3.2;
          float n = fbm(vec2(x * 4.0 + uSeed, y * 3.0 - t));
          float n2 = fbm(vec2(x * 9.0 - uSeed, y * 6.5 - t * 1.8));
          // ventilen åpen: toppen skyter opp på ca. 0,15 s
          float up = clamp(uAge / 0.15, 0.0, 1.0);
          up = 1.0 - (1.0 - up) * (1.0 - up);
          // ventilen stengt: r går fra 0 til 1 mens det som er igjen brenner opp
          float r = clamp((uAge - uBurn) / uRel, 0.0, 1.0);
          // toppen fortsetter litt opp etter at ventilen er stengt
          float top = (0.86 + 0.1 * r) * up * (0.86 + 0.14 * n);
          // bunnen slipper dysen og stiger fortere og fortere, til den når toppen; frynsete underkant
          float bottom = (0.86 + 0.1 * r) * pow(r, 1.5) * 1.04 + (n2 - 0.5) * 0.12 * r;
          // smal stråle fra dysen, som vider seg litt ut oppover; det som slipper blåser seg litt opp
          float width = mix(0.04, 0.36, smoothstep(0.02, 0.8, y)) * (0.75 + 0.5 * n) * (1.0 + 0.4 * r);
          float xd = abs(x + (n - 0.5) * 0.34 * y);
          float body = smoothstep(width, width * 0.2, xd);
          float vert = smoothstep(top, top - 0.24, y) * smoothstep(bottom - 0.02, bottom + 0.2, y);
          float d = body * vert * (0.6 + 0.6 * n2);
          // hvit-gul kjerne langt opp (som i aftermovien), oransje i kantene og øverst; det som slipper
          // kjøles ned mot oransje og rødt
          float temp = clamp(d * (1.45 - y * 0.7) + 0.12 * n2, 0.0, 1.0) * (1.0 - 0.45 * r);
          vec3 col = mix(vec3(0.55, 0.04, 0.0), vec3(1.0, 0.32, 0.02), smoothstep(0.08, 0.42, temp));
          col = mix(col, vec3(1.0, 0.72, 0.22), smoothstep(0.42, 0.72, temp));
          col = mix(col, vec3(1.0, 0.97, 0.86), smoothstep(0.72, 1.0, temp));
          float fade = 1.0 - smoothstep(0.82, 1.0, r); // den siste tungen brenner ut helt til slutt
          gl_FragColor = vec4(col * 1.7, clamp(d * 1.4, 0.0, 1.0) * fade * uGain);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      clipping: true,
      fog: false,
    });
  const SHOTS = 6;
  const ALT = 0.4; // når knappen holdes inne: hver halvdel brenner 0,4 s, og er av like lenge
  const flameGeo = new THREE.PlaneGeometry(2.4, FLAME_H, 1, 1);
  flameGeo.translate(0, FLAME_H / 2, 0);
  const smokeDark = new THREE.SpriteMaterial({ map: smokeMat.map, color: 0x2a2624, transparent: true, opacity: 0, depthWrite: false, fog: false });
  /**
   * Ett skudd fra en flammekaster. Hvert trykk gir et fullt skudd, og de forrige får brenne ut mens det neste
   * skyter opp. Et skudd varer ca. 0,95 s, og ingen rekker mer enn 6 trykk i sekundet, så SHOTS holder; trykker
   * man enda fortere, startes det eldste på nytt.
   */
  interface Shot {
    mesh: THREE.Mesh;
    mat: THREE.ShaderMaterial;
    age: number;
    /** Hvor lenge ventilen står åpen (s). */
    burn: number;
  }
  interface Flame {
    shots: Shot[];
    smoke: THREE.Sprite[];
    smokeAge: number;
    smokeMat: THREE.SpriteMaterial;
    x: number;
    z: number;
  }
  const flames: Flame[] = [];
  for (let k = 0; k < 8; k++) {
    const x = stage.x + 0.45;
    const z = -8.4 + k * 2.4;
    const unit = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.32, 0.45), black);
    unit.position.set(x, stage.y + 0.16, z);
    G.add(unit);
    const shots: Shot[] = [];
    for (let i = 0; i < SHOTS; i++) {
      const mat = flameMat();
      const mesh = new THREE.Mesh(flameGeo, mat);
      mesh.position.set(x, stage.y + 0.3, z);
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.raycast = () => {};
      G.add(mesh);
      shots.push({ mesh, mat, age: -1, burn: FLAME_BURN });
    }
    const sm = smokeDark.clone();
    const smoke: THREE.Sprite[] = [];
    for (let i = 0; i < 4; i++) {
      const sp = new THREE.Sprite(sm);
      sp.visible = false;
      sp.raycast = () => {};
      G.add(sp);
      smoke.push(sp);
    }
    flames.push({ shots, smoke, smokeAge: -1, smokeMat: sm, x, z });
  }
  // CO2-kanoner i hjørnene av scenen (hvite søyler)
  const smokeTex = smokeMat.map!;
  interface Jet {
    x: number;
    z: number;
    age: number;
    life: number;
    height: number;
    sprites: THREE.Sprite[];
    mat: THREE.SpriteMaterial;
  }
  const co2: Jet[] = [];
  for (const z of [-stage.halfZ + 0.6, stage.halfZ - 0.6]) {
    const mat = new THREE.SpriteMaterial({ map: smokeTex, color: 0xe8eef5, transparent: true, opacity: 0, depthWrite: false, fog: false });
    const sprites: THREE.Sprite[] = [];
    for (let k = 0; k < 7; k++) {
      const sp = new THREE.Sprite(mat);
      sp.visible = false;
      sp.raycast = () => {};
      G.add(sp);
      sprites.push(sp);
    }
    co2.push({ x: stage.x + 0.6, z, age: -1, life: 1.6, height: 9, sprites, mat });
  }
  const fireCo2 = () => {
    if (!CO2_ON) return;
    for (const j of co2) j.age = 0;
  };
  const fireFlames = (which: (k: number) => boolean, burn = FLAME_BURN) =>
    flames.forEach((f, k) => {
      if (!which(k)) return;
      // et ledig skudd, ellers det som har kommet lengst
      const s = f.shots.find((s) => s.age < 0) ?? f.shots.reduce((a, b) => (a.age > b.age ? a : b));
      s.age = 0;
      s.burn = burn;
    });
  const updateJets = (dt: number, t: number) => {
    let glowSum = 0;
    for (const f of flames) {
      if (f.smokeAge < 0) for (const sp of f.smoke) sp.visible = false;
      for (const s of f.shots) {
        if (s.age < 0) {
          s.mesh.visible = false; // (oppvarmingen slår på alt én gang)
          continue;
        }
        s.age += dt;
        if (s.age >= s.burn + FLAME_REL) {
          s.age = -1;
          s.mesh.visible = false;
          continue;
        }
        s.mesh.visible = true;
        const u = s.mat.uniforms;
        u.uAge.value = s.age;
        u.uBurn.value = s.burn;
        u.uTime.value = t;
        u.uGain.value = 1;
        const r = Math.max(0, (s.age - s.burn) / FLAME_REL); // 0 mens ventilen er åpen, så opp mot 1
        glowSum += 0.7 * Math.min(1, s.age / 0.15) * (1 - r);
        if (r > 0.6 && f.smokeAge < 0) f.smokeAge = 0; // røyken starter når det siste brenner ut oppe
      }
      if (f.smokeAge >= 0) {
        f.smokeAge += dt;
        const v = f.smokeAge / 2.4;
        if (v >= 1) {
          f.smokeAge = -1;
          for (const sp of f.smoke) sp.visible = false;
        } else {
          f.smokeMat.opacity = 0.42 * (1 - v) * Math.min(1, v * 6);
          f.smoke.forEach((sp, i) => {
            sp.visible = true;
            sp.position.set(f.x + Math.sin(i * 2.1 + v * 3) * 0.6, stage.y + FLAME_H * 0.8 + v * 4.5 + i * 0.7, f.z + Math.cos(i * 1.7) * 0.5);
            sp.scale.setScalar(1.6 + v * 4 + i * 0.4);
          });
        }
      }
    }
    for (const j of co2) {
      if (j.age < 0) {
        for (const sp of j.sprites) sp.visible = false;
        continue;
      }
      j.age += dt;
      const u = j.age / j.life;
      if (u >= 1) {
        j.age = -1;
        for (const sp of j.sprites) sp.visible = false;
        continue;
      }
      const rise = Math.min(1, u * 2.5);
      j.mat.opacity = 0.55 * (1 - u);
      j.sprites.forEach((sp, k) => {
        const f = (k + 1) / j.sprites.length;
        sp.visible = true;
        sp.position.set(j.x + Math.sin(j.age * 9 + k) * 0.08, stage.y + 0.3 + j.height * rise * f, j.z);
        sp.scale.setScalar((1.2 + 2.6 * f) * (0.6 + 0.4 * rise));
      });
    }
    // flere skudd oppå hverandre lyser ikke opp salen mer enn to gjør
    return Math.min(1.4, glowSum / flames.length);
  };
  // knappen: kort trykk = alle, hold inne = annenhver. I bølgemodus fyrer hvert trykk den neste i rekka langs
  // scenekanten. Holder man inne, starter bølgen helt ytterst på den siden rekka var nærmest, går bortover,
  // snur i enden og går tilbake.
  const CHASE = 0.09; // s mellom hver flammekaster i bølgen
  const CHASE_HOLD = 0.2; // s knappen må holdes inne før det regnes som hold (kortere er et trykk)
  // ventilen står bare så lenge at toppen rekker helt opp (0,15 s), så hvert skudd er ferdig før det neste kommer;
  // det som slipper, brenner opp like fort som ellers (FLAME_REL)
  const CHASE_BURN = 0.15;
  let holdMode: PyroMode = 'alt';
  let chaseK = -1; // den som fyrte sist; bølgen fortsetter derfra ved neste trykk
  let chaseDir = 1;
  /** Neste flammekaster i bølgen; snur i endene uten å fyre den ytterste to ganger. */
  const chaseNext = () => {
    if (chaseK + chaseDir < 0 || chaseK + chaseDir >= flames.length) chaseDir = -chaseDir;
    chaseK += chaseDir;
    const c = chaseK;
    fireFlames((k) => k === c, CHASE_BURN);
  };
  let holdDown = false;
  let holdT = 0;
  let nextAlt = 0;
  let altOdd = false;
  const FIRE = new THREE.Color('#ff7a1a');
  const FIRE_TMP = new THREE.Color();

  // ---------- visuals på skjermene ----------
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 144;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  let title: string | null = null; // tekst under logoen (setTitle)
  // UKA-logoen (røde bokstaver på hvitt) beskåret og gjort om til lysende rødt på gjennomsiktig
  let logo: HTMLCanvasElement | null = null;
  const logoImg = new Image();
  logoImg.onload = () => {
    const src = { x: 12, y: 15, w: 118, h: 33 };
    const k = 4;
    const c = document.createElement('canvas');
    c.width = src.w * k;
    c.height = src.h * k;
    const g = c.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(logoImg, src.x, src.y, src.w, src.h, 0, 0, c.width, c.height);
    const d = g.getImageData(0, 0, c.width, c.height);
    const px = d.data;
    for (let i = 0; i < px.length; i += 4) {
      const t = Math.min(1, Math.max(0, (255 - px[i + 1]) / 235)) * (px[i + 3] / 255);
      px[i] = 240;
      px[i + 1] = 32;
      px[i + 2] = 44;
      px[i + 3] = Math.round(255 * t);
    }
    g.putImageData(d, 0, 0);
    logo = c;
  };
  logoImg.src = ukaLogoUrl;
  const saved = site.leds.map((m) => ({ m, map: m.map, ei: m.emissiveIntensity }));
  let drawn = -1;
  const drawVisual = (_beat: number, kick: number, color: THREE.Color) => {
    const css = `#${color.getHexString()}`;
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, 256, 144);
    // UKA-logoen, som pulserer på slagene (og en tekst under, når den er satt)
    if (logo) {
      const sc = 1 + 0.08 * kick;
      const w = (title ? 170 : 200) * sc;
      const h = (w * logo.height) / logo.width;
      const cy = title ? 54 : 72;
      ctx.drawImage(logo, 128 - w / 2, cy - h / 2, w, h);
    }
    if (title) {
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${Math.round(30 * (1 + 0.05 * kick))}px system-ui, -apple-system, Helvetica, Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(title, 128, 110);
    }
    // farget blink på slaget
    ctx.globalAlpha = 0.25 * kick;
    ctx.fillStyle = css;
    ctx.fillRect(0, 0, 256, 144);
    ctx.globalAlpha = 1;
    tex.needsUpdate = true;
  };

  // ---------- bevegelsesmønstre for strålene (tilt fra loddlinja og pan, 0 = mot salen) ----------
  // `b` er bevegelsesklokka (slag, men saktere i rolige partier og raskere i kraftige); `h.u` er plassen i rekka.
  const dirOf = (tilt: number, pan: number, up: boolean, o: THREE.Vector3) =>
    o.set(-Math.sin(tilt) * Math.cos(pan), (up ? 1 : -1) * Math.cos(tilt), Math.sin(tilt) * Math.sin(pan));
  const d2r = THREE.MathUtils.degToRad;
  const patterns: ((h: Aim, b: number, o: THREE.Vector3) => THREE.Vector3)[] = [
    // vifte som sveiper
    (h, b, o) => (h.floor ? dirOf(d2r(25 + 10 * Math.sin(b * 0.4)), d2r(h.u * 2.5 * 12), true, o) : dirOf(d2r(55 + 12 * Math.sin(b * 0.5)), d2r(h.u * 4.5 * 7 + 18 * Math.sin(b * 0.25)), false, o)),
    // kryss
    (h, b, o) => (h.floor ? dirOf(d2r(30), d2r((h.i % 2 ? 1 : -1) * 28 * Math.sin(b * 0.5)), true, o) : dirOf(d2r(58), d2r((h.i % 2 ? 1 : -1) * 32 * Math.sin(b * 0.5)), false, o)),
    // sirkler
    (h, b, o) => (h.floor ? dirOf(d2r(28 + 14 * Math.sin(b * 0.5 + h.i)), d2r(30 * Math.cos(b * 0.5 + h.i)), true, o) : dirOf(d2r(50 + 15 * Math.sin(b * 0.5 + h.i * 0.6)), d2r(25 * Math.cos(b * 0.5 + h.i * 0.6)), false, o)),
    // vegg ut over publikum
    (h, b, o) => (h.floor ? dirOf(d2r(12), d2r(h.u * 2.5 * 6), true, o) : dirOf(d2r(72 + 4 * Math.sin(b * 0.25)), d2r(h.u * 4.5 * 3.5), false, o)),
    // bølge: tiltet går som en bølge bortover trussen
    (h, b, o) => (h.floor ? dirOf(d2r(20 + 15 * Math.sin(b * Math.PI * 0.5 + h.i)), d2r(h.u * 2.5 * 9), true, o) : dirOf(d2r(55 + 18 * Math.sin(b * Math.PI * 0.5 + h.i * 0.7)), d2r(h.u * 4.5 * 6), false, o)),
    // vifte som åpner og lukker seg
    (h, b, o) => (h.floor ? dirOf(d2r(18), d2r(h.u * 2.5 * (4 + 10 * Math.abs(Math.sin(b * 0.25)))), true, o) : dirOf(d2r(62), d2r(h.u * 4.5 * (2 + 8 * Math.abs(Math.sin(b * 0.25)))), false, o)),
  ];
  // rolige partier bruker bare de rolige mønstrene (vegg, vifte, åpne/lukke)
  const CALM_PATS = [3, 0, 5];
  const ALL_PATS = [0, 1, 2, 3, 4, 5];
  // av/på-mønstre for strålene (på slagene): alle, annenhver på slaget, eller én og én som jager bortover
  const mask = (h: Aim, b: number, mode: number) =>
    mode === 0 ? 1 : mode === 1 ? ((Math.floor(b) + h.i) % 2 ? 1 : 0.08) : Math.max(0.08, 1 - Math.abs(((b * 2) % 10) - (h.floor ? h.i : (h.u + 1) * 4.5)) * 0.7);
  // «Looks»: hvilke lampegrupper som er i bruk. Aldri alt samtidig: hver frase (16 slag) har sin kombinasjon,
  // og gruppene toner inn og ut. Wash-lampene rett ned på scenen passer ikke til denne konserten og er ikke med
  // i noen look, men står i riggen og kan tas i bruk senere.
  type Grp = 'heads' | 'floor' | 'beams' | 'mids' | 'spots' | 'towers' | 'pars' | 'wash';
  type Look = Partial<Record<Grp, number>>;
  const LOOKS: Record<PartKind, Look[]> = {
    // første frase etter droppet: smale beams fra riggen og ballyhoo fra scenekanten
    peak: [{ beams: 1, mids: 1, floor: 1 }, { heads: 1, towers: 1 }, { spots: 1, mids: 1, floor: 1 }, { beams: 1, mids: 1, towers: 1 }],
    groove: [{ heads: 1 }, { spots: 1, mids: 0.8 }, { beams: 0.8, mids: 0.8 }],
    build: [{ heads: 1, mids: 1 }, { beams: 1, mids: 1 }],
    break: [{ spots: 1 }, { heads: 1, mids: 0.7 }],
    calm: [{ spots: 1, pars: 0.4 }, { heads: 1, pars: 0.4 }],
    blackout: [{}],
  };
  const GRPS: Grp[] = ['heads', 'floor', 'beams', 'mids', 'spots', 'towers', 'pars', 'wash'];
  const grp: Record<Grp, number> = { heads: 0, floor: 0, beams: 0, mids: 0, spots: 0, towers: 0, pars: 0, wash: 0 };
  // Få farger: hver del av låta har én hovedfarge og én aksentfarge, og de skifter bare når delen skifter.
  // Rødt og blått kjøres ensfarget (ikke blandet med hvitt). Rolige partier er dypt blå og fiolette.
  const SCHEMES = [
    ['#2340ff', '#2340ff'], // bare blått
    ['#ff1e2e', '#ff1e2e'], // bare rødt
    ['#ff9a1f', '#fff1dc'], // ravgult og varmt hvitt
    ['#2340ff', '#ff2fa0'], // blått og magenta
  ].map(([x, y]) => [new THREE.Color(x), new THREE.Color(y)]);
  // Starten av låta (delene fram til det andre droppet, ca. 55 s i aftermovien) holdes i lyse, kalde
  // farger: blått i flere varianter, ikke rødt og ikke hvitt.
  const START_PARTS = 8;
  const COOL_SCHEMES = [
    ['#3d6bff', '#3d6bff'], // lyst blått
    ['#29b8ff', '#3d6bff'], // cyan og blått
    ['#6a4dff', '#3d6bff'], // fiolett og blått
    ['#29d8ff', '#29d8ff'], // isblått
  ].map(([x, y]) => [new THREE.Color(x), new THREE.Color(y)]);
  // Fra oppbyggingen inn mot 2 min i aftermovien (del 12, 1:52) og ut låta: varme farger, rødt, oransje og
  // ravgult, og de rolige partiene glir mot dyp rødt i stedet for blått (ikke blått sammen med rødt).
  const WARM_FROM = 12;
  const WARM_SCHEMES = [
    ['#ff1e2e', '#ff1e2e'], // bare rødt
    ['#ff3a12', '#ff7a1a'], // rødoransje og oransje
    ['#ff1e2e', '#ff9a1f'], // rødt og ravgult
    ['#e0102a', '#ff4a10'], // dyp rød og rødoransje
  ].map(([x, y]) => [new THREE.Color(x), new THREE.Color(y)]);
  const CALM_WARM_A = new THREE.Color('#c80a1a'); // dyp rød
  const CALM_WARM_B = new THREE.Color('#ff3a0a'); // glødende rødoransje
  const putFix = (bk: Bank, k: number, aim: THREE.Vector3, turn: number, c: THREE.Color, v: number) => {
    const f = bk.fix[k];
    f.dir.lerp(aim, turn).normalize();
    rq.setFromUnitVectors(Y, f.dir);
    bk.beams.setMatrixAt(k, rm.compose(f.p, rq, rOne));
    rc.copy(c).multiplyScalar(Math.max(0, v));
    bk.beams.setColorAt(k, rc);
    bk.lens.setColorAt(k, rc.multiplyScalar(2.2));
  };
  // par-lampene peker fast mot artistene foran på scenen
  const parAim = parBank.fix.map((f) => new THREE.Vector3(stage.x + 1.6, stage.y + 1.2, f.p.z * 0.85).sub(f.p).normalize());
  const a = new THREE.Vector3();
  const bb = new THREE.Vector3();
  const Y = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();
  const col2 = new THREE.Color();
  const colT = new THREE.Color();
  const col2T = new THREE.Color();
  const WHITE = new THREE.Color(1, 1, 1);
  const CALM_A = new THREE.Color('#1a2fff'); // dyp blå
  const CALM_B = new THREE.Color('#5a24ff'); // fiolett
  const PAR = new THREE.Color('#ffd2a0'); // varmt hvitt

  let on = false;
  let last = 0;
  let screen: THREE.Texture | null = null; // video på skjermene i stedet for de tegnede visualsene
  let lastT = 0;
  let wasHype = false;
  const hsl = { h: 0, s: 0, l: 0 };
  let hypeStart = -99;
  let current: Drive | null = null;
  let prevDemo = 0;
  let laserMix = 0; // 0 = vanlig lys, 1 = bare lasere
  let rowMix = 0; // lysradene i taket: 0 = av, 1 = på
  let blindHit = 0;
  let lastBar = -1;
  let energy = 0.5; // hvor mye showet gir, glattet (0 = helt rolig, 1 = fullt kjør)
  let dark = 0; // blackout før droppet
  let motion = 0; // bevegelsesklokka (se mønstrene)
  let lastBeat = 0;
  let wasPeak = false;
  // Slutten: når aftermovien er over (end()) slukkes showlyset, blinderne toner ned, UKA-logoen kommer på
  // skjermene og salslyset (lysradene i taket, varmt hvitt) skrus på. Står slik til videoen startes igjen.
  let endT = -1; // sekunder siden videoen sluttet (−1 = ikke slutt)
  let blindHold = 0; // blinderne på for fullt (0–1)
  const HOUSE = new THREE.Color('#ffe6c4');
  // vanlig taklys i teltet: noen punktlys høyt oppe langs midten, alltid i scenen (så antallet lys holdes
  // fast), men av til konserten er over
  const HOUSE_I = 15000;
  const houseLights = [0.15, 0.5, 0.85].map((u) => {
    const l = new THREE.PointLight(HOUSE, 0, 80, 2);
    l.position.set(site.rows.x0 + (site.rows.x1 - site.rows.x0) * u, tent.eave - 0.5, 0);
    G.add(l);
    return l;
  });
  const still = (t: number): Drive => ({
    beat: (t * BPM) / 120,
    kick: 0,
    level: 0.2,
    hype: false,
    pyro: false,
    part: { kind: 'calm', energy: 0, progress: 0, start: 0, index: 0 },
  });
  const drawEnd = (k: number) => {
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, 256, 144);
    if (logo && k > 0) {
      ctx.globalAlpha = k;
      const w = title ? 170 : 200;
      const h = (w * logo.height) / logo.width;
      ctx.drawImage(logo, 128 - w / 2, (title ? 54 : 72) - h / 2, w, h);
      if (title) {
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 30px system-ui, -apple-system, Helvetica, Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(title, 128, 110);
      }
      ctx.globalAlpha = 1;
    }
    tex.needsUpdate = true;
  };
  const demo = (t: number): Drive => {
    const beat = (t * BPM) / 60;
    const sec = Math.floor(beat / SECTION);
    const inSec = beat % SECTION;
    const hype = sec % 4 === 3 && inSec >= 12; // strobe de siste fire slagene i hver fjerde del
    // pyro når takten passerer starten på det kraftige partiet (uavhengig av bildefrekvensen)
    const pyroBeat = sec * SECTION + 12;
    const pyro = sec % 4 === 3 && prevDemo < pyroBeat && beat >= pyroBeat;
    prevDemo = beat;
    // delene: driv, rolig, oppbygging (halvannen del), et halvt slag blackout, og droppet
    const k4 = sec % 4;
    const s0 = sec * SECTION;
    let part: Drive['part'];
    if (k4 === 0) part = { kind: 'groove', energy: 0.55, progress: inSec / SECTION, start: s0, index: sec * 4 };
    else if (k4 === 1) part = { kind: 'calm', energy: 0.15, progress: inSec / SECTION, start: s0, index: sec * 4 };
    else if (k4 === 2 || inSec < 11.5) {
      const b0 = (sec - k4 + 2) * SECTION;
      const pr = Math.min(1, (beat - b0) / 27.5);
      part = { kind: 'build', energy: 0.4 + 0.55 * pr, progress: pr, start: b0, index: (sec - k4) * 4 + 2 };
    } else if (inSec < 12) part = { kind: 'blackout', energy: 0.05, progress: (inSec - 11.5) * 2, start: s0 + 11.5, index: sec * 4 + 1 };
    else part = { kind: 'peak', energy: 1, progress: (inSec - 12) / 4, start: s0 + 12, index: sec * 4 + 2 };
    // hver åttende del er et laserparti
    return { beat, kick: Math.exp(-(beat % 1) * 5), level: 0.7, hype, pyro, laser: sec % 8 === 6, part };
  };
  return {
    group: G,
    setOn(v: boolean) {
      on = v;
      G.visible = v;
      // ny start: ingen tid igjen fra forrige gang (eller fra oppvarmingen)
      lastT = 0;
      laserMix = 0;
      rowMix = 0;
      blindHit = 0;
      prevDemo = 0;
      for (const g of GRPS) grp[g] = 0;
      energy = 0.5;
      dark = 0;
      motion = 0;
      lastBeat = 0;
      wasPeak = false;
      endT = -1;
      blindHold = 0;
      for (const s of saved) {
        s.m.map = v ? screen ?? tex : s.map;
        if (!v) s.m.emissiveIntensity = s.ei;
      }
      drawn = -1;
    },
    get on() {
      return on;
    },
    /** Det som drev showet sist (takt, dropp, laser): brukes av cinematic-kameraet. */
    get drive() {
      return current;
    },
    /** Tekst under UKA-logoen på skjermene (f.eks. «100 ÅR»), eller null for bare logoen. */
    setTitle(t: string | null) {
      title = t;
      drawn = -1;
    },
    /** Video på skjermene (eller null for de tegnede visualsene). */
    setScreen(t: THREE.Texture | null) {
      screen = t;
      if (on) for (const s of saved) s.m.map = screen ?? tex;
    },
    /** Aftermovien er over: blinderne toner ned, UKA-logoen på skjermene og salslyset på. */
    end() {
      if (on) endT = 0;
    },
    /** Pyro og CO2 nå. */
    fire(what: 'pyro' | 'co2' = 'pyro') {
      if (what === 'co2') fireCo2();
      else {
        fireFlames(() => true);
      }
    },
    /**
     * Pyroknappen: trykket ned fyrer alle; holdes den inne, fyrer annenhver til den slippes. I bølgemodus
     * (`chase`) fyrer hvert trykk den neste i rekka, og holdes den inne, går bølgen fram og tilbake.
     */
    pyroHold(down: boolean, mode: PyroMode = 'alt') {
      if (down && !holdDown) {
        holdMode = mode;
        holdT = 0;
        if (mode === 'chase') {
          chaseNext();
          nextAlt = CHASE_HOLD;
        } else {
          fireFlames(() => true, ALT);
          nextAlt = ALT;
          altOdd = false;
        }
      }
      holdDown = down;
    },
    update(t: number, drive?: Drive) {
      if (!on) return;
      const dt = Math.min(0.1, Math.max(0, t - lastT));
      lastT = t;
      if (drive) endT = -1;
      else if (endT >= 0) endT += dt;
      const ending = endT >= 0;
      const d = drive ?? (ending ? still(t) : demo(t));
      current = d;
      // fra verden til teltets koordinater, for klippingen av strålene
      G.updateWorldMatrix(true, false);
      clip.uToLocal.value.copy(G.matrixWorld).invert();
      const { beat, kick } = d;
      const sec = Math.floor(beat / SECTION);
      const inSec = beat % SECTION;
      if (d.hype && !wasHype) hypeStart = beat;
      wasHype = d.hype;

      // ---------- dynamikken: hvilken del av låta vi er i, og hvor mye showet gir ----------
      // Rolige partier: få lamper, sakte bevegelser, dype blå toner, ingen blinking. Oppbygging: raskere
      // bevegelser og blinking som blir stadig tettere (1/4 → 1/8 → 1/16). Blackout rett før droppet. Droppet:
      // strobe, blindere og raske bevegelser. Aldri alle lampene samtidig (se LOOKS). Uten deler (live-lytting)
      // brukes lydstyrken og hype.
      const part = d.part;
      const kind: PartKind = part?.kind ?? (d.hype ? 'peak' : 'groove');
      const prog = part?.progress ?? 0;
      const target = part ? part.energy : Math.min(1, 0.3 + 0.45 * d.level + (d.hype ? 0.4 : 0));
      if (kind === 'peak' && target - energy > 0.2) energy = target; // droppet slår inn på slaget
      else energy += (target - energy) * (1 - Math.exp(-dt * (target > energy ? 2.2 : 1.1)));
      dark += ((kind === 'blackout' ? 1 : 0) - dark) * (1 - Math.exp(-dt * (kind === 'blackout' ? 16 : 40)));
      const calm = 1 - THREE.MathUtils.smoothstep(energy, 0.15, 0.55); // 1 = helt rolig
      const hot = THREE.MathUtils.smoothstep(energy, 0.62, 0.95); // 1 = fullt kjør
      const build = kind === 'build' ? prog : 0;
      // frasene (16 slag) regnes fra starten av delen, så mønstrene skifter der musikken skifter
      const p0 = part ? part.start : 0;
      const phrase = part ? part.index * 8 + Math.max(0, Math.floor((beat - p0) / SECTION)) : sec;
      const inPh = part ? (((beat - p0) % SECTION) + SECTION) % SECTION : inSec;
      const peaking = part ? kind === 'peak' : d.hype;
      const peakStart = part ? p0 : hypeStart;
      // strobe de første fire slagene etter droppet
      const drop = peaking && beat - peakStart >= 0 && beat - peakStart < 4;
      // fill: siste slag i hver frase i et kraftig parti
      const fill = peaking && hot > 0.5 && !drop && inPh >= SECTION - 1;
      // oppbyggingen blinker tettere og tettere mot slutten
      const bdiv = build > 0.9 ? 8 : build > 0.78 ? 4 : build > 0.6 ? 2 : 0;
      const bgate = bdiv ? ((beat * bdiv) % 1 < 0.45 ? 1 : 0.12) : 1;
      // hvor mye lyset pulserer på slagene (ingenting i rolige partier)
      const acc = (1 - calm) * (0.35 + 0.65 * hot);
      const kickA = kick * acc;
      const lvl = 0.65 + 0.35 * d.level;
      // bevegelsesklokka: sakte i rolige partier, raskere i oppbygginger og fort i kraftige
      const db = beat - lastBeat;
      lastBeat = beat;
      if (db > 0 && db < 2) motion += db * (0.28 + 0.62 * (1 - calm) + 0.75 * hot + 0.6 * build);
      const m = motion;
      // hvor fort lampene snur seg mot målet sitt
      const turn = 1 - Math.exp(-dt * (4 + 14 * (1 - calm) + 10 * hot));
      // lampegruppene i looken for denne frasen toner inn, de andre ut (raskt i kraftige partier, så skiftet
      // treffer slaget)
      const looks = LOOKS[kind];
      const look = looks[Math.max(0, Math.floor((beat - p0) / SECTION)) % looks.length];
      const gk = 1 - Math.exp(-dt * (hot > 0.5 ? 30 : 3 + 6 * (1 - calm)));
      for (const g of GRPS) grp[g] += ((look[g] ?? 0) - grp[g]) * (peaking && !wasPeak ? 1 : gk);

      // pyro bare fra knappen; droppene i musikken gir CO2
      if (d.pyro && sec % 2 === 0) fireCo2();
      if (holdDown) {
        holdT += dt;
        if (holdMode === 'chase') {
          while (holdT >= nextAlt) {
            if (nextAlt === CHASE_HOLD) {
              // holdt inne: bølgen starter i ytterste flammekaster på siden nærmest den som fyrte sist
              const low = chaseK < (flames.length - 1) / 2;
              chaseK = low ? -1 : flames.length;
              chaseDir = low ? 1 : -1;
            }
            chaseNext();
            nextAlt += CHASE;
          }
        } else if (holdT >= nextAlt) {
          const odd = altOdd;
          fireFlames((k) => k % 2 === (odd ? 1 : 0), ALT);
          altOdd = !altOdd;
          nextAlt += ALT;
        }
      }
      current = { ...d, pyro: false }; // pyroknappen skal ikke bytte kameravinkel i cinematic
      const pyroGlow = updateJets(dt, t);
      laserMix += ((d.laser ? 1 : 0) - laserMix) * (1 - Math.exp(-dt * 14));
      // slutten: showlyset slukkes, blinderne toner ned, så kommer logoen og salslyset
      const showK = ending ? 1 - THREE.MathUtils.smoothstep(endT, 0, 0.5) : 1;
      const bt = d.blind ?? 0;
      if (!ending) blindHold += (bt - blindHold) * (1 - Math.exp(-dt * (bt > blindHold + 0.5 ? 10 : 6)));
      const blindEnd = ending ? blindHold * (1 - THREE.MathUtils.smoothstep(endT, 0, 0.6)) : blindHold;
      const logoK = ending ? THREE.MathUtils.smoothstep(endT, 1.0, 2.2) : 0;
      const house = ending ? THREE.MathUtils.smoothstep(endT, 1.5, 4.0) : 0;
      for (const l of houseLights) l.intensity = HOUSE_I * house;
      const lit = (1 - laserMix) * (1 - dark) * showK; // alt annet lys skrus av mens laserne går, og i blackout
      // blindere smeller på droppet og på 1-slaget annenhver takt i kraftige partier; de sveller opp mot droppet
      const bar = Math.floor(beat / 4);
      if (bar !== lastBar) {
        if (peaking && hot > 0.5 && !d.laser && (bar - Math.floor(peakStart / 4)) % 2 === 0) blindHit = 1;
        lastBar = bar;
      }
      if (d.pyro || (peaking && !wasPeak)) blindHit = 1;
      wasPeak = peaking;
      blindHit *= Math.exp(-dt * 5);
      const swell = kind === 'build' ? THREE.MathUtils.smoothstep(prog, 0.72, 1) * 0.5 : 0;
      // fargene: ett skjema per del av låta; rolige partier glir mot dypt blått
      const si = part ? part.index : Math.floor(sec / 2);
      const warm = !!drive && !!part && si >= WARM_FROM;
      const scheme =
        part && si < START_PARTS ? COOL_SCHEMES[si % COOL_SCHEMES.length] : warm ? WARM_SCHEMES[si % WARM_SCHEMES.length] : SCHEMES[si % SCHEMES.length];
      colT.copy(scheme[0]);
      col2T.copy(scheme[1]);
      if (!part && d.tint) {
        // lyset tar fargen fra videoen (mettet og lyst), og scenekanten den komplementære
        d.tint.getHSL(hsl);
        if (hsl.s > 0.12) {
          colT.setHSL(hsl.h, Math.max(0.8, hsl.s), 0.55);
          col2T.setHSL((hsl.h + 0.45) % 1, 0.85, 0.55);
        }
      }
      colT.lerp(warm ? CALM_WARM_A : CALM_A, calm * 0.8);
      col2T.lerp(warm ? CALM_WARM_B : CALM_B, calm * 0.8);
      const cr = 1 - Math.exp(-dt * (hot > 0.5 ? 14 : 0.7 + 4 * (1 - calm)));
      col.lerp(colT, cr);
      col2.lerp(col2T, cr);
      const sOn = Math.floor(beat * 4) % 2 === 0; // 1/8 på droppet, på selve slaget først
      const strobe8 = sOn ? 1.3 : 0;
      // publikum: står nesten stille i rolige partier, hopper i de kraftige
      crowdU.uBeat.value = beat * Math.PI * 2;
      crowdU.uAmp.value = (0.03 + 0.17 * (1 - calm) + 0.14 * hot) * (0.4 + 0.6 * d.level);
      crowdU.uSpill.value.copy(col).multiplyScalar((0.015 + 0.05 * kickA + (drop && strobe8 ? 0.12 : 0)) * lit);
      crowdU.uSpill.value.add(FIRE_TMP.copy(BLIND).multiplyScalar(0.06 * Math.max(blindHit, swell) * lit + 0.12 * blindEnd));
      crowdU.uSpill.value.add(FIRE_TMP.copy(HOUSE).multiplyScalar(0.09 * house));
      const lv = laserMix * showK; // laserne går alltid alene
      if (lv > 0.01) crowdU.uSpill.value.add(FIRE_TMP.copy(LASER_COLS[0]).multiplyScalar(0.03 * lv * (0.5 + kick)));
      crowdU.uSpill.value.add(FIRE_TMP.copy(FIRE).multiplyScalar(0.09 * pyroGlow));

      // ---------- moving heads på trussen og scenekanten ----------
      const set = calm > 0.5 ? CALM_PATS : ALL_PATS;
      const pi = set[phrase % set.length];
      const pn = set[(phrase + 1) % set.length];
      const maskMode = calm < 0.5 ? (phrase + 1) % 3 : 0;
      const blend = THREE.MathUtils.smoothstep(inPh, SECTION - (calm > 0.5 ? 4 : 2), SECTION);
      const base = 0.2 + 0.32 * (1 - calm) + 0.12 * hot + 0.25 * build;
      for (const h of heads) {
        patterns[pi](h, m, a);
        if (blend > 0) a.lerp(patterns[pn](h, m, bb), blend).normalize();
        h.dir.lerp(a, turn).normalize();
        h.beam.quaternion.setFromUnitVectors(Y, h.dir);
        h.mat.uniforms.color.value.copy(drop ? col : h.floor ? col2 : col);
        let v = (base * (h.floor ? 0.85 : 1) + 0.75 * kickA * (h.floor ? (h.i % 2 ? 1 : 0.4) : 1)) * lvl;
        v *= h.i % 2 ? 1 - 0.9 * calm : 1; // rolige partier: bare annenhver lampe
        v *= THREE.MathUtils.lerp(1, mask(h, beat, maskMode), 1 - calm) * bgate;
        h.mat.uniforms.intensity.value = (drop ? strobe8 : v) * lit * (h.floor ? grp.floor : grp.heads);
      }

      // ---------- de nye radene i riggen ----------
      // B: smale beams, hovedsakelig i kraftige partier og oppbygginger (av i rolige)
      {
        const bk = beamBank;
        const pB = (pi + 2) % patterns.length;
        bk.fix.forEach((f, k) => {
          patterns[pB](f, m * 1.1 + (f.i % 2) * 0.5, a);
          let v = (0.1 + 0.3 * (1 - calm) + 0.35 * hot + 0.3 * build + 0.7 * kickA * (k % 2 ? 1 : 0.5)) * (1 - 0.97 * calm) * lvl;
          v *= THREE.MathUtils.lerp(1, mask(f, beat, (maskMode + 1) % 3), 1 - calm) * bgate;
          putFix(bk, k, a, turn, col, (drop ? strobe8 * 0.9 : v) * lit * 1.1 * grp.beams);
        });
      }
      // M: raden mellom B og C går i samme mønster som B, annenhver frase helt i takt med B og ellers litt
      // forskjøvet i tid (så bevegelsen ruller fra den ene raden til den andre)
      {
        const bk = midBank;
        const pB = (pi + 2) % patterns.length;
        const lag = phrase % 2 ? 0.7 : 0;
        bk.fix.forEach((f, k) => {
          patterns[pB](f, m * 1.1 - lag + (f.i % 2) * 0.5, a);
          let v = (0.1 + 0.3 * (1 - calm) + 0.35 * hot + 0.3 * build + 0.7 * kickA * (k % 2 ? 0.5 : 1)) * (1 - 0.97 * calm) * lvl;
          v *= THREE.MathUtils.lerp(1, mask(f, beat, (maskMode + 2) % 3), 1 - calm) * bgate;
          putFix(bk, k, a, turn, k % 2 ? col2 : col, (drop ? (Math.floor(beat * 4) % 2 ? 0 : 1.1) : v) * lit * grp.mids);
        });
      }
      // C: spotter med bredere stråler; i rolige partier står noen få stille ut over publikum
      {
        const bk = spotBank;
        const pC = calm > 0.5 ? 3 : (pi + 4) % patterns.length;
        bk.fix.forEach((f, k) => {
          patterns[pC](f, m * 0.8, a);
          let v = (0.1 + 0.25 * (1 - calm) + 0.2 * hot + 0.2 * build + 0.55 * kickA * (k % 2 ? 1 : 0.5)) * lvl;
          v = THREE.MathUtils.lerp(v, k % 3 === 1 ? 0.32 : 0, calm) * bgate; // rolig: hver tredje står stille
          putFix(bk, k, a, turn * 0.8, k % 2 ? col2 : col, (drop ? ((Math.floor(beat * 4) + k) % 2) * 1.1 : v) * lit * 0.9 * grp.spots);
        });
      }
      // W: wash rett ned på scenen: søyler av dypt blått i rolige partier, pulserer på slagene i kraftige
      {
        const bk = washBank;
        bk.fix.forEach((f, k) => {
          const tw = 0.06 + 0.05 * Math.sin(m * 0.5 + f.u * 2.2);
          a.set(-Math.sin(tw), -Math.cos(tw), 0);
          const alt = (Math.floor(beat) + k) % 2 ? 1 : 0.3;
          let v = calm * 0.55 + (1 - calm) * (0.2 + 0.25 * hot + 0.65 * kickA * alt);
          if (kind === 'build') v = (0.25 + 0.6 * build) * Math.max(0.1, 1 - Math.abs(((beat * (2 + 6 * build)) % 12) - k) * 0.45);
          putFix(bk, k, a, 0.2, calm > 0.5 || k % 2 ? col : col2, (drop ? strobe8 : v) * lit * 0.8 * grp.wash);
        });
      }
      // P: par-lamper på artistene: varmt og jevnt i rolige partier, slår på 2 og 4 i kraftige
      {
        const snare = Math.floor(beat) % 2 === 1 ? kick : 0;
        let v = 0.32 * calm + (1 - calm) * (0.1 + 0.75 * snare * (0.3 + 0.7 * hot));
        if (fill) v = Math.floor(beat * 8) % 2 ? 0.9 : 0;
        for (let k = 0; k < parBank.fix.length; k++) putFix(parBank, k, parAim[k], 1, PAR, (drop ? strobe8 * 0.7 : v) * lit * grp.pars);
      }
      // tårnene: sveiper ut over publikum i kraftige partier og oppbygginger, av i rolige
      {
        const bk = towerBank;
        bk.fix.forEach((f, k) => {
          dirOf(d2r(66 + 14 * Math.sin(m * 0.5 + f.i * 0.9)), d2r(-f.side * (16 + 22 * Math.sin(m * 0.35 + f.i * 1.3))), true, a);
          const v = ((1 - calm) * 0.12 + 0.4 * hot + 0.3 * build + 0.6 * kickA * ((Math.floor(beat) + f.i) % 2 ? 1 : 0.4)) * (1 - calm) * bgate;
          putFix(bk, k, a, turn, col2, (drop ? strobe8 : v) * lit * grp.towers);
        });
      }
      for (const bk of banks) {
        bk.beams.instanceMatrix.needsUpdate = true;
        bk.beams.instanceColor!.needsUpdate = true;
        bk.lens.instanceColor!.needsUpdate = true;
      }

      // ---------- blindere, strobe-lister og LED-bars ----------
      for (const l of blinders) setLamp(l, BLIND, Math.max(Math.max(blindHit, swell) * lit, blindEnd), 0.9);
      let sv = 0;
      if (drop) sv = Math.floor(beat * 8) % 2 === 0 ? 1 : 0; // 1/16-deler på droppet
      else if (bdiv) sv = (beat * bdiv) % 1 < 0.3 ? 0.3 + 0.7 * build : 0; // oppbyggingen: tettere og tettere
      else if (fill) sv = Math.floor(beat * 8) % 2 === 0 ? 0.9 : 0;
      else if (peaking && hot > 0.5 && Math.floor(beat) % 2 === 1 && beat % 1 < 0.06) sv = 0.7; // 2 og 4
      for (const l of strobes) setLamp(l, WHITE, sv * lit, 0.8);
      const chase = phrase % 3;
      bars.forEach((l, k) => {
        const vk =
          kind === 'build'
            ? Math.max(0, 1 - Math.abs(((beat * (4 + 8 * build)) % 12) - k) * 0.5)
            : chase === 0
              ? kick
              : chase === 1
                ? Math.max(0, 1 - Math.abs(((beat * 4) % 12) - k) * 0.5)
                : (Math.floor(beat) + k) % 2
                  ? kick
                  : 0.1;
        const busy = (0.15 + 0.85 * vk) * (0.5 + 0.5 * d.level);
        const breathe = 0.1 + 0.12 * (0.5 + 0.5 * Math.sin(m * Math.PI * 0.25 + k * 0.5));
        setLamp(l, k % 2 ? col : col2, THREE.MathUtils.lerp(busy, breathe, calm) * lit, 0.5);
      });
      // laserne: vifter som sveiper over publikum, tunnel som roterer, og vifter som skanner opp og ned
      const lmode = Math.floor(beat / 8) % 3;
      const lcol = LASER_COLS[(part ? part.index : sec) % 2]; // blått eller hvitt, fast gjennom delen
      for (const L of lasers) {
        L.g.visible = lv > 0.02;
        if (!L.g.visible) continue;
        L.mat.uniforms.color.value.copy(lcol);
        L.mat.uniforms.intensity.value = lv * (1.1 + 1.0 * kick) * ((Math.floor(beat * 2) + L.k) % 4 === 0 && lmode === 2 ? 0.2 : 1);
        L.beams.forEach((mesh, bi) => {
          const f = (bi - (FAN - 1) / 2) / ((FAN - 1) / 2); // −1 … 1
          let yaw: number;
          let pitch: number;
          if (lmode === 0) {
            // flate vifter like over hodene, som sveiper sidelengs
            yaw = f * 0.55 + 0.35 * Math.sin(beat * 0.5 + L.k);
            pitch = L.floor ? 0.06 : -0.16 + 0.04 * Math.sin(beat * Math.PI * 0.5);
          } else if (lmode === 1) {
            // tunnel: strålene står i en kjegle som roterer
            const a2 = (bi / FAN) * Math.PI * 2 + beat * 0.8;
            yaw = Math.cos(a2) * 0.22;
            pitch = (L.floor ? 0.12 : -0.1) + Math.sin(a2) * 0.18;
          } else {
            // vifter som skanner opp og ned i takt
            yaw = f * 0.45;
            pitch = (L.floor ? 0.25 : -0.05) + 0.28 * Math.sin(beat * Math.PI * 0.5 + L.k * 0.8);
          }
          // +y-kjeglen roteres til å peke mot salen (−x); positiv pitch er oppover, yaw sidelengs
          le.set(0, yaw, Math.PI / 2 - pitch, 'YXZ');
          lq.setFromEuler(le);
          mesh.quaternion.copy(lq);
        });
      }
      // lysradene i taket: fulle i kraftige partier, jager mot scenen i oppbygginger, en svak, langsom bølge i
      // rolige partier, og annenhver frase ellers. Svakere enn lyset fra scenen, så de ikke konkurrerer.
      {
        const rowTarget = hot > 0.5 ? 1 : kind === 'build' ? 0.5 + 0.5 * build : calm > 0.6 ? 0.3 : phrase % 2 ? 0.7 : 0.2;
        rowMix += (rowTarget - rowMix) * (1 - Math.exp(-dt * (rowTarget > rowMix ? 2 : 3)));
        const mode = calm > 0.6 ? 4 : kind === 'build' ? 5 : (phrase + 2) % 4;
        const tiltWave = mode === 3;
        const gain = lit * (0.45 + 0.55 * d.level) * (0.2 + 0.12 * hot) * rowMix; // dempet: scenen skal dominere
        rowFix.forEach((f, i) => {
          let v: number;
          if (mode === 0) v = 0.25 + 0.9 * kick;
          else if (mode === 1) v = 0.12 + 1.1 * Math.max(0, 1 - Math.abs(((beat * 4) % ROW_LEN) - f.k) * 0.35);
          else if (mode === 2) v = (Math.floor(beat) + f.row) % 2 ? 0.2 + 0.9 * kick : 0.08;
          else if (mode === 3) v = 0.35 + 0.6 * (0.5 + 0.5 * Math.sin(beat * Math.PI * 0.5 - f.k * 0.35));
          else if (mode === 4) v = 0.2 + 0.25 * (0.5 + 0.5 * Math.sin(m * Math.PI * 0.25 - f.k * 0.3 - f.row * 0.6));
          else v = (0.15 + 1.1 * Math.max(0, 1 - Math.abs(((beat * (2 + 6 * build)) % ROW_LEN) - (ROW_LEN - 1 - f.k)) * 0.4)) * bgate;
          v *= gain;
          rc.copy(f.row % 2 && mode !== 0 ? col2 : col).multiplyScalar(v); // taket strober ikke på droppet
          // salslyset etter konserten: ingen stråler, bare lampene som lyser (og lyset i teltet, houseLights)
          rc.multiplyScalar(1 - house);
          rowBeams.setColorAt(i, rc);
          rowLens.setColorAt(i, rc.multiplyScalar(2.5).add(FIRE_TMP.copy(HOUSE).multiplyScalar(1.6 * house)));
          // strålene peker rett ned, eller vipper i en bølge mot scenen og tilbake
          const tilt = tiltWave ? 0.35 * Math.sin(beat * Math.PI * 0.5 - f.k * 0.3) : 0;
          re.set(Math.PI, 0, tilt);
          rq.setFromEuler(re);
          rowBeams.setMatrixAt(i, rm.compose(rp.set(f.x, f.y - 0.22, f.z), rq, rOne));
        });
        rowBeams.instanceColor!.needsUpdate = true;
        rowLens.instanceColor!.needsUpdate = true;
        rowBeams.instanceMatrix.needsUpdate = true;
      }
      // røyken driver sakte
      smokeMat.color.copy(col).lerp(WHITE, 0.55).lerp(LASER_COLS[0], lv * 0.5);
      smokeMat.opacity = (0.05 + 0.04 * kickA) * (1 - 0.6 * dark);
      for (const s of smoke) s.s.position.set(s.x + Math.sin(t * 0.2 + s.ph) * 0.8, s.y + Math.sin(t * 0.3 + s.ph) * 0.3, s.z + Math.cos(t * 0.15 + s.ph) * 1.2);
      // skjermene: ca. 30 bilder i sekundet, lysstyrke på slagene
      if (!screen && (t - last > 1 / 30 || drawn < 0)) {
        if (ending) drawEnd(logoK);
        else drawVisual(beat, kick * (0.2 + 0.8 * (1 - calm)), col);
        last = t;
        drawn = 1;
      }
      const flash = drop && sOn ? 1.6 : 1;
      // video vises jevnt (bare litt puls); de tegnede visualsene pulserer på slagene
      for (const s of saved) s.m.emissiveIntensity = ending ? 1.2 : screen ? 0.7 * (0.95 + 0.1 * kick) : 1.3 * (0.8 + 0.45 * kickA) * flash * (0.15 + 0.85 * lit);
    },
  };
}
