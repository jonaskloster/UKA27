import * as THREE from 'three';

/*
 * Omvisningen: én sammenhengende kameratur fra Samfundet til konserten i Dødens dal.
 *
 *  1. Innledningen (de første ca. 14 sekundene): svart bilde som toner opp, over hustakene sørvest for
 *     Trafon mens UKA-logoen kommer opp, en rolig halvsirkel rundt Trafon (med navnet nederst), så
 *     bortover til Samfundet (med navnet nederst), ned og rundt til vestsiden, lavt forbi inngangen, og
 *     derfra opp over taket. Overgangen til flyturen har samme fart, retning og objektiv på begge sider.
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

/** Navnet nederst i bildet: Trafon, Samfundet eller teltet. */
export type TourLower = 'trafon' | 'samfundet' | 'dal' | null;

export interface TourFrame {
  /** Svart over bildet, 0–1 (åpningen). */
  black: number;
  /** UKA-logoen over bildet (i starten). */
  logo: boolean;
  /** Navnet nederst i bildet. */
  lower: TourLower;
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
 * under lysradene i taket, unna miksebua, line arrayene og frontgjerdet.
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

/*
 * Innledningen (verdens koordinater: x nord, z øst, y opp). Rolig: start høyt og langt unna, over husene
 * nordøst for Trafon (ca. 200 m unna), gli ned mot den, en kort bue (ca. 90°) rundt sørsiden mens kameraet
 * ser på huset, og videre mot Samfundet, forbi sørsiden, ned og rundt til inngangen på vestsiden der
 * flyturen begynner (FRONT). Bygg og terreng langs innflygningen er under ca. 22 m.
 */
const INTRO_START: [number, number, number][] = [
  [-35, 48, 440], // høyt over husene nordøst for Trafon
  [-55, 40, 375],
  [-78, 30, 312],
];
/** Buen rundt Trafon: vinkel (grader, 0 = nord, 90 = øst) og høyde over bakken. */
const LOOP_R = 30;
const LOOP: [number, number][] = [
  [110, 17], // øst for huset
  [150, 16],
  [180, 16], // sør
  [202, 17], // ut med kurs mot Samfundet
];
const INTRO_TRANSIT: [number, number, number][] = [
  [-97, 22, 180],
  [-66, 26, 118],
  [-50, 24, 55], // forbi sørsiden av Samfundet, over trærne
  [-45, 20, 10],
  [-35, 15, -35], // ned og rundt mot vestsiden
  [-22, 15, -50], // (nabobygget sørvest for inngangen er ca. 17 m høyt, ved z −60 og lenger ut)
  [-8, 14, -57], // lavt foran inngangen
];
/** Der innledningen slutter og flyturen begynner: lavt foran inngangen (rotunden, vestsiden), med blikket på den. */
const FRONT: [number, number, number] = [0, 14, -48];
const ENTRANCE: [number, number, number] = [0, 7, -16];
/** Farten i overgangen fra innledningen til flyturen (m/s): ikke ned i stå, så det ikke rykker. */
const V_HAND = 26;
/** Når kameraet kommer til buen rundt Trafon og forlater den (sekunder fra start). */
const T_LOOP0 = 4.8;
const T_LOOP1 = 6.8;

export function createTour(o: { center: THREE.Vector3; radius: number; dal: ToWorld; trafo: THREE.Vector3 }) {
  const C = o.center;
  let t = 0;
  let entry = 25.6;
  let orbitEnd = 14;
  let baseFov = 45;
  let fired = false;
  let finished = false;
  let passMode = false; // kortversjonen: rett over Trafon (se start())
  // flybanen fra der sirklingen slutter til langt inn i teltet
  let path = new THREE.CatmullRomCurve3([new THREE.Vector3(), new THREE.Vector3(1, 0, 0)]);
  let sEntry = 1; // buelengden fram til inngangen
  let sOff = 0; // buelengden fram til der flyturen begynner (banen har et hjelpepunkt før)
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
  // innledningen: banen, og tid → buelengde (Hermite mellom nøkkelpunkter med gitt fart)
  let intro = new THREE.CatmullRomCurve3([new THREE.Vector3(), new THREE.Vector3(1, 0, 0)]);
  let introLen = 1;
  let introKeys: { t: number; s: number; v: number }[] = [];
  const introAt = (time: number) => {
    const k = introKeys;
    if (k.length < 2) return 0; // før start() (main.ts venter på videoen før den starter turen)
    let i = 0;
    while (i < k.length - 2 && time > k[i + 1].t) i++;
    const a = k[i];
    const b = k[i + 1];
    const h = b.t - a.t;
    const x = THREE.MathUtils.clamp((time - a.t) / h, 0, 1);
    const x2 = x * x;
    const x3 = x2 * x;
    return (2 * x3 - 3 * x2 + 1) * a.s + (x3 - 2 * x2 + x) * h * a.v + (-2 * x3 + 3 * x2) * b.s + (x3 - x2) * h * b.v;
  };
  const trafoLook = new THREE.Vector3();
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

  const entrance = new THREE.Vector3(...ENTRANCE);
  let fovHand = 44; // objektivet i overgangen til flyturen (regnes ut i start())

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
      return sOff + up - down;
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
    /**
     * `drop`: tidspunktet i videoen der dronen skal komme inn i teltet.
     * `pass`: kortversjonen (historien, UKA 100 år): rett over Trafon i stedet for buen rundt den.
     */
    start(drop: number, camera: THREE.PerspectiveCamera, pass = false) {
      passMode = pass;
      entry = Math.max(ENTRY_MIN, drop);
      // kortversjonen flyr roligere over byen (14 s i stedet for 11,5)
      orbitEnd = Math.max(ORBIT_MIN, entry - (pass ? 14 : 11.5));
      t = 0;
      fired = false;
      finished = false;
      baseFov = camera.fov;
      fov = 40;
      roll = 0;

      const dal = o.dal(-40, 0, 0, new THREE.Vector3());
      const dx = dal.x - C.x;
      const dz = dal.z - C.z;
      const L = Math.hypot(dx, dz);
      const ux = dx / L;
      const uz = dz / L;
      const roof = new THREE.Vector3(C.x - ux * 18, C.y + 52, C.z - uz * 18); // opp over taket

      // innledningen ender foran inngangen; retningen der er midt mellom der dronen kommer fra og der den
      // skal (opp mot taket), så den svinger jevnt over i flyturen
      const endP = new THREE.Vector3(...FRONT);
      const lastT = new THREE.Vector3(...INTRO_TRANSIT[INTRO_TRANSIT.length - 1]);
      const endDir = endP.clone().sub(lastT).normalize().add(roof.clone().sub(endP).normalize()).normalize();
      endDir.y = Math.min(endDir.y, 0.3); // ikke for bratt, ellers svinger kurven ned før den går opp
      endDir.normalize();
      const tr = o.trafo;
      const ring = (deg: number, h: number) => {
        const r = THREE.MathUtils.degToRad(deg);
        return new THREE.Vector3(tr.x + LOOP_R * Math.cos(r), tr.y + h, tr.z + LOOP_R * Math.sin(r));
      };
      // kortversjonen: ett punkt rett over Trafon (dronen suser over taket) i stedet for buen rundt
      const loopPts = pass ? [new THREE.Vector3(tr.x - 4, tr.y + 22, tr.z - 6)] : LOOP.map(([d, h]) => ring(d, h));
      // (kortversjonen starter nærmere Trafon, så innledningen ikke må gå så fort)
      const startPts = pass ? INTRO_START.slice(2) : INTRO_START;
      const ip = [
        ...startPts.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
        ...loopPts,
        ...INTRO_TRANSIT.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
        endP.clone(),
        endP.clone().addScaledVector(endDir, 20), // bare for retningen i endepunktet
      ];
      intro = new THREE.CatmullRomCurve3(ip, false, 'centripetal');
      intro.arcLengthDivisions = 3000;
      const lens = intro.getLengths(3000);
      introLen = lens[3000];
      const sOf = (i: number) => lens[Math.round((i / (ip.length - 1)) * 3000)];
      // kortversjonen: én jevn bevegelse fra start til inngangen (ingen mellomnøkler som gir rykk); farten
      // i starten velges så snittfarten går opp, og den glir over i flyturens fart på slutten
      const passEnd = sOf(ip.length - 2);
      const vStart = THREE.MathUtils.clamp((2 * passEnd) / orbitEnd - V_HAND, 8, 40);
      introKeys = pass
        ? [
            { t: 0, s: 0, v: vStart },
            { t: orbitEnd, s: passEnd, v: V_HAND },
          ]
        : [
            { t: 0, s: 0, v: 38 },
            { t: T_LOOP0, s: sOf(INTRO_START.length), v: 28 },
            { t: T_LOOP1, s: sOf(INTRO_START.length + LOOP.length - 1), v: 32 },
            { t: orbitEnd, s: sOf(ip.length - 2), v: V_HAND },
          ];
      trafoLook.copy(tr).setY(tr.y + 4.5);

      // flyturen starter i samme punkt og retning som innledningen slutter (et hjelpepunkt bak og ett foran);
      // buelengdene regnes fra startpunktet (sOff)
      // (samme naboer som i innledningen, så retningen i endepunktet er nøyaktig den samme)
      const pts = [
        lastT.clone(),
        endP.clone(),
        endP.clone().addScaledVector(endDir, 20),
        roof,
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
      // buelengden til porten og til startpunktet: nærmeste punkt på kurven
      const nearest = (v: THREE.Vector3) => {
        let best = Infinity;
        let at = 0;
        for (let i = 0; i <= 4000; i++) {
          path.getPoint(i / 4000, q);
          const d = q.distanceToSquared(v);
          if (d < best) {
            best = d;
            at = lengths[i];
          }
        }
        return at;
      };
      sEntry = nearest(pts[gateIdx]);
      sOff = nearest(endP);
      // marsjfarten som får dronen fram til porten akkurat på droppet
      v0 = V_HAND;
      const T = entry - orbitEnd;
      vMax = (sEntry - sOff - v0 * TA * 0.5 - vIn * TD * 0.5) / (T - TA * 0.5 - TD * 0.5);
      fovHand = 40 + Math.min(1, v0 / Math.max(1, vMax)) * 16; // samme objektiv som flyturen starter med
      o.dal(36, 6, 0, stage);
      o.dal(-15, 1.2, 0, crowdPt);
      buildFpv();
      // blikket starter langs banen (innledningen)
      intro.getPointAt(Math.min(1, 30 / introLen), look);
      look.y -= 4;
      lookS.copy(look);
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
        // innledningen: FPV mot Trafon, løkke rundt den, og bortover til Samfundet
        const s = introAt(t);
        intro.getPointAt(Math.min(1, s / introLen), p);
        // en anelse uro, som en drone; roer seg mot slutten
        const shake = 1 - THREE.MathUtils.smoothstep(t, orbitEnd - 3, orbitEnd);
        p.x += Math.sin(t * 7.1) * 0.02 * shake;
        p.y += Math.sin(t * 9.3 + 1) * 0.025 * shake;
        p.z += Math.sin(t * 6.7 + 2) * 0.02 * shake;
        // blikket: framover langs banen, mot Trafon i løkka, og mot Samfundet til slutt (som sirklingen)
        intro.getPointAt(Math.min(1, (s + 30) / introLen), q);
        q.y -= 4;
        // (Trafon ligger rett fram fra start, så kameraet ser på den hele veien inn)
        // Blikket snur seg over hele buen fra Trafon til Samfundet. Retningene blandes (ikke punktene,
        // for Samfundet ligger mye lenger unna og ville trukket blikket brått over).
        const wS = THREE.MathUtils.smoothstep(t, T_LOOP0 - 0.4, orbitEnd - 2.5);
        // (i kortversjonen ser dronen framover over Trafon i stedet for å stirre på den)
        const wT = passMode ? 0 : THREE.MathUtils.smoothstep(t, 0.3, 2.5) * (1 - wS);
        const wA = Math.max(0, 1 - wT - wS);
        const sum = wA + wT + wS;
        const dirTo = (v: THREE.Vector3) => tmp.subVectors(v, p).normalize();
        vel.set(0, 0, 0).addScaledVector(dirTo(q), wA / sum).addScaledVector(dirTo(trafoLook), wT / sum).addScaledVector(dirTo(entrance), wS / sum);
        // nær slutten ses det rett på Samfundet (som sirklingen), ellers et stykke ut langs retningen
        look.copy(p).addScaledVector(vel.normalize(), THREE.MathUtils.lerp(60, p.distanceTo(entrance), wS));
        // vidvinkel som en FPV-drone, og over til sirklingens objektiv på slutten
        fov = THREE.MathUtils.lerp(62 - 6 * wT, fovHand, THREE.MathUtils.smoothstep(t, orbitEnd - 4, orbitEnd));
      } else {
        const s = distAt(u);
        sNow = s;
        path.getPointAt(Math.min(1, s / sEnd), p);
        // blikket: litt foran på banen, mot scenen inne i teltet
        path.getPointAt(Math.min(1, (s + 70) / sEnd), q);
        const toStage = THREE.MathUtils.smoothstep(s, sEntry - 70, sEntry + 6);
        q.lerp(stage, toStage);
        look.lerpVectors(entrance, q, THREE.MathUtils.smoothstep(u, 0.3, 3));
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
      // (ekstra dempet i innledningen, så den glir)
      lookS.lerp(look, 1 - Math.exp(-dt * THREE.MathUtils.lerp(2.2, 5, THREE.MathUtils.smoothstep(t, orbitEnd - 2, orbitEnd))));
      camera.position.copy(p);
      target.copy(lookS);
      camera.lookAt(lookS);
      // krenging i svingene (som en drone)
      dir.subVectors(lookS, p).setY(0).normalize();
      if (prevDir.lengthSq() > 0 && dt > 0) {
        const yawRate = Math.atan2(prevDir.x * dir.z - prevDir.z * dir.x, prevDir.dot(dir)) / dt;
        // krenging i svingene: forsiktig i innledningen, som før i flyturen
        const calm = 1 - THREE.MathUtils.smoothstep(t, orbitEnd - 1, orbitEnd + 1);
        const lim = THREE.MathUtils.lerp(0.22, 0.12, calm);
        let want = THREE.MathUtils.clamp(-yawRate * THREE.MathUtils.lerp(0.45, 0.3, calm), -lim, lim);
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
      const lower: TourLower =
        t > T_LOOP0 - 1 && t < T_LOOP1 + 1
          ? 'trafon'
          : t > orbitEnd - 4.6 && t < orbitEnd - 0.5
            ? 'samfundet'
            : t > entry - 5.5 && t < entry - 0.9 // Dødens dal: først når dronen nærmer seg teltet
              ? 'dal'
              : null;
      return {
        black: 1 - THREE.MathUtils.smoothstep(t, 0.1, 1.1),
        logo: t > 0.35 && t < T_LOOP0 - 1.3,
        lower,
        drop,
        done,
      };
    },
  };
}
