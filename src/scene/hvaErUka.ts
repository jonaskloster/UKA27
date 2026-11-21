import * as THREE from 'three';

/*
 * «Hva er UKA?»: en kort film i modellen (ca. ett minutt) for Opplev UKA. Fortalt som en historie med én
 * setning om gangen og stedsnavn nede i hjørnet, i samme stil som omvisningen til Dødens dal.
 *
 *  1. Trondheim fra luften om kvelden, kameraet glir ned mot Samfundet og inngangen.
 *  2. (svart) Storsalen med konsertlys.
 *  3. (svart) Rundhallen, der alle kommer inn.
 *  4. (svart) Dødens dal: utenfra, gjennom porten og inn i teltet mens konserten går, og pyro til slutt.
 *  Så tar cinematic over bak sluttkortet.
 *
 * Kameraet følger en jevn bane (Catmull-Rom) gjennom punktene i hvert stykke, med myk start og slutt. Mellom
 * stykker på ulike steder tones bildet til svart, og `enter` bytter sted (main.ts) mens det er svart.
 *
 * TEKSTENE ER UTKAST: tall og fakta («tre uker», «6 400») må bekreftes av UKA før dette publiseres.
 */

export type FilmFrame = 'world' | 'sal' | 'dal';
type P = [number, number, number];

interface Segment {
  dur: number;
  frame: FilmFrame;
  pos: P[];
  target: P[];
  /** Kalles når stykket begynner (bildet er svart når stedet byttes). */
  enter: string;
  /** Svart inn i starten / ut på slutten. */
  fadeIn?: boolean;
  fadeOut?: boolean;
}

interface Cue {
  t0: number;
  t1: number;
  text: string;
  lower?: string;
}

const SEGMENTS: Segment[] = [
  {
    // Trondheim fra luften, ned mot Samfundet og inngangen (verdens koordinater: x nord, z øst)
    dur: 19,
    frame: 'world',
    pos: [
      [-420, 330, -380],
      [-260, 190, -260],
      [-120, 70, -150],
      [-40, 26, -86],
      [-4, 15, -52],
    ],
    target: [
      [0, 10, 80],
      [0, 10, 40],
      [0, 9, 10],
      [0, 8, -6],
      [0, 7, -16],
    ],
    enter: 'samfundet',
    fadeIn: true,
    fadeOut: true,
  },
  {
    // Storsalen fra galleriet, med konsertlys (salens koordinater: scenen mot +z)
    dur: 12,
    frame: 'sal',
    pos: [
      [-5.5, 5.0, -8.6],
      [0, 5.2, -10.2],
      [5.4, 5.0, -8.6],
    ],
    target: [
      [1.5, 2.4, 9],
      [0, 2.6, 9],
      [-1.5, 2.4, 9],
    ],
    enter: 'storsalen',
    fadeIn: true,
    fadeOut: true,
  },
  {
    // Rundhallen, fra inngangen mot baren i midten
    dur: 9,
    frame: 'sal',
    pos: [
      [-1.2, -3.7, -10.2],
      [-0.6, -3.8, -7.4],
    ],
    target: [
      [0.2, -4.3, 2.5],
      [0.2, -4.4, 2.5],
    ],
    enter: 'rundhallen',
    fadeIn: true,
    fadeOut: true,
  },
  {
    // Dødens dal (teltets koordinater: x mot scenen, inngangen ved x −40): utenfra, gjennom porten, inn over publikum
    dur: 16,
    frame: 'dal',
    pos: [
      [-118, 26, -44],
      [-86, 13, -14],
      [-58, 5.5, -2],
      [-40, 3.4, 0],
      [-22, 3.2, 1],
      [-10, 5.5, 2],
    ],
    target: [
      [-40, 6, 0],
      [-20, 5, 0],
      [10, 5, 0],
      [36, 6, 0],
      [36, 6, 0],
      [36, 5.5, 0],
    ],
    enter: 'dodensdal',
    fadeIn: true,
  },
];

const T_STARTS = SEGMENTS.reduce<number[]>((a, s, i) => (a.push(i ? a[i - 1] + SEGMENTS[i - 1].dur : 0), a), []);
export const FILM_LENGTH = T_STARTS[T_STARTS.length - 1] + SEGMENTS[SEGMENTS.length - 1].dur;
/** Når pyroen går av i teltet (sekunder fra start). */
const T_PYRO = FILM_LENGTH - 3.2;

