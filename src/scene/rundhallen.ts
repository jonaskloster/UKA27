import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { glow } from './glow';
import { buildGangen, gangOpening } from './gangen';
import { mergeStatic } from './merge';
import { capitalTex, fiberTex, lightWallTex, muralFrieze, slatsTex, starFloor, tvTex, welcomeBanner } from './rundhallenTex';

/*
 * Rundhallen og Bodegaen under Storsalen, inngangstrappa og de lange trappene opp til salen, i
 * Storsalens lokale koordinater (origo i salens sentrum på salgulvet, +x nord, +z øst).
 *
 * Kilder: langsnittet (nivåer og høyder, ca. 24,7 px/m), GB-Plan1 (Bodegaen: søyler, bar, toaletter),
 * GB-tegningen for plan 1 (de lange trappene i ytterringen).
 *
 *  - Hovedinngangen fra Elgeseter gate: vestibyl ca. 1,1 m under Rundhallen, og rett innenfor en trapp
 *    opp til åpningen i ringveggen (fra ca. r 13,6 til r 11,5), med TV over åpningen.
 *  - Rundhallen (gulv 5,5 m under salgulvet) er én etasje, ca. 3,9 m under det flate taket, med en
 *    høyere takkasse innenfor søyleringen. Over taket ligger dekket opp til salgulvet. Rundhallen går ut
 *    til salens ringvegg (r 11,5).
 *  - Innredet etter bilde: tolv mørke søyler (r ca. 5,5) med egyptiske bjellekapiteler, ringbjelke med
 *    hvit muralfrise (svarte tusjtegninger) rundt takkassen, stor sylinderformet lysekrone av gulgrønne
 *    lysfibrer, mørkt terrazzogulv med tolvtakket stjerne og lyspunkt i midten, bar med treslåfront og
 *    LED-list i sørvest (banner og lysvegg bak), garderobe med turkise paneler i nordvest, ståbord og
 *    sorte sofaer.
 *  - Bodegaen ligger under Rundhallen (U2, kote ca. 13,4): søylene fortsetter ned, buet bar i sørvest
 *    (GB-Plan1). På det gamle snittet var dette et kryperom; Bodegaen er gravd ut senere.
 *  - I ytterringen (r ca. 11,75–13,75) går to lange, buede trapper med repos: i nordvest
 *    (349° → 293°) og i sørvest (184° → 240°), fra Rundhallens nivå opp mot vest til foajeen ved
 *    salinngangen (1,1 m under salgulvet).
 */

const rad = (d: number) => (d * Math.PI) / 180;
const polar = (r: number, deg: number, y = 0) => new THREE.Vector3(r * Math.cos(rad(deg)), y, r * Math.sin(rad(deg)));

/** Ringsektor som massivt volum (samme konvensjon som i storsalen.ts). */
function sector(r1: number, r2: number, a0: number, a1: number, y0: number, y1: number) {
  const n = Math.max(3, Math.ceil(Math.abs(a1 - a0) / 2));
  const s = new THREE.Shape();
  for (let i = 0; i <= n; i++) {
    const a = rad(a0 + ((a1 - a0) * i) / n);
    if (i === 0) s.moveTo(r2 * Math.cos(a), -r2 * Math.sin(a));
    else s.lineTo(r2 * Math.cos(a), -r2 * Math.sin(a));
  }
  for (let i = n; i >= 0; i--) {
    const a = rad(a0 + ((a1 - a0) * i) / n);
    s.lineTo(r1 * Math.cos(a), -r1 * Math.sin(a));
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: y1 - y0, bevelEnabled: false, curveSegments: 1 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0, 0);
  return g;
}

/** Sylindervegg (bue) mellom a0 og a1. */
function arc(r: number, a0: number, a1: number, y0: number, y1: number, mat: THREE.Material) {
  const g = new THREE.CylinderGeometry(r, r, y1 - y0, Math.max(6, Math.ceil((a1 - a0) / 2)), 1, true, Math.PI / 2 - rad(a1), rad(a1 - a0));
  const m = new THREE.Mesh(g, mat);
  m.position.y = (y0 + y1) / 2;
  m.receiveShadow = true;
  return m;
}

