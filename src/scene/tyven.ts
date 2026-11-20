import * as THREE from 'three';
import { SAL } from './storsalen';

/*
 * Minispillet «Fang Kirsebærtyven»: en tegnefilmtyv med hatt og kirsebærskjerf titter fram bak
 * kulissene (sidetæppene i portalen, trappa og platåene på scenen, mellom radene i amfiet) og lister
 * seg av og til tvers over scenen. Hold følgespoten på ham et halvt sekund for å fange ham. Runden
 * varer i 60 sekunder; han blir raskere utover. En rasling fra der han dukker opp (panorert etter hvor
 * du ser) hjelper deg å finne ham.
 *
 * Figuren er 2D: posituren er klippet ut av figurarket (tools/tyven/klipp.py -> public/tyven/*.png) og
 * står som flater i rommet som alltid vender mot kameraet. De lyses av salslyset og følgespoten, så i
 * blackout er han mørk til spotten treffer ham, bortsett fra øynene, som lyser svakt (og blunker).
 * Øynene er egne masker (<navn>-ojne.png) laget av klippeskriptet.
 *
 * Alt i salens lokale koordinater (origo midt i salen på gulvet).
 */

const AXIS = ((SAL.stageGap[0] + SAL.stageGap[1]) / 2) * (Math.PI / 180);
const AX = [Math.cos(AXIS), Math.sin(AXIS)];
const SD = [AX[1], -AX[0]];
/** Punkt `along` ut langs sceneaksen og `side` på tvers (positiv mot nord), i høyde y. */
const ax = (along: number, side: number, y: number) => new THREE.Vector3(along * AX[0] + side * SD[0], y, along * AX[1] + side * SD[1]);
const polar = (r: number, deg: number, y: number) => new THREE.Vector3(r * Math.cos((deg * Math.PI) / 180), y, r * Math.sin((deg * Math.PI) / 180));

/** Meter per piksel i figurarket (en hel, stående figur blir ca. 1,9 m). */
const M_PER_PX = 0.008;

/** Posituren i public/tyven/ (navnene fra tools/tyven/klipp.py) og størrelsen i piksler. */
const POSES = {
  'titt-h1': [149, 198],
  'titt-h2': [147, 176],
  'titt-v1': [169, 188],
  'titt-v2': [141, 171],
  over1: [200, 101],
  over2: [189, 104],
  over3: [142, 120],
  over4: [143, 133],
  opp: [184, 170],
  fanget: [183, 206],
  lister: [260, 193],
  loper: [291, 212],
  sekk: [249, 239],
  lupe: [235, 200],
} as const;
type Pose = keyof typeof POSES;
/** Titter rundt et hjørne med hodet mot høyre (kanten han holder i til venstre), og omvendt. */
const PEEK_RIGHT: Pose[] = ['titt-h1', 'titt-h2'];
const PEEK_LEFT: Pose[] = ['titt-v1', 'titt-v2'];
const OVER: Pose[] = ['over1', 'over2', 'over3', 'over4', 'opp'];
/** Vender mot høyre i arket. */
const WALK: Pose[] = ['lister', 'loper', 'lupe'];

/**
 * Et gjemmested.
 *  - side: titter rundt kanten `at` (bunnen av figuren i høyde at.y) i retning `out`; skjult bak portalen.
 *  - up: hendene på kanten `at` (overkanten av det han gjemmer seg bak); skjult under kanten.
 *  - run: lister seg fra `at` (utenfor scenen) over til `to`.
 */
export interface Spot {
  name: string;
  kind: 'side' | 'up' | 'run';
  at: THREE.Vector3;
  out?: THREE.Vector3;
  to?: THREE.Vector3;
}

