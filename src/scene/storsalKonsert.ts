import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { beamGeometry, instancedBeamMaterial } from './beams';
import { CLOTHES, figure, type Drive, type PartKind } from './concert';
import { kransCeilingY, SAL, tentCeilingY, type SalRig, type Station } from './storsalen';

/*
 * Konsertmodus i Storsalen: samme idé som i Dødens dal (concert.ts), men med lyset salen faktisk har og
 * mye tettere på.
 *
 *  - Lys: de seks moving heads i den åttekantede riggen under kransen (åk og hode beveger seg), de sju
 *    parkannene på trussen foran høyttalerne (frontlys), en truss med parkanner over scenen og en bak på
 *    scenen som lyser ut mot salen, de fire blinderne i trossa foran teppet, og en discokule midt i riggen.
 *    Salens egne lys (de samme lyskildene, så ingen skyggeleggere kompileres på nytt) dimmes ned og blir
 *    showlys: scenespotten tar fargen fra scenen, spotten over publikum følger en av moving heads, og
 *    salslysene blinker med blinderne og strober på droppet.
 *  - Showet: hver frase (16 slag) er en egen scene, valgt etter delen av låta: en bevegelse for moving
 *    heads (over scenen, ut over publikum, fyrtårn rundt veggene, krone opp i kransen, ballyhoo i hele
 *    salen, spiral, skanning av amfiet og galleriet, blomst som trekker seg sammen mot droppet), farger
 *    (én, to, regnbue eller farger som skifter på slagene), prisme (tre stråler per lampe som roterer),
 *    zoom, discokula, og en effekt på parkannene (puls, jakt, glitter, regnbue, pust, bølge). Der strålene
 *    treffer gulvet, publikum, veggene eller taket blir det en lysflekk.
 *  - Sceneteppet går opp, og video vises på lerretet bakerst på scenen og på projektorlerretene over
 *    utgangene. Litt utstyr på scenen (trommepodium, forsterkere, monitorer).
 *  - Publikum: fullt gulv (tettest foran scenen), folk som står eller sitter i de fire amfiblokkene (setene
 *    felles ned for dem som sitter) og folk som står bak bakerste rad og ute på galleriet bak søylene.
 *    Hopper i takt og fanger opp fargen fra scenen, som i Dødens dal.
 *  - Takten: musikken i videoen (Drive fra aftermovie.ts), ellers en demo-takt på 128 BPM.
 *
 * Alt bygges i salens lokale koordinater (origo midt i salen på gulvnivå, +z mot scenen) og legges i
 * «salen»-gruppa, så det bare vises når salen vises.
 */

const BPM = 128;
const SECTION = 16;
const rad = (d: number) => (d * Math.PI) / 180;
/** Sceneaksen (grader, 0 = +x, 90 = +z). */
const AXIS = (SAL.stageGap[0] + SAL.stageGap[1]) / 2;
const AX = new THREE.Vector2(Math.cos(rad(AXIS)), Math.sin(rad(AXIS)));
const SIDE = new THREE.Vector2(Math.cos(rad(AXIS - 90)), Math.sin(rad(AXIS - 90)));
/** Punkt `along` ut langs sceneaksen fra sentrum, `side` på tvers (positiv mot nord). */
const onAxis = (along: number, side: number, y = 0, out = new THREE.Vector3()) =>
  out.set(along * AX.x + side * SIDE.x, y, along * AX.y + side * SIDE.y);

function rng(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

/** Sittende figur (setet i origo, ser mot +z): lår, legger, overkropp og hode. */
function sittingFigure() {
  const thigh = new THREE.BoxGeometry(0.32, 0.16, 0.44);
  thigh.translate(0, 0.56, 0.1);
  const shin = new THREE.CylinderGeometry(0.12, 0.1, 0.52, 6);
  shin.translate(0, 0.26, 0.32);
  const torso = new THREE.CylinderGeometry(0.2, 0.17, 0.6, 6);
  torso.translate(0, 0.9, -0.03);
  const head = new THREE.SphereGeometry(0.11, 6, 4);
  head.translate(0, 1.33, -0.01);
  return mergeGeometries([thigh, shin, torso, head].map((p) => (p.index ? p.toNonIndexed() : p)))!;
}

function softTexture() {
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

interface CrowdUniforms {
  uBeat: { value: number };
  uSpill: { value: THREE.Color };
  uStage: { value: THREE.Vector2 };
}

/** Publikumsmaterialet: hopper i takt (`amp`) og får lys fra scenen, mest foran. */
function crowdMaterial(shared: CrowdUniforms, amp: { value: number }) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
  const u = { ...shared, uAmp: amp };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader =
      'uniform float uBeat;\nuniform float uAmp;\nuniform vec2 uStage;\nvarying float vFront;\n' +
      sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec2 ip = vec2(instanceMatrix[3].x, instanceMatrix[3].z);
          float h = fract(sin(dot(ip, vec2(12.9898, 78.233))) * 43758.5453);
          float j = max(0.0, sin(uBeat + h * 1.4));
          transformed.y += uAmp * j * j * (0.5 + 0.7 * h);
          vFront = 1.0 - smoothstep(3.0, 19.0, distance(ip, uStage));
        #else
          vFront = 0.0;
        #endif`,
      );
    sh.fragmentShader =
      'uniform vec3 uSpill;\nvarying float vFront;\n' +
      sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uSpill * (0.25 + 0.75 * vFront * vFront);');
  };
  m.customProgramCacheKey = () => 'salkonsert-publikum';
  return m;
}

/** calm: rolig · groove: driv · build: oppbygging · blackout · peak: droppet · break. */
type Grp = 'heads' | 'foh' | 'top' | 'back';
const LOOKS: Record<PartKind, Partial<Record<Grp, number>>[]> = {
  peak: [{ heads: 1, top: 1, back: 1, foh: 0.4 }, { heads: 1, back: 1, top: 0.5 }, { heads: 1, top: 1, foh: 0.5 }],
  groove: [{ heads: 1, top: 0.8, foh: 0.4 }, { top: 1, back: 0.7, foh: 0.3 }, { heads: 1, back: 0.5, foh: 0.4 }],
  build: [{ heads: 1, top: 1, back: 0.6, foh: 0.3 }],
  break: [{ top: 0.7, foh: 0.5 }, { heads: 0.8, foh: 0.5 }],
  calm: [{ heads: 1, foh: 0.7, top: 0.35 }, { foh: 0.8, top: 0.5 }],
  blackout: [{}],
};
const GRPS: Grp[] = ['heads', 'foh', 'top', 'back'];

/**
 * Barrikadene foran scenen: en bue i `r` mellom vinklene `a0` og `a1` (grader), og en rett barrikade ut mot
 * de blå veggene i hver ende, så fotografgrava (mellom barrikadene og scenekanten, ca. 1,3 m) er stengt
 * av. Der står videokomiteen.
 */
export const PIT = { r: 7.7, a0: 43.5, a1: 125.5, endR: 11.35 };

