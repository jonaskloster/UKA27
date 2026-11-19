import * as THREE from 'three';

/*
 * Omvisningen: én sammenhengende kameratur fra Samfundet til konserten i Dødens dal.
 *
 *  1. Svart bilde som toner opp, tittelen «Studentersamfundet», og kameraet sirkler rundt bygget.
 *  2. Kameraet tar av som en drone: opp over taket, i full fart over byen og ned mot teltet. Aftermovien
 *     har gått hele tiden, dempet og langt unna; den blir høyere og klarere jo nærmere teltet dronen er
 *     (lytteren i aftermovie.ts gjør det av seg selv ut fra kameraets plass).
 *  3. Dronen bremser ned, flyr inn gjennom den midterste porten og inn over publikum akkurat på et dropp
 *     i musikken: pyro, CO2 og blindere.
 *  4. Inne i teltet fortsetter den som en rask FPV-drone (se FPV under): lavt over publikum, opp langs
 *     siden, sveip foran scenen mot publikum og baklengs tilbake. Midt i stigningen, mens den fortsatt er
 *     i fart, klippes det til cinematic.
 *  5. Deretter tar cinematic over.
 *
 * Tidslinjen følger videoens tid (når den spilles), så inngangen treffer droppet selv om videoen hakker.
 * Teltets koordinater: x mot scenen (inngangen ved x −40), z på tvers, y opp.
 */

type ToWorld = (x: number, y: number, z: number, out: THREE.Vector3) => THREE.Vector3;

export interface TourFrame {
  /** Svart over bildet, 0–1 (åpningen). */
  black: number;
  /** Tittelen på Samfundet. */
  title: boolean;
  /** Navnet på teltet nederst i bildet under innflygningen. */
  lower: boolean;
  /** Dronen er inne i teltet akkurat nå (droppet). */
  drop: boolean;
  /** Turen er ferdig: cinematic tar over. */
  done: boolean;
}

/** Hvor lang tid sirklingen og flyturen tar (sekunder). Inngangen er på `entry`. */
const ORBIT_MIN = 9;
const ENTRY_MIN = 20;

/*
 * FPV-flyturen inne i teltet (teltets koordinater), fra porten: lavt over publikum mot scenen, krengende sving
 * opp langs høyre side, sveip foran scenen mens kameraet snur seg mot publikum, baklengs og lavt tilbake over
 * publikum mot scenen, og opp til et høyt totalbilde. Banen holder seg over hodene (≥ 2,9 m over publikum),
 * under lysradene i taket, unna miksebua, rullestolpodiet, line arrayene og frontgjerdet.
 * `look`: hvor kameraet ser fra dette punktet: framover langs banen, mot scenen eller mot publikum.
 */
type Look = 'ahead' | 'stage' | 'crowd';
const FPV: { p: [number, number, number]; look: Look }[] = [
  { p: [-40, 3.2, 0], look: 'stage' }, // porten (inngangen på droppet)
  { p: [-30, 3.0, 0.5], look: 'ahead' },
  { p: [-19, 3.0, 4], look: 'ahead' }, // lavt over publikum, krenger til høyre
  { p: [-8, 4.8, 11.5], look: 'ahead' }, // opp langs siden
  { p: [6, 6.6, 14], look: 'ahead' },
  { p: [18, 5.2, 12], look: 'stage' },
  { p: [25.8, 3.7, 4.5], look: 'crowd' }, // foran scenen, snur seg mot publikum
  { p: [25.8, 3.5, -5], look: 'crowd' },
  { p: [18, 4.6, -11], look: 'stage' }, // trekker seg bakover
  { p: [6, 3.0, -7], look: 'stage' }, // lavt over publikum, baklengs mot scenen
  { p: [-8, 3.5, -4.5], look: 'stage' },
  { p: [-20, 7.5, 1.5], look: 'stage' }, // stiger
  { p: [-28, 10.5, 3], look: 'stage' }, // høyt totalbilde
];
const V_FPV = 15; // marsjfart inne i teltet (m/s)
/** Turen klippes til cinematic midt i stigningen, i fart: så mange meter etter punktet (−8, 3,5, −4,5). */
const CUT_AFTER = 5;
/** …pluss så mange sekunder til (dronen fortsetter oppover og bremser litt før klippet). */
const EXTRA = 2;
const FPV_DT = 1 / 120;

