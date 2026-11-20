import * as THREE from 'three';
import type { Drive } from './concert';

/*
 * Cinematic: kameraet klipper mellom vinkler som på en flerkamerasending fra en stor konsert. Klippene skjer
 * på 1-slaget, etter 2–4 takter, og hvert klipp har sin egen bevegelse og sitt eget objektiv:
 *
 *  - Rolige bilder (ca. 32 %, 1–2 takter): står nesten stille eller glir sakte, fra miksebua, tele, bak
 *    artisten, totaler.
 *  - Bevegelse (ca. 50 %): kran, dolly, bue foran scenen, sveip langs siden, panorering over publikum.
 *  - FPV og umulige bevegelser (ca. 13 %, minst fire klipp mellom): lavt over publikum (krenger i svingene),
 *    dolly-zoom, stup fra taket mot scenen.
 *  - Helikopteret utenfor teltet (ca. 5 %, minst tolv klipp mellom), som et nyhetshelikopter. Bare i rolige
 *    partier av låta (Drive.part 'calm'); klippes bort på neste takt når den rolige delen slutter.
 *  Klippene er korte (1–3 takter). Det åpner med tre energiske bilder i bevegelse (opener), f.eks. rett
 *  etter dronen i omvisningen.
 *  Aldri tre av samme type på rad, og samme vinkel kommer ikke igjen før det har gått seks klipp.
 *
 * Banene kan ha flere punkter (myk kurve), zoome (fov → fovTo), panorere (look → lookTo) og krenge i
 * svingene (bank). På dropp klippes det rett til pyroen eller et totalbilde, og i laserpartiene til
 * vinkler der laserne synes over publikum. Koordinatene er teltets (x mot scenen, z på tvers, y opp).
 * Banene holder seg over hodene i publikum, under lysradene i taket og unna riggen, line arrayene og
 * miksebua.
 */

export type V = [number, number, number];
export interface Shot {
  name: string;
  /** Rett bevegelse fra `from` til `to`, eller en myk bane gjennom `path`. */
  from?: V;
  to?: V;
  path?: V[];
  look: V;
  lookTo?: V;
  /** Synsfelt i grader (objektivet): lavt = tele, høyt = vidvinkel. `fovTo` zoomer underveis. */
  fov: number;
  fovTo?: number;
  shake?: number;
  /** Bane rundt et punkt: radius, høyde, hvor langt den går, sentrum og (valgfritt) hvor den kan starte (radianer). */
  orbit?: { r: number; h: number; sweep: number; center?: [number, number]; from?: [number, number] };
  /** Kameraet ruller sakte fra side til side (radianer). */
  roll?: number;
  /** Krenger i svingene som en drone (hvor mye). */
  bank?: number;
  /** Fart gjennom bevegelsen: jevn (lineær), myk start og stopp, eller midt imellom (standard). */
  ease?: 'linear' | 'smooth';
  /** Lengde i slag (ellers 8, 12 eller 16). */
  len?: number;
  /** Helikopterkamera (vignett og «LIVE»-merking i bildet). */
  heli?: boolean;
  /** Kan brukes på dropp / i laserpartier; `dropOnly` bare på dropp. */
  drop?: boolean;
  laser?: boolean;
  dropOnly?: boolean;
  /** Brukes i åpningen (de første klippene, f.eks. rett etter dronen i omvisningen): energiske bilder. */
  opener?: boolean;
  /** Hvor ofte vinkelen velges innen sin type (standard 1). */
  w?: number;
  /** Typen bilde: rolig (står nesten stille), bevegelse (kran, dolly, bue), fpv (rask, spektakulær) eller heli. */
  cat: Cat;
}

export type Cat = 'still' | 'move' | 'fpv' | 'heli';
/**
 * Balansen i klippingen: hvor stor del av klippene som er av hver type, og hvor mange klipp det må gå før
 * samme type kan komme igjen (fpv og helikopter er sjeldne krydder, rolige og bevegelige bilder veksler).
 */
export type Mix = Record<Cat, { share: number; gap: number }>;
const MIX: Mix = {
  still: { share: 0.27, gap: 0 },
  move: { share: 0.5, gap: 0 },
  fpv: { share: 0.13, gap: 4 },
  heli: { share: 0.05, gap: 12 },
};