const STAGE_Y = SAL.stageHeight;
export const SPOTS: Spot[] = [
  // innerkanten av sidetæppene i portalen (ca. 3,5 m ut fra aksen); bak dem står portalveggen
  { name: 'sideteppe-nord', kind: 'side', at: ax(12.95, 3.45, STAGE_Y + 0.3), out: ax(0, -1, 0) },
  { name: 'sideteppe-sør', kind: 'side', at: ax(12.95, -3.45, STAGE_Y + 0.3), out: ax(0, 1, 0) },
  // det øverste trinnet i trappa midt på scenen, og platåene på hver side
  { name: 'trappa', kind: 'up', at: ax(15.6, 0.3, STAGE_Y + 0.95) },
  { name: 'platå-nord', kind: 'up', at: ax(15.1, 3.5, STAGE_Y + 0.55) },
  { name: 'platå-sør', kind: 'up', at: ax(15.1, -3.5, STAGE_Y + 0.55) },
  // over stolryggene i amfiet (som en tilskuer som titter opp), på sidene som vender mot lysbordet
  ...[176, 194, 335, 353].map((a): Spot => ({ name: `amfi-${a}`, kind: 'up', at: polar(9.45, a, SAL.rowRise * 3 + 0.62) })),
  // lister seg tvers over scenen (bonus)
  { name: 'over-scenen', kind: 'run', at: ax(9.6, 6.2, STAGE_Y), to: ax(9.6, -6.2, STAGE_Y) },
];

const mulberry = (a: number) => () => {
  a |= 0;
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** Lyder laget i nettleseren: rasling der han dukker opp, et jingle når han blir fanget. */
class Sfx {
  private ctx: AudioContext | null = null;
  private noise: AudioBuffer | null = null;
  private get c() {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      const b = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.noise = b;
    }
    void this.ctx.resume();
    return this.ctx;
  }
  /** Rasling av stoff: `pan` −1..1 (venstre/høyre), `vol` 0..1. */
  rustle(pan: number, vol: number) {
    const c = this.c;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1800 + Math.random() * 1500;
    bp.Q.value = 0.8;
    const g = c.createGain();
    const t = c.currentTime;
    g.gain.setValueAtTime(0, t);
    for (let i = 0; i < 4; i++) {
      g.gain.linearRampToValueAtTime(0.25 * vol * (0.5 + Math.random() * 0.5), t + 0.05 + i * 0.09);
      g.gain.linearRampToValueAtTime(0.03 * vol, t + 0.09 + i * 0.09);
    }
    g.gain.linearRampToValueAtTime(0, t + 0.45);
    const p = c.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    src.connect(bp).connect(g).connect(p).connect(c.destination);
    src.start(t, Math.random() * 0.5, 0.5);
  }
  /** Fanget! Et lite arpeggio opp. */
  caught(bonus: boolean) {
    const c = this.c;
    const notes = bonus ? [523, 659, 784, 1047, 1319] : [523, 659, 784, 1047];
    notes.forEach((f, i) => {
      const o = c.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f;
      const g = c.createGain();
      const t = c.currentTime + i * 0.07;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.16, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      o.connect(g).connect(c.destination);
      o.start(t);
      o.stop(t + 0.3);
    });
  }
}

export interface Cone {
  pos: THREE.Vector3;
  dir: THREE.Vector3;
  angle: number;
}

/** Figuren: én flate (origo nede på midten) som bytter positur og vender mot kameraet. */
function buildSprite() {
  const loader = new THREE.TextureLoader();
  const tex = {} as Record<Pose, THREE.Texture>;
  const glow = {} as Record<Pose, THREE.Texture>;
  for (const p of Object.keys(POSES) as Pose[]) {
    const t = loader.load(`/tyven/${p}.png`);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    tex[p] = t;
    glow[p] = loader.load(`/tyven/${p}-ojne.png`);
  }
  // øynene lyser gulhvitt i mørket
  const mat = new THREE.MeshStandardMaterial({ map: tex.over1, emissiveMap: glow.over1, emissive: '#ffe7a0', emissiveIntensity: 2.4, alphaTest: 0.45, roughness: 0.85, side: THREE.DoubleSide });
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.translate(0, 0.5, 0);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'kirsebærtyven';
  let pose: Pose = 'over1';
  const size = (p: Pose) => [POSES[p][0] * M_PER_PX, POSES[p][1] * M_PER_PX] as const;
  return {
    mesh,
    get pose() {
      return pose;
    },
    /** Alle teksturene (lastes opp til grafikkortet før spillet, så det ikke hakker). */
    textures: [...Object.values(tex), ...Object.values(glow)],
    /** Hvor sterkt øynene lyser (0 = lukket). */
    set eyes(v: number) {
      mat.emissiveIntensity = v;
    },
    size,
    /** Bytt positur; `flip` speilvender (ser andre veien). `k` skalerer (sprett). */
    set(p: Pose, flip = false, k = 1) {
      if (p !== pose) {
        pose = p;
        mat.map = tex[p];
        mat.emissiveMap = glow[p];
      }
      const [w, h] = size(p);
      mesh.scale.set(w * k * (flip ? -1 : 1), h * k, 1);
    },
  };
}

