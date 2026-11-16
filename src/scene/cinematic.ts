import * as THREE from 'three';
import type { Drive } from './concert';

/*
 * Cinematic: kameraet klipper mellom vinkler som på en konsertsending. Klippene skjer på 1-slaget, etter
 * 2–4 takter, og hvert klipp har sin egen bevegelse og sitt eget objektiv: vidvinkel nær scenen og i
 * publikum, normal på totalene, tele fra miksebua og fra helikopteret. På dropp klippes det rett til
 * pyroen eller et totalbilde, og i laserpartiene til vinkler der laserne synes over publikum.
 *
 * To helikopterbaner sirkler rundt teltet utenfra (som et nyhetshelikopter over en biljakt): tele,
 * konstant fart og litt vugging. Koordinatene er teltets (x mot scenen, z på tvers, y opp).
 */

type V = [number, number, number];
interface Shot {
  name: string;
  from: V;
  to: V;
  look: V;
  lookTo?: V;
  /** Synsfelt i grader (objektivet): lavt = tele, høyt = vidvinkel. */
  fov: number;
  shake?: number;
  /** Bane rundt et punkt i stedet for from/to: radius, høyde, hvor langt den går og (valgfritt) sentrum. */
  orbit?: { r: number; h: number; sweep: number; center?: [number, number] };
  /** Kameraet ruller sakte fra side til side (radianer). */
  roll?: number;
  /** Helikopterkamera (vignett og «LIVE»-merking i bildet). */
  heli?: boolean;
  kind?: 'drop' | 'laser';
}

const SHOTS: Shot[] = [
  { name: 'total bakfra', from: [-37, 11.5, 12], to: [-37, 11.5, -12], look: [30, 4, 0], fov: 50 },
  { name: 'i publikum', from: [-4, 2.3, -7], to: [1, 2.3, 5], look: [36, 5, 0], fov: 62, shake: 0.04, kind: 'laser' },
  { name: 'bak artisten', from: [38.2, 3.4, -3], to: [38.2, 3.6, 3], look: [-20, 1.5, 0], fov: 70 },
  { name: 'fra sidescenen', from: [35, 4.4, -15.5], to: [33, 4.6, -13], look: [24, 3, 9], fov: 55 },
  { name: 'kran på tvers', from: [6, 12.5, -12], to: [6, 12.5, 12], look: [27, 2, 0], fov: 48, kind: 'laser' },
  { name: 'kran mot scenen', from: [-30, 14.8, 1], to: [14, 9.0, -1], look: [38, 3.5, 0], lookTo: [38, 5, 0], fov: 46, kind: 'laser' },
  { name: 'vidvinkel ved frontgjerdet', from: [28.8, 0.9, -3.5], to: [28.8, 1.0, 3.5], look: [36, 6.5, 0], fov: 88, shake: 0.02 },
  { name: 'fra trussen', from: [30.5, 12.4, 3], to: [29, 12.1, -3], look: [-30, 0, 0], fov: 60, kind: 'laser' },
  { name: 'miksebua', from: [-3, 3.4, -1], to: [1, 3.4, 1], look: [36, 5.5, 0], lookTo: [36, 5.5, 2], fov: 36 },
  { name: 'tele fra miksebua', from: [-4, 3.6, -0.3], to: [-4, 3.6, 0.6], look: [36, 3.4, -0.5], lookTo: [36, 3.4, 0.8], fov: 14, shake: 0.01 },
  { name: 'tele på trussen', from: [24, 4.5, 17], to: [24, 4.6, 15], look: [33, 8.6, -2], lookTo: [33, 8.6, 3], fov: 20 },
  { name: 'over skulderen', from: [8, 1.95, -4.2], to: [9.5, 1.95, -3.4], look: [36, 4.6, 0], fov: 58, shake: 0.05 },
  // helikopteret langt unna og høyt oppe, med langt tele (som et nyhetshelikopter)
  { name: 'helikopter', from: [0, 0, 0], to: [0, 0, 0], look: [0, 4, 0], fov: 15, shake: 0.9, orbit: { r: 320, h: 170, sweep: 0.35 }, heli: true },
  { name: 'helikopter lavere', from: [0, 0, 0], to: [0, 0, 0], look: [6, 6, 0], fov: 22, shake: 0.6, orbit: { r: 190, h: 85, sweep: 0.45 }, heli: true },
  // aftermovie: kameraet sirkler sakte i publikum og ruller litt fra side til side
  { name: 'sirkel i publikum', from: [0, 0, 0], to: [0, 0, 0], look: [36, 5.5, 0], fov: 70, shake: 0.03, roll: 0.14, orbit: { r: 5, h: 2.6, sweep: 1.4, center: [6, 0] } },
  // rett over publikum, snurrer sakte
  { name: 'snurr over publikum', from: [0, 0, 0], to: [0, 0, 0], look: [8, 0, 0.5], fov: 58, roll: 0.0, orbit: { r: 1.2, h: 13, sweep: 1.6, center: [8, 0] }, kind: 'laser' },
  { name: 'pyro', from: [23, 2.4, -10], to: [24.5, 2.6, -8], look: [33, 4.5, -5], fov: 45, kind: 'drop' },
  { name: 'total fra siden', from: [10, 6.5, 18], to: [16, 6.5, 18], look: [32, 3, -2], fov: 55, kind: 'drop' },
];