export const RUNDHALL = {
  floor: -5.5, // Rundhallens gulv (kote ca. 17,7)
  door: -6.6, // hovedinngangen og vestibylen, ca. 1,1 m lavere (snittet)
  ceiling: -1.6, // Rundhallens flate tak (ca. 3,9 m under taket); dekket over går opp til salgulvet
  coffer: -0.4, // toppen av takkassen i midten (der lysekronen henger)
  bodega: -9.8, // Bodegaens gulv (kote ca. 13,4)
  bodegaCeiling: -5.8, // undersiden av Rundhallens gulv
  wall: 11.5, // salens ringvegg = Rundhallens og Bodegaens yttervegg
  colR: 5.47, // søyleringen (GB-Plan1)
  cols: 12,
  colStart: 9.2, // grader
  ringIn: 11.75, // de lange trappene i ytterringen
  ringOut: 13.75,
  landing: -1.1, // foajeen ved salinngangen (samme som gangen under båset)
  entry: [258, 282] as const, // vestibylen i vest
  stairIn: 11.5, // inngangstrappa: fra åpningen i ringveggen ned og ut mot vestibylen
  stairOut: 13.6,
};

/** Mangekant: n hjørner ved vinkelen a0 + k·360/n (Shape-koordinater, y = −z). */
function ngon(r: number, n: number, a0: number) {
  const pts: THREE.Vector2[] = [];
  for (let k = 0; k < n; k++) {
    const a = rad(a0 + (k * 360) / n);
    pts.push(new THREE.Vector2(r * Math.cos(a), -r * Math.sin(a)));
  }
  return pts;
}

