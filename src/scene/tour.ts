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
 *  4. Deretter tar cinematic over.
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
const AFTER = 4.5; // inne i teltet før cinematic tar over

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
    // inne i teltet: farten avtar mot null
    const x = u - T;
    const k = 2.6;
    return Math.min(sEnd, sEntry + vIn * k * (1 - Math.exp(-x / k)));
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
        o.dal(-40, 3.2, 0, new THREE.Vector3()), // gjennom porten
        o.dal(-27, 3.6, 0, new THREE.Vector3()),
        o.dal(-12, 4.6, 0, new THREE.Vector3()), // før miksebua
      ];
      path = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
      path.arcLengthDivisions = 2000;
      const lengths = path.getLengths(2000);
      sEnd = lengths[lengths.length - 1];
      // buelengden til porten: nærmeste punkt på kurven
      const gate = pts[pts.length - 3];
      let best = Infinity;
      for (let i = 0; i <= 2000; i++) {
        path.getPoint(i / 2000, q);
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
      look.copy(C);
      lookS.copy(C);
      prevDir.set(0, 0, 0);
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
      if (media !== null && Math.abs(media - t) < 3) t += (media - t) * Math.min(1, dt * 3);
      else if (media !== null) t = media;

      const u = t - orbitEnd;
      if (u <= 0) {
        orbitAt(t, p);
        look.copy(C);
        fov = 40;
      } else {
        const s = distAt(u);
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
        const want = THREE.MathUtils.clamp(-yawRate * 0.45, -0.22, 0.22);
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
      const done = !finished && t >= entry + AFTER;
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