const CUES: Cue[] = [
  { t0: 1.4, t1: 8.6, text: 'Annethvert år, når høsten kommer til Trondheim …' },
  { t0: 9.6, t1: 18.2, text: '… forvandles Studentersamfundet.', lower: 'Studentersamfundet' },
  { t0: 20, t1: 30.4, text: 'I tre uker fylles huset med revy, konserter, foredrag og fest.', lower: 'Storsalen' },
  { t0: 32, t1: 39.4, text: 'Alt lages av studenter, som frivillige: de bygger, rigger, serverer og spiller.', lower: 'Rundhallen' },
  { t0: 41.2, t1: 53.5, text: 'Og i Dødens dal står festivalteltet, med plass til 6 400.', lower: 'Dødens dal' },
];

export interface FilmState {
  black: number;
  text: string | null;
  lower: string | null;
  /** Pyro akkurat nå (én gang). */
  pyro: boolean;
  done: boolean;
}

/**
 * `toWorld` gjør om et punkt i et stykkes koordinater til verden; `enter` bytter sted (Samfundet ute, inne i
 * Storsalen, Rundhallen, Dødens dal).
 */
export function createHvaErUka(o: { toWorld: (f: FilmFrame, p: P, out: THREE.Vector3) => THREE.Vector3; enter: (id: string) => void }) {
  let t = 0;
  let seg = -1;
  let active = false;
  let pyroFired = false;
  let posCurve: THREE.CatmullRomCurve3 | null = null;
  let tgtCurve: THREE.CatmullRomCurve3 | null = null;

  const curve = (pts: P[], f: FilmFrame) => {
    const v = pts.map((p) => o.toWorld(f, p, new THREE.Vector3()));
    if (v.length === 2) v.splice(1, 0, v[0].clone().lerp(v[1], 0.5)); // CatmullRom vil ha minst to; tre gir jevn fart
    return new THREE.CatmullRomCurve3(v, false, 'centripetal');
  };
  const ease = (x: number) => x * x * (3 - 2 * x);

  function enterSeg(i: number) {
    seg = i;
    const s = SEGMENTS[i];
    o.enter(s.enter); // stedet først (sal-koordinatene er de samme uansett, men Dødens dal krever riktig sted)
    posCurve = curve(s.pos, s.frame);
    tgtCurve = curve(s.target, s.frame);
  }

  return {
    get active() {
      return active;
    },
    start() {
      t = 0;
      active = true;
      pyroFired = false;
      enterSeg(0);
    },
    stop() {
      active = false;
      seg = -1;
    },
    /** Flytter kameraet og gir det som skal vises over bildet. */
    update(dt: number, camera: THREE.Camera, target: THREE.Vector3): FilmState {
      t = Math.min(t + dt, FILM_LENGTH);
      let i = seg;
      while (i + 1 < SEGMENTS.length && t >= T_STARTS[i + 1]) i++;
      if (i !== seg) enterSeg(i);
      const s = SEGMENTS[seg];
      const lt = t - T_STARTS[seg];
      // de lange stykkene glir jevnt (bare litt myk start og slutt), de korte har mer
      const u = THREE.MathUtils.clamp(lt / s.dur, 0, 1);
      const k = s.dur > 14 ? 0.35 : 0.6;
      const e = (1 - k) * u + k * ease(u);
      posCurve!.getPoint(e, camera.position);
      tgtCurve!.getPoint(e, target);
      camera.lookAt(target);
      let black = 0;
      if (s.fadeIn) black = Math.max(black, 1 - THREE.MathUtils.clamp(lt / 1.1, 0, 1));
      if (s.fadeOut) black = Math.max(black, THREE.MathUtils.clamp((lt - (s.dur - 0.9)) / 0.8, 0, 1));
      const cue = CUES.find((c) => t >= c.t0 && t < c.t1) ?? null;
      const pyro = !pyroFired && t >= T_PYRO;
      if (pyro) pyroFired = true;
      const done = t >= FILM_LENGTH;
      if (done) active = false;
      return { black, text: cue?.text ?? null, lower: cue?.lower ?? null, pyro, done };
    },
  };
}