export function createTour(o: { center: THREE.Vector3; radius: number; dal: ToWorld }) {
  const C = o.center;
  const R = o.radius;
  let t = 0;
  let entry = 25.6;
  let orbitEnd = 14;
  let baseFov = 45;
  let a0 = 0;
  let w = 0; // vinkelfart rundt Samfundet
  let fired = false;
  let finished = false;
  // flybanen fra der sirklingen slutter til langt inn i teltet
  let path = new THREE.CatmullRomCurve3([new THREE.Vector3(), new THREE.Vector3(1, 0, 0)]);
  let sEntry = 1; // buelengden fram til inngangen
  let sEnd = 1;
  let v0 = 10;
  let vMax = 80;
  const vIn = 9; // fart gjennom porten
  const TA = 3; // akselerasjon
  const TD = 3.4; // nedbremsing før porten
  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  const look = new THREE.Vector3();
  const lookS = new THREE.Vector3();
  const stage = new THREE.Vector3();
  const prevDir = new THREE.Vector3();
  const dir = new THREE.Vector3();
  let roll = 0;
  let fov = 40;
  // FPV inne i teltet: buelengden til hvert punkt i banen, og tid → buelengde fra porten (fart etter svingene)
  let gateIdx = 0;
  let ctrlS: number[] = [];
  const fpvT: number[] = [];
  const fpvS: number[] = [];
  let fpvEnd = 10; // sekunder fra porten til totalbildet
  let errS = 0; // glattet avvik fra videoens tid
  const crowdPt = new THREE.Vector3();
  const vel = new THREE.Vector3();
  const fpvLook = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const LOOK_FOV: Record<Look, number> = { ahead: 86, stage: 74, crowd: 80 };
  /** Hvor mye hver blikkretning veier ved buelengde `s` (myk overgang mellom punktene i banen). */
  const lookWeights = (s: number) => {
    const w = { ahead: 0, stage: 0, crowd: 0 };
    let i = gateIdx;
    while (i < ctrlS.length - 2 && ctrlS[i + 1] <= s) i++;
    const k = THREE.MathUtils.smoothstep(s, ctrlS[i], ctrlS[i + 1] ?? ctrlS[i] + 1);
    w[FPV[i - gateIdx].look] += 1 - k;
    w[FPV[Math.min(FPV.length - 1, i + 1 - gateIdx)].look] += k;
    return w;
  };

  const orbitAt = (time: number, out: THREE.Vector3) => {
    const a = a0 + w * time;
    // litt lavere og nærmere mot slutten av sirklingen
    const k = THREE.MathUtils.clamp(time / orbitEnd, 0, 1.4);
    const r = R * (1.12 - 0.1 * k);
    const h = 20 + 12 * Math.sin(k * Math.PI * 0.5);
    return out.set(C.x + Math.cos(a) * r, C.y + h, C.z + Math.sin(a) * r);
  };

  /** Hvor langt (buelengde) dronen har kommet etter `u` sekunder av flyturen. */
  const distAt = (u: number) => {
    const T = entry - orbitEnd;
    // jevn akselerasjon (smoothstep) fra v0 til vMax, marsjfart, jevn nedbremsing til vIn
    const ramp = (x: number, d: number) => {
      // integral av smoothstep(0..d) fra 0 til x
      const s = THREE.MathUtils.clamp(x / d, 0, 1);
      return d * (s * s * s - 0.5 * s * s * s * s) + Math.max(0, x - d);
    };
    if (u <= T) {
      const up = v0 * u + (vMax - v0) * ramp(u, TA);
      const tDown = T - TD;
      const down = u > tDown ? (vMax - vIn) * ramp(u - tDown, TD) : 0;
      return up - down;
    }
    // inne i teltet: FPV-flyturen (tabellen fra start())
    const x = u - T;
    const n = fpvT.length;
    if (!n) return sEntry;
    if (x >= fpvT[n - 1]) return fpvS[n - 1];
    const i = Math.min(n - 2, Math.floor(x / FPV_DT));
    const f = (x - fpvT[i]) / FPV_DT;
    return fpvS[i] + (fpvS[i + 1] - fpvS[i]) * f;
  };

  /**
   * Farten inne i teltet: fra porten akselererer dronen til marsjfart, bremser i krappe svinger og mens den
   * ser på publikum foran scenen, og glir inn i totalbildet til slutt. Integreres på forhånd til en tabell.
   */
  const buildFpv = () => {
    fpvT.length = 0;
    fpvS.length = 0;
    let s = sEntry;
    let v = vIn;
    let x = 0;
    const ta = new THREE.Vector3();
    const tb = new THREE.Vector3();
    while (x < 40) {
      fpvT.push(x);
      fpvS.push(s);
      if (s >= sEnd - 0.02) break;
      // krapphet: hvor mye retningen endrer seg over 8 m
      path.getTangentAt(Math.max(0, (s - 4) / sEnd), ta);
      path.getTangentAt(Math.min(1, (s + 4) / sEnd), tb);
      const bend = ta.angleTo(tb);
      const w = lookWeights(s);
      let target = (V_FPV / (1 + 1.1 * bend)) * (1 - 0.4 * w.crowd);
      v += (target - v) * (1 - Math.exp(-FPV_DT * 2.5));
      // glir inn i totalbildet: jevn nedbremsing de siste 30 m (ca. 3,7 m/s²), helt til den står stille
      const left = sEnd - s;
      v = Math.min(v, Math.max(0.15, V_FPV * Math.sqrt(Math.max(0, left) / 30)));
      s = Math.min(sEnd, s + v * FPV_DT);
      x += FPV_DT;
    }
    // klippet til cinematic: mens dronen fortsatt er i fart, før den bremser inn i totalbildet
    const sCut = Math.min(sEnd, ctrlS[gateIdx + FPV.length - 3] + CUT_AFTER);
    const k = fpvS.findIndex((v) => v >= sCut);
    fpvEnd = Math.min(x, (k >= 0 ? fpvT[k] : x) + EXTRA);
  };

  return {
    get time() {
      return t;
    },
    get entry() {
      return entry;
    },
    /** `drop`: tidspunktet i videoen der dronen skal komme inn i teltet. */
    start(drop: number, camera: THREE.PerspectiveCamera) {
      entry = Math.max(ENTRY_MIN, drop);
      orbitEnd = Math.max(ORBIT_MIN, entry - 11.5);
      t = 0;
      fired = false;
      finished = false;
      baseFov = camera.fov;
      fov = 40;
      roll = 0;

      // retningen mot teltet; sirklingen slutter på motsatt side, så dronen tar av over taket
      const dal = o.dal(-40, 0, 0, new THREE.Vector3());
      const toDal = Math.atan2(dal.z - C.z, dal.x - C.x);
      const sweep = Math.PI * 1.05;
      const aEnd = toDal + Math.PI;
      w = sweep / orbitEnd;
      a0 = aEnd - sweep;

      const end = orbitAt(orbitEnd, new THREE.Vector3());
      const dx = dal.x - C.x;
      const dz = dal.z - C.z;
      const L = Math.hypot(dx, dz);
      const ux = dx / L;
      const uz = dz / L;
      const pts = [
        end,
        new THREE.Vector3(C.x - ux * 18, C.y + 52, C.z - uz * 18), // opp mot taket
        new THREE.Vector3(C.x + ux * 60, C.y + 66, C.z + uz * 60), // over Samfundet
        new THREE.Vector3(C.x + ux * L * 0.45, C.y + 85, C.z + uz * L * 0.45),
        o.dal(-190, 40, 6, new THREE.Vector3()),
        o.dal(-110, 15, 2, new THREE.Vector3()),
        o.dal(-84, 7, 0, new THREE.Vector3()),
        // over gjerdet og toalettene, så under lysslyngene over plassen (lavest ca. 4,6 m)
        o.dal(-70, 3.8, 0, new THREE.Vector3()),
        o.dal(-56, 3.4, 0, new THREE.Vector3()),
      ];
      // gjennom porten og videre inn i teltet som en FPV-drone
      gateIdx = pts.length;
      for (const f of FPV) pts.push(o.dal(f.p[0], f.p[1], f.p[2], new THREE.Vector3()));
      path = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
      path.arcLengthDivisions = 4000;
      const lengths = path.getLengths(4000);
      sEnd = lengths[lengths.length - 1];
      // buelengden til hvert punkt i banen (punkt i ligger på kurveparameter i / (n − 1))
      ctrlS = pts.map((_, i) => lengths[Math.round((i / (pts.length - 1)) * 4000)]);
      // buelengden til porten: nærmeste punkt på kurven
      const gate = pts[gateIdx];
      let best = Infinity;
      for (let i = 0; i <= 4000; i++) {
        path.getPoint(i / 4000, q);
        const d = q.distanceToSquared(gate);
        if (d < best) {
          best = d;
          sEntry = lengths[i];
        }
      }
      // marsjfarten som får dronen fram til porten akkurat på droppet
      v0 = w * R;
      const T = entry - orbitEnd;
      vMax = (sEntry - v0 * TA * 0.5 - vIn * TD * 0.5) / (T - TA * 0.5 - TD * 0.5);
      o.dal(36, 6, 0, stage);
      o.dal(-15, 1.2, 0, crowdPt);
      buildFpv();
      look.copy(C);
      lookS.copy(C);
      prevDir.set(0, 0, 0);
      errS = 0;
    },
    /** Setter tilbake objektivet (når turen avbrytes eller cinematic tar over). */
    stop(camera: THREE.PerspectiveCamera) {
      camera.fov = baseFov;
      camera.updateProjectionMatrix();
    },
    /**
     * Ett bilde av turen. `media` er videoens tid når den spilles (klokka trekkes mot den, så turen
     * følger musikken), ellers null.
     */
    update(dt: number, media: number | null, camera: THREE.PerspectiveCamera, target: THREE.Vector3): TourFrame {
      t += dt;
      // Klokka følger videoens tid fram til inngangen (så den treffer droppet), men mykt: videoens tid hopper
      // litt fra bilde til bilde, så avviket glattes og klokka går bare litt fortere eller saktere (ellers rister
      // kameraet i fart). Inne i teltet går den fritt.
      if (media !== null) {
        const err = media - t;
        if (Math.abs(err) > (t > entry ? 1.5 : 3)) {
          t = media; // spolt
          errS = 0;
        } else if (t <= entry) {
          errS += (err - errS) * (1 - Math.exp(-dt * 2));
          t += THREE.MathUtils.clamp(errS * 2, -0.12, 0.12) * dt;
        }
      }

      const u = t - orbitEnd;
      let inside = 0;
      let sNow = 0;
      if (u <= 0) {
        orbitAt(t, p);
        look.copy(C);
        fov = 40;
      } else {
        const s = distAt(u);
        sNow = s;
        path.getPointAt(Math.min(1, s / sEnd), p);
        // myk overgang fra sirkelen til flybanen
        const blend = THREE.MathUtils.smoothstep(u, 0, 2.2);
        if (blend < 1) p.lerp(orbitAt(t, q), 1 - blend);
        // blikket: litt foran på banen, mot scenen inne i teltet
        path.getPointAt(Math.min(1, (s + 70) / sEnd), q);
        const toStage = THREE.MathUtils.smoothstep(s, sEntry - 70, sEntry + 6);
        q.lerp(stage, toStage);
        look.lerpVectors(C, q, THREE.MathUtils.smoothstep(u, 0.3, 3));
        // vidvinkel i fart, og enda videre inne i teltet
        const speed = u < entry - orbitEnd ? (distAt(u + 0.05) - s) / 0.05 : 0;
        fov = THREE.MathUtils.lerp(40 + Math.min(1, speed / Math.max(1, vMax)) * 16, 72, toStage);
        // inne i teltet: FPV. Blikket veksler mellom framover langs banen, scenen og publikum.
        inside = THREE.MathUtils.smoothstep(s, sEntry, sEntry + 6);
        if (inside > 0) {
          const w = lookWeights(s);
          path.getPointAt(Math.min(1, (s + 10) / sEnd), tmp);
          tmp.y -= 0.8; // litt nedover, som en FPV-drone i fart
          fpvLook.set(0, 0, 0).addScaledVector(tmp, w.ahead).addScaledVector(stage, w.stage).addScaledVector(crowdPt, w.crowd);
          look.lerp(fpvLook, inside);
          fov = THREE.MathUtils.lerp(fov, w.ahead * LOOK_FOV.ahead + w.stage * LOOK_FOV.stage + w.crowd * LOOK_FOV.crowd, inside);
        }
      }
      // dempet blikk, så kameraet ikke rykker
      lookS.lerp(look, 1 - Math.exp(-dt * 5));
      camera.position.copy(p);
      target.copy(lookS);
      camera.lookAt(lookS);
      // krenging i svingene (som en drone)
      dir.subVectors(lookS, p).setY(0).normalize();
      if (prevDir.lengthSq() > 0 && dt > 0) {
        const yawRate = Math.atan2(prevDir.x * dir.z - prevDir.z * dir.x, prevDir.dot(dir)) / dt;
        let want = THREE.MathUtils.clamp(-yawRate * 0.45, -0.22, 0.22);
        if (inside > 0) {
          // FPV: dronen krenger etter hvor krapt banen svinger og hvor fort den flyr (regnet av banen, ikke av
          // bevegelsen fra bilde til bilde, så den ikke rister), sett fra der kameraet peker
          path.getTangentAt(Math.max(0, (sNow - 2) / sEnd), vel).setY(0).normalize();
          path.getTangentAt(Math.min(1, (sNow + 2) / sEnd), tmp).setY(0).normalize();
          const ang = Math.atan2(vel.x * tmp.z - vel.z * tmp.x, vel.dot(tmp));
          const sp = (distAt(u + 0.05) - sNow) / 0.05;
          const bank = THREE.MathUtils.clamp((-ang / 4) * sp * 0.5, -0.5, 0.5) * dir.dot(tmp);
          want = THREE.MathUtils.lerp(want, bank, inside);
        }
        roll += (want - roll) * (1 - Math.exp(-dt * 3));
      }
      prevDir.copy(dir);
      camera.rotateZ(roll);
      if (Math.abs(camera.fov - fov) > 0.01) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }

      const drop = !fired && t >= entry - 0.04;
      if (drop) fired = true;
      const done = !finished && t >= entry + fpvEnd;
      if (done) finished = true;
      return {
        black: 1 - THREE.MathUtils.smoothstep(t, 0.2, 1.6),
        title: t > 0.9 && t < orbitEnd - 3.5,
        lower: t > orbitEnd + 2.5 && t < entry - 2.2,
        drop,
        done,
      };
    },
  };
}