export function buildTyven() {
  const group = new THREE.Group();
  group.name = 'tyven';
  const sprite = buildSprite();
  sprite.mesh.visible = false;
  group.add(sprite.mesh);

  // konfetti når han blir fanget
  const N = 160;
  const cPos = new Float32Array(N * 3);
  const cVel = new Float32Array(N * 3);
  const cCol = new Float32Array(N * 3);
  const palette = ['#e0336f', '#ffd27a', '#fff4e0', '#b3122e', '#ff8fb8'].map((c) => new THREE.Color(c));
  for (let i = 0; i < N; i++) palette[i % palette.length].toArray(cCol, i * 3);
  const cGeo = new THREE.BufferGeometry();
  cGeo.setAttribute('position', new THREE.BufferAttribute(cPos, 3));
  cGeo.setAttribute('color', new THREE.BufferAttribute(cCol, 3));
  const cMat = new THREE.PointsMaterial({ size: 0.07, vertexColors: true, transparent: true, opacity: 1, depthWrite: false });
  const confetti = new THREE.Points(cGeo, cMat);
  confetti.frustumCulled = false;
  confetti.visible = false;
  group.add(confetti);
  let confT = 0;

  const sfx = new Sfx();
  const rng = mulberry(Date.now() & 0xffff);
  let running = false;
  let t = 0;
  let score = 0;
  let duration = 60;
  let spot: Spot | null = null;
  let lastSpot = -1;
  /** Fasen for opptredenen: inn, framme, ut, pause, eller fanget. */
  let phase: 'gap' | 'in' | 'up' | 'out' | 'caught' = 'gap';
  let phaseT = 0;
  let stay = 3;
  let lit = 0;
  let pose: Pose = 'over1';
  let bonusRun = false;
  let flip = false;
  let onScore: ((score: number, bonus: boolean) => void) | null = null;
  const tmp = new THREE.Vector3();
  const camL = new THREE.Vector3();
  const right = new THREE.Vector3();
  const pos = new THREE.Vector3();
  const caughtAt = new THREE.Vector3();

  const progress = () => Math.min(1, t / duration);
  const pick = <T>(a: T[]) => a[Math.floor(rng() * a.length)];
  function nextSpot(camera: THREE.Camera) {
    // bonusløpet over scenen av og til (ikke helt i starten)
    const runIdx = SPOTS.findIndex((s) => s.kind === 'run');
    let i: number;
    if (t > 12 && rng() < 0.14) i = runIdx;
    else {
      do i = Math.floor(rng() * SPOTS.length);
      while (i === lastSpot || i === runIdx);
    }
    lastSpot = i;
    spot = SPOTS[i];
    phase = 'in';
    phaseT = 0;
    lit = 0;
    stay = spot.kind === 'run' ? 4.2 - progress() * 1.2 : 3.6 - progress() * 2.0;
    // positur: hodet ut den veien han titter (som kameraet ser det), over kanten, eller på vei
    right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    group.updateWorldMatrix(true, false);
    const toScreen = (v: THREE.Vector3) => tmp.copy(v).transformDirection(group.matrixWorld).dot(right);
    if (spot.kind === 'side') {
      pose = pick(toScreen(spot.out!) > 0 ? PEEK_RIGHT : PEEK_LEFT);
      flip = false;
    } else if (spot.kind === 'up') {
      pose = pick(OVER);
      flip = rng() < 0.5 && pose !== 'opp';
    } else {
      pose = rng() < 0.5 ? 'sekk' : pick(WALK);
      flip = toScreen(tmp.copy(spot.to!).sub(spot.at)) < 0; // figurene i arket går mot høyre
    }
    bonusRun = spot.kind === 'run';
    sprite.set(pose, flip);
  }

  /** Der figuren står (bunnen, midt på) for gjemmestedet, `e` = 0 skjult .. 1 framme. */
  function place(s: Spot, e: number, k: number, out: THREE.Vector3) {
    const [w, h] = sprite.size(pose);
    if (s.kind === 'side') {
      // kanten han holder i havner på kanten av teppet; skjult står han bak portalveggen
      const shown = tmp.copy(s.at).addScaledVector(s.out!, w / 2 - 0.12);
      out.copy(s.at).addScaledVector(s.out!, -(w / 2 + 0.9)).lerp(shown, e);
    } else if (s.kind === 'up') {
      out.copy(s.at);
      out.y = s.at.y - 0.04 - (1 - e) * (h + 0.15);
    } else {
      // inn fra siden, over scenen, og ut på den andre siden
      const a = s.at;
      const b = s.to!;
      const f = phase === 'in' ? 0.12 * e : phase === 'up' ? 0.12 + 0.76 * k : 0.88 + 0.12 * (1 - e);
      out.copy(a).lerp(b, f);
    }
    return out;
  }

  return {
    group,
    get running() {
      return running;
    },
    get score() {
      return score;
    },
    get timeLeft() {
      return Math.max(0, duration - t);
    },
    /** Kalles når han blir fanget (ny poengsum, og om det var bonus). */
    set onScore(f: ((score: number, bonus: boolean) => void) | null) {
      onScore = f;
    },
    start(seconds = 60) {
      running = true;
      duration = seconds;
      t = 0;
      score = 0;
      lastSpot = -1;
      spot = null;
      phase = 'gap';
      phaseT = -1.2; // litt pusterom før han dukker opp første gang
      sprite.mesh.visible = false;
    },
    stop() {
      running = false;
      spot = null;
      sprite.mesh.visible = false;
    },
    /** Teksturene, for å laste dem opp til grafikkortet på forhånd. */
    textures: sprite.textures,
    /** Vis ham (for å kompilere skyggeleggerne mens siden laster), eller ikke. */
    warm(on: boolean) {
      sprite.mesh.visible = on || !!spot;
      confetti.visible = on || confT > 0;
    },
    /**
     * `cone` er følgespoten (i verden), `camera` for retningen på raslingen og hvilken vei han vender.
     * Returnerer true når runden nettopp er over.
     */
    update(dt: number, camera: THREE.Camera, cone: Cone | null) {
      // konfettien faller uansett
      if (confT > 0) {
        confT -= dt;
        for (let i = 0; i < N; i++) {
          cVel[i * 3 + 1] -= 4.5 * dt;
          for (let k = 0; k < 3; k++) {
            cVel[i * 3 + k] *= 1 - 1.6 * dt;
            cPos[i * 3 + k] += cVel[i * 3 + k] * dt;
          }
        }
        cGeo.attributes.position.needsUpdate = true;
        cMat.opacity = Math.min(1, confT / 0.6);
        confetti.visible = confT > 0;
      }
      if (!running) return false;
      t += dt;
      if (t >= duration) {
        running = false;
        spot = null;
        sprite.mesh.visible = false;
        return true;
      }
      phaseT += dt;
      // vender alltid mot kameraet (bare rundt den loddrette aksen)
      camera.getWorldPosition(camL);
      group.worldToLocal(camL);
      if (phase === 'gap') {
        sprite.mesh.visible = false;
        if (phaseT > 0.5 + rng() * 0.6 * (1 - progress())) nextSpot(camera);
        return false;
      }
      const s = spot;
      if (!s) {
        // skal ikke skje, men aldri la en feil her stoppe spillet
        phase = 'gap';
        phaseT = 0;
        return false;
      }
      let e = 0;
      let k = 0; // hvor langt over scenen (løpet)
      const tIn = s.kind === 'run' ? 0.5 : 0.55;
      if (phase === 'in') {
        e = Math.min(1, phaseT / tIn);
        if (e >= 1) {
          phase = 'up';
          phaseT = 0;
        }
      } else if (phase === 'up') {
        e = 1;
        k = s.kind === 'run' ? Math.min(1, phaseT / stay) : 0;
        if (phaseT > stay) {
          phase = 'out';
          phaseT = 0;
        }
      } else if (phase === 'out') {
        e = 1 - Math.min(1, phaseT / 0.4);
        k = s.kind === 'run' ? 1 : 0;
        if (e <= 0) {
          phase = 'gap';
          phaseT = 0;
        }
      }
      const ease = e * e * (3 - 2 * e);
      const m = sprite.mesh;
      if (phase === 'caught') {
        // fanget: forskrekket, spretter opp og forsvinner i konfetti
        const j = Math.min(1, phaseT / 0.7);
        const kick = 1 + 0.18 * Math.sin(Math.min(1, phaseT / 0.18) * Math.PI);
        sprite.set('fanget', flip, kick);
        sprite.eyes = 2.4;
        m.position.copy(caughtAt);
        m.position.y += Math.sin(j * Math.PI) * 0.45;
        m.rotation.z = Math.sin(phaseT * 30) * 0.06 * (1 - j);
        if (phaseT > 0.85) {
          // poff!
          tmp.copy(m.position);
          for (let i = 0; i < N; i++) {
            const a = rng() * Math.PI * 2;
            const u = rng() * 2 - 1;
            const r = Math.sqrt(1 - u * u);
            const sp = 2 + rng() * 3.5;
            cPos.set([tmp.x, tmp.y + 1.0, tmp.z], i * 3);
            cVel.set([Math.cos(a) * r * sp, Math.abs(u) * sp + 1.5, Math.sin(a) * r * sp], i * 3);
          }
          cGeo.attributes.position.needsUpdate = true;
          confT = 1.8;
          confetti.visible = true;
          phase = 'gap';
          phaseT = 0;
          spot = null;
          lit = 0;
          m.visible = false;
          m.rotation.z = 0;
          return false; // ferdig med ham: ikke regn på ham igjen i denne framen
        }
      } else {
        place(s, ease, k, pos);
        // liten gange: hopper litt opp og ned når han lister seg, puster når han titter
        const walking = s.kind === 'run' && phase === 'up';
        pos.y += walking ? Math.abs(Math.sin(t * 8)) * 0.07 : 0;
        m.position.copy(pos);
        m.rotation.z = walking ? Math.sin(t * 8) * 0.05 : Math.sin(t * 2.2) * 0.02;
        sprite.set(pose, flip, 1 + (lit > 0 ? 0.03 : 0) + (walking ? 0 : Math.sin(t * 3) * 0.008));
        // øynene lyser, og blunker innimellom
        const blink = (t * 0.37 + (lastSpot % 3) * 0.29) % 1 > 0.965;
        sprite.eyes = blink ? 0 : 2.4 * ease;
      }
      m.rotation.y = Math.atan2(camL.x - m.position.x, camL.z - m.position.z);
      m.visible = true;
      if (phase === 'caught') return false;

      // rasling når han dukker opp
      if (phase === 'in' && phaseT - dt <= 0) {
        m.getWorldPosition(tmp);
        right.set(1, 0, 0).applyQuaternion(camera.quaternion);
        const d = tmp.sub(camera.getWorldPosition(camL));
        const dist = d.length();
        sfx.rustle(d.normalize().dot(right) * 1.2, Math.min(1, 9 / Math.max(3, dist)));
        camera.getWorldPosition(camL);
        group.worldToLocal(camL);
      }
      // treffer følgespoten? (midt på det som er framme, med litt slingringsmonn)
      let hit = false;
      if (cone && ease > 0.55) {
        const [, h] = sprite.size(pose);
        tmp.set(m.position.x, m.position.y + h * (s.kind === 'up' ? 0.55 : 0.7), m.position.z);
        group.localToWorld(tmp);
        tmp.sub(cone.pos);
        const dist = tmp.length();
        const ang = tmp.normalize().angleTo(cone.dir);
        hit = ang < cone.angle + Math.atan(0.35 / Math.max(1, dist));
      }
      lit = hit ? lit + dt : Math.max(0, lit - dt * 0.5);
      if (lit > 0.5) {
        score += bonusRun ? 3 : 1;
        sfx.caught(bonusRun);
        onScore?.(score, bonusRun);
        caughtAt.copy(m.position);
        if (s.kind === 'up') caughtAt.y = s.at.y - 0.25; // hopper opp over kanten
        phase = 'caught';
        phaseT = 0;
        lit = 0; // samme fangst skal ikke telle to ganger
      }
      return false;
    },
  };
}