export const SHOTS: Shot[] = [
  // ---------- rolige bilder: står nesten stille, eller glir sakte ----------
  { cat: 'still', name: 'miksebua', from: [-3, 3.4, -1], to: [1, 3.4, 1], look: [36, 5.5, 0], lookTo: [36, 5.5, 2], fov: 36 },
  { cat: 'still', name: 'tele fra miksebua', from: [-4, 3.6, -0.3], to: [-4, 3.6, 0.6], look: [36, 3.4, -0.5], lookTo: [36, 3.4, 0.8], fov: 14, shake: 0.01 },
  { cat: 'still', name: 'tele på trussen', from: [24, 4.5, 17], to: [24, 4.6, 15], look: [33, 8.6, -2], lookTo: [33, 8.6, 3], fov: 20 },
  { cat: 'still', name: 'bak artisten', from: [38.2, 3.4, -3], to: [38.2, 3.6, 3], look: [-20, 1.5, 0], fov: 70 },
  { cat: 'still', name: 'fra sidescenen', from: [35, 4.4, -15.5], to: [33, 4.6, -13], look: [24, 3, 9], fov: 55 },
  { cat: 'still', name: 'over skulderen', from: [8, 1.95, -4.2], to: [9.5, 1.95, -3.4], look: [36, 4.6, 0], fov: 58, shake: 0.05 },
  { cat: 'still', name: 'lavt fra siden', from: [22, 2.9, 17.6], to: [23, 2.9, 17], look: [34, 5, -3], fov: 50, roll: 0.06 },
  // tele bakerst som zoomer sakte inn på scenen
  { cat: 'still', name: 'zoom bakfra', from: [-38, 9.5, -3], to: [-38, 9.6, -2.7], look: [36, 5, 0], fov: 40, fovTo: 18, ease: 'smooth' },
  // bred total fra hjørnet bakerst
  { cat: 'still', name: 'total fra hjørnet', from: [-36, 6, -16.5], to: [-36, 6.2, -16], look: [30, 4, 2], fov: 55 },
  // ---------- bevegelse: kran, dolly, bue og panorering ----------
  { cat: 'move', name: 'total bakfra', from: [-37, 11.5, 12], to: [-37, 10, -12], look: [30, 4, 0], fov: 50, fovTo: 44 },
  { cat: 'move', name: 'kran på tvers', from: [6, 12.5, -12], to: [6, 12.5, 12], look: [27, 2, 0], lookTo: [27, 2, 3], fov: 48, laser: true },
  { cat: 'move', opener: true, name: 'kran mot scenen', from: [-30, 14.8, 1], to: [14, 9.0, -1], look: [38, 3.5, 0], lookTo: [38, 5, 0], fov: 46, laser: true },
  { cat: 'move', opener: true, name: 'i publikum', from: [-4, 2.3, -7], to: [1, 2.3, 5], look: [36, 5, 0], fov: 62, shake: 0.04, laser: true },
  { cat: 'move', opener: true, name: 'vidvinkel ved frontgjerdet', from: [30.0, 1.5, -3.5], to: [30.0, 1.55, 3.5], look: [36, 6.5, 0], fov: 88, shake: 0.02 }, // i fotograf-gropa mellom gjerdet og scenen
  // sveiper langs siden og panorerer fra publikum til scenen: viser hvor stort det er
  { cat: 'move', opener: true, name: 'sveip langs siden', path: [[-30, 5, -15], [-8, 7.5, -13], [14, 6, -14]], look: [-4, 1, 0], lookTo: [32, 3.5, 0], fov: 62, bank: 0.6, ease: 'linear', laser: true },
  // bue foran scenen, i høyde med trussen nederst
  { cat: 'move', opener: true, name: 'bue foran scenen', look: [35, 5.5, 0], fov: 58, orbit: { r: 11, h: 4.2, sweep: 1.1, center: [33, 0], from: [2.55, 2.7] }, len: 8 },
  { cat: 'move', name: 'sirkel i publikum', look: [36, 5.5, 0], fov: 70, shake: 0.03, roll: 0.14, orbit: { r: 5, h: 2.6, sweep: 1.4, center: [6, 0] } },
  // kran fra midt i publikum opp under taket
  { cat: 'move', opener: true, name: 'opp fra publikum', path: [[4, 2.4, 7], [0, 6, 5], [-8, 11, 2]], look: [36, 5, 0], fov: 64, fovTo: 50, ease: 'smooth', laser: true },
  // ---------- fpv og umulige bevegelser: sjeldne ----------
  // dolly-zoom: kameraet kjører mot scenen mens objektivet vider seg ut, så scenen står stille og rommet strekker seg
  { cat: 'fpv', w: 0.8, name: 'dolly-zoom', from: [-10, 3.6, 0.5], to: [14, 3.6, 0.5], look: [38, 5.5, 0], fov: 22, fovTo: 43, ease: 'linear', len: 12 },
  // lavt over hodene mot scenen, krenger i svingene (to speilvendte varianter)
  { cat: 'fpv', w: 1.4, name: 'lavt over publikum', path: [[-22, 3.0, 5], [-6, 3.2, 1.5], [10, 3.1, -3], [23, 3.8, -1]], look: [38, 5, 3], lookTo: [38, 5, -1], fov: 80, bank: 0.8, ease: 'linear', len: 8, drop: true },
  { cat: 'fpv', w: 1.4, name: 'lavt over publikum fra venstre', path: [[-22, 3.0, -5], [-6, 3.2, -1.5], [10, 3.1, 3], [23, 3.8, 1]], look: [38, 5, -3], lookTo: [38, 5, 1], fov: 80, bank: 1, ease: 'linear', len: 8 },
  // fra taket bakerst, ned over publikum og helt fram til scenen
  { cat: 'fpv', w: 0.8, name: 'stup mot scenen', path: [[-36, 11.5, -6], [-15, 8, -2], [5, 4, 1], [24, 3.5, 0]], look: [38, 6, -2], lookTo: [38, 5, 0], fov: 70, bank: 0.6, len: 12 },
  // ---------- bare på dropp ----------
  { cat: 'move', name: 'total fra siden', from: [10, 6.5, 18], to: [16, 6.5, 18], look: [32, 3, -2], fov: 55, drop: true, dropOnly: true },
  { cat: 'still', name: 'pyro', from: [23, 2.4, -10], to: [24.5, 2.6, -8], look: [33, 4.5, -5], fov: 45, drop: true, dropOnly: true },
  // ---------- helikopteret utenfor teltet (som et nyhetshelikopter): sjelden ----------
  { cat: 'heli', name: 'helikopter', look: [0, 4, 0], fov: 15, shake: 0.9, orbit: { r: 320, h: 170, sweep: 0.35 }, heli: true },
  { cat: 'heli', name: 'helikopter lavere', look: [6, 6, 0], fov: 22, shake: 0.6, orbit: { r: 190, h: 85, sweep: 0.45 }, heli: true },
];