/** `toWorld` regner fra teltets koordinater til verden (teltet er flyttet og dreid, se dodensDal.ts). */
export function createCinematic(toWorld: (x: number, y: number, z: number, out: THREE.Vector3) => THREE.Vector3) {
  let shot = 0;
  let start = 0;
  let len = 8;
  let lastBar = -1;
  let wasLaser = false;
  let a0 = 0;
  let baseFov = 38;
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = (kind?: 'drop' | 'laser') => {
    const pool = SHOTS.map((s, i) => i).filter((i) => i !== shot && (!kind || SHOTS[i].kind === kind) && (kind || SHOTS[i].kind !== 'drop'));
    return pool[Math.floor(rnd() * pool.length)];
  };
  const cut = (beat: number, kind?: 'drop' | 'laser') => {
    shot = pick(kind);
    start = beat;
    const s = SHOTS[shot];
    len = kind === 'drop' ? 8 : s.orbit ? 16 : [8, 12, 16][Math.floor(rnd() * 3)];
    a0 = rnd() * Math.PI * 2;
    history.push(shot);
    if (history.length > 50) history.shift();
    hpos = history.length - 1;
  };
  // klippene brukeren har bladd i (◀ ▶)
  const history: number[] = [];
  let hpos = -1;
  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  const tgt = new THREE.Vector3();
  const tgt2 = new THREE.Vector3();
  return {
    get name() {
      return SHOTS[shot].name;
    },
    /** Helikopterkamera akkurat nå (for vignett og «LIVE»-merking). */
    get heli() {
      return !!SHOTS[shot].heli;
    },
    /** Bla mellom klippene: −1 tilbake til forrige, +1 til et nytt (eller fram igjen i historikken). */
    step(dir: number, beat: number) {
      if (dir < 0 && hpos > 0) {
        hpos--;
        shot = history[hpos];
      } else if (dir > 0 && hpos < history.length - 1) {
        hpos++;
        shot = history[hpos];
      } else if (dir > 0) {
        cut(beat);
        return;
      } else return;
      start = beat;
      len = SHOTS[shot].orbit ? 16 : 12;
      a0 = rnd() * Math.PI * 2;
    },
    start(beat: number, camera: THREE.PerspectiveCamera) {
      baseFov = camera.fov;
      lastBar = Math.floor(beat / 4);
      cut(beat);
    },
    /** Setter objektivet tilbake når cinematic slås av. */
    stop(camera: THREE.PerspectiveCamera) {
      camera.fov = baseFov;
      camera.updateProjectionMatrix();
    },
    /** Setter kameraet for denne rammen; `target` er punktet det ser mot (for OrbitControls etterpå). */
    update(d: Drive, t: number, camera: THREE.PerspectiveCamera, target: THREE.Vector3) {
      const beat = d.beat;
      const bar = Math.floor(beat / 4);
      if (d.pyro) cut(beat, 'drop');
      else if (d.laser && !wasLaser) cut(beat, 'laser');
      else if (bar !== lastBar && beat - start >= len - 0.5) cut(beat, d.laser ? 'laser' : undefined);
      wasLaser = !!d.laser;
      lastBar = bar;
      const s = SHOTS[shot];
      const lin = THREE.MathUtils.clamp((beat - start) / len, 0, 1);
      const u = THREE.MathUtils.smoothstep(lin, 0, 1);
      if (s.orbit) {
        // helikopteret sirkler med jevn fart rundt teltet
        const a = a0 + s.orbit.sweep * lin;
        const [cx, cz] = s.orbit.center ?? [0, 0];
        p.set(cx + Math.cos(a) * s.orbit.r, s.orbit.h, cz + Math.sin(a) * s.orbit.r);
      } else p.set(...s.from).lerp(q.set(...s.to), u);
      tgt.set(...s.look);
      if (s.lookTo) tgt.lerp(tgt2.set(...s.lookTo), u);
      if (s.shake) {
        const k = s.shake;
        p.x += (Math.sin(t * 1.7) + 0.5 * Math.sin(t * 4.1)) * k;
        p.y += (Math.sin(t * 2.3 + 1) + 0.4 * Math.sin(t * 5.3)) * k + d.kick * k * 0.4;
        p.z += (Math.cos(t * 1.3) + 0.5 * Math.cos(t * 3.7)) * k;
        if (s.orbit) tgt.y += Math.sin(t * 0.9) * k * 2; // helikopteret vugger
      }
      toWorld(p.x, p.y, p.z, camera.position);
      toWorld(tgt.x, tgt.y, tgt.z, target);
      camera.lookAt(target);
      if (s.roll) camera.rotateZ(Math.sin(t * 0.55) * s.roll); // ruller sakte fra side til side
      if (s.orbit && s.orbit.r < 3) camera.rotateZ(a0 + lin * 1.2); // snurrer rundt seg selv
      if (Math.abs(camera.fov - s.fov) > 0.01) {
        camera.fov = s.fov;
        camera.updateProjectionMatrix();
      }
    },
  };
}
