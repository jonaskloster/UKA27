import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { beamGeometry, beamMaterial, instancedBeamMaterial } from './beams';
import visualUrl from '../assets/led-visual.png';

/*
 * Konsertmodus i Dødens dal: fullt telt, lys og visuals i takt med musikken (128 slag i minuttet).
 *
 *  - Publikum: ca. 5–6000 enkle figurer (instansiert), tettest foran scenen, noen med hendene i været.
 *    De hopper i takt (i skyggeleggeren, hver med sin egen fase) og fanger opp fargen fra scenen.
 *  - Lys: moving heads på en truss over scenen og ballyhoo-lamper på scenekanten. Strålene sveiper i
 *    mønstre som skifter hver 16. takt, med fargebytte og strobe på droppene.
 *  - Røyk langs scenekanten (sprites), og visuals på LED-veggen og sideskjermene som veksler mellom
 *    bildet (rullende), UKA 27 og et spektrum, og pulserer på slagene.
 *
 * Ingen nye lyskilder (antallet lys holdes fast, så ingen skyggeleggere kompileres på nytt): alt lys her
 * er additivt eller selvlysende. Koordinater er teltets egne (x mot scenen, z på tvers).
 */

const BPM = 128;
const SECTION = 16; // slag per del (mønster, farge og visual skifter)
const PALETTE = ['#ff2638', '#ff3fd2', '#3a6bff', '#ffb02e', '#2ff0ff', '#a24bff'].map((c) => new THREE.Color(c));
const CLOTHES = ['#1b1c20', '#2a2d33', '#3a3f47', '#47362d', '#5b1f24', '#1f3150', '#6d6a64', '#2c3b2a', '#8a8a86', '#4a2b4f', '#b9b2a6', '#24262b'];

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
  /** Fargen i videoen akkurat nå (lyset følger den), og om videoen nettopp klippet (nytt lysmønster). */
  tint?: THREE.Color | null;
  cut?: boolean;
}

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
  /** LED-materialene (veggen og sideskjermene) som får konsertvisuals. */
  leds: THREE.MeshStandardMaterial[];
  max: number;
}

function rng(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

/*
 * Publikumsfigurene: to bein (bukser), overkropp (klær), hals, hode med hår, armer med hender, og noen med
 * mobil. Hver del har en type i attributtet `aPart` (0 klær, 1 hud, 2 hår, 3 bukser, 4 mobilskjerm,
 * 5 mobil), og fargen per del velges i skyggeleggeren (klær fra instansfargen, hud, hår og bukser fra en
 * tilfeldig verdi per person). Fire positurer: armene ned, begge armene i været, én arm i været, og filmer
 * med mobilen. Fronten er +z.
 */
type Pose = 'ned' | 'begge' | 'en' | 'mobil';
function figure(pose: Pose) {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, part: number) => {
    const ng = g.index ? g.toNonIndexed() : g;
    ng.deleteAttribute('uv');
    ng.setAttribute('aPart', new THREE.Float32BufferAttribute(new Array(ng.attributes.position.count).fill(part), 1));
    parts.push(ng);
  };
  const Y = new THREE.Vector3(0, 1, 0);
  const limb = (a: THREE.Vector3, b: THREE.Vector3, r: number, part: number) => {
    const d = b.clone().sub(a);
    const g = new THREE.CylinderGeometry(r * 0.9, r, d.length(), 5, 1, true);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, d.clone().normalize()));
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    add(g, part);
  };
  const ball = (p: THREE.Vector3, r: number, part: number, w = 5, h = 3) => {
    const g = new THREE.SphereGeometry(r, w, h);
    g.translate(p.x, p.y, p.z);
    add(g, part);
  };
  // bein og overkropp
  for (const sx of [-1, 1]) limb(new THREE.Vector3(sx * 0.09, 0.02, 0), new THREE.Vector3(sx * 0.1, 0.86, 0), 0.075, 3);
  const torso = new THREE.CylinderGeometry(0.2, 0.16, 0.6, 7);
  torso.scale(1, 1, 0.62);
  torso.translate(0, 1.14, 0);
  add(torso, 0);
  limb(new THREE.Vector3(0, 1.42, 0), new THREE.Vector3(0, 1.52, 0), 0.05, 1); // hals
  const head = new THREE.SphereGeometry(0.1, 7, 5);
  head.scale(0.92, 1.05, 1.05);
  head.translate(0, 1.61, 0);
  add(head, 1);
  // håret dekker toppen og bakhodet (publikum sees mest bakfra)
  const hair = new THREE.SphereGeometry(0.108, 7, 4, 0, Math.PI * 2, 0, Math.PI * 0.62);
  hair.rotateX(-0.45);
  hair.translate(0, 1.62, -0.018);
  add(hair, 2);
  // armer: fra skuldrene til hendene
  const sh = (sx: number) => new THREE.Vector3(sx * 0.21, 1.38, 0);
  const hands: [THREE.Vector3, THREE.Vector3] =
    pose === 'begge'
      ? [new THREE.Vector3(-0.34, 2.02, 0.1), new THREE.Vector3(0.34, 2.02, 0.1)]
      : pose === 'en'
        ? [new THREE.Vector3(-0.25, 0.8, 0.04), new THREE.Vector3(0.24, 2.06, 0.12)]
        : pose === 'mobil'
          ? [new THREE.Vector3(-0.25, 0.8, 0.04), new THREE.Vector3(0.12, 1.78, 0.38)]
          : [new THREE.Vector3(-0.25, 0.8, 0.04), new THREE.Vector3(0.25, 0.8, 0.04)];
  hands.forEach((h, i) => {
    limb(sh(i ? 1 : -1), h, 0.045, 0);
    ball(h, 0.05, 1, 4, 2);
  });
  if (pose === 'mobil') {
    // mobil i hånda, skjermen mot personen (lyser bakover i salen)
    const body = new THREE.BoxGeometry(0.06, 0.12, 0.01);
    body.translate(0.12, 1.86, 0.4);
    add(body, 5);
    const screen = new THREE.PlaneGeometry(0.052, 0.106);
    screen.rotateY(Math.PI);
    screen.translate(0.12, 1.86, 0.393);
    add(screen, 4);
  }
  return mergeGeometries(parts)!;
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