// vinkler som ligner for mye på hverandre til å komme rett etter hverandre
const NOT_AFTER: [string, string][] = [
  ['miksebua', 'dolly-zoom'],
  ['sirkel i publikum', 'opp fra publikum'],
];

/** Et sett med kameravinkler for et sted: vinklene, balansen mellom typene og par som ikke skal komme etter hverandre. */
export interface CineSet {
  shots: Shot[];
  mix: Mix;
  notAfter?: [string, string][];
}
/** Vinklene i Dødens dal (teltets koordinater). */
export const DAL_CINE: CineSet = { shots: SHOTS, mix: MIX, notAfter: NOT_AFTER };

/**
 * `toWorld` regner fra stedets koordinater til verden (teltet er flyttet og dreid, se dodensDal.ts; Storsalen
 * har sine egne lokale koordinater). `set` er vinklene for stedet.
 */
export function createCinematic(toWorld: (x: number, y: number, z: number, out: THREE.Vector3) => THREE.Vector3, set: CineSet = DAL_CINE) {
  const SHOTS = set.shots;
  const MIX = set.mix;
  const notAfter = set.notAfter ?? [];
  const CLASH = SHOTS.map((a) => SHOTS.map((b) => notAfter.some(([x, y]) => (a.name === x && b.name === y) || (a.name === y && b.name === x))));
  // de myke banene, regnet ut én gang
  const CURVES = SHOTS.map((s) => (s.path ? new THREE.CatmullRomCurve3(s.path.map((v) => new THREE.Vector3(...v)), false, 'centripetal') : null));
  let shot = 0;
  let start = 0;
  let len = 8;
  let lastBar = -1;
  let wasLaser = false;
  let a0 = 0;
  let baseFov = 38;
  let seed = 1 + Math.floor(Math.random() * 2147483645); // ny rekkefølge hver gang
  let rollS = 0;
  let opening = 0; // klipp igjen av åpningen
  let first = false; // neste klipp er det første etter start()
  let noStop = false; // åpningsklippene beveger seg jevnt helt til klippet (ingen myk stopp)
  let lastT = -1;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // klippene brukeren har bladd i (◀ ▶)
  const history: number[] = [];
  let hpos = -1;
  /**
   * Velger neste vinkel. På dropp og i laserpartier: blant vinklene som passer der. Ellers velges først typen
   * etter MIX (fpv og helikopter bare når det er lenge siden sist, og aldri tre av samme type på rad), så en
   * vinkel av den typen som ikke er blant de seks siste.
   */
  const pick = (kind?: 'drop' | 'laser', force?: Cat, calm = true) => {
    const recent = history.slice(-6);
    if (!kind && opening > 0) {
      // åpningen: energiske bilder i bevegelse, ingen to like
      opening--;
      const pool = SHOTS.map((_, i) => i).filter((i) => SHOTS[i].opener && i !== shot && !recent.includes(i) && !CLASH[shot][i]);
      if (pool.length) return pool[Math.floor(rnd() * pool.length)];
    }
    let cat: Cat | null = force ?? null;
    if (!kind && !cat) {
      const last2 = history.slice(-2).map((i) => SHOTS[i].cat);
      const allowed = (Object.keys(MIX) as Cat[]).filter((c) => {
        if (MIX[c].share <= 0) return false; // typen finnes ikke her (f.eks. helikopter inne i Storsalen)
        if (c === 'heli' && !calm) return false; // helikopteret bare i rolige partier, aldri på toppene
        if (last2.length === 2 && last2[0] === c && last2[1] === c) return false;
        const g = MIX[c].gap;
        return !g || !history.slice(-g).some((i) => SHOTS[i].cat === c);
      });
      let r = rnd() * allowed.reduce((sum, c) => sum + MIX[c].share, 0);
      for (const c of allowed) {
        r -= MIX[c].share;
        if (r <= 0) {
          cat = c;
          break;
        }
      }
      cat ??= allowed[0] ?? 'still';
    }
    const ok = (i: number) => {
      const s = SHOTS[i];
      if (i === shot || CLASH[shot][i]) return false;
      if (kind === 'drop') return !!s.drop;
      if (kind === 'laser') return !!s.laser;
      return !s.dropOnly && s.cat === cat && !recent.includes(i);
    };
    let pool = SHOTS.map((_, i) => i).filter(ok);
    if (!pool.length) pool = SHOTS.map((_, i) => i).filter((i) => i !== shot && !CLASH[shot][i] && !SHOTS[i].dropOnly && SHOTS[i].cat === cat);
    const total = pool.reduce((sum, i) => sum + (SHOTS[i].w ?? 1), 0);
    let r = rnd() * total;
    for (const i of pool) {
      r -= SHOTS[i].w ?? 1;
      if (r <= 0) return i;
    }
    return pool[pool.length - 1] ?? 0;
  };
  /**
   * Klippene skjer på 1-slaget, så klippet varer til første takt etter `len` slag. Bevegelsen strekkes til
   * akkurat dit, så kameraet aldri står stille og venter på klippet.
   */
  const fitToBar = (beat: number) => {
    const end = Math.ceil((beat + len - 0.5) / 4) * 4;
    len = Math.max(2, end - beat);
  };
  const begin = (beat: number) => {
    start = beat;
    const s = SHOTS[shot];
    const o = s.orbit;
    a0 = o?.from ? o.from[0] + rnd() * (o.from[1] - o.from[0]) : rnd() * Math.PI * 2;
    rollS = 0;
    lastT = -1;
  };
  const cut = (beat: number, kind?: 'drop' | 'laser', force?: Cat, calm = true) => {
    const opener = !kind && opening > 0;
    shot = pick(kind, force, calm);
    const s = SHOTS[shot];
    // korte klipp: rolige bilder 1–2 takter, bevegelse 2–3 (helikopter og sirkler litt lenger); åpningen 2 takter
    len = s.len ?? (kind === 'drop' || opener ? 8 : s.heli ? 12 : s.orbit ? 8 : (s.cat === 'still' ? [4, 8, 8] : [8, 8, 12])[Math.floor(rnd() * 3)]);
    // det aller første klippet (rett etter dronen i omvisningen) er kort
    if (first) len = 3;
    noStop = opener;
    first = false;
    fitToBar(beat);
    begin(beat);
    history.push(shot);
    if (history.length > 50) history.shift();
    hpos = history.length - 1;
  };
  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  const tgt = new THREE.Vector3();
  const tgt2 = new THREE.Vector3();
  const prevP = new THREE.Vector3();
  const fwd = new THREE.Vector3();
  const right = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  return {
    get name() {
      return SHOTS[shot].name;
    },
    /** Nummeret på kameravinkelen (1 = første i SHOTS), vist nede i hjørnet så de er lette å peke på. */
    get number() {
      return shot + 1;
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
      len = SHOTS[shot].len ?? 8;
      noStop = false;
      fitToBar(beat);
      begin(beat);
    },
    start(beat: number, camera: THREE.PerspectiveCamera) {
      baseFov = camera.fov;
      lastBar = Math.floor(beat / 4);
      opening = 3; // åpner med tre energiske bilder (f.eks. rett etter dronen i omvisningen)
      first = true;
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
      // rolig del av låta (uten delene, f.eks. demoen, er alt lov)
      const calm = !d.part || d.part.kind === 'calm';
      if (d.pyro) cut(beat, 'drop');
      else if (d.laser && !wasLaser) cut(beat, 'laser');
      else if (bar !== lastBar && (beat - start >= len - 0.5 || (SHOTS[shot].heli && !calm))) cut(beat, d.laser ? 'laser' : undefined, undefined, calm);
      wasLaser = !!d.laser;
      lastBar = bar;
      const s = SHOTS[shot];
      const lin = THREE.MathUtils.clamp((beat - start) / len, 0, 1);
      const smooth = THREE.MathUtils.smoothstep(lin, 0, 1);
      // standard: midt imellom, så kameraet allerede er i bevegelse når det klippes inn
      const u = s.ease === 'linear' || noStop ? lin : s.ease === 'smooth' ? smooth : (lin + smooth) / 2;
      if (s.orbit) {
        const a = a0 + s.orbit.sweep * (s.orbit.from ? u : lin);
        const [cx, cz] = s.orbit.center ?? [0, 0];
        p.set(cx + Math.cos(a) * s.orbit.r, s.orbit.h, cz + Math.sin(a) * s.orbit.r);
      } else if (CURVES[shot]) CURVES[shot]!.getPointAt(u, p);
      else p.set(...s.from!).lerp(q.set(...s.to!), u);
      tgt.set(...s.look);
      if (s.lookTo) tgt.lerp(tgt2.set(...s.lookTo), u);
      if (s.shake) {
        const k = s.shake;
        p.x += (Math.sin(t * 1.7) + 0.5 * Math.sin(t * 4.1)) * k;
        p.y += (Math.sin(t * 2.3 + 1) + 0.4 * Math.sin(t * 5.3)) * k + d.kick * k * 0.4;
        p.z += (Math.cos(t * 1.3) + 0.5 * Math.cos(t * 3.7)) * k;
        if (s.orbit) tgt.y += Math.sin(t * 0.9) * k * 2; // helikopteret vugger
      }
      // krenging: kameraet ruller etter hvor fort det beveger seg sidelengs i bildet
      if (s.bank) {
        const dt = lastT < 0 ? 0 : t - lastT;
        if (dt > 0 && dt < 0.2) {
          fwd.subVectors(tgt, p).normalize();
          right.crossVectors(fwd, UP).normalize();
          const side = q.subVectors(p, prevP).dot(right) / dt;
          const want = THREE.MathUtils.clamp(-side * 0.035 * s.bank, -0.35, 0.35);
          rollS += (want - rollS) * (1 - Math.exp(-dt * 3));
        }
        prevP.copy(p);
        lastT = t;
      }
      toWorld(p.x, p.y, p.z, camera.position);
      toWorld(tgt.x, tgt.y, tgt.z, target);
      camera.lookAt(target);
      if (s.roll) camera.rotateZ(Math.sin(t * 0.55) * s.roll); // ruller sakte fra side til side
      if (s.bank) camera.rotateZ(rollS);
      const fov = s.fovTo ? THREE.MathUtils.lerp(s.fov, s.fovTo, u) : s.fov;
      if (Math.abs(camera.fov - fov) > 0.01) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
    },
  };
}