export function buildStorsalKonsert(rig: SalRig, roomLights: THREE.Object3D | null, stations: Station[]) {
  const G = new THREE.Group();
  G.name = 'storsal-konsert';
  G.visible = false;
  const R = rng(1977);
  const black = new THREE.MeshStandardMaterial({ color: '#141416', roughness: 0.5, metalness: 0.4 });
  const stageY = SAL.stageHeight;
  const stagePoint = onAxis(12.5, 0);

  // ---------- publikum ----------
  // Kameravinklene holdes fri, så ingen står i veien for kameraet.
  const clear = (x: number, y: number, z: number) => stations.some((s) => Math.hypot(s.position.x - x, s.position.z - z) < 1.4 && Math.abs(s.position.y - (y + 1.5)) < 1.6);
  const standing: { x: number; y: number; z: number; yaw: number }[] = [];
  const faceStage = (x: number, z: number, spread: number) => Math.atan2(stagePoint.x - x, stagePoint.z - z) + (R() - 0.5) * spread;
  const angOf = (x: number, z: number) => ((Math.atan2(z, x) * 180) / Math.PI + 360) % 360;
  const within = (a: number, a0: number, a1: number) => a >= a0 && a <= a1;
  // gulvet: hele sirkelen innenfor amfiet, fram mot scenekanten og ut i utgangene ved siden av scenen
  {
    // foran scenen står folk helt fram til barrikadene (fotografgrava bak dem er tom)
    const maxR = (a: number) => (within(a, PIT.a0 - 1, PIT.a1 + 1) ? PIT.r - 0.4 : within(a, 25, 39) || within(a, 130, 145.5) ? 9.6 : SAL.parapetR - 0.35);
    for (let x = -SAL.R; x <= SAL.R; ) {
      for (let z = -SAL.R; z <= SAL.R; ) {
        const front = Math.hypot(x - stagePoint.x, z - stagePoint.z);
        const s = front < 8 ? 0.5 : front < 12 ? 0.56 : 0.64; // tettest foran scenen
        const px = x + (R() - 0.5) * s * 0.7;
        const pz = z + (R() - 0.5) * s * 0.7;
        const r = Math.hypot(px, pz);
        if (r < maxR(angOf(px, pz)) && R() < 0.94 && !clear(px, 0, pz)) standing.push({ x: px, y: 0, z: pz, yaw: faceStage(px, pz, 0.7) });
        z += s;
      }
      x += 0.55;
    }
  }
  // amfiet: i hver rad står folk foran stolene, sitter på dem (setet felt ned) eller plassen er tom
  const sitting: { x: number; y: number; z: number; yaw: number }[] = [];
  const seated: number[] = [];
  rig.seats.at.forEach((st, i) => {
    const v = R();
    if (v < 0.52) {
      const r = st.rs - 0.16;
      const x = r * Math.cos(st.th);
      const z = r * Math.sin(st.th);
      if (!clear(x, st.y, z)) standing.push({ x, y: st.y, z, yaw: faceStage(x, z, 0.5) });
    } else if (v < 0.84) {
      const r = st.rs - 0.04;
      const x = r * Math.cos(st.th);
      const z = r * Math.sin(st.th);
      if (clear(x, st.y, z)) return;
      sitting.push({ x, y: st.y, z, yaw: st.phi });
      seated.push(i);
    }
  });
  // bak bakerste rad og ute på galleriet bak søylene (ikke over inngangen, der teknikken står)
  {
    const pillars = Array.from({ length: SAL.pillarCount }, (_, k) => (SAL.pillarFirst + k * SAL.pillarStep) % 360);
    const exitsA = (a: number) => within(a, 17, 41) || within(a, 128, 154);
    for (let r = 11.1; r < SAL.galleryOuter - 0.35; r += 0.58) {
      const fill = r < 12.2 ? 0.8 : 0.45;
      const step = 0.6 / r; // radianer
      for (let th = R() * step; th < Math.PI * 2; th += step) {
        const rr = r + (R() - 0.5) * 0.18;
        const a = (th * 180) / Math.PI;
        if (!(a >= SAL.stageGap[1] + 2 || a <= SAL.stageGap[0] - 2)) continue; // galleriet går ikke over scenen
        if (within(a, 244, 292)) continue; // teknikken over inngangen
        if (exitsA(a) && rr < SAL.R + 0.15) continue; // over utgangene står man bak rekkverket
        if (rr < SAL.R + 0.3 && rr > SAL.R - 0.35 && pillars.some((p) => Math.abs(((a - p + 540) % 360) - 180) * (Math.PI / 180) * SAL.R < 0.42)) continue;
        if (R() > fill) continue;
        const x = rr * Math.cos(th);
        const z = rr * Math.sin(th);
        if (!clear(x, SAL.gallery, z)) standing.push({ x, y: SAL.gallery, z, yaw: faceStage(x, z, 0.6) });
      }
    }
  }
  const shared: CrowdUniforms = { uBeat: { value: 0 }, uSpill: { value: new THREE.Color() }, uStage: { value: new THREE.Vector2(stagePoint.x, stagePoint.z) } };
  const jump = { value: 0 };
  const sway = { value: 0 };
  const standMat = crowdMaterial(shared, jump);
  const sitMat = crowdMaterial(shared, sway);
  {
    const raised = standing.map(() => R() < 0.2);
    const up = standing.filter((_, k) => raised[k]);
    const down = standing.filter((_, k) => !raised[k]);
    const o = new THREE.Object3D();
    const col = new THREE.Color();
    for (const [list, geo, m] of [
      [down, figure(false), standMat],
      [up, figure(true), standMat],
      [sitting, sittingFigure(), sitMat],
    ] as const) {
      const im = new THREE.InstancedMesh(geo, m, list.length);
      list.forEach((p, k) => {
        o.position.set(p.x, p.y + 0.01, p.z);
        o.rotation.set(0, p.yaw, 0);
        const sxz = 0.92 + R() * 0.16;
        o.scale.set(sxz, m === sitMat ? 1 : 0.9 + R() * 0.18, sxz);
        o.updateMatrix();
        im.setMatrixAt(k, o.matrix);
        im.setColorAt(k, col.set(CLOTHES[Math.floor(R() * CLOTHES.length)]));
      });
      im.frustumCulled = false;
      im.raycast = () => {};
      G.add(im);
    }
  }
  const crowdCount = standing.length + sitting.length;

  // ---------- utstyr på scenen (synlig når teppet er oppe) ----------
  {
    const gear = new THREE.Group();
    const at = (along: number, side: number, y: number, o: THREE.Object3D) => {
      onAxis(along, side, y, o.position);
      o.rotation.y = Math.atan2(-AX.x, -AX.y); // mot salen
      gear.add(o);
      return o;
    };
    const riser = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.4, 2.4), new THREE.MeshStandardMaterial({ color: '#17171a', roughness: 0.7 }));
    at(16.2, 0, stageY + 0.2, riser);
    const shell = new THREE.MeshStandardMaterial({ color: '#7a1420', roughness: 0.35, metalness: 0.3 });
    const skin = new THREE.MeshStandardMaterial({ color: '#e8e4dc', roughness: 0.6 });
    const brass = new THREE.MeshStandardMaterial({ color: '#c9a24a', roughness: 0.3, metalness: 0.9 });
    const top = stageY + 0.4;
    const kick = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.42, 20), [shell, skin, skin]);
    kick.rotation.x = Math.PI / 2;
    const kg = new THREE.Group();
    kg.add(kick);
    kick.position.y = 0.3;
    at(15.7, 0, top, kg);
    for (const [s, a, h, rr] of [
      [0.45, 15.9, 0.62, 0.17],
      [-0.4, 15.9, 0.62, 0.15],
      [-0.75, 16.4, 0.5, 0.2],
      [0.85, 16.3, 0.62, 0.16],
    ] as const) {
      const tom = new THREE.Mesh(new THREE.CylinderGeometry(rr, rr, 0.22, 16), [shell, skin, skin]);
      tom.position.y = h;
      const tg = new THREE.Group();
      tg.add(tom);
      at(a, s, top, tg);
    }
    for (const [s, a, h] of [
      [1.0, 15.7, 1.25],
      [-1.0, 15.8, 1.35],
      [0.2, 16.6, 1.5],
    ] as const) {
      const cg = new THREE.Group();
      const cym = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.01, 20), brass);
      cym.position.y = h;
      cym.rotation.z = 0.2;
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, h, 5), black);
      stand.position.y = h / 2;
      cg.add(cym, stand);
      at(a, s, top, cg);
    }
    // forsterkere på hver side og monitorer langs scenekanten
    const ampMat = new THREE.MeshStandardMaterial({ color: '#1a1a1c', roughness: 0.8 });
    for (const s of [-3.2, 3.4]) {
      const amp = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.5, 0.4), ampMat);
      at(15.2, s, stageY + 0.75, amp);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.28, 0.35), black);
      at(15.2, s, stageY + 1.64, head);
    }
    for (const s of [-2.4, 0, 2.4]) {
      const wedge = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.32, 0.45), ampMat);
      wedge.rotation.x = -0.35;
      const wg = new THREE.Group();
      wg.add(wedge);
      wedge.position.y = 0.17;
      at(12.1, s, stageY, wg);
      // mikrofonstativ bak hver monitor
      const ms = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.55, 5), black);
      at(12.9, s, stageY + 0.78, ms);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.02, 12), black);
      at(12.9, s, stageY + 0.01, base);
    }
    gear.traverse((o) => (o.raycast = () => {}));
    G.add(gear);
  }

  // ---------- barrikadene og videokomiteen i fotografgrava ----------
  {
    const alu = new THREE.MeshStandardMaterial({ color: '#a4a9ae', roughness: 0.35, metalness: 0.75 });
    const plate = new THREE.MeshStandardMaterial({ color: '#7b8086', roughness: 0.6, metalness: 0.6 });
    // én seksjon (1 m): skrått frontpanel mot publikum, rekkverk øverst, fotplate på publikumssida og
    // støttebein på grava-sida. Lokal x langs barrikaden, +z mot publikum.
    const SEG = 1.0;
    const parts: [THREE.BufferGeometry, THREE.Material, THREE.Matrix4][] = [];
    const add = (g: THREE.BufferGeometry, m: THREE.Material, pos: THREE.Vector3, rx = 0) => parts.push([g, m, new THREE.Matrix4().compose(pos, new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, 0)), new THREE.Vector3(1, 1, 1))]);
    add(new THREE.BoxGeometry(SEG - 0.02, 1.12, 0.035), plate, new THREE.Vector3(0, 0.62, 0.08), -0.14);
    const rail = new THREE.CylinderGeometry(0.045, 0.045, SEG, 10);
    rail.rotateZ(Math.PI / 2);
    add(rail, alu, new THREE.Vector3(0, 1.2, 0));
    add(new THREE.BoxGeometry(SEG - 0.02, 0.03, 0.85), alu, new THREE.Vector3(0, 0.015, 0.5));
    for (const x of [-SEG / 2 + 0.06, SEG / 2 - 0.06]) {
      add(new THREE.BoxGeometry(0.05, 1.32, 0.05), alu, new THREE.Vector3(x, 0.6, -0.28), 0.45);
      add(new THREE.BoxGeometry(0.05, 0.05, 0.62), alu, new THREE.Vector3(x, 0.03, -0.27));
    }
    // plasseringene: buen, så endene ut mot veggene
    const places: THREE.Matrix4[] = [];
    const up = new THREE.Vector3(0, 1, 0);
    const place = (x: number, z: number, nrm: THREE.Vector3, len: number) => {
      const t = new THREE.Vector3().crossVectors(up, nrm);
      places.push(new THREE.Matrix4().makeBasis(t, up, nrm).setPosition(x, 0, z).multiply(new THREE.Matrix4().makeScale(len / SEG, 1, 1)));
    };
    const span = rad(PIT.a1 - PIT.a0);
    const n = Math.ceil((span * PIT.r) / SEG);
    for (let k = 0; k < n; k++) {
      const a = rad(PIT.a0) + ((k + 0.5) * span) / n;
      const chord = 2 * PIT.r * Math.sin(span / n / 2);
      place(PIT.r * Math.cos(a), PIT.r * Math.sin(a), new THREE.Vector3(-Math.cos(a), 0, -Math.sin(a)), chord + 0.01);
    }
    for (const [ad, side] of [
      [PIT.a0, -1],
      [PIT.a1, 1],
    ] as const) {
      const a = rad(ad);
      const len = PIT.endR - PIT.r;
      const m = n > 0 ? Math.ceil(len / SEG) : 0;
      // publikumssida er utenfor grava (mindre vinkel i nord, større i sør)
      const nrm = new THREE.Vector3(-Math.sin(a) * -side, 0, Math.cos(a) * -side).negate();
      for (let k = 0; k < m; k++) {
        const r = PIT.r + ((k + 0.5) * len) / m;
        place(r * Math.cos(a), r * Math.sin(a), nrm, len / m + 0.01);
      }
    }
    for (const [g, mat, local] of parts) {
      const im = new THREE.InstancedMesh(g, mat, places.length);
      places.forEach((p, i) => im.setMatrixAt(i, p.clone().multiply(local)));
      im.castShadow = true;
      im.raycast = () => {};
      G.add(im);
    }
    // videokomiteen: to fotografer med kamera på skulderen, én mot scenen og én mot publikum
    const crew = new THREE.MeshStandardMaterial({ color: '#16171a', roughness: 0.85 });
    const camBody = new THREE.BoxGeometry(0.16, 0.2, 0.42);
    const camLens = new THREE.CylinderGeometry(0.05, 0.06, 0.16, 12);
    camLens.rotateX(Math.PI / 2);
    for (const [ad, toStage] of [
      [62, true],
      [107, false],
    ] as const) {
      const a = rad(ad);
      const r = (PIT.r + SAL.stageFrontR) / 2;
      const x = r * Math.cos(a);
      const z = r * Math.sin(a);
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = Math.atan2(toStage ? Math.cos(a) : -Math.cos(a), toStage ? Math.sin(a) : -Math.sin(a));
      const body = new THREE.Mesh(figure(false), crew);
      const cam = new THREE.Mesh(camBody, black);
      cam.position.set(0.2, 1.56, 0.05);
      const lens = new THREE.Mesh(camLens, black);
      lens.position.set(0.2, 1.56, 0.34);
      g.add(body, cam, lens);
      g.traverse((o) => (o.raycast = () => {}));
      G.add(g);
    }
  }

  // ---------- lerretet bakerst på scenen (video) ----------
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 144;
  const ctx = canvas.getContext('2d')!;
  const drawn = new THREE.CanvasTexture(canvas);
  drawn.colorSpace = THREE.SRGBColorSpace;
  const wallMat = new THREE.MeshBasicMaterial({ map: drawn, toneMapped: false, color: 0xd8d8d8 });
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(8.0, 4.5), wallMat);
  wall.position.set((SAL.stageX[0] + SAL.stageX[1]) / 2, 4.55, SAL.stageScreen - 0.4);
  wall.rotation.y = Math.PI; // mot salen (−z)
  wall.raycast = () => {};
  G.add(wall);
  const proj = rig.projector;
  const projSaved = { map: proj.map, emissiveMap: proj.emissiveMap, ei: proj.emissiveIntensity };

  // ---------- lamper: parkanner (instansiert) ----------
  interface Par {
    p: THREE.Vector3;
    dir: THREE.Vector3;
    grp: Grp;
    i: number;
    u: number;
  }
  const pars: Par[] = [];
  const foh = rig.pars;
  foh.forEach((f, i) => pars.push({ p: f.pos.clone(), dir: f.dir.clone(), grp: 'foh', i, u: (i / (foh.length - 1)) * 2 - 1 }));
  const trussMat = new THREE.MeshStandardMaterial({ color: '#25272b', roughness: 0.45, metalness: 0.75 });
  /** En truss på tvers av sceneaksen (`along`, høyde `y`), `half` halv lengde, hengt i wirer opp mot taket. */
  const addTruss = (along: number, y: number, half: number, top: number) => {
    const t = new THREE.Mesh(new THREE.BoxGeometry(half * 2, 0.3, 0.3), trussMat);
    onAxis(along, 0, y, t.position);
    t.rotation.y = rad(90 - AXIS); // langs trussen = på tvers av sceneaksen
    G.add(t);
    for (const s of [-half * 0.8, half * 0.8]) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, top - y, 4), black);
      onAxis(along, s, (top + y) / 2, c.position);
      G.add(c);
    }
  };
  // over scenen, rett bak portalen: parkanner ned på scenen
  const TOP = { along: 13.0, y: 5.55, n: 8, half: 3.6 };
  addTruss(TOP.along, TOP.y + 0.3, TOP.half + 0.4, 9.5);
  for (let i = 0; i < TOP.n; i++) {
    const u = (i / (TOP.n - 1)) * 2 - 1;
    const p = onAxis(TOP.along, u * TOP.half, TOP.y);
    const aim = onAxis(14.8 + (i % 2) * 1.6, u * TOP.half * 0.7, stageY);
    pars.push({ p, dir: aim.sub(p).normalize(), grp: 'top', i, u });
  }
  // bak på scenen, over lerretet: parkanner som lyser ut over publikum (motlys)
  const BACK = { along: 19.0, y: 7.4, n: 6, half: 4.2 };
  addTruss(BACK.along, BACK.y + 0.3, BACK.half + 0.4, 9.5);
  for (let i = 0; i < BACK.n; i++) {
    const u = (i / (BACK.n - 1)) * 2 - 1;
    const p = onAxis(BACK.along, u * BACK.half, BACK.y);
    const aim = onAxis(3, u * 5.5, 0);
    pars.push({ p, dir: aim.sub(p).normalize(), grp: 'back', i, u });
  }
  const parBeams = new THREE.InstancedMesh(beamGeometry(14, 0.09, 1.0, 16), instancedBeamMaterial(1.8, 1.2), pars.length);
  const parLens = new THREE.InstancedMesh(new THREE.SphereGeometry(0.1, 10, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), pars.length);
  const own = pars.filter((p) => p.grp !== 'foh');
  const parBody = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.11, 0.36, 12), black, own.length);
  {
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    const Y = new THREE.Vector3(0, 1, 0);
    pars.forEach((f, k) => {
      q.setFromUnitVectors(Y, f.dir);
      parBeams.setMatrixAt(k, m4.compose(f.p, q, one));
      parLens.setMatrixAt(k, m4.compose(f.p.clone().addScaledVector(f.dir, 0.03), q, one));
      parBeams.setColorAt(k, new THREE.Color(0, 0, 0));
      parLens.setColorAt(k, new THREE.Color(0, 0, 0));
    });
    own.forEach((f, k) => {
      q.setFromUnitVectors(Y, f.dir.clone().negate());
      parBody.setMatrixAt(k, m4.compose(f.p.clone().addScaledVector(f.dir, -0.18), q, one));
    });
    for (const im of [parBeams, parLens, parBody]) {
      im.frustumCulled = false;
      im.raycast = () => {};
      G.add(im);
    }
  }
  const parLensSaved = rig.parLens.emissiveIntensity;
  // de blå veggpanelene ved scenen lyser av seg selv; under konserten dempes de og tar litt av lysfargen
  const panels = rig.bluePanels;
  const panelSaved = { ei: panels.emissiveIntensity, e: panels.emissive.clone() };

  // ---------- moving heads i riggen ----------
  interface Head {
    yoke: THREE.Group;
    head: THREE.Object3D;
    lens: THREE.Mesh;
    lensSaved: THREE.Material;
    lensMat: THREE.MeshBasicMaterial;
    pan0: number;
    tilt0: number;
    dir: THREE.Vector3;
    i: number;
    u: number;
  }
  const heads: Head[] = rig.movers
    .map((yoke) => {
      const { head, lens } = yoke.userData.mover as { head: THREE.Object3D; lens: THREE.Mesh };
      return { yoke, head, lens, side: yoke.position.x * SIDE.x + yoke.position.z * SIDE.y };
    })
    .sort((a, b) => a.side - b.side)
    .map((h, i, all) => ({
      yoke: h.yoke,
      head: h.head,
      lens: h.lens,
      lensSaved: h.lens.material as THREE.Material,
      lensMat: new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false }),
      pan0: h.yoke.rotation.y,
      tilt0: h.head.rotation.x,
      dir: new THREE.Vector3(0, -1, 0),
      i,
      u: all.length > 1 ? (i / (all.length - 1)) * 2 - 1 : 0,
    }));
  const glowTex = softTexture();

  // ---------- treffpunktene: hvor en stråle fra et punkt treffer salen ----------
  // Grov modell av salen: hodene til publikum på gulvet og i amfiet, folk på galleriet, scenegulvet,
  // ringveggen under galleriet, galleriets yttervegg, duken og kransen i taket, og lerretet bak på scenen.
  const angDeg = (x: number, z: number) => ((Math.atan2(z, x) * 180) / Math.PI + 360) % 360;
  const inStage = (a: number) => a > SAL.opening[0] && a < SAL.opening[1];
  const inExit = (a: number) => (a >= SAL.exits[0][0] && a <= SAL.exits[0][1]) || (a >= SAL.exits[1][0] && a <= SAL.exits[1][1]);
  /** Høyden på det en stråle treffer nedenfra (hoder, scenegulv) i punktet (x, z). */
  const floorAt = (x: number, z: number) => {
    const r = Math.hypot(x, z);
    const a = angDeg(x, z);
    if (inStage(a)) return r < SAL.stageFrontR ? 1.6 : SAL.stageHeight + 0.02;
    if (r < SAL.parapetR || (inExit(a) && r < SAL.R)) return 1.6;
    if (r < SAL.R) return SAL.rowRise * Math.min(SAL.rows, Math.max(1, Math.floor((r - SAL.firstRow) / SAL.rowDepth) + 1)) + 1.2;
    return SAL.gallery + 1.3;
  };
  const ceilAt = (r: number) => (r < SAL.ringR ? kransCeilingY(r) : r < SAL.R - 0.25 ? tentCeilingY(r) : SAL.corniceTop + 0.15);
  /** Går langs strålen fra `o` i retning `d` til den treffer noe; gir avstanden og punktet i `out`. */
  const march = (o: THREE.Vector3, d: THREE.Vector3, out: THREE.Vector3, max = 28) => {
    let s = 0.3;
    for (; s < max; s += 0.3) {
      const x = o.x + d.x * s;
      const y = o.y + d.y * s;
      const z = o.z + d.z * s;
      if (y < floorAt(x, z)) break;
      const r = Math.hypot(x, z);
      if (inStage(angDeg(x, z)) && r > SAL.stageFrontR + 1.5) {
        if (z > SAL.stageScreen - 0.4 || y > 9.4 || (r < 12.2 && y > 6.0)) break;
        continue;
      }
      if (y > ceilAt(r) || r > SAL.galleryOuter - 0.1 || (r > SAL.R - 0.05 && y < SAL.gallery)) break;
    }
    out.copy(o).addScaledVector(d, s);
    return s;
  };

  // ---------- discokula under kransen ----------
  // Henger midt i riggen. Når en stråle treffer den, sprer den hundrevis av lysprikker som vandrer rundt
  // over vegger, tak og publikum mens den roterer.
  const BALL = new THREE.Vector3(0, 8.3, 0);
  const BALL_R = 0.3;
  const ballMat = new THREE.MeshStandardMaterial({ color: 0xd9dee4, metalness: 1, roughness: 0.16, flatShading: true, emissive: 0x000000 });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 22, 14), ballMat);
  ball.position.copy(BALL);
  ball.raycast = () => {};
  G.add(ball);
  {
    const top = kransCeilingY(0);
    const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.12, 12), black);
    motor.position.set(0, BALL.y + BALL_R + 0.1, 0);
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, top - motor.position.y, 4), black);
    cable.position.set(0, (top + motor.position.y) / 2, 0);
    G.add(motor, cable);
  }
  const DOTS = 320;
  const dotDirs: THREE.Vector3[] = [];
  for (let k = 0; k < DOTS; k++) {
    // jevnt fordelt over kula (Fibonacci), litt tilfeldig
    const y = 1 - (2 * (k + 0.5)) / DOTS;
    const rr = Math.sqrt(1 - y * y);
    const a = k * 2.399963 + R() * 0.2;
    dotDirs.push(new THREE.Vector3(rr * Math.cos(a), y, rr * Math.sin(a)));
  }
  const dotPos = new Float32Array(DOTS * 3);
  const dotGeo = new THREE.BufferGeometry();
  dotGeo.setAttribute('position', new THREE.BufferAttribute(dotPos, 3));
  const dotMat = new THREE.PointsMaterial({ map: glowTex, size: 0.24, sizeAttenuation: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0x000000, toneMapped: false, fog: false });
  const dots = new THREE.Points(dotGeo, dotMat);
  dots.frustumCulled = false;
  dots.raycast = () => {};
  G.add(dots);
  let ballSpin = 0;

  // ---------- moving heads: tre stråler per lampe (prisme), og en lysflekk der hver treffer ----------
  const FACETS = 3;
  const nBeams = Math.max(1, heads.length * FACETS);
  const headBeams = new THREE.InstancedMesh(beamGeometry(16, 0.05, 1.05, 16), instancedBeamMaterial(2.3, 0.9), nBeams);
  headBeams.frustumCulled = false;
  headBeams.raycast = () => {};
  G.add(headBeams);
  const hitSpots = Array.from({ length: nBeams }, () => {
    const m = new THREE.SpriteMaterial({ map: glowTex, color: 0x000000, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const s = new THREE.Sprite(m);
    s.raycast = () => {};
    G.add(s);
    return { s, m };
  });
  const headAng = heads.map((h) => Math.atan2(h.yoke.position.z, h.yoke.position.x));

  // ---------- blinderne i trossa foran teppet ----------
  const BLIND = new THREE.Color('#ffc677');
  const blindHalos: THREE.SpriteMaterial[] = [];
  const blindBeams = new THREE.InstancedMesh(beamGeometry(10, 0.3, 2.6, 16), instancedBeamMaterial(1.5, 1.6), Math.max(1, rig.blinders.length));
  {
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    rig.blinders.forEach((b, k) => {
      const halo = new THREE.SpriteMaterial({ map: glowTex, color: BLIND, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
      blindHalos.push(halo);
      const sp = new THREE.Sprite(halo);
      sp.position.copy(b.pos).addScaledVector(b.dir, 0.15);
      sp.scale.set(2.2, 2.2, 1);
      sp.raycast = () => {};
      G.add(sp);
      q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.dir);
      blindBeams.setMatrixAt(k, m4.compose(b.pos, q, new THREE.Vector3(1, 1, 1)));
      blindBeams.setColorAt(k, new THREE.Color(0, 0, 0));
    });
    blindBeams.frustumCulled = false;
    blindBeams.raycast = () => {};
    G.add(blindBeams);
  }
  const blindSaved = { ei: rig.blinderMat.emissiveIntensity, e: rig.blinderMat.emissive.clone() };

  // ---------- røyk (dis) i salen, så strålene synes ----------
  const hazeMat = new THREE.SpriteMaterial({ map: glowTex, color: 0xffffff, transparent: true, opacity: 0.05, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const haze: { s: THREE.Sprite; p: THREE.Vector3; ph: number }[] = [];
  for (let k = 0; k < 26; k++) {
    const s = new THREE.Sprite(hazeMat);
    const p = k < 10 ? onAxis(9 + R() * 7, (R() - 0.5) * 9, 1.5 + R() * 3.5) : onAxis((R() - 0.4) * 16, (R() - 0.5) * 16, 3 + R() * 5);
    s.scale.setScalar(4 + R() * 4);
    s.position.copy(p);
    s.raycast = () => {};
    G.add(s);
    haze.push({ s, p, ph: R() * 10 });
  }

  // ---------- salens egne lys: dimmes og blir showlys ----------
  // Spotten over publikum blir en ekte moving head: den følger strålen fra den midterste lampen i riggen og
  // lyser opp det strålen treffer.
  interface RoomLight {
    l: THREE.Light;
    role: 'hemi' | 'stage' | 'house' | 'room' | 'gallery';
    i0: number;
    c0: THREE.Color;
    p0: THREE.Vector3;
    t0: THREE.Vector3 | null;
    a0: number;
    pen0: number;
  }
  const room: RoomLight[] = [];
  roomLights?.traverse((o) => {
    const l = o as THREE.Light;
    if (!l.isLight) return;
    const hex = l.color.getHex();
    const spot = (l as THREE.SpotLight).isSpotLight ? (l as THREE.SpotLight) : null;
    const role: RoomLight['role'] = (l as THREE.HemisphereLight).isHemisphereLight ? 'hemi' : spot ? (l.castShadow ? 'stage' : 'house') : hex === 0xffc98a ? 'gallery' : 'room';
    room.push({ l, role, i0: l.intensity, c0: l.color.clone(), p0: l.position.clone(), t0: spot ? spot.target.position.clone() : null, a0: spot?.angle ?? 0, pen0: spot?.penumbra ?? 0 });
  });
  const restoreRoom = () => {
    for (const r of room) {
      r.l.intensity = r.i0;
      r.l.color.copy(r.c0);
      r.l.position.copy(r.p0);
      const sp = r.l as THREE.SpotLight;
      if (r.t0 && sp.isSpotLight) {
        sp.target.position.copy(r.t0);
        sp.angle = r.a0;
        sp.penumbra = r.pen0;
      }
    }
  };

  // ---------- visuals når det ikke er video ----------
  const drawVisual = (beat: number, kick: number, color: THREE.Color, k: number) => {
    const css = `#${color.getHexString()}`;
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, 256, 144);
    if (k > 0) {
      const n = 24;
      for (let i = 0; i < n; i++) {
        const v = 0.25 + 0.75 * Math.abs(Math.sin(beat * 1.7 + i * 0.9) * Math.sin(beat * 0.45 + i * 0.37));
        const h = (10 + v * 110 * (0.6 + 0.4 * kick)) * k;
        ctx.fillStyle = i % 2 ? css : '#ffffff';
        ctx.fillRect(4 + i * 10.5, 140 - h, 8, h);
      }
      ctx.globalAlpha = 0.25 * kick * k;
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 256, 144);
      ctx.globalAlpha = 1;
    }
    drawn.needsUpdate = true;
  };

  // ---------- takten uten video ----------
  let prevDemo = 0;
  const demo = (t: number): Drive => {
    const beat = (t * BPM) / 60;
    const sec = Math.floor(beat / SECTION);
    const inSec = beat % SECTION;
    const hype = sec % 4 === 3 && inSec >= 12;
    const pyroBeat = sec * SECTION + 12;
    const pyro = sec % 4 === 3 && prevDemo < pyroBeat && beat >= pyroBeat;
    prevDemo = beat;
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
    return { beat, kick: Math.exp(-(beat % 1) * 5), level: 0.7, hype, pyro, part };
  };
  const still = (t: number): Drive => ({ beat: (t * BPM) / 120, kick: 0, level: 0.2, hype: false, pyro: false, part: { kind: 'calm', energy: 0, progress: 0, start: 0, index: 0 } });

  // ---------- farger: ett skjema per del av låta ----------
  const SCHEMES = [
    ['#3d6bff', '#ff2fa0'],
    ['#ff1e2e', '#ff9a1f'],
    ['#29b8ff', '#ffffff'],
    ['#8a2bff', '#29d8ff'],
    ['#ff3a12', '#ffd21f'],
    ['#2340ff', '#3dffb0'],
    ['#ff2fa0', '#ffb02e'],
  ].map(([x, y]) => [new THREE.Color(x), new THREE.Color(y)]);
  const CALM_A = new THREE.Color('#1a2fff');
  const CALM_B = new THREE.Color('#7a24ff');
  const PAR_WARM = new THREE.Color('#ffd2a0');
  const WHITE = new THREE.Color(1, 1, 1);
  const ICE = new THREE.Color('#9fe8ff');
  const col = new THREE.Color('#3d6bff');
  const col2 = new THREE.Color('#3d6bff');
  const colT = new THREE.Color();
  const col2T = new THREE.Color();
  const tmpC = new THREE.Color();
  const tmpC2 = new THREE.Color();
  const ballC = new THREE.Color();
  const grp: Record<Grp, number> = { heads: 0, foh: 0, top: 0, back: 0 };

  // ---------- bevegelsene til moving heads ----------
  // Hver bevegelse gir punktet en lampe peker mot (salens koordinater). `b` er bevegelsesklokka (slag,
  // saktere i rolige partier), `h.i` lampens nummer og `h.u` plassen på tvers av sceneaksen (−1 … 1).
  const hash = (a: number, b: number) => {
    const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const somewhere = (i: number, k: number, o: THREE.Vector3) => {
    // et tilfeldig sted i salen: gulvet, amfiet, galleriet eller scenen
    const r = 12.5 * Math.sqrt(hash(i + 1, k));
    const a = hash(i + 9, k) * Math.PI * 2;
    const x = r * Math.cos(a);
    const z = r * Math.sin(a);
    return o.set(x, floorAt(x, z) - 0.5, z);
  };
  const polarAt = (r: number, a: number, y: number, o: THREE.Vector3) => o.set(r * Math.cos(a), y, r * Math.sin(a));
  let buildK = 0; // hvor langt oppbyggingen har kommet (blomsten trekker seg sammen)
  const pa = new THREE.Vector3();
  const pb = new THREE.Vector3();
  const P = { STAGE: 0, CIRCLES: 1, CROSS: 2, AMFI: 3, SINGER: 4, WAVE: 5, LIGHTHOUSE: 6, CROWN: 7, BALLY: 8, SPIRAL: 9, SCAN: 10, FLOWER: 11 } as const;
  const patterns: ((h: Head, b: number, o: THREE.Vector3) => THREE.Vector3)[] = [
    // sveiper over scenen
    (h, b, o) => onAxis(12.8 + Math.sin(b * 0.5 + h.i), h.u * 3.2 + 2.2 * Math.sin(b * 0.25), stageY, o),
    // sirkler over publikum på gulvet
    (h, b, o) => onAxis(1.5 + 4 * Math.cos(b * 0.5 + h.i * 1.05), 4 * Math.sin(b * 0.5 + h.i * 1.05), 1.5, o),
    // kryss: hver side peker over til den andre
    (h, b, o) => onAxis(5 + 4 * Math.sin(b * 0.5), -h.u * 7 * Math.cos(b * 0.25), 1.5, o),
    // vifte ut mot amfiet og galleriet bak salen
    (h, b, o) => onAxis(-6 + 3 * Math.sin(b * 0.15 + h.i * 0.4), h.u * 9, 2.5, o),
    // samlet på vokalisten foran på scenen
    (h, b, o) => onAxis(11.6 + 0.2 * h.u, 1.0 * Math.sin(b * 0.25) + 0.15 * h.u, stageY + 1.6, o),
    // bølge fra scenen til bakerst i salen, forskjøvet lampe for lampe
    (h, b, o) => onAxis(2 + 8 * Math.sin(b * Math.PI * 0.25 + h.i * 0.9), h.u * 5, 1.5, o),
    // fyrtårn: alle peker rett ut fra riggen og roterer rundt, langs veggene, amfiet og galleriet
    (h, b, o) => polarAt(11.5, headAng[h.i] + b * 0.4, 2.2 + 1.8 * Math.sin(b * 0.5 + h.i * 1.1), o),
    // krone: på skrå innover og opp i kransen, flekkene danser i taket
    (h, b, o) => polarAt(2.2 + 1.4 * Math.sin(b * 0.3 + h.i), headAng[h.i] + Math.PI + 0.9 * Math.sin(b * 0.2 + h.i * 0.5), SAL.apex + 0.5, o),
    // ballyhoo: hver lampe farer fra sted til sted i hele salen, nytt mål annethvert slag
    (h, b, o) => {
      const k = Math.floor(b / 2);
      const f = THREE.MathUtils.smoothstep(b / 2 - k, 0, 1);
      return o.copy(somewhere(h.i, k, pa)).lerp(somewhere(h.i, k + 1, pb), f);
    },
    // spiral på gulvet som går inn og ut
    (h, b, o) => polarAt(1 + 5.5 * (0.5 + 0.5 * Math.sin(b * 0.25)), b * 0.9 + (h.i * Math.PI * 2) / Math.max(1, heads.length), 1.5, o),
    // skanner amfiet og galleriet rundt hele salen, fram og tilbake
    (h, b, o) => polarAt(10.8, rad(AXIS + 180) + 2.1 * Math.sin(b * 0.3 + h.u * 0.9), 3.6 + 0.8 * Math.sin(b * 0.6 + h.i), o),
    // blomst: en ring på gulvet som trekker seg sammen til ett punkt mot slutten av oppbyggingen
    (h, b, o) => {
      const c = onAxis(4, 0, 1.5, pa);
      const rr = 0.15 + 5 * (1 - buildK);
      return o.set(c.x + rr * Math.cos(headAng[h.i] + b * 0.35), 1.5, c.z + rr * Math.sin(headAng[h.i] + b * 0.35));
    },
  ];

  // ---------- scenene: hver frase (16 slag) er sin egen kombinasjon ----------
  type HeadCol = 'mono' | 'split' | 'rainbow' | 'spin';
  type ParFx = 'pulse' | 'alt' | 'chase' | 'sparkle' | 'rainbow' | 'breathe' | 'wave';
  type Mask = 'all' | 'chase' | 'alt' | 'pairs';
  interface Scene {
    pat: number;
    col: HeadCol;
    /** 0 = smal, skarp stråle, 1 = bred. */
    zoom: number;
    prism?: boolean;
    /** To av lampene peker på discokula. */
    ball?: boolean;
    mask?: Mask;
    par: ParFx;
  }
  const SCENES: Record<PartKind, Scene[]> = {
    calm: [
      { pat: P.CROWN, col: 'mono', zoom: 0.7, par: 'breathe' },
      { pat: P.LIGHTHOUSE, col: 'mono', zoom: 0.25, ball: true, par: 'breathe' },
      { pat: P.AMFI, col: 'split', zoom: 0.2, prism: true, par: 'wave' },
      { pat: P.SINGER, col: 'mono', zoom: 0.12, par: 'breathe' },
    ],
    groove: [
      { pat: P.LIGHTHOUSE, col: 'split', zoom: 0.25, par: 'alt' },
      { pat: P.CIRCLES, col: 'rainbow', zoom: 0.3, prism: true, par: 'rainbow' },
      { pat: P.SCAN, col: 'spin', zoom: 0.2, mask: 'alt', par: 'chase' },
      { pat: P.SPIRAL, col: 'split', zoom: 0.35, par: 'pulse' },
      { pat: P.CROWN, col: 'mono', zoom: 0.25, prism: true, ball: true, par: 'wave' },
      { pat: P.STAGE, col: 'split', zoom: 0.3, mask: 'pairs', par: 'sparkle' },
    ],
    build: [
      { pat: P.FLOWER, col: 'mono', zoom: 0.15, mask: 'chase', par: 'chase' },
      { pat: P.LIGHTHOUSE, col: 'split', zoom: 0.15, prism: true, mask: 'pairs', par: 'chase' },
    ],
    peak: [
      { pat: P.BALLY, col: 'split', zoom: 0.18, prism: true, par: 'sparkle' },
      { pat: P.CROSS, col: 'mono', zoom: 0.22, par: 'pulse' },
      { pat: P.LIGHTHOUSE, col: 'rainbow', zoom: 0.2, mask: 'pairs', par: 'chase' },
      { pat: P.CIRCLES, col: 'spin', zoom: 0.25, prism: true, mask: 'alt', par: 'alt' },
      { pat: P.WAVE, col: 'split', zoom: 0.3, par: 'sparkle' },
      { pat: P.SPIRAL, col: 'mono', zoom: 0.15, prism: true, ball: true, par: 'rainbow' },
    ],
    break: [
      { pat: P.CROWN, col: 'mono', zoom: 0.15, ball: true, par: 'breathe' },
      { pat: P.SCAN, col: 'mono', zoom: 0.45, par: 'wave' },
    ],
    blackout: [{ pat: P.FLOWER, col: 'mono', zoom: 0.15, par: 'pulse' }],
  };
  // laserpartiene i videoen: salen har ingen lasere, så moving heads tar dem: smale, isblå prismestråler rundt hele salen
  const LASER_SCENE: Scene = { pat: P.LIGHTHOUSE, col: 'mono', zoom: 0.05, prism: true, par: 'breathe' };
  const BALL_HEADS = new Set([1, Math.max(0, heads.length - 2)]);

  let on = false;
  let lastT = 0;
  let screen: THREE.Texture | null = null;
  let current: Drive | null = null;
  let energy = 0.5;
  let dark = 0;
  let motion = 0;
  let lastBeat = 0;
  let blindHit = 0;
  let blindHold = 0;
  let lastBar = -1;
  let wasPeak = false;
  let endT = -1;
  let house = 1; // salslyset: 1 = vanlig, 0 = konsert
  let lastDraw = 0;
  let prismK = 0;
  let zoomK = 0.3;
  let prismRot = 0;
  const tgt = new THREE.Vector3();
  const tgt2 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const lp = new THREE.Vector3();
  const fd = new THREE.Vector3();
  const ax1 = new THREE.Vector3();
  const ax2 = new THREE.Vector3();
  const hit = new THREE.Vector3();
  const toBall = new THREE.Vector3();
  const rq = new THREE.Quaternion();
  const rm = new THREE.Matrix4();
  const rs = new THREE.Vector3();
  const Y = new THREE.Vector3(0, 1, 0);
  const SPOT_HEAD = Math.min(2, heads.length - 1); // den lampa salens spot følger
  const spotHit = new THREE.Vector3();
  const spotFrom = new THREE.Vector3();
  const spotCol = new THREE.Color();
  let spotVal = 0;
  let spotZoom = 0.3;

  const applyScreens = () => {
    const tex = on ? screen ?? drawn : null;
    wallMat.map = tex ?? drawn;
    proj.map = tex ?? projSaved.map;
    proj.emissiveMap = tex ?? projSaved.emissiveMap;
    proj.emissiveIntensity = on ? (screen ? 0.85 : 1.0) : projSaved.ei;
  };
  /** Avstanden langs en stråle til discokula, eller −1 om den bommer. */
  const ballHit = (o: THREE.Vector3, d: THREE.Vector3) => {
    toBall.subVectors(BALL, o);
    const along = toBall.dot(d);
    if (along <= 0) return -1;
    return toBall.lengthSq() - along * along < (BALL_R + 0.05) ** 2 ? along - BALL_R : -1;
  };
  const hueColor = (h: number, out: THREE.Color) => out.setHSL(((h % 1) + 1) % 1, 0.95, 0.55);

  return {
    group: G,
    /** Antall figurer i salen. */
    crowd: crowdCount,
    get on() {
      return on;
    },
    get drive() {
      return current;
    },
    /** Salslyset (1 = vanlig, 0 = mørk sal under konserten): miljølyset i salen følger dette. */
    get house() {
      return house;
    },
    setOn(v: boolean) {
      if (v === on) return;
      on = v;
      G.visible = v;
      rig.drape.visible = !v; // teppet går opp
      lastT = 0;
      energy = 0.5;
      dark = 0;
      motion = 0;
      lastBeat = 0;
      blindHit = 0;
      blindHold = 0;
      wasPeak = false;
      endT = -1;
      house = 1;
      prevDemo = 0;
      prismK = 0;
      for (const g of GRPS) grp[g] = 0;
      // setene felles ned for dem som sitter
      for (const i of seated) rig.seats.mesh.setMatrixAt(i, (v ? rig.seats.down : rig.seats.up)[i]);
      rig.seats.mesh.instanceMatrix.needsUpdate = true;
      for (const h of heads) {
        h.lens.material = v ? h.lensMat : h.lensSaved;
        if (!v) {
          h.yoke.rotation.y = h.pan0;
          h.head.rotation.x = h.tilt0;
        }
      }
      rig.parLens.emissiveIntensity = v ? 0 : parLensSaved;
      if (!v) {
        panels.emissiveIntensity = panelSaved.ei;
        panels.emissive.copy(panelSaved.e);
      }
      if (!v) {
        rig.blinderMat.emissiveIntensity = blindSaved.ei;
        rig.blinderMat.emissive.copy(blindSaved.e);
        restoreRoom();
      }
      applyScreens();
    },
    /** Video på lerretene (eller null for de tegnede visualsene). */
    setScreen(t: THREE.Texture | null) {
      screen = t;
      applyScreens();
    },
    /** Videoen er over: showlyset slukkes, blinderne toner ned og salslyset kommer på. */
    end() {
      if (on) endT = 0;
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
      const { beat, kick } = d;
      const sec = Math.floor(beat / SECTION);

      // ---------- dynamikken (som i Dødens dal) ----------
      const part = d.part;
      const kind: PartKind = part?.kind ?? (d.hype ? 'peak' : 'groove');
      const prog = part?.progress ?? 0;
      const target = part ? part.energy : Math.min(1, 0.3 + 0.45 * d.level + (d.hype ? 0.4 : 0));
      if (kind === 'peak' && target - energy > 0.2) energy = target;
      else energy += (target - energy) * (1 - Math.exp(-dt * (target > energy ? 2.2 : 1.1)));
      dark += ((kind === 'blackout' ? 1 : 0) - dark) * (1 - Math.exp(-dt * (kind === 'blackout' ? 16 : 40)));
      const calm = 1 - THREE.MathUtils.smoothstep(energy, 0.15, 0.55);
      const hot = THREE.MathUtils.smoothstep(energy, 0.62, 0.95);
      const build = kind === 'build' ? prog : 0;
      buildK += ((kind === 'build' || kind === 'blackout' ? Math.max(build, kind === 'blackout' ? 1 : 0) : 0) - buildK) * (1 - Math.exp(-dt * 6));
      const p0 = part ? part.start : 0;
      const inPart = Math.max(0, Math.floor((beat - p0) / SECTION));
      const inPh = part ? (((beat - p0) % SECTION) + SECTION) % SECTION : beat % SECTION;
      const peaking = part ? kind === 'peak' : d.hype;
      const drop = peaking && beat - p0 >= 0 && beat - p0 < 4;
      const fill = peaking && hot > 0.5 && !drop && inPh >= SECTION - 1;
      const bdiv = build > 0.9 ? 8 : build > 0.78 ? 4 : build > 0.6 ? 2 : 0;
      const bgate = bdiv ? ((beat * bdiv) % 1 < 0.45 ? 1 : 0.12) : 1;
      const acc = (1 - calm) * (0.35 + 0.65 * hot);
      const kickA = kick * acc;
      const lvl = 0.65 + 0.35 * d.level;
      const db = beat - lastBeat;
      lastBeat = beat;
      if (db > 0 && db < 2) motion += db * (0.3 + 0.7 * (1 - calm) + 0.9 * hot + 0.8 * build);
      const m = motion;
      const turn = 1 - Math.exp(-dt * (3 + 12 * (1 - calm) + 12 * hot));
      const looks = LOOKS[kind];
      const look = d.laser ? { heads: 1 } : looks[inPart % looks.length];
      const gk = 1 - Math.exp(-dt * (hot > 0.5 ? 30 : 3 + 6 * (1 - calm)));
      for (const g of GRPS) grp[g] += (((look as Partial<Record<Grp, number>>)[g] ?? 0) - grp[g]) * (peaking && !wasPeak ? 1 : gk);
      // scenen for frasen (og den neste, for overgangen)
      const list = SCENES[kind];
      const si0 = (part ? part.index * 5 + Math.floor(part.start / SECTION) : sec) + inPart; // varierer fra del til del
      const scene = d.laser ? LASER_SCENE : list[si0 % list.length];
      const next = d.laser ? LASER_SCENE : list[(si0 + 1) % list.length];
      const sk = 1 - Math.exp(-dt * (hot > 0.5 ? 10 : 2.5));
      prismK += ((scene.prism ? 1 : 0) - prismK) * sk;
      zoomK += (scene.zoom - zoomK) * sk;
      prismRot += dt * (0.6 + 2.2 * hot + 1.5 * build);

      // slutten: showlyset av, salslyset på
      const showK = ending ? 1 - THREE.MathUtils.smoothstep(endT, 0, 0.5) : 1;
      const houseT = ending ? THREE.MathUtils.smoothstep(endT, 1.5, 4.5) : 0;
      house += (houseT - house) * (1 - Math.exp(-dt * (houseT > house ? 3 : 2.5)));
      const lit = (1 - dark) * showK;

      // blindere: på droppet og på 1-slaget annenhver takt i kraftige partier; sveller opp mot droppet
      const bar = Math.floor(beat / 4);
      if (bar !== lastBar) {
        if (peaking && hot > 0.5 && (bar - Math.floor(p0 / 4)) % 2 === 0) blindHit = 1;
        lastBar = bar;
      }
      if (d.pyro || (peaking && !wasPeak)) blindHit = 1;
      wasPeak = peaking;
      blindHit *= Math.exp(-dt * 5);
      const swell = kind === 'build' ? THREE.MathUtils.smoothstep(prog, 0.72, 1) * 0.6 : 0;
      const bt = d.blind ?? 0;
      if (!ending) blindHold += (bt - blindHold) * (1 - Math.exp(-dt * (bt > blindHold + 0.5 ? 10 : 6)));
      const blindEnd = ending ? blindHold * (1 - THREE.MathUtils.smoothstep(endT, 0, 0.6)) : blindHold;
      const blind = Math.max(Math.max(blindHit, swell) * lit, blindEnd);

      // farger: ett skjema per del av låta
      const si = part ? part.index : Math.floor(sec / 2);
      const sch = SCHEMES[si % SCHEMES.length];
      colT.copy(sch[0]);
      col2T.copy(sch[1]);
      if (d.laser) {
        colT.copy(ICE);
        col2T.copy(ICE);
      }
      colT.lerp(CALM_A, calm * 0.75);
      col2T.lerp(CALM_B, calm * 0.75);
      const cr = 1 - Math.exp(-dt * (hot > 0.5 ? 14 : 0.7 + 4 * (1 - calm)));
      col.lerp(colT, cr);
      col2.lerp(col2T, cr);
      const sOn = Math.floor(beat * 4) % 2 === 0;
      const strobe8 = sOn ? 1.3 : 0;

      // ---------- moving heads ----------
      const blend = THREE.MathUtils.smoothstep(inPh, SECTION - (calm > 0.5 ? 4 : 2), SECTION);
      const base = 0.3 + 0.35 * (1 - calm) + 0.15 * hot + 0.25 * build;
      const n = heads.length;
      const zoomS = THREE.MathUtils.lerp(0.32, 1.6, zoomK);
      let ballLight = 0;
      ballC.setRGB(0, 0, 0);
      G.updateWorldMatrix(true, false);
      heads.forEach((h, k) => {
        const onBall = scene.ball && BALL_HEADS.has(h.i);
        if (onBall) tgt.copy(BALL);
        else {
          patterns[scene.pat](h, m, tgt);
          if (blend > 0 && !(next.ball && BALL_HEADS.has(h.i))) tgt.lerp(patterns[next.pat](h, m, tgt2), blend);
        }
        v1.subVectors(tgt, h.yoke.position).normalize();
        h.dir.lerp(v1, onBall ? 1 - Math.exp(-dt * 6) : turn).normalize();
        h.yoke.rotation.y = Math.atan2(h.dir.x, h.dir.z);
        h.head.rotation.x = -Math.atan2(Math.hypot(h.dir.x, h.dir.z), -h.dir.y);
        h.yoke.updateMatrixWorld(true);
        G.worldToLocal(h.lens.getWorldPosition(lp));
        // styrke og farge
        let v = (base + 0.65 * kickA) * lvl;
        const mk = d.laser ? 'all' : scene.mask ?? 'all';
        if (mk === 'chase') v *= Math.max(0.05, 1 - Math.abs(((beat * (2 + 6 * build)) % n) - h.i) * 0.9);
        else if (mk === 'alt') v *= (Math.floor(beat) + h.i) % 2 ? 1 : 0.06;
        else if (mk === 'pairs') v *= Math.max(0.06, 1 - Math.abs(((beat * 2) % Math.ceil(n / 2)) - Math.min(h.i, n - 1 - h.i)) * 0.9);
        v *= bgate;
        if (onBall) v = 0.9 * lvl; // jevnt på kula
        const val = (drop ? strobe8 : v) * lit * grp.heads * 1.3;
        if (drop || scene.col === 'mono' || onBall) tmpC2.copy(onBall ? WHITE : col);
        else if (scene.col === 'split') tmpC2.copy(h.i % 2 ? col2 : col);
        else if (scene.col === 'rainbow') hueColor(h.i / n + t * 0.04, tmpC2);
        else hueColor(Math.floor(beat / 2) * 0.17 + h.i * 0.06, tmpC2);
        // prismet: tre stråler rundt aksen, som roterer; uten prisme bare én
        ax1.set(0, 1, 0).cross(h.dir);
        if (ax1.lengthSq() < 1e-4) ax1.set(1, 0, 0);
        ax1.normalize();
        ax2.crossVectors(h.dir, ax1);
        const spread = onBall ? 0 : 0.13 * prismK;
        for (let f = 0; f < FACETS; f++) {
          const idx = k * FACETS + f;
          const phi = prismRot + (f * Math.PI * 2) / FACETS;
          fd.copy(h.dir).addScaledVector(ax1, Math.cos(phi) * spread).addScaledVector(ax2, Math.sin(phi) * spread).normalize();
          const fv = f === 0 ? val * (1 - 0.35 * prismK) : val * prismK * 0.65;
          const bh = ballHit(lp, fd);
          const dist = bh > 0 ? bh : march(lp, fd, hit);
          if (bh > 0) {
            hit.copy(lp).addScaledVector(fd, bh);
            ballLight += fv;
            ballC.add(tmpC.copy(tmpC2).multiplyScalar(fv));
          }
          rq.setFromUnitVectors(Y, fd);
          rs.set(zoomS, Math.min(1, (dist + 0.5) / 16), zoomS);
          headBeams.setMatrixAt(idx, rm.compose(lp, rq, rs));
          tmpC.copy(tmpC2).multiplyScalar(fv);
          headBeams.setColorAt(idx, tmpC);
          // lysflekken der strålen treffer (ikke på kula: der blir det prikker i stedet)
          const sp = hitSpots[idx];
          sp.s.visible = fv > 0.01 && bh < 0;
          if (sp.s.visible) {
            sp.s.position.copy(hit).addScaledVector(fd, -0.25);
            const rad0 = (0.05 + dist * (1.0 / 16)) * zoomS;
            sp.s.scale.setScalar(0.35 + rad0 * 2.4);
            sp.m.color.copy(tmpC).multiplyScalar(0.55 / (0.6 + rad0));
          }
          if (k === SPOT_HEAD && f === 0) {
            spotFrom.copy(lp);
            spotHit.copy(hit);
            spotCol.copy(tmpC2);
            spotVal = fv;
            spotZoom = zoomS;
          }
        }
        h.lensMat.color.copy(tmpC2).multiplyScalar(val * 2.4);
      });
      headBeams.instanceMatrix.needsUpdate = true;
      if (headBeams.instanceColor) headBeams.instanceColor.needsUpdate = true;

      // ---------- discokula: prikker der lyset fra kula treffer ----------
      ballSpin += dt * 0.32;
      ball.rotation.y = ballSpin;
      ballMat.emissive.copy(ballC).multiplyScalar(0.25);
      dots.visible = ballLight > 0.01;
      if (dots.visible) {
        const c = Math.cos(ballSpin);
        const s = Math.sin(ballSpin);
        for (let k = 0; k < DOTS; k++) {
          const b0 = dotDirs[k];
          fd.set(b0.x * c - b0.z * s, b0.y, b0.x * s + b0.z * c);
          lp.copy(BALL).addScaledVector(fd, BALL_R);
          march(lp, fd, hit, 24);
          hit.addScaledVector(fd, -0.12);
          dotPos[k * 3] = hit.x;
          dotPos[k * 3 + 1] = hit.y;
          dotPos[k * 3 + 2] = hit.z;
        }
        dotGeo.attributes.position.needsUpdate = true;
        dotMat.color.copy(ballC).multiplyScalar(1.4 / Math.max(0.5, ballLight)).multiplyScalar(Math.min(1.6, ballLight));
      }

      // ---------- parkannene ----------
      const snare = Math.floor(beat) % 2 === 1 ? kick : 0;
      const pingpong = (x: number, len: number) => {
        const p = x % (2 * len);
        return p < len ? p : 2 * len - p;
      };
      pars.forEach((f, k) => {
        let v: number;
        let c: THREE.Color = col;
        const nG = f.grp === 'top' ? TOP.n : f.grp === 'back' ? BACK.n : foh.length;
        if (f.grp === 'foh') {
          // frontlys på artistene: varmt og jevnt i rolige partier, slår på 2 og 4 i kraftige
          v = 0.4 * calm + (1 - calm) * (0.18 + 0.6 * snare * (0.3 + 0.7 * hot));
          c = calm > 0.4 || f.i % 2 ? PAR_WARM : col2;
          if (drop) v = strobe8 * 0.6;
        } else {
          const fx: ParFx = d.laser ? 'breathe' : scene.par;
          const back = f.grp === 'back';
          c = f.i % 2 ? col2 : col;
          if (fx === 'pulse') v = 0.2 + 0.9 * kickA;
          else if (fx === 'alt') v = (Math.floor(beat) + f.i) % 2 ? 0.25 + 0.9 * kick : 0.04;
          else if (fx === 'chase') v = Math.max(0.04, 1 - Math.abs(pingpong(beat * (2 + 4 * build), nG - 1) - f.i) * 0.8);
          else if (fx === 'sparkle') v = hash(f.i + (back ? 40 : 0), Math.floor(beat * 4)) > 0.55 ? 1 : 0.04;
          else if (fx === 'rainbow') {
            v = 0.45 + 0.6 * kickA;
            c = hueColor(f.i / nG + beat / 32, tmpC2);
          } else if (fx === 'breathe') v = 0.15 + 0.32 * (0.5 + 0.5 * Math.sin(m * 0.8 + f.i * 0.7));
          else v = 0.1 + 0.85 * Math.max(0, Math.sin(beat * Math.PI * 0.5 - f.i * 0.6)) ** 2;
          if (back) v *= 1 - 0.8 * calm; // motlyset ut over publikum er nesten av i rolige partier
          v *= bgate;
          if (drop) v = back ? strobe8 : (Math.floor(beat * 4) + f.i) % 2 ? 0 : 1.2;
        }
        v *= lit * lvl * grp[f.grp];
        tmpC.copy(c).multiplyScalar(Math.max(0, v));
        parBeams.setColorAt(k, tmpC);
        parLens.setColorAt(k, tmpC.multiplyScalar(2.4));
      });
      if (parBeams.instanceColor) parBeams.instanceColor.needsUpdate = true;
      if (parLens.instanceColor) parLens.instanceColor.needsUpdate = true;

      // ---------- blinderne ----------
      // alle på droppet; én og én bortover på den siste takten i frasen; de to midterste på 2 og 4 når parkannene pulserer
      const nb = rig.blinders.length;
      let blindMax = 0;
      for (let k = 0; k < nb; k++) {
        let bv = blind;
        if (fill) bv = Math.max(bv, Math.floor(beat * 4) % nb === k ? 1 : 0);
        if (peaking && hot > 0.5 && scene.par === 'pulse' && (k === 1 || k === 2)) bv = Math.max(bv, snare * 0.8 * lit);
        blindMax = Math.max(blindMax, bv);
        blindHalos[k].opacity = Math.min(1, bv * 0.95);
        blindBeams.setColorAt(k, tmpC.copy(BLIND).multiplyScalar(0.7 * bv));
      }
      rig.blinderMat.emissive.copy(BLIND);
      rig.blinderMat.emissiveIntensity = 0.04 + 9 * blindMax;
      if (blindBeams.instanceColor) blindBeams.instanceColor.needsUpdate = true;

      // ---------- publikum ----------
      shared.uBeat.value = beat * Math.PI * 2;
      jump.value = (0.03 + 0.17 * (1 - calm) + 0.16 * hot) * (0.4 + 0.6 * d.level) * showK;
      sway.value = jump.value * 0.12;
      shared.uSpill.value.copy(col).multiplyScalar((0.02 + 0.06 * kickA + (drop && sOn ? 0.12 : 0)) * lit);
      shared.uSpill.value.add(tmpC.copy(BLIND).multiplyScalar(0.12 * blindMax));
      shared.uSpill.value.add(tmpC.copy(ballC).multiplyScalar(0.015));

      // ---------- salens egne lys ----------
      const show = 1 - house;
      const topLvl = grp.top * lit * (0.3 + 0.4 * (1 - calm) + 0.5 * kickA);
      for (const r of room) {
        let i = 0;
        r.l.color.copy(r.c0);
        if (r.role === 'hemi') i = r.i0 * (0.07 + 0.25 * blindMax);
        else if (r.role === 'stage') {
          // scenespotten blir scenelyset: fargen fra parkannene over scenen
          i = r.i0 * (0.08 + 0.9 * topLvl + 0.6 * blindMax);
          r.l.color.copy(col2).lerp(BLIND, blindMax * 0.8);
        } else if (r.role === 'house') {
          // spotten over publikum følger den midterste moving head-en og lyser opp der strålen treffer
          const sp = r.l as THREE.SpotLight;
          sp.position.lerpVectors(r.p0, spotFrom, show);
          sp.target.position.lerpVectors(r.t0!, spotHit, show);
          sp.angle = THREE.MathUtils.lerp(r.a0, 0.03 + 0.06 * spotZoom, show);
          sp.penumbra = THREE.MathUtils.lerp(r.pen0, 0.6, show);
          i = r.i0 * (0.6 * spotVal + 0.4 * blindMax);
          r.l.color.copy(spotCol).lerp(BLIND, Math.min(1, blindMax * 2));
        } else if (r.role === 'room') {
          // salslysene blinker med blinderne, og strober hvitt på droppet
          i = r.i0 * (0.03 + 0.6 * blindMax + (drop ? 0.5 * strobe8 * lit : 0));
          r.l.color.copy(BLIND).lerp(drop ? WHITE : col, drop ? 0.8 : 0.3 * (1 - blindMax));
        } else i = r.i0 * 0.15;
        r.l.intensity = THREE.MathUtils.lerp(i, r.i0, 1 - show);
        if (show < 0.999) r.l.color.lerp(r.c0, 1 - show);
      }

      // de blå panelene: dempet til ca. 12 %, med et skjær av lysfargen og en liten puls på slagene
      panels.emissive.copy(panelSaved.e).lerp(col, 0.35);
      panels.emissiveIntensity = THREE.MathUtils.lerp(panelSaved.ei * (0.12 + 0.06 * kickA * lit), panelSaved.ei, house);
      if (house > 0.999) panels.emissive.copy(panelSaved.e);

      // dis som driver sakte og tar fargen fra lyset
      hazeMat.color.copy(col).lerp(WHITE, 0.55);
      hazeMat.opacity = (0.05 + 0.035 * kickA) * (1 - 0.6 * dark) * (0.3 + 0.7 * show);
      for (const h of haze) h.s.position.set(h.p.x + Math.sin(t * 0.2 + h.ph) * 0.7, h.p.y + Math.sin(t * 0.3 + h.ph) * 0.25, h.p.z + Math.cos(t * 0.15 + h.ph) * 0.9);

      // lerretene: video jevnt, ellers tegnede visuals som pulserer på slagene
      if (!screen && t - lastDraw > 1 / 30) {
        drawVisual(beat, kick * (0.2 + 0.8 * (1 - calm)), col, showK);
        lastDraw = t;
      }
      wallMat.color.setScalar(screen ? 0.85 : 0.9 * (0.6 + 0.4 * lit) + 0.25 * kickA);
    },
  };
}