interface Head {
  beam: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  i: number;
  floor: boolean;
  dir: THREE.Vector3;
}

export function buildConcert(site: ConcertSite) {
  const G = new THREE.Group();
  G.name = 'konsert';
  G.visible = false;
  const R = rng(4242);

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
      'uniform float uBeat;\nuniform float uAmp;\nattribute float aPart;\nvarying float vFront;\nvarying vec3 vPartCol;\nvarying float vScreen;\n' +
      sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vPartCol = vec3(1.0);
        vScreen = 0.0;
        vFront = 0.0;
        #ifdef USE_INSTANCING
          vec2 ip = vec2(instanceMatrix[3].x, instanceMatrix[3].z);
          float h = fract(sin(dot(ip, vec2(12.9898, 78.233))) * 43758.5453);
          float h2 = fract(h * 7.13);
          float h3 = fract(h * 13.7);
          // hopper i takt (hver med sin egen fase), vugger litt fra side til side
          float j = max(0.0, sin(uBeat + h * 1.4));
          transformed.y += uAmp * j * j * (0.5 + 0.7 * h);
          transformed.x += sin(uBeat * 0.5 + h * 6.28) * 0.05 * (position.y / 1.7);
          // armene i været pumper og vifter i takt
          if (abs(position.x) > 0.14 && position.y > 1.42) {
            float k = position.y - 1.42;
            transformed.y += max(0.0, sin(uBeat + h * 2.0)) * 0.16 * k * (0.5 + uAmp * 3.0);
            transformed.x += sin(uBeat * 0.5 + h * 4.0) * 0.22 * k;
          }
          vFront = smoothstep(-36.0, 30.0, ip.x);
          vec3 top = vec3(1.0);
          #ifdef USE_INSTANCING_COLOR
            top = instanceColor;
          #endif
          vec3 skin = mix(vec3(0.92, 0.74, 0.6), vec3(0.36, 0.23, 0.15), h2 * h2);
          vec3 hair = h3 < 0.55 ? vec3(0.07, 0.05, 0.04) : h3 < 0.8 ? vec3(0.35, 0.22, 0.12) : vec3(0.75, 0.6, 0.38);
          vec3 pants = h3 < 0.5 ? vec3(0.09, 0.11, 0.17) : h3 < 0.8 ? vec3(0.05, 0.05, 0.06) : vec3(0.28, 0.26, 0.24);
          vPartCol = aPart < 0.5 ? top : aPart < 1.5 ? skin : aPart < 2.5 ? hair : aPart < 3.5 ? pants : aPart < 4.5 ? vec3(0.08) : vec3(0.04);
          vScreen = aPart > 3.5 && aPart < 4.5 ? 1.0 : 0.0;
        #endif`,
      );
    sh.fragmentShader =
      'uniform vec3 uSpill;\nvarying float vFront;\nvarying vec3 vPartCol;\nvarying float vScreen;\n' +
      sh.fragmentShader
        .replace('#include <color_fragment>', 'diffuseColor.rgb *= vPartCol;')
        .replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uSpill * (0.2 + 0.8 * vFront * vFront);\ntotalEmissiveRadiance += vScreen * vec3(0.55, 0.68, 0.95) * 0.9;',
        );
  };
  crowdMat.customProgramCacheKey = () => 'konsert-publikum-2';
  {
    // positurer: flest med armene ned, noen med armene i været, og noen som filmer
    const poses: [Pose, number][] = [
      ['ned', 0.54],
      ['begge', 0.17],
      ['en', 0.22],
      ['mobil', 0.07],
    ];
    const pick = () => {
      let r = R();
      for (const [p, w] of poses) if ((r -= w) <= 0) return p;
      return 'ned' as Pose;
    };
    const byPose = new Map<Pose, [number, number][]>(poses.map(([p]) => [p, []]));
    for (const sp of spots) byPose.get(pick())!.push(sp);
    const o = new THREE.Object3D();
    const col = new THREE.Color();
    for (const [pose, list] of byPose) {
      if (!list.length) continue;
      const im = new THREE.InstancedMesh(figure(pose), crowdMat, list.length);
      list.forEach(([x, z], k) => {
        o.position.set(x, 0.03, z);
        o.rotation.set(0, Math.PI / 2 + (R() - 0.5) * 0.8, 0); // ansiktet mot scenen (+x)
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
  {
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, stage.halfZ * 2 + 3), black);
    t.position.set(trussX, trussY + 0.25, 0);
    G.add(t);
  }
  const longGeo = beamGeometry(60, 0.1, 1.6);
  const shortGeo = beamGeometry(11, 0.08, 0.6); // slutter under taket
  const fixtureGeo = new THREE.BoxGeometry(0.34, 0.42, 0.34);
  const addHead = (x: number, y: number, z: number, i: number, floor: boolean) => {
    const body = new THREE.Mesh(fixtureGeo, black);
    body.position.set(x, y + (floor ? -0.25 : 0.2), z);
    G.add(body);
    const mat = beamMaterial(PALETTE[0], 2.0, 1.0);
    const beam = new THREE.Mesh(floor ? shortGeo : longGeo, mat);
    beam.position.set(x, y, z);
    beam.frustumCulled = false;
    beam.raycast = () => {};
    G.add(beam);
    heads.push({ beam, mat, i, floor, dir: new THREE.Vector3(0, -1, 0) });
  };
  const nTop = 10;
  for (let i = 0; i < nTop; i++) addHead(trussX, trussY, -stage.halfZ + 1 + (i * (stage.halfZ * 2 - 2)) / (nTop - 1), i, false);
  const nFloor = 6;
  for (let i = 0; i < nFloor; i++) addHead(stage.x + 0.4, stage.y + 0.3, -7.5 + i * 3, i, true);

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
    const mat = beamMaterial('#4fd0ff', 1.4, 0.45);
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
  const rowBeams = new THREE.InstancedMesh(beamGeometry(16, 0.07, 0.7, 16), instancedBeamMaterial(2.4, 0.9), rowFix.length);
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
  // (rundt loddaksen) og tegnes i en egen skyggelegger: urolig flammesøyle med hvit-gul kjerne nederst og
  // oransje og rødt oppover, som skyter opp, flakker og løfter seg av når den slukker, og etterlater en
  // sky av mørk røyk. CO2-kanonene i hjørnene går fortsatt på droppene i musikken.
  const flameMat = () =>
    new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uLife: { value: 0 }, uSeed: { value: Math.random() * 10 }, uGain: { value: 0 } },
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
        uniform float uLife;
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
          // toppen skyter opp på et tidels sekund; bunnen løfter seg når flammen slukker
          float top = clamp(uLife * 7.0, 0.0, 1.0) * (0.82 + 0.18 * n);
          float bottom = smoothstep(0.6, 1.0, uLife) * 1.1;
          float width = mix(0.13, 0.42, smoothstep(0.0, 0.85, y)) * (0.7 + 0.6 * n);
          float xd = abs(x + (n - 0.5) * 0.38 * y);
          float body = smoothstep(width, width * 0.2, xd);
          float vert = smoothstep(top, top - 0.28, y) * smoothstep(bottom, bottom + 0.18, y);
          float d = body * vert * (0.5 + 0.7 * n2);
          float temp = clamp(d * (1.3 - y * 0.95) + 0.12 * n2, 0.0, 1.0);
          vec3 col = mix(vec3(0.55, 0.04, 0.0), vec3(1.0, 0.32, 0.02), smoothstep(0.08, 0.42, temp));
          col = mix(col, vec3(1.0, 0.72, 0.22), smoothstep(0.42, 0.72, temp));
          col = mix(col, vec3(1.0, 0.97, 0.86), smoothstep(0.72, 1.0, temp));
          gl_FragColor = vec4(col * 1.7, clamp(d * 1.4, 0.0, 1.0) * uGain);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      clipping: true,
      fog: false,
    });
  const FLAME_H = 8;
  const FLAME_LIFE = 0.95; // et enkelt skudd
  const ALT = 0.4; // når knappen holdes inne: hver halvdel brenner 0,4 s, og er av like lenge
  const flameGeo = new THREE.PlaneGeometry(2.4, FLAME_H, 1, 1);
  flameGeo.translate(0, FLAME_H / 2, 0);
  const smokeDark = new THREE.SpriteMaterial({ map: smokeMat.map, color: 0x2a2624, transparent: true, opacity: 0, depthWrite: false, fog: false });
  interface Flame {
    mesh: THREE.Mesh;
    mat: THREE.ShaderMaterial;
    age: number;
    smoke: THREE.Sprite[];
    smokeAge: number;
    smokeMat: THREE.SpriteMaterial;
    x: number;
    z: number;
    life: number;
  }
  const flames: Flame[] = [];
  for (let k = 0; k < 8; k++) {
    const x = stage.x + 0.45;
    const z = -8.4 + k * 2.4;
    const unit = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.32, 0.45), black);
    unit.position.set(x, stage.y + 0.16, z);
    G.add(unit);
    const mat = flameMat();
    const mesh = new THREE.Mesh(flameGeo, mat);
    mesh.position.set(x, stage.y + 0.3, z);
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.raycast = () => {};
    G.add(mesh);
    const sm = smokeDark.clone();
    const smoke: THREE.Sprite[] = [];
    for (let i = 0; i < 4; i++) {
      const sp = new THREE.Sprite(sm);
      sp.visible = false;
      sp.raycast = () => {};
      G.add(sp);
      smoke.push(sp);
    }
    flames.push({ mesh, mat, age: -1, smoke, smokeAge: -1, smokeMat: sm, x, z, life: FLAME_LIFE });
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
    for (const j of co2) j.age = 0;
  };
  const fireFlames = (which: (k: number) => boolean, life = FLAME_LIFE) =>
    flames.forEach((f, k) => {
      if (which(k)) {
        f.age = 0;
        f.life = life;
      }
    });
  const updateJets = (dt: number, t: number) => {
    let glowSum = 0;
    for (const f of flames) {
      if (f.age < 0) f.mesh.visible = false; // (oppvarmingen slår på alt én gang)
      if (f.smokeAge < 0) for (const sp of f.smoke) sp.visible = false;
      if (f.age >= 0) {
        f.age += dt;
        const u = f.age / f.life;
        if (u >= 1) {
          f.age = -1;
          f.mesh.visible = false;
        } else {
          f.mesh.visible = true;
          f.mat.uniforms.uLife.value = u;
          f.mat.uniforms.uTime.value = t;
          f.mat.uniforms.uGain.value = 1 - THREE.MathUtils.smoothstep(u, 0.8, 1);
          glowSum += 1 - u;
          if (u > 0.55 && f.smokeAge < 0) f.smokeAge = 0; // røyken starter når flammen slipper
        }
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
            sp.position.set(f.x + Math.sin(i * 2.1 + v * 3) * 0.6, stage.y + FLAME_H * 0.75 + v * 4.5 + i * 0.7, f.z + Math.cos(i * 1.7) * 0.5);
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
    return glowSum / flames.length;
  };
  // knappen: kort trykk = alle, hold inne = annenhver
  let holdDown = false;
  let holdT = 0;
  let nextAlt = 0;
  let altOdd = false;
  let pyroNow = false;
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
  const img = new Image();
  img.src = visualUrl;
  const saved = site.leds.map((m) => ({ m, map: m.map, ei: m.emissiveIntensity }));
  let drawn = -1;
  const drawVisual = (beat: number, kick: number, color: THREE.Color) => {
    const sec = Math.floor(beat / SECTION);
    const mode = sec % 3;
    const css = `#${color.getHexString()}`;
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, 256, 144);
    if (mode === 0 && img.complete && img.naturalWidth) {
      // bildet ruller sidelengs
      const w = 256;
      const off = ((beat * 6) % w + w) % w;
      ctx.drawImage(img, -off, 0, w, 144);
      ctx.drawImage(img, w - off, 0, w, 144);
    } else if (mode === 1) {
      // UKA 27, som pulserer på slagene
      const s = 1 + 0.08 * kick;
      ctx.save();
      ctx.translate(128, 76);
      ctx.scale(s, s);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 64px "Arial Black", "Helvetica Neue", Arial, sans-serif';
      ctx.fillStyle = '#e8202f';
      ctx.fillText('UKA', -30, 0);
      ctx.fillStyle = '#ffffff';
      ctx.fillText('27', 78, 0);
      ctx.restore();
    } else {
      // spektrum
      const n = 24;
      for (let k = 0; k < n; k++) {
        const v = 0.25 + 0.75 * Math.abs(Math.sin(beat * 1.7 + k * 0.9) * Math.sin(beat * 0.45 + k * 0.37));
        const h = 10 + v * 120 * (0.6 + 0.4 * kick);
        ctx.fillStyle = k % 2 ? css : '#ffffff';
        ctx.fillRect(4 + k * 10.5, 140 - h, 8, h);
      }
    }
    // farget blink på slaget
    ctx.globalAlpha = 0.25 * kick;
    ctx.fillStyle = css;
    ctx.fillRect(0, 0, 256, 144);
    ctx.globalAlpha = 1;
    tex.needsUpdate = true;
  };

  // ---------- bevegelsesmønstre for strålene (tilt fra loddlinja og pan, 0 = mot salen) ----------
  const dirOf = (tilt: number, pan: number, up: boolean, o: THREE.Vector3) =>
    o.set(-Math.sin(tilt) * Math.cos(pan), (up ? 1 : -1) * Math.cos(tilt), Math.sin(tilt) * Math.sin(pan));
  const d2r = THREE.MathUtils.degToRad;
  const patterns: ((h: Head, b: number, o: THREE.Vector3) => THREE.Vector3)[] = [
    // vifte som sveiper
    (h, b, o) => (h.floor ? dirOf(d2r(25 + 10 * Math.sin(b * 0.4)), d2r((h.i - 2.5) * 12), true, o) : dirOf(d2r(55 + 12 * Math.sin(b * 0.5)), d2r((h.i - 4.5) * 7 + 18 * Math.sin(b * 0.25)), false, o)),
    // kryss
    (h, b, o) => (h.floor ? dirOf(d2r(30), d2r((h.i % 2 ? 1 : -1) * 28 * Math.sin(b * 0.5)), true, o) : dirOf(d2r(58), d2r((h.i % 2 ? 1 : -1) * 32 * Math.sin(b * 0.5)), false, o)),
    // sirkler
    (h, b, o) => (h.floor ? dirOf(d2r(28 + 14 * Math.sin(b * 0.5 + h.i)), d2r(30 * Math.cos(b * 0.5 + h.i)), true, o) : dirOf(d2r(50 + 15 * Math.sin(b * 0.5 + h.i * 0.6)), d2r(25 * Math.cos(b * 0.5 + h.i * 0.6)), false, o)),
    // vegg ut over publikum
    (h, b, o) => (h.floor ? dirOf(d2r(12), d2r((h.i - 2.5) * 6), true, o) : dirOf(d2r(72 + 4 * Math.sin(b * 0.25)), d2r((h.i - 4.5) * 3.5), false, o)),
    // bølge: tiltet går som en bølge bortover trussen
    (h, b, o) => (h.floor ? dirOf(d2r(20 + 15 * Math.sin(b * Math.PI * 0.5 + h.i)), d2r((h.i - 2.5) * 9), true, o) : dirOf(d2r(55 + 18 * Math.sin(b * Math.PI * 0.5 + h.i * 0.7)), d2r((h.i - 4.5) * 6), false, o)),
    // vifte som åpner og lukker seg
    (h, b, o) => (h.floor ? dirOf(d2r(18), d2r((h.i - 2.5) * (4 + 10 * Math.abs(Math.sin(b * 0.25)))), true, o) : dirOf(d2r(62), d2r((h.i - 4.5) * (2 + 8 * Math.abs(Math.sin(b * 0.25)))), false, o)),
  ];
  // av/på-mønstre for strålene: alle, annenhver på slaget, eller én og én som jager bortover
  const mask = (h: Head, b: number, mode: number) =>
    mode === 0 ? 1 : mode === 1 ? ((Math.floor(b) + h.i) % 2 ? 1 : 0.08) : Math.max(0.08, 1 - Math.abs(((b * 2) % 10) - h.i) * 0.7);
  const a = new THREE.Vector3();
  const bb = new THREE.Vector3();
  const Y = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();
  const col2 = new THREE.Color();
  const colW = new THREE.Color();
  const WHITE = new THREE.Color(1, 1, 1);

  let on = false;
  let last = 0;
  let screen: THREE.Texture | null = null; // video på skjermene i stedet for de tegnede visualsene
  let lastT = 0;
  let wasHype = false;
  let cutShift = 0;
  let lastCut = -9;
  const hsl = { h: 0, s: 0, l: 0 };
  let hypeStart = -99;
  let current: Drive | null = null;
  let prevDemo = 0;
  let laserMix = 0; // 0 = vanlig lys, 1 = bare lasere
  let rowMix = 0; // lysradene i taket: 0 = av, 1 = på
  let blindHit = 0;
  let lastBar = -1;
  const demo = (t: number): Drive => {
    const beat = (t * BPM) / 60;
    const sec = Math.floor(beat / SECTION);
    const inSec = beat % SECTION;
    const hype = sec % 4 === 3 && inSec >= 12; // strobe de siste fire slagene i hver fjerde del
    // pyro når takten passerer starten på det kraftige partiet (uavhengig av bildefrekvensen)
    const pyroBeat = sec * SECTION + 12;
    const pyro = sec % 4 === 3 && prevDemo < pyroBeat && beat >= pyroBeat;
    prevDemo = beat;
    // hver åttende del er et laserparti
    return { beat, kick: Math.exp(-(beat % 1) * 5), level: 0.7, hype, pyro, laser: sec % 8 === 6 };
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
    /** Video på skjermene (eller null for de tegnede visualsene). */
    setScreen(t: THREE.Texture | null) {
      screen = t;
      if (on) for (const s of saved) s.m.map = screen ?? tex;
    },
    /** Pyro og CO2 nå. */
    fire(what: 'pyro' | 'co2' = 'pyro') {
      if (what === 'co2') fireCo2();
      else {
        fireFlames(() => true);
        pyroNow = true;
      }
    },
    /** Pyroknappen: trykket ned fyrer alle; holdes den inne, fyrer annenhver til den slippes. */
    pyroHold(down: boolean) {
      if (down && !holdDown) {
        fireFlames(() => true, ALT);
        pyroNow = true;
        holdT = 0;
        nextAlt = ALT;
        altOdd = false;
      }
      holdDown = down;
    },
    update(t: number, drive?: Drive) {
      if (!on) return;
      const dt = Math.min(0.1, Math.max(0, t - lastT));
      lastT = t;
      const d = drive ?? demo(t);
      current = d;
      const { beat, kick } = d;
      const sec = Math.floor(beat / SECTION);
      const inSec = beat % SECTION;
      // strobe bare de første fire slagene av et kraftig parti; resten av partiet hopper publikum høyere
      if (d.hype && !wasHype) hypeStart = beat;
      wasHype = d.hype;
      const drop = d.hype && beat - hypeStart < 4;
      // pyro bare fra knappen; droppene i musikken gir CO2
      if (d.pyro && sec % 2 === 0) fireCo2();
      if (holdDown) {
        holdT += dt;
        if (holdT >= nextAlt) {
          const odd = altOdd;
          fireFlames((k) => k % 2 === (odd ? 1 : 0), ALT);
          altOdd = !altOdd;
          nextAlt += ALT;
        }
      }
      current = { ...d, pyro: pyroNow }; // cinematic klipper til pyroen når knappen trykkes
      pyroNow = false;
      const pyroGlow = updateJets(dt, t);
      laserMix += ((d.laser ? 1 : 0) - laserMix) * (1 - Math.exp(-dt * 14));
      const lit = 1 - laserMix; // alt annet lys skrus av mens laserne går
      // blindere smeller på 1-slaget i kraftige partier, på droppet og når et kraftig parti starter
      const bar = Math.floor(beat / 4);
      if (bar !== lastBar) {
        if (d.hype && !d.laser) blindHit = 1;
        lastBar = bar;
      }
      if (d.pyro || (d.hype && beat - hypeStart < 0.1)) blindHit = 1;
      blindHit *= Math.exp(-dt * 5);
      if (d.cut && t - lastCut > 1.5) {
        cutShift++;
        lastCut = t;
      }
      col.copy(PALETTE[(sec + cutShift) % PALETTE.length]);
      col2.copy(PALETTE[(sec + cutShift + 2) % PALETTE.length]);
      if (d.tint) {
        // lyset tar fargen fra videoen (mettet og lyst), og scenekanten den komplementære
        d.tint.getHSL(hsl);
        if (hsl.s > 0.12) {
          col.setHSL(hsl.h, Math.max(0.8, hsl.s), 0.55);
          col2.setHSL((hsl.h + 0.45) % 1, 0.85, 0.55);
        }
      }
      colW.copy(col).lerp(WHITE, 0.7);
      // publikum
      crowdU.uBeat.value = beat * Math.PI * 2;
      crowdU.uAmp.value = (d.hype ? 0.32 : 0.18) * (0.4 + 0.6 * d.level);
      crowdU.uSpill.value.copy(col).multiplyScalar((0.015 + 0.05 * kick + (drop && Math.floor(beat * 4) % 2 ? 0.12 : 0)) * lit);
      crowdU.uSpill.value.add(FIRE_TMP.copy(BLIND).multiplyScalar(0.06 * blindHit * lit));
      if (laserMix > 0.01) crowdU.uSpill.value.add(FIRE_TMP.copy(LASER_COLS[0]).multiplyScalar(0.03 * laserMix * (0.5 + kick)));
      crowdU.uSpill.value.add(FIRE_TMP.copy(FIRE).multiplyScalar(0.09 * pyroGlow));
      // strålene
      const pi = (sec + cutShift) % patterns.length;
      const maskMode = (sec + cutShift + 1) % 3;
      const blend = THREE.MathUtils.smoothstep(inSec, SECTION - 2, SECTION);
      const strobe = drop ? (Math.floor(beat * 4) % 2 ? 1.3 : 0) : 0;
      for (const h of heads) {
        patterns[pi](h, beat, a);
        if (blend > 0) a.lerp(patterns[(pi + 1) % patterns.length](h, beat, bb), blend).normalize();
        h.dir.lerp(a, 0.25).normalize();
        h.beam.quaternion.setFromUnitVectors(Y, h.dir);
        h.mat.uniforms.color.value.copy(drop ? colW : h.floor ? col2 : col);
        h.mat.uniforms.intensity.value = drop ? strobe : ((h.floor ? 0.45 : 0.55) + 0.75 * kick * (h.floor ? (h.i % 2 ? 1 : 0.4) : 1)) * (0.35 + 0.65 * d.level);
        h.mat.uniforms.intensity.value *= (drop ? 1 : mask(h, beat, maskMode)) * lit;
      }
      // blindere, strobe-lister og LED-bars
      for (const l of blinders) setLamp(l, BLIND, blindHit * lit, 0.9);
      const strobeOn = drop && Math.floor(beat * 8) % 2 === 0; // 1/16-deler på droppet
      for (const l of strobes) setLamp(l, WHITE, (strobeOn ? 1 : d.hype && beat % 1 < 0.06 ? 0.7 : 0) * lit, 0.8);
      const chase = (sec + cutShift) % 3;
      bars.forEach((l, k) => {
        const v = chase === 0 ? kick : chase === 1 ? Math.max(0, 1 - Math.abs(((beat * 4) % 12) - k) * 0.5) : (Math.floor(beat) + k) % 2 ? kick : 0.1;
        setLamp(l, k % 2 ? col : col2, (0.15 + 0.85 * v) * lit * (0.5 + 0.5 * d.level), 0.5);
      });
      // laserne: vifter som sveiper over publikum, tunnel som roterer, og vifter som skanner opp og ned
      const lmode = Math.floor(beat / 8) % 3;
      const lcol = d.tint ? LASER_COLS[0] : LASER_COLS[(sec + cutShift) % LASER_COLS.length];
      for (const L of lasers) {
        L.g.visible = laserMix > 0.02;
        if (!L.g.visible) continue;
        L.mat.uniforms.color.value.copy(lcol);
        L.mat.uniforms.intensity.value = laserMix * (1.1 + 1.0 * kick) * ((Math.floor(beat * 2) + L.k) % 4 === 0 && lmode === 2 ? 0.2 : 1);
        L.beams.forEach((m, bi) => {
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
          m.quaternion.copy(lq);
        });
      }
      // lysradene i taket: bare i hver tredje del (toner inn og ut), og svakere enn lyset fra scenen, så de
      // ikke konkurrerer med moving heads. Puls på slaget, jakt fra scenen og bakover, annenhver rad, eller bølge.
      {
        const rowTarget = (sec + cutShift) % 3 === 1 ? 1 : 0;
        rowMix += (rowTarget - rowMix) * (1 - Math.exp(-dt * (rowTarget ? 2 : 3)));
        const mode = (sec + cutShift + 2) % 4;
        const tiltWave = mode === 3;
        rowFix.forEach((f, i) => {
          let v: number;
          if (drop) v = Math.floor(beat * 4) % 2 ? 1.6 : 0.05;
          else if (mode === 0) v = 0.25 + 0.9 * kick;
          else if (mode === 1) v = 0.12 + 1.1 * Math.max(0, 1 - Math.abs(((beat * 4) % ROW_LEN) - f.k) * 0.35);
          else if (mode === 2) v = (Math.floor(beat) + f.row) % 2 ? 0.2 + 0.9 * kick : 0.08;
          else v = 0.35 + 0.6 * (0.5 + 0.5 * Math.sin(beat * Math.PI * 0.5 - f.k * 0.35));
          v *= lit * (0.45 + 0.55 * d.level) * 0.45 * rowMix;
          rc.copy(drop ? colW : f.row % 2 && mode !== 0 ? col2 : col).multiplyScalar(v);
          rowBeams.setColorAt(i, rc);
          rowLens.setColorAt(i, rc.multiplyScalar(2.5));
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
      smokeMat.color.copy(col).lerp(WHITE, 0.55).lerp(LASER_COLS[0], laserMix * 0.5);
      smokeMat.opacity = 0.05 + 0.04 * kick;
      for (const s of smoke) s.s.position.set(s.x + Math.sin(t * 0.2 + s.ph) * 0.8, s.y + Math.sin(t * 0.3 + s.ph) * 0.3, s.z + Math.cos(t * 0.15 + s.ph) * 1.2);
      // skjermene: ca. 30 bilder i sekundet, lysstyrke på slagene
      if (!screen && (t - last > 1 / 30 || drawn < 0)) {
        drawVisual(beat, kick, col);
        last = t;
        drawn = 1;
      }
      const flash = drop && Math.floor(beat * 4) % 2 ? 1.6 : 1;
      // video vises jevnt (bare litt puls); de tegnede visualsene pulserer på slagene
      for (const s of saved) s.m.emissiveIntensity = screen ? 0.7 * (0.95 + 0.1 * kick) : 1.3 * (0.8 + 0.45 * kick) * flash * (0.15 + 0.85 * lit);
    },
  };
}