export function buildRundhallen(): THREE.Group {
  // delgrupper per lokale, så lokalvelgeren kan vise ett av gangen
  const root = new THREE.Group();
  root.name = 'rundhallen';
  const sub = (name: string) => {
    const g = new THREE.Group();
    g.name = name;
    root.add(g);
    return g;
  };
  const hall = sub('rundhallen-hall');
  const bodega = sub('bodegaen');
  const stairs = sub('trappene');
  let G: THREE.Group = hall; // gruppa delene under legges i
  const { floor: Y0, door: YV, ceiling: YC, bodega: YB, bodegaCeiling: YBC, wall: RW } = RUNDHALL;
  const [e0, e1] = RUNDHALL.entry;
  const plaster = new THREE.MeshStandardMaterial({ color: '#d9cfc0', roughness: 0.9, side: THREE.DoubleSide });
  const stone = new THREE.MeshStandardMaterial({ color: '#a59d90', roughness: 0.75 });
  const terrazzo = new THREE.MeshStandardMaterial({ color: '#9b8f7f', roughness: 0.5 });
  const colMat = new THREE.MeshStandardMaterial({ color: '#e6ddcf', roughness: 0.6 });
  const ceilMat = new THREE.MeshStandardMaterial({ color: '#efe8dc', roughness: 0.9, side: THREE.DoubleSide });
  // himlinger vender bare ned: ovenfra (i snitt) ser man rett ned i rommet under
  // (lagt som gulv med normal opp, men bare baksiden tegnes: da speiles ikke tolvkanten)
  const ceilDown = new THREE.MeshStandardMaterial({ color: '#efe8dc', roughness: 0.9, side: THREE.BackSide });
  const rail = new THREE.MeshStandardMaterial({ color: '#3b3f45', roughness: 0.4, metalness: 0.6 });
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = true;
    G.add(m);
    return m;
  };
  const disk = (r: number, y: number, mat: THREE.Material, up: boolean) => {
    const d = new THREE.Mesh(new THREE.CircleGeometry(r, 96), mat);
    d.rotation.x = up ? -Math.PI / 2 : Math.PI / 2;
    d.position.y = y;
    d.receiveShadow = true;
    G.add(d);
    return d;
  };
  /** Søylering + tolvkantet bjelkering under taket, mellom gulv y0 og tak y1. */
  const columns = (y0: number, y1: number, beam: number) => {
    const s = new THREE.Shape(ngon(6.3, 12, RUNDHALL.colStart));
    s.holes.push(new THREE.Path(ngon(4.4, 12, RUNDHALL.colStart)));
    const g = new THREE.ExtrudeGeometry(s, { depth: beam, bevelEnabled: false });
    g.rotateX(-Math.PI / 2);
    g.translate(0, y1 - beam, 0);
    add(g, colMat);
    const top = y1 - beam;
    const sh = top - 0.35 - (y0 + 0.3);
    const shaft = new THREE.CylinderGeometry(0.26, 0.3, sh, 24);
    const base = new THREE.CylinderGeometry(0.42, 0.42, 0.3, 24);
    const cap = new THREE.CylinderGeometry(0.5, 0.28, 0.35, 24);
    for (let k = 0; k < RUNDHALL.cols; k++) {
      const p = polar(RUNDHALL.colR, RUNDHALL.colStart + (k * 360) / RUNDHALL.cols);
      for (const [geo, y] of [
        [base, y0 + 0.15],
        [shaft, y0 + 0.3 + sh / 2],
        [cap, top - 0.175],
      ] as const) {
        const m = add(geo, colMat);
        m.position.set(p.x, y, p.z);
      }
    }
  };

  // ================= Rundhallen (én etasje, innredet etter bildet) =================
  // Sett fra midten mot inngangen i vest: baren til venstre (sørvest), garderoben med de turkise
  // panelene til høyre (nordvest), TV over trappeåpningen, sofaer på hver side av den.
  const dark = new THREE.MeshStandardMaterial({ color: '#262628', roughness: 0.5, metalness: 0.15 });
  const darkWall = new THREE.MeshStandardMaterial({ color: '#3a383b', roughness: 0.8 });
  const plasterWall = new THREE.MeshStandardMaterial({ color: '#cfc6b8', roughness: 0.9, side: THREE.DoubleSide });
  const counterTop = new THREE.MeshStandardMaterial({ color: '#1c1b1a', roughness: 0.25, metalness: 0.3 });
  const led = glow(new THREE.MeshStandardMaterial({ color: '#ffd29a', emissive: '#ffb35c', side: THREE.DoubleSide }), 1.8, 1.8);
  const g0 = e0 + 3; // trappeåpningen i ringveggen
  const g1 = e1 - 3;
  const RB0 = 5.2; // ringbjelken over søylene (innerkant = muralfrisen)
  const RB1 = 6.1;
  const yBeam = Y0 + 3.6; // underkant bjelkene = toppen av kapitelene
  const yK1 = Y0 + 4.95; // takkassen: ytre felt
  const yK2 = Y0 + 5.1; // indre felt, der lysekronen henger

  // gulv: mørkt terrazzo med den store stjernen, lyspunkt i midten
  {
    const s = new THREE.Shape();
    s.absarc(0, 0, RW, 0, Math.PI * 2, false);
    const fl = new THREE.Mesh(
      new THREE.ShapeGeometry(s, 96),
      new THREE.MeshStandardMaterial({ map: starFloor(RW, RUNDHALL.colStart), roughness: 0.3, metalness: 0.05 }),
    );
    fl.rotation.x = -Math.PI / 2;
    fl.position.y = Y0 + 0.01;
    fl.receiveShadow = true;
    G.add(fl);
    disk(0.42, Y0 + 0.016, glow(new THREE.MeshStandardMaterial({ color: '#fffbe8', emissive: '#fff4c8' }), 1.6, 1.6), true);
    // ytterringen på Rundhallens nivå utenom trappa; vestibylen 1,1 m lavere
    add(sector(RW, RUNDHALL.ringOut + 0.2, g1, g0 + 360, Y0 - 0.3, Y0 + 0.01), stone);
    add(sector(RW, 14.3, g0, g1, YV - 0.3, YV), stone);
  }

  // tak: flatt ytterst med radielle bjelker, ringbjelke over søylene, høyere takkasse i midten med
  // muralfrisen rundt, og et trinn til innerst der lysekronen henger
  {
    const ring = (r0: number, r1: number, y: number) => {
      const s = new THREE.Shape();
      s.absarc(0, 0, r1, 0, Math.PI * 2, false);
      if (r0 > 0) {
        const h = new THREE.Path();
        h.absarc(0, 0, r0, 0, Math.PI * 2, true);
        s.holes.push(h);
      }
      const m = new THREE.Mesh(new THREE.ShapeGeometry(s, 96), ceilDown);
      m.rotation.x = -Math.PI / 2;
      m.position.y = y;
      G.add(m);
    };
    ring(RB1, RW, YC);
    ring(RB0, RB1, yBeam);
    ring(3.6, RB0, yK1);
    ring(0, 3.6, yK2);
    G.add(arc(RB1, 0, 360, yBeam, YC, ceilMat));
    G.add(arc(3.6, 0, 360, yK1, yK2, ceilMat));
    for (let k = 0; k < RUNDHALL.cols; k++) {
      const a = RUNDHALL.colStart + (k * 360) / RUNDHALL.cols;
      const b = add(new THREE.BoxGeometry(RW - RB1, 0.3, 0.32), ceilMat);
      b.position.copy(polar((RB1 + RW) / 2, a, YC - 0.15));
      b.rotation.y = -rad(a);
    }
    // muralfrisen: hvit flate med svarte tusjtegninger, sett innenfra
    const fr = new THREE.MeshStandardMaterial({ map: muralFrieze(2 * Math.PI * RB0, yK1 - yBeam), roughness: 0.85, side: THREE.BackSide });
    fr.emissive.set('#ffffff');
    fr.emissiveMap = fr.map;
    fr.emissiveIntensity = 0.3;
    const f = new THREE.Mesh(new THREE.CylinderGeometry(RB0, RB0, yK1 - yBeam, 128, 1, true), fr);
    f.position.y = (yK1 + yBeam) / 2;
    G.add(f);
    // nedfelte spotter i det flate taket
    const spot = glow(new THREE.MeshStandardMaterial({ color: '#fff8ea', emissive: '#ffe8c4' }), 1.4, 1.4);
    const spotGeo = new THREE.CircleGeometry(0.09, 16);
    spotGeo.rotateX(Math.PI / 2);
    for (const r of [8.0, 10.2])
      for (let k = 0; k < RUNDHALL.cols; k++) {
        const s = new THREE.Mesh(spotGeo, spot);
        s.position.copy(polar(r, RUNDHALL.colStart + 15 + (k * 360) / RUNDHALL.cols, YC - 0.01));
        G.add(s);
      }
  }

  // søylene: mørke, svakt avsmalnende, med egyptiske bjellekapiteler
  {
    const capMat = new THREE.MeshStandardMaterial({ map: capitalTex(), roughness: 0.55, side: THREE.DoubleSide });
    const prof = [
      [0.27, 0],
      [0.285, 0.08],
      [0.32, 0.2],
      [0.37, 0.32],
      [0.42, 0.44],
      [0.455, 0.53],
      [0.46, 0.55],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const capGeo = new THREE.LatheGeometry(prof, 32);
    const yCap = yBeam - 0.6;
    const shaft = new THREE.CylinderGeometry(0.27, 0.31, yCap - (Y0 + 0.25), 28);
    const base = new THREE.CylinderGeometry(0.38, 0.4, 0.25, 28);
    const abacus = new THREE.CylinderGeometry(0.47, 0.47, 0.05, 28);
    for (let k = 0; k < RUNDHALL.cols; k++) {
      const p = polar(RUNDHALL.colR, RUNDHALL.colStart + (k * 360) / RUNDHALL.cols);
      const parts: [THREE.BufferGeometry, number, THREE.Material][] = [
        [base, Y0 + 0.125, dark],
        [shaft, (Y0 + 0.25 + yCap) / 2, dark],
        [capGeo, yCap, capMat],
        [abacus, yBeam - 0.025, dark],
      ];
      for (const [geo, y, m] of parts) add(geo, m).position.set(p.x, y, p.z);
    }
  }

  // lysekronen: stor sylinder av gulgrønne lysfibrer som henger fra takkassen
  {
    const fib = (r: number, h: number, rep: number) => {
      const t = fiberTex();
      t.repeat.set(rep, 1);
      const m = new THREE.MeshBasicMaterial({
        map: t,
        color: '#e9ff9c',
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 64, 1, true), m);
      c.position.y = yK2 - h / 2;
      G.add(c);
    };
    fib(1.55, 2.3, 4);
    fib(1.2, 2.0, 3);
    fib(0.8, 1.6, 2);
    disk(1.6, yK2 - 0.02, glow(new THREE.MeshStandardMaterial({ color: '#f4ffd0', emissive: '#e4ff8a' }), 1.3, 1.3), false);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.58, 0.03, 8, 96), rail);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = yK2 - 0.05;
    G.add(rim);
    const cl = new THREE.PointLight(0xe8ff9a, 30, 16, 2);
    cl.position.y = yK2 - 1.6;
    G.add(cl);
  }

  // diskene: buet front med honningfargede treslåer, mørk plate og LED-list nederst
  const slats = slatsTex();
  slats.repeat.set(3.6, 1);
  const slatMat = new THREE.MeshStandardMaterial({ map: slats, roughness: 0.6, side: THREE.DoubleSide });
  const counter = (a0: number, a1: number) => {
    add(sector(8.45, 9.1, a0, a1, Y0, Y0 + 1.02), dark);
    add(sector(8.32, 9.18, a0, a1, Y0 + 1.02, Y0 + 1.08), counterTop);
    G.add(arc(8.43, a0, a1, Y0 + 0.08, Y0 + 1.02, slatMat));
    G.add(arc(8.42, a0, a1, Y0 + 0.02, Y0 + 0.07, led));
  };
  /** Flate på ringveggen (sett innenfra, teksten speilvendes ikke). */
  const wallPanel = (a0: number, a1: number, y0: number, y1: number, map: THREE.Texture, emissive: number) => {
    map.repeat.x = -1;
    map.offset.x = 1;
    const m = new THREE.MeshStandardMaterial({ map, roughness: 0.7, side: THREE.DoubleSide });
    if (emissive > 0) {
      m.emissive.set('#ffffff');
      m.emissiveMap = map;
      glow(m, emissive, emissive);
    }
    G.add(arc(RW - 0.04, a0, a1, y0, y1, m));
  };

  // baren (sørvest): disk, bakdisk med lyshylle, banneret og lysveggen på veggen bak
  {
    counter(200, 246);
    add(sector(RW - 0.6, RW - 0.05, 204, 228, Y0, Y0 + 0.95), dark);
    add(sector(RW - 0.65, RW - 0.05, 204, 228, Y0 + 0.95, Y0 + 1.0), counterTop);
    add(sector(RW - 0.32, RW - 0.06, 205, 227, Y0 + 1.45, Y0 + 1.49), led);
    wallPanel(206, 224, Y0 + 1.75, Y0 + 3.4, welcomeBanner(), 0.25);
    wallPanel(232, 243, Y0 + 0.8, Y0 + 3.3, lightWallTex(), 1.2);
    const l = new THREE.PointLight(0xffc48a, 16, 12, 2);
    l.position.copy(polar(9.8, 223, Y0 + 3.0));
    G.add(l);
  }

  // garderoben (nordvest): samme disk, turkise paneler og klesstativ bak
  {
    counter(294, 340);
    const teal = glow(new THREE.MeshStandardMaterial({ color: '#3d97a3', emissive: '#2f8f9c', roughness: 0.6, side: THREE.DoubleSide }), 0.35, 0.35);
    G.add(arc(RW - 0.04, 294, 340, Y0, Y0 + 2.8, teal));
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 24; i++) pts.push(polar(10.6, 297 + (40 * i) / 24, Y0 + 1.95));
    G.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.02, 6), rail));
    const coats = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.95, 0.09), new THREE.MeshStandardMaterial({ roughness: 0.9 }), 44);
    const R = (() => {
      let s = 11;
      return () => (s = (s * 16807) % 2147483647) / 2147483647;
    })();
    const palette = ['#2b2b30', '#3d4a5c', '#5a3b2e', '#1e2a22', '#6b6f74', '#8a2f2f', '#c9b89a', '#24324f'];
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    let n = 0;
    for (let i = 0; i < 44; i++) {
      if (R() < 0.18) continue; // ledige knagger
      const a = 297.5 + (39 * i) / 43;
      const h = 0.85 + R() * 0.25;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -rad(a));
      coats.setMatrixAt(n, m4.compose(polar(10.6, a, Y0 + 1.95 - h / 2), q, new THREE.Vector3(1, h / 0.95, 1)));
      coats.setColorAt(n, new THREE.Color(palette[Math.floor(R() * palette.length)]));
      n++;
    }
    coats.count = n;
    G.add(coats);
    const l = new THREE.PointLight(0x9fe8f0, 12, 12, 2);
    l.position.copy(polar(9.8, 317, Y0 + 3.0));
    G.add(l);
  }

  // ståbord mellom søylene og diskene (ikke foran trappa)
  {
    const wood = new THREE.MeshStandardMaterial({ color: '#8a6440', roughness: 0.5 });
    const chrome = new THREE.MeshStandardMaterial({ color: '#c8ccd1', roughness: 0.2, metalness: 0.9 });
    const top = new THREE.CylinderGeometry(0.32, 0.32, 0.04, 28);
    const leg = new THREE.CylinderGeometry(0.035, 0.035, 1.02, 10);
    const foot = new THREE.CylinderGeometry(0.24, 0.26, 0.03, 24);
    for (let k = 0; k < RUNDHALL.cols; k++) {
      const a = RUNDHALL.colStart + 15 + (k * 360) / RUNDHALL.cols;
      if (a > g0 - 10 && a < g1 + 10) continue;
      if (a > 70 && a < 95) continue; // foran gangen opp til Origo
      const p = polar(7.2, a);
      add(top, wood).position.set(p.x, Y0 + 1.06, p.z);
      add(leg, chrome).position.set(p.x, Y0 + 0.53, p.z);
      add(foot, chrome).position.set(p.x, Y0 + 0.015, p.z);
    }
  }

  // sorte sofaer på hver side av trappeåpningen, vendt inn mot midten
  {
    const leather = new THREE.MeshStandardMaterial({ color: '#141416', roughness: 0.45, metalness: 0.1 });
    for (const a of [g0 - 8, g1 + 8]) {
      const s = new THREE.Group();
      const box = (w: number, h: number, d: number, x: number, y: number, z: number) => {
        const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, 0.04), leather);
        m.position.set(x, y, z);
        m.castShadow = m.receiveShadow = true;
        s.add(m);
      };
      box(2.0, 0.42, 0.85, 0, 0.21, 0); // sete
      box(2.0, 0.5, 0.22, 0, 0.62, -0.32); // rygg
      for (const sx of [-1, 1]) box(0.2, 0.62, 0.85, sx * 1.0, 0.31, 0); // armlener
      s.position.copy(polar(10.45, a, Y0));
      s.rotation.y = Math.atan2(-Math.cos(rad(a)), -Math.sin(rad(a)));
      G.add(s);
    }
  }

  // TV over trappeåpningen
  {
    const a = (g0 + g1) / 2;
    const rot = Math.atan2(-Math.cos(rad(a)), -Math.sin(rad(a)));
    const frame = add(new THREE.BoxGeometry(1.42, 0.84, 0.06), dark);
    frame.position.copy(polar(RW - 0.08, a, Y0 + 3.05));
    frame.rotation.y = rot;
    const scr = new THREE.MeshStandardMaterial({ color: '#000000', emissive: '#ffffff', emissiveMap: tvTex() });
    glow(scr, 0.9, 0.9);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(1.32, 0.74), scr);
    p.position.copy(polar(RW - 0.115, a, Y0 + 3.05));
    p.rotation.y = rot;
    G.add(p);
  }

  // inngangstrappa: fra åpningen i ringveggen ned til vestibylen ved hoveddøra (1,1 m lavere)
  {
    const n = 7;
    const rise = (Y0 - YV) / n;
    const r0 = RW + 0.3; // terskel i veggåpningen
    const tread = 0.3;
    add(sector(RW - 0.02, r0, g0, g1, YV - 0.3, Y0 + 0.01), stone);
    for (let k = 1; k < n; k++) add(sector(r0 + (k - 1) * tread, r0 + k * tread, g0, g1, YV - 0.3, Y0 - k * rise), stone);
    const rEnd = r0 + (n - 1) * tread;
    // mørke sidevegger opp til foajeen over
    for (const [a, b] of [
      [g0 - 0.6, g0],
      [g1, g1 + 0.6],
    ])
      add(sector(RW, 14.3, a, b, YV - 0.3, RUNDHALL.landing - 0.3), darkWall);
    for (const a of [g0 + 0.5, g1 - 0.5]) {
      const p0 = polar(r0, a, Y0 + 0.95);
      const p1 = polar(rEnd, a, YV + 0.95);
      G.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(p0, p1), 2, 0.025, 6), rail));
    }
    // vindfanget: vegg med glassdører innenfor hoveddøra, og taket over korridoren ut til den
    const rD = 14.25;
    const aw = (1.15 / rD) * (180 / Math.PI); // halv dørbredde i grader
    const am = (g0 + g1) / 2;
    const yTop = RUNDHALL.landing - 0.3;
    for (const [a, b] of [
      [g0 - 0.6, am - aw],
      [am + aw, g1 + 0.6],
    ])
      G.add(arc(rD, a, b, YV, yTop, plasterWall));
    G.add(arc(rD, am - aw, am + aw, YV + 2.45, yTop, plasterWall));
    const glass = glow(new THREE.MeshStandardMaterial({ color: '#c9d8e6', emissive: '#dfe9f2', roughness: 0.1, side: THREE.DoubleSide }), 0.55, 0.15);
    G.add(arc(rD + 0.02, am - aw, am + aw, YV, YV + 2.45, glass));
    for (const a of [am - aw, am, am + aw]) {
      const post = add(new THREE.BoxGeometry(0.08, 2.45, 0.1), dark);
      post.position.copy(polar(rD, a, YV + 1.225));
      post.rotation.y = -rad(a);
    }
    add(sector(13.9, rD + 0.05, g0 - 0.6, g1 + 0.6, yTop, RUNDHALL.landing), plaster);
    const vl = new THREE.PointLight(0xffdcae, 10, 8, 2);
    vl.position.copy(polar(13.0, (g0 + g1) / 2, YV + 2.7));
    G.add(vl);
  }

  // Rundhallens yttervegg (salens ringvegg) med åpninger, og dekket over taket mot ytterringen
  {
    const openings: [number, number, number][] = [
      [g0, g1, Y0 + 2.5], // inngangstrappa (TV over)
      [342, 356, Y0 + 3.0], // mot trappa i nordvest
      [178, 192, Y0 + 3.0], // mot trappa i sørvest
      [...gangOpening(RW), Y0 + 3.0], // gangen opp til Origo (øst)
    ];
    const sorted = [...openings].sort((a, b) => a[0] - b[0]);
    let a = sorted[sorted.length - 1][1] - 360;
    for (const [o0, o1] of sorted) {
      G.add(arc(RW, a, o0, Y0, YC, plaster));
      a = o1;
    }
    for (const [o0, o1, top] of openings) G.add(arc(RW, o0, o1, top, YC, plaster));
    // over taket: dekket mot ytterringen, åpent der gangen fra salen kommer ut (256–280°)
    G.add(arc(RW, 280, 256 + 360, YC, 0, plaster));
    G.add(arc(RW, 256, 280, YC, RUNDHALL.landing - 0.3, plaster));
  }

  // ================= Bodegaen (under Rundhallen, GB-Plan1) =================
  G = bodega;
  {
    const bodegaFloor = new THREE.MeshStandardMaterial({ color: '#5e4b3d', roughness: 0.6 });
    disk(RW, YB + 0.01, bodegaFloor, true);
    disk(RW, YBC, ceilDown, true);
    G.add(arc(RW, 0, 360, YB, YBC, plaster));
    columns(YB, YBC, 0.35);
    // buet bar i sørvest, med bakbar mot ringveggen
    const bar = new THREE.MeshStandardMaterial({ color: '#4a2f22', roughness: 0.5 });
    const top = new THREE.MeshStandardMaterial({ color: '#1f1c1a', roughness: 0.25, metalness: 0.3 });
    add(sector(8.55, 9.2, 205, 250, YB, YB + 1.05), bar);
    add(sector(8.5, 9.3, 205, 250, YB + 1.05, YB + 1.1), top);
    add(sector(RW - 0.45, RW - 0.05, 207, 248, YB, YB + 0.9), bar);
    const glowMat = new THREE.MeshStandardMaterial({ color: '#3a2a1f', emissive: '#ffb066', emissiveIntensity: 0.6 });
    add(sector(RW - 0.3, RW - 0.06, 207, 248, YB + 1.3, YB + 2.1), glowMat);
    // toalettene mot øst ligger i ytterringen (bare dørene vises her)
    const doorMat = new THREE.MeshStandardMaterial({ color: '#3a3330', roughness: 0.6 });
    for (const a of [82, 98]) {
      const d = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 2.1), doorMat);
      d.position.copy(polar(RW - 0.02, a, YB + 1.05));
      d.rotation.y = Math.atan2(-Math.cos(rad(a)), -Math.sin(rad(a)));
      G.add(d);
    }
    const warm = new THREE.PointLight(0xffb878, 22, 16, 2);
    warm.position.set(-5, YBC - 0.8, -6);
    G.add(warm);
  }

  // ================= de lange trappene i ytterringen =================
  G = stairs;
  const { ringIn: r1, ringOut: r2, landing } = RUNDHALL;
  const mid = (Y0 + landing) / 2;
  const flight = (aFrom: number, aTo: number, yFrom: number, yTo: number) => {
    const n = 13;
    const rise = (yTo - yFrom) / n;
    for (let k = 0; k < n; k++) {
      const a0 = aFrom + ((aTo - aFrom) * k) / n;
      const a1 = aFrom + ((aTo - aFrom) * (k + 1)) / n;
      const top = yFrom + rise * (k + 1);
      add(sector(r1, r2, Math.min(a0, a1), Math.max(a0, a1), top - 0.4, top), stone);
    }
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      pts.push(polar(r1 + 0.12, aFrom + (aTo - aFrom) * t, yFrom + (yTo - yFrom) * t + 0.95));
    }
    G.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, 0.03, 6), rail));
  };
  const landingBlock = (a0: number, a1: number, y: number) => add(sector(r1, r2, a0, a1, y - 0.4, y), stone);
  flight(349, 325, Y0, mid);
  landingBlock(315, 325, mid);
  flight(315, 293, mid, landing);
  flight(184, 201, Y0, mid);
  landingBlock(201, 216, mid);
  flight(216, 240, mid, landing);
  add(sector(11.3, r2 + 0.2, 240, 293, landing - 0.3, landing), terrazzo);
  for (const a of [240, 293]) {
    const p0 = polar(r1, a, landing + 0.95);
    const p1 = polar(r2, a, landing + 0.95);
    G.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(p0, p1), 2, 0.025, 6), rail));
  }

  // gangen fra Rundhallen opp til Origo (gangen.ts)
  root.add(buildGangen(RW));

  // ytterringens yttervegg rundt de lange trappene og foajeen (synlig gjennom åpningene når man står i
  // Rundhallen; ute dekkes den av rotundaens innervegg), opp til undersiden av galleriet
  {
    const outer = new THREE.MeshStandardMaterial({ color: '#d9cfc0', roughness: 0.9, side: THREE.BackSide });
    const top = 3.0;
    G.add(arc(RUNDHALL.ringOut + 0.2, 170, e0 + 2.4, Y0 - 0.3, top, outer));
    G.add(arc(RUNDHALL.ringOut + 0.2, e1 - 2.4, 365, Y0 - 0.3, top, outer));
    G.add(arc(RUNDHALL.ringOut + 0.2, e0 + 2.4, e1 - 2.4, RUNDHALL.landing, top, outer));
    add(sector(13.6, RUNDHALL.ringOut + 0.2, 170, 365, top - 0.05, top), plaster); // stripen utenfor galleriets gulv
  }

  // ================= lys i Rundhallen (utenom lysekronen, baren og garderoben) =================
  G = hall;
  for (const [r, a] of [
    [7.6, 90],
    [8.0, 270],
  ] as const) {
    const pl = new THREE.PointLight(0xffdcae, 18, 14, 2);
    pl.position.copy(polar(r, a, YC - 0.6));
    G.add(pl);
  }
  for (const g of [hall, bodega, stairs]) mergeStatic(g);
  return root;
}
