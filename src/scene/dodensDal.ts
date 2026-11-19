import * as THREE from 'three';
import { glow } from './glow';
import { instBoxes, instCyl, type Box } from './nbInterior';
import { ledLogoMaterial } from './led';
import { buildLineArrays } from './lineArray';
import { buildConcert } from './concert';

/*
 * Dødens dal: UKAs store konserttelt i dalen ved Gløshaugen. Et eget sted, ikke ved Samfundet: det vises i
 * stedet for Samfundet når det velges i lokalvelgeren.
 *
 * Etter bildet: svart hallelt med saltak (80 m dypt, 40 m bredt, plass til 6400), lyse takflater med
 * mørke sperrer, aluminiumsstolper langs sidene og åpne porter med oppknytte forheng i gavlen. Uteområdet
 * foran teltet følger områdekartet for UKA-25: svart dekke inne i byggegjerder, bar, mat og førstehjelp
 * langs venstre side, HC-WC og WC til høyre, merch på skrå, og en inngangstrakt med VIP-felt og porter.
 * Sperregjerder går opp bakken til Høgskoleringen, og køen står langs veien. Dalsidene er gress med trær.
 * Innsiden (svart gulv, sølvfarget fagverk under svart tak)
 * synes gjennom portene. Scenen i bakenden er grunn, med en LED-vegg bak, rette sideskjermer midt på brede
 * svarte draperier og line arrays som henger fra taket mellom LED-veggen og sideskjermene (bilder fra
 * innsiden og av PA-en); skjermene viser UKA-logoen.
 *
 * Stedet bygges i egne koordinater (x langs teltet, fra porten i x = −40 til scenen i x = +40; z på tvers)
 * og legges ut der teltet faktisk står: midt på fotballbanen i dalbunnen (SITE.origin, se
 * docs/omgivelser.md), dreid så lengdeaksen følger banen og inngangen vender mot Samfundet. Bakken der er
 * flat (y 17,4); dalsidene kommer fra kartet over omgivelsene, og UKA-skiltet i skråningen settes på
 * kartets høyde når det er lastet (`placeOnGround`).
 */

/** UKA-skiltet i skråningen bak toalettene på høyre side (sett fra inngangen), vendt mot plassen. */
// Et stykke opp i skråningen, ca. 5,5 m over banen, dreid langs kotene (målt i kartet: like høyt i
// begge ender), så fundamentet ikke stikker ut som en kile i den ene enden.
const SIGN = { x: -58, z: 40, yaw: 2.9 };

export const SITE = {
  /** Fotballbanen i dalbunnen (verden x, z), dreiningen om loddaksen og bakkehøyden der (kote 35,1). */
  // Inngangen vender mot Samfundet og scenen bort fra det. Midt på banen er ca. [−144, 670]; flyttet 8 m
  // langs banen mot sceneenden, så plassen foran teltet også står på det flate (målt i kartet).
  origin: [-144 + 8 * Math.cos(-1.906), 670 - 8 * Math.sin(-1.906)] as [number, number],
  rotation: -1.906,
  ground: 17.4,
  tent: { x0: -40, x1: 40, z0: -20, z1: 20, eave: 12, ridge: 17.8 },
};
/** Løftet litt over kartets bakke, så dekket og gulvet ikke flimrer mot den. */
const LIFT = 0.06;
const toWorldM = new THREE.Matrix4().compose(
  new THREE.Vector3(SITE.origin[0], SITE.ground + LIFT, SITE.origin[1]),
  new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), SITE.rotation),
  new THREE.Vector3(1, 1, 1),
);
/** Fra teltets koordinater (x mot scenen, z på tvers, y over banen) til verden. */
export function dalToWorld(x: number, y: number, z: number, out = new THREE.Vector3()) {
  return out.set(x, y, z).applyMatrix4(toWorldM);
}
const toLocalM = toWorldM.clone().invert();
/** Fra verden til teltets koordinater (for å vite om kameraet er inne i teltet). */
export function worldToDal(v: THREE.Vector3, out = new THREE.Vector3()) {
  return out.copy(v).applyMatrix4(toLocalM);
}
/** Teltets omriss i verdenskoordinater (for lokalvelgeren). */
export function tentPolyWorld(): [number, number][] {
  const t = SITE.tent;
  return [
    [t.x0, t.z0],
    [t.x1, t.z0],
    [t.x1, t.z1],
    [t.x0, t.z1],
  ].map(([x, z]) => {
    const v = dalToWorld(x, 0, z);
    return [v.x, v.z] as [number, number];
  });
}

type Cyl = [number, number, number, number, number];

/** Fagverk: gitter med diagonaler (alfa), til søyler og sperrer inne i teltet. */
function trussTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 64, 256);
  g.strokeStyle = '#ffffff';
  g.lineWidth = 6;
  g.strokeRect(3, -4, 58, 264);
  g.lineWidth = 4;
  for (let y = 0; y < 256; y += 64) {
    g.beginPath();
    g.moveTo(3, y);
    g.lineTo(61, y + 32);
    g.lineTo(3, y + 64);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function buildDodensDal() {
  let signRef: THREE.Object3D | null = null;
  const G = new THREE.Group();
  G.name = 'dodensdal';
  G.position.set(SITE.origin[0], SITE.ground + LIFT, SITE.origin[1]);
  G.rotation.y = SITE.rotation;
  const T = SITE.tent;
  const boxes = new Map<THREE.Material, Box[]>();
  const cyls = new Map<THREE.Material, Cyl[]>();
  const box = (m: THREE.Material, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number) => {
    const l = boxes.get(m) ?? [];
    l.push([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.abs(x1 - x0), y1 - y0, Math.abs(z1 - z0)]);
    boxes.set(m, l);
  };
  const cyl = (m: THREE.Material, x: number, z: number, r: number, y0: number, y1: number) => {
    const l = cyls.get(m) ?? [];
    l.push([x, (y0 + y1) / 2, z, r, y1 - y0]);
    cyls.set(m, l);
  };
  const M = {
    pvc: new THREE.MeshStandardMaterial({ color: '#161618', roughness: 0.55, metalness: 0.05 }),
    roof: new THREE.MeshStandardMaterial({ color: '#c3c7cc', roughness: 0.6, side: THREE.DoubleSide }),
    alu: new THREE.MeshStandardMaterial({ color: '#a9adb2', roughness: 0.35, metalness: 0.7 }),
    cover: new THREE.MeshStandardMaterial({ color: '#141416', roughness: 0.9 }),
    blue: new THREE.MeshStandardMaterial({ color: '#2b7fd1', roughness: 0.5 }),
    white: new THREE.MeshStandardMaterial({ color: '#eef1f4', roughness: 0.5 }),
    grey: new THREE.MeshStandardMaterial({ color: '#b5b9be', roughness: 0.5 }),
    red: new THREE.MeshStandardMaterial({ color: '#c8202b', roughness: 0.6 }),
    fence: new THREE.MeshStandardMaterial({ color: '#1b1c1e', roughness: 0.9, transparent: true, opacity: 0.85 }),
    lamp: glow(new THREE.MeshStandardMaterial({ color: '#fff6e6', emissive: '#ffe9c4' }), 0.4, 2.2),
  };

  // ---------- teltet ----------
  const { x0, x1, z0, z1, eave, ridge } = T;
  box(M.pvc, x0, z0 - 0.15, x1, z0, 0, eave); // langveggene
  box(M.pvc, x0, z1, x1, z1 + 0.15, 0, eave);
  box(M.pvc, x1, z0, x1 + 0.15, z1, 0, eave); // bakveggen
  // gavlen med fem porter: stolper, overkant og oppknytte forheng
  const bays = 5;
  const bw = (z1 - z0) / bays;
  for (let b = 0; b <= bays; b++) box(M.alu, x0 - 0.3, z0 + b * bw - 0.15, x0, z0 + b * bw + 0.15, 0, eave);
  box(M.pvc, x0 - 0.15, z0, x0, z1, 5.4, eave);
  for (let b = 0; b < bays; b++) {
    const za = z0 + b * bw;
    box(M.pvc, x0 - 0.12, za + 0.15, x0, za + 0.75, 0.6, 5.4);
    box(M.pvc, x0 - 0.12, za + bw - 0.75, x0, za + bw - 0.15, 0.6, 5.4);
    cyl(M.alu, x0 - 0.2, za + 0.45, 0.05, 2.6, 2.75);
    cyl(M.alu, x0 - 0.2, za + bw - 0.45, 0.05, 2.6, 2.75);
  }
  // gavltrekantene
  for (const [x, dir] of [
    [x0, -1],
    [x1, 1],
  ] as const) {
    const s = new THREE.Shape([new THREE.Vector2(z0, eave), new THREE.Vector2(z1, eave), new THREE.Vector2(0, ridge)]);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.15, bevelEnabled: false });
    g.rotateY(Math.PI / 2);
    const m = new THREE.Mesh(g, M.pvc);
    m.position.set(x + (dir < 0 ? -0.15 : 0), 0, 0);
    m.castShadow = m.receiveShadow = true;
    G.add(m);
  }
  // taket: to lyse flater med mørke sperrer over hver stolpe (hver 5. meter)
  {
    const half = z1 - z0;
    const slope = Math.hypot(half / 2, ridge - eave);
    const pitch = Math.atan2(ridge - eave, half / 2);
    for (const side of [-1, 1]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 + 1.2, 0.08, slope + 0.6), [M.roof, M.roof, M.roof, M.pvc, M.roof, M.roof]);
      r.position.set((x0 + x1) / 2, (eave + ridge) / 2 + 0.05, (side * half) / 4);
      r.rotation.x = side * pitch;
      r.castShadow = r.receiveShadow = true;
      G.add(r);
      for (let x = x0; x <= x1 + 0.01; x += 5) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, slope + 0.6), M.pvc);
        b.position.set(x, (eave + ridge) / 2 + 0.15, (side * half) / 4);
        b.rotation.x = side * pitch;
        G.add(b);
      }
    }
    // stolper langs sidene
    for (let x = x0; x <= x1 + 0.01; x += 5) {
      box(M.alu, x - 0.12, z0 - 0.45, x + 0.12, z0 - 0.15, 0, eave + 0.1);
      box(M.alu, x - 0.12, z1 + 0.15, x + 0.12, z1 + 0.45, 0, eave + 0.1);
    }
    // lyskastere på gavlen
    for (const z of [-12, 0, 12]) box(M.lamp, x0 - 0.5, z - 0.25, x0 - 0.2, z + 0.25, eave + 0.6, eave + 0.95);
  }

  // ---------- fagverk inne i teltet (synes gjennom portene) ----------
  {
    const tt = trussTexture();
    const truss = new THREE.MeshStandardMaterial({ color: '#8f959b', map: tt, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.4, metalness: 0.6 });
    const slope = Math.hypot((z1 - z0) / 2, ridge - eave);
    const pitch = Math.atan2(ridge - eave, (z1 - z0) / 2);
    const colGeo = new THREE.BoxGeometry(0.5, eave - 0.2, 0.7);
    const rafGeo = new THREE.BoxGeometry(0.5, 0.9, slope);
    for (let x = x0 + 5; x <= x1 - 4.99; x += 5) {
      for (const side of [-1, 1]) {
        const col = new THREE.Mesh(colGeo, truss);
        col.position.set(x, (eave - 0.2) / 2, side * (z1 - 0.7));
        G.add(col);
        const raf = new THREE.Mesh(rafGeo, truss);
        raf.position.set(x, (eave + ridge) / 2 - 0.75, (side * (z1 - z0)) / 4);
        raf.rotation.x = side * pitch;
        G.add(raf);
      }
    }
    // langsgående fagverk ved mønet og takfoten
    for (const [z, y] of [
      [0, ridge - 1.1],
      [z0 + 1.2, eave - 0.2],
      [z1 - 1.2, eave - 0.2],
    ]) {
      const lg = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 - 1, 0.7, 0.5), truss);
      lg.position.set((x0 + x1) / 2, y, z);
      G.add(lg);
    }
  }

  // ---------- uteområdet foran teltet, etter områdekartet for UKA-25 ----------
  // Kartet er skjematisk; målene er tatt fra det med teltets bredde (40 m) som målestokk. Sett fra
  // inngangen: bar, mat og førstehjelp langs venstre gjerde, HC-WC og WC til høyre, merch på skrå ved det
  // skrå gjerdet, og inngangstrakten nede til venstre med eget VIP-felt. Fra portene går sperregjerder opp
  // bakken til Høgskoleringen, og køen står langs veien på den andre siden.
  const ground: { obj: THREE.Object3D; sink: number }[] = []; // settes på kartets bakke (placeOnGround)
  {
    const PL = {
      front: -78, // gjerdet mot inngangen
      gate: -92, // portene ytterst i trakten
      zl: -20.3, // venstre og høyre gjerde, i flukt med teltets langvegger
      zr: 20.3,
      vipOut: -18.3, // VIP-feltet: mellom vipOut og vip
      vip: -12.8,
      gen: 1.3, // vanlig inngang: mellom vip og gen
      diag: [-58, 13.6] as const, // det skrå gjerdet: fra (−58, zr) til (front, 13,6)
    };
    // Høgskoleringen (midtlinjen, målt i kartet over omgivelsene), [x, z] i teltets koordinater
    const ROAD: [number, number][] = [
      [-129, -40],
      [-128.8, -30],
      [-128.3, -20],
      [-127.3, -10],
      [-125, 0],
      [-120, 10],
      [-112.3, 20],
      [-104, 30],
    ];
    const roadX = (z: number) => {
      for (let i = 0; i + 1 < ROAD.length; i++) {
        const [xa, za] = ROAD[i];
        const [xb, zb] = ROAD[i + 1];
        if (z >= za && z <= zb) return xa + ((xb - xa) * (z - za)) / (zb - za);
      }
      return ROAD[0][0];
    };

    // svart dekke over plassen og inngangstrakten
    {
      const pts: [number, number][] = [
        [x0, PL.zl],
        [PL.front, PL.zl],
        [PL.front, PL.vipOut],
        [PL.gate, PL.vipOut],
        [PL.gate, PL.gen],
        [PL.front, PL.gen],
        [PL.front, PL.diag[1]],
        [PL.diag[0], PL.zr],
        [x0, PL.zr],
      ];
      const geo = new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z))));
      geo.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(geo, M.cover);
      m.position.y = 0.02;
      m.receiveShadow = true;
      G.add(m);
    }

    // byggegjerder med svart duk rundt plassen og trakten
    const fenceRun = (pts: [number, number][], h = 2.0) => {
      for (let i = 0; i + 1 < pts.length; i++) {
        const [ax, az] = pts[i];
        const [bx, bz] = pts[i + 1];
        const len = Math.hypot(bx - ax, bz - az);
        const m = new THREE.Mesh(new THREE.BoxGeometry(len, h, 0.05), M.fence);
        m.position.set((ax + bx) / 2, h / 2, (az + bz) / 2);
        m.rotation.y = Math.atan2(-(bz - az), bx - ax);
        G.add(m);
        const n = Math.max(1, Math.round(len / 3.5));
        for (let k = i === 0 ? 0 : 1; k <= n; k++) cyl(M.alu, ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, 0.035, 0, h + 0.05);
      }
    };
    fenceRun([
      [x0 - 0.5, PL.zl],
      [PL.front, PL.zl],
      [PL.front, PL.vipOut],
      [PL.gate, PL.vipOut],
    ]);
    fenceRun([
      [x0 - 0.5, PL.zr],
      [PL.diag[0], PL.zr],
      [PL.front, PL.diag[1]],
      [PL.front, PL.gen],
      [PL.gate, PL.gen],
    ]);
    fenceRun([
      [-76, PL.vip],
      [PL.gate, PL.vip],
    ]); // skillet mot VIP-feltet

    // skilt i kartets stil: oransje med tykk mørk ramme og mørk tekst, eventuelt med kors eller rullestol
    const signMat = (text: string, w: number, h: number, icon: '' | 'kors' | 'rullestol' = '') => {
      const W = 1024;
      const H = Math.round((W * h) / w);
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const g = c.getContext('2d')!;
      g.fillStyle = '#f2a541';
      g.fillRect(0, 0, W, H);
      const b = Math.max(12, H * 0.09);
      g.strokeStyle = g.fillStyle = '#1d1d20';
      g.lineWidth = b;
      g.strokeRect(b / 2, b / 2, W - b, H - b);
      let fs = H * 0.56;
      const font = () => `800 ${Math.round(fs)}px "Helvetica Neue", Arial, sans-serif`;
      g.font = font();
      const iw = icon ? H * 0.5 : 0; // ikonets bredde
      const gap = icon ? H * 0.15 : 0;
      const maxW = W - 3 * b - iw - gap;
      if (g.measureText(text).width > maxW) {
        fs *= maxW / g.measureText(text).width;
        g.font = font();
      }
      const tw = g.measureText(text).width;
      const left = W / 2 - (tw + iw + gap) / 2;
      const textX = icon === 'rullestol' ? left + iw + gap : left;
      const iconX = icon === 'rullestol' ? left : left + tw + gap; // ikonets venstre kant
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillText(text, textX, H / 2 + fs * 0.05);
      const cx = iconX + iw / 2;
      const cy = H / 2;
      const a = iw / 2;
      if (icon === 'kors') {
        const t = a * 0.36;
        g.fillRect(cx - a, cy - t, 2 * a, 2 * t);
        g.fillRect(cx - t, cy - a, 2 * t, 2 * a);
      } else if (icon === 'rullestol') {
        g.lineWidth = a * 0.2;
        g.lineCap = g.lineJoin = 'round';
        g.beginPath();
        g.arc(cx - a * 0.05, cy - a * 0.82, a * 0.15, 0, Math.PI * 2);
        g.fill();
        g.beginPath();
        g.moveTo(cx - a * 0.2, cy - a * 0.55);
        g.lineTo(cx - a * 0.2, cy + a * 0.05);
        g.lineTo(cx + a * 0.45, cy + a * 0.05);
        g.lineTo(cx + a * 0.75, cy + a * 0.7);
        g.moveTo(cx - a * 0.2, cy - a * 0.3);
        g.lineTo(cx + a * 0.3, cy - a * 0.3);
        g.stroke();
        g.beginPath();
        g.arc(cx - a * 0.15, cy + a * 0.35, a * 0.55, -0.35 * Math.PI, 0.95 * Math.PI);
        g.stroke();
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      return glow(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, emissive: '#ffffff', emissiveMap: tex }), 0.06, 0.55);
    };
    /** Skilt med tekst på begge sider, sentrert i (0, y, 0) og vendt mot ±z. */
    const board = (parent: THREE.Object3D, text: string, w: number, h: number, y: number, icon: '' | 'kors' | 'rullestol' = '', both = true) => {
      const mat = signMat(text, w, h, icon);
      const back = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, h + 0.1, 0.08), M.pvc);
      back.position.y = y;
      back.castShadow = true;
      parent.add(back);
      for (const s of both ? [1, -1] : [1]) {
        const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
        p.position.set(0, y, s * 0.045);
        if (s < 0) p.rotation.y = Math.PI;
        parent.add(p);
      }
    };
    /** Frittstående skilt på to stolper, vendt mot +z før `yaw`. */
    const postSign = (x: number, z: number, yaw: number, text: string, w: number, icon: '' | 'kors' | 'rullestol' = '') => {
      const S = new THREE.Group();
      for (const s of [-1, 1]) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.4, 8), M.alu);
        p.position.set(s * (w / 2 - 0.15), 1.7, 0);
        S.add(p);
      }
      board(S, text, w, 0.8, 2.95, icon);
      S.position.set(x, 0, z);
      S.rotation.y = yaw;
      G.add(S);
      return S;
    };

    // boder med disk mot plassen: bredde langs lokal x, fronten mot +z, skilt på taket over disken
    const boothMat = new THREE.MeshStandardMaterial({ color: '#2a2b30', roughness: 0.8 });
    const wood = new THREE.MeshStandardMaterial({ color: '#7a5434', roughness: 0.6 });
    const booth = (x: number, z: number, yaw: number, w: number, d: number, label: string, icon: '' | 'kors' = '') => {
      const B = new THREE.Group();
      const h = 3.0;
      const add = (sx: number, sy: number, sz: number, mat: THREE.Material, px: number, py: number, pz: number) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
        m.position.set(px, py, pz);
        m.castShadow = m.receiveShadow = true;
        B.add(m);
      };
      add(w, h, 0.1, boothMat, 0, h / 2, -d / 2 + 0.05); // bakvegg
      for (const s of [-1, 1]) add(0.1, h, d, boothMat, s * (w / 2 - 0.05), h / 2, 0); // sidevegger
      add(w + 0.3, 0.12, d + 0.5, boothMat, 0, h + 0.06, 0.15); // tak med utstikk over disken
      add(w - 0.2, 0.6, 0.1, boothMat, 0, h - 0.3, d / 2 - 0.05); // overkarm
      add(w - 0.2, 1.05, 0.5, boothMat, 0, 0.525, d / 2 - 0.3); // disk
      add(w - 0.1, 0.05, 0.62, wood, 0, 1.075, d / 2 - 0.27);
      add(w - 0.4, 1.7, 0.45, wood, 0, 0.85, -d / 2 + 0.35); // hyller bak
      add(w - 0.4, 0.05, 0.08, M.lamp, 0, h - 0.63, d / 2 - 0.2); // lys over disken
      const S = new THREE.Group();
      board(S, label, Math.min(w - 0.4, 7), 0.95, 0, icon, false);
      S.position.set(0, h + 0.62, d / 2 - 0.1);
      B.add(S);
      B.position.set(x, 0, z);
      B.rotation.y = yaw;
      G.add(B);
    };
    // langs venstre gjerde: bar, mat og førstehjelp (fronten mot plassen, +z)
    booth(-47.45, -17.6, 0, 7.7, 4.6, 'BAR');
    booth(-56.2, -17.6, 0, 7.6, 4.6, 'MAT');
    booth(-66.8, -17.6, 0, 11.4, 4.6, 'FØRSTEHJELP', 'kors');
    // merch på skrå, med fronten mot midten av plassen
    booth(-66.5, 8.6, Math.atan2(115, -85), 8, 4.4, 'MERCH');

    // HC-WC nærmest teltet og WC under, med dørene ut mot gangene
    const door = new THREE.MeshStandardMaterial({ color: '#1d5596', roughness: 0.5 });
    const toilet = (x: number, z: number, s: number, face: 1 | -1) => {
      const h = s > 1.5 ? 2.35 : 2.2;
      box(M.blue, x - s / 2, z - s / 2, x + s / 2, z + s / 2, 0, h);
      box(M.white, x - s / 2 - 0.05, z - s / 2 - 0.05, x + s / 2 + 0.05, z + s / 2 + 0.05, h, h + 0.12);
      const fx = x + (face * s) / 2;
      box(door, fx - 0.02, z - s * 0.3, fx + 0.02, z + s * 0.3, 0.06, 1.98);
    };
    for (let i = 0; i < 4; i++) toilet(-46.9, 10.7 + i * 2.05, 1.9, -1);
    for (let i = 0; i < 9; i++) {
      toilet(-52.75, 7.4 + i * 1.2, 1.1, 1);
      toilet(-53.9, 7.4 + i * 1.2, 1.1, -1);
    }
    postSign(-46.9, 9.3, Math.PI, 'WC', 2.4, 'rullestol');
    postSign(-53.3, 6.3, Math.PI, 'WC', 2.0);

    // portene ytterst i trakten: fagverksportal med banner over VIP-feltet og den vanlige inngangen
    {
      const gx = PL.gate;
      const top = 5.4;
      const zA = PL.vipOut - 0.25;
      const zB = PL.gen + 0.25;
      for (const z of [zA, PL.vip, zB]) box(M.alu, gx - 0.22, z - 0.22, gx + 0.22, z + 0.22, 0, top);
      box(M.alu, gx - 0.3, zA - 0.3, gx + 0.3, zB + 0.3, top - 0.5, top);
      for (const [za, zb, text] of [
        [PL.vipOut, PL.vip, 'INNGANG VIP'],
        [PL.vip, PL.gen, 'INNGANG'],
      ] as const) {
        const S = new THREE.Group();
        board(S, text, zb - za - 0.7, 1.05, 0);
        S.position.set(gx, top - 1.15, (za + zb) / 2);
        S.rotation.y = -Math.PI / 2; // forsiden ut mot veien (−x), baksiden mot plassen
        G.add(S);
      }
      // billettskannere midt i hvert løp
      for (const z of [(PL.vipOut + PL.vip) / 2, -11.05, -7.55, -4.05, -0.55]) {
        box(M.pvc, gx + 1.6, z - 0.2, gx + 2.0, z + 0.2, 0, 1.1);
        box(M.lamp, gx + 1.62, z - 0.16, gx + 1.98, z + 0.16, 1.1, 1.14);
      }
    }

    // sperregjerder (kugjerder): løpene innenfor portene, løpene opp til veien og køen langs Høgskoleringen
    const bars: { x: number; z: number; yaw: number; len: number; y: number; onGround: boolean }[] = [];
    const barrierRun = (pts: [number, number][], onGround: boolean) => {
      for (let i = 0; i + 1 < pts.length; i++) {
        const [ax, az] = pts[i];
        const [bx, bz] = pts[i + 1];
        const len = Math.hypot(bx - ax, bz - az);
        const n = Math.max(1, Math.round(len / 2.3));
        for (let k = 0; k < n; k++) {
          const t = (k + 0.5) / n;
          bars.push({ x: ax + (bx - ax) * t, z: az + (bz - az) * t, yaw: Math.atan2(-(bz - az), bx - ax), len: len / n, y: 0, onGround });
        }
      }
    };
    for (const z of [-9.3, -5.8, -2.3]) barrierRun([[PL.gate, z], [PL.gate + 4, z]], false);
    for (const z of [PL.vipOut, PL.vip, PL.gen]) barrierRun([[PL.gate - 0.4, z], [roadX(z) + 9, z]], true);
    // køen: to rader på den andre siden av veien, med åpning i enden mot inngangen
    {
      const side = (off: number) => {
        const pts: [number, number][] = [];
        for (let i = 0; i < ROAD.length; i++) {
          const [x, z] = ROAD[i];
          if (z < -12 || z > 30) continue;
          const [xa, za] = ROAD[Math.max(0, i - 1)];
          const [xb, zb] = ROAD[Math.min(ROAD.length - 1, i + 1)];
          const l = Math.hypot(xb - xa, zb - za);
          const nx = -(zb - za) / l; // normalen bort fra teltet (−x)
          const nz = (xb - xa) / l;
          pts.push([x + nx * off, z + nz * off]);
        }
        return pts;
      };
      const inner = side(8);
      const outer = side(11);
      barrierRun(inner, true);
      barrierRun(outer, true);
      barrierRun([inner[inner.length - 1], outer[outer.length - 1]], true); // stengt i den bortre enden
      const [qx, qz] = inner[0];
      ground.push({ obj: postSign(qx - 1.5, qz - 1.2, Math.PI / 2 + 0.25, 'KØ', 1.6), sink: 0.15 });
    }
    // kugjerde: galvanisert ramme med tette spiler (alfa)
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const g2 = c.getContext('2d')!;
    g2.strokeStyle = '#ffffff';
    g2.lineWidth = 7;
    g2.strokeRect(6, 8, 244, 104);
    g2.lineWidth = 3;
    for (let x = 22; x < 244; x += 14) {
      g2.beginPath();
      g2.moveTo(x, 10);
      g2.lineTo(x, 110);
      g2.stroke();
    }
    g2.lineWidth = 5;
    g2.beginPath();
    g2.moveTo(20, 112);
    g2.lineTo(8, 128);
    g2.moveTo(236, 112);
    g2.lineTo(248, 128); // føtter
    g2.stroke();
    const btex = new THREE.CanvasTexture(c);
    const bmat = new THREE.MeshStandardMaterial({ color: '#c3c8cd', map: btex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.4, metalness: 0.6 });
    const bgeo = new THREE.PlaneGeometry(1, 1.2);
    bgeo.translate(0, 0.6, 0);
    const barrierMesh = new THREE.InstancedMesh(bgeo, bmat, bars.length);
    barrierMesh.castShadow = true;
    const setBars = () => {
      const m4 = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const up = new THREE.Vector3(0, 1, 0);
      bars.forEach((b, i) => barrierMesh.setMatrixAt(i, m4.compose(new THREE.Vector3(b.x, b.y, b.z), q.setFromAxisAngle(up, b.yaw), new THREE.Vector3(b.len, 1, 1))));
      barrierMesh.instanceMatrix.needsUpdate = true;
      barrierMesh.computeBoundingSphere();
    };
    setBars();
    G.add(barrierMesh);
    barrierMesh.userData.place = (heightAt: (x: number, z: number) => number | null) => {
      const w = new THREE.Vector3();
      for (const b of bars) {
        if (!b.onGround) continue;
        dalToWorld(b.x, 0, b.z, w);
        const h = heightAt(w.x, w.z);
        if (h !== null) b.y = h - (SITE.ground + LIFT) - 0.05;
      }
      setBars();
    };
    ground.push({ obj: barrierMesh, sink: 0 });
  }
  // lysmast og rød container
  cyl(M.alu, -46, 28, 0.18, 0, 18);
  box(M.alu, -46.9, 27.9, -45.1, 28.1, 17.6, 17.75);
  box(M.lamp, -46.8, 27.7, -46.3, 28.3, 17.3, 17.6);
  box(M.lamp, -45.7, 27.7, -45.2, 28.3, 17.3, 17.6);
  box(M.red, -44, 21.5, -38.5, 24, 0, 2.6);
  // ---------- UKA-skiltet i skråningen bak toalettene (høyre side sett fra inngangen) ----------
  // Bokstavene etter UKA-logoen (målt i logofila, 2000 × 561 piksler): bred U med smal spalte og rund
  // bunn, K med skrå armer som møtes i en spiss, og Λ. Tykke, frittstående bokstaver på et lavt fundament.
  {
    const H = 3.4; // bokstavhøyde (m)
    const DEPTH = 0.7;
    const s = H / 561;
    const P = (x: number, y: number) => new THREE.Vector2((x - 1000) * s, (561 - y) * s);
    const arc = (cx: number, cy: number, r: number, a0: number, a1: number, n = 24) =>
      Array.from({ length: n + 1 }, (_, i) => {
        const a = a0 + ((a1 - a0) * i) / n;
        return P(cx + r * Math.cos(a), cy + r * Math.sin(a));
      });
    const shapes = [
      // U: øvre rektangel, halvsirkel under, og spalten ovenfra med rund bunn
      new THREE.Shape([P(0, 0), P(244, 0), ...arc(274, 250, 30, Math.PI, 0, 10), P(304, 0), P(549, 0), ...arc(274.5, 280, 274.5, 0, Math.PI, 40)]),
      // K
      new THREE.Shape([P(609, 0), P(855, 0), P(855, 185), P(968, 0), P(1229, 0), P(1062, 280), P(1229, 561), P(968, 561), P(855, 376), P(855, 561), P(609, 561)]),
      // Λ
      new THREE.Shape([P(1454, 0), P(1805, 0), P(2000, 561), P(1724, 561), P(1629, 282), P(1535, 561), P(1259, 561)]),
    ];
    const red = glow(new THREE.MeshStandardMaterial({ color: '#9a1a16', emissive: '#c8141c', roughness: 0.55 }), 0.03, 0.55);
    const sign = new THREE.Group();
    for (const sh of shapes) {
      const geo = new THREE.ExtrudeGeometry(sh, { depth: DEPTH, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 1, curveSegments: 24 });
      const m = new THREE.Mesh(geo, red);
      m.position.set(0, 0.45, -DEPTH / 2);
      m.castShadow = m.receiveShadow = true;
      sign.add(m);
    }
    // lavt, mørkt fundament under bokstavene, og lyskastere i bakken foran
    const W = 2000 * s;
    const base = new THREE.Mesh(new THREE.BoxGeometry(W + 0.4, 4, DEPTH + 0.4), M.cover);
    base.position.set(0, -1.6, 0); // går dypt ned i skråningen, så det ikke svever på nedsiden
    sign.add(base);
    sign.position.set(SIGN.x, 0, SIGN.z); // høyden settes fra kartet (placeOnGround)
    signRef = sign;
    sign.rotation.y = SIGN.yaw; // mot plassen og inngangen
    G.add(sign);
    // lyskasterne står i bakken nedenfor skiltet, hver på sin egen høyde (skråningen faller bort foran det)
    const up = new THREE.Vector3(0, 1, 0);
    for (let x = -W / 2 + 0.8; x <= W / 2 - 0.5; x += 2.2) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.25, 0.3), M.lamp);
      lamp.position.copy(new THREE.Vector3(x, 0, DEPTH / 2 + 1.4).applyAxisAngle(up, SIGN.yaw).add(sign.position));
      lamp.rotation.set(-0.6, SIGN.yaw, 0, 'YXZ'); // vippet opp mot bokstavene
      G.add(lamp);
      ground.push({ obj: lamp, sink: -0.1 });
    }
  }

  // ---------- lys utenfor teltet (om kvelden) ----------
  {
    // lysslynger (festoon) over plassen foran teltet, mellom master
    const bulbs: [number, number, number, number, number][] = [];
    const wire = new THREE.MeshStandardMaterial({ color: '#111', roughness: 0.6 });
    // mastene står langs gjerdene, i mellomrommene mellom bodene og WC-ene
    const L: [number, number][] = [
      [-42.2, -19.7],
      [-51.85, -19.7],
      [-60.55, -19.7],
    ];
    const R: [number, number][] = [
      [-42.2, 19.7],
      [-50.3, 19.7],
      [-60.5, 18.9],
    ];
    for (const [mx, mz] of [...L, ...R]) cyl(M.alu, mx, mz, 0.08, 0, 6.5);
    const strings: [[number, number], [number, number]][] = [
      [L[0], R[1]],
      [L[1], R[0]],
      [L[1], R[2]],
      [L[2], R[1]],
      [L[0], R[0]],
      [L[2], R[2]],
    ];
    for (const [[ax, az], [bx, bz]] of strings) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 24; i++) {
        const t = i / 24;
        const y = 6.3 - 1.6 * Math.sin(Math.PI * t); // henger ned på midten
        pts.push(new THREE.Vector3(ax + (bx - ax) * t, y, az + (bz - az) * t));
        if (i > 0 && i < 24) bulbs.push([ax + (bx - ax) * t, y - 0.12, az + (bz - az) * t, 0.09, 0.14]);
      }
      G.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.012, 4), wire));
    }
    G.add(instCyl(bulbs, glow(new THREE.MeshStandardMaterial({ color: '#fff3d6', emissive: '#ffcf7a', roughness: 0.4 }), 0.1, 3.0), 8));
    // LED-list langs takfoten utenpå teltet
    const strip = glow(new THREE.MeshStandardMaterial({ color: '#220018', emissive: '#ff2fa8', roughness: 0.5 }), 0, 1.8);
    for (const sd of [-1, 1]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.08, 0.06), strip);
      m.position.set(0, eave - 0.05, sd * (z1 + 0.15));
      G.add(m);
    }
  }

  for (const [m, l] of boxes) G.add(instBoxes(l, m));
  for (const [m, l] of cyls) G.add(instCyl(l, m, 16));


  // ---------- inne i teltet (vises i røntgen når Dødens dal er valgt) ----------
  const I = new THREE.Group();
  I.name = 'dodensdal-inne';
  const ib = new Map<THREE.Material, Box[]>();
  const ic = new Map<THREE.Material, Cyl[]>();
  const ibox = (m: THREE.Material, xa: number, za: number, xb: number, zb: number, ya: number, yb: number) => {
    const l = ib.get(m) ?? [];
    l.push([(xa + xb) / 2, (ya + yb) / 2, (za + zb) / 2, Math.abs(xb - xa), yb - ya, Math.abs(zb - za)]);
    ib.set(m, l);
  };
  const floorMat = new THREE.MeshStandardMaterial({ color: '#141416', roughness: 0.85 });
  const black = new THREE.MeshStandardMaterial({ color: '#111113', roughness: 0.6 });
  const drape = new THREE.MeshStandardMaterial({ color: '#0b0b0d', roughness: 1 });
  const barrier = new THREE.MeshStandardMaterial({ color: '#d9dcdf', roughness: 0.4, metalness: 0.5 });
  const barWood = new THREE.MeshStandardMaterial({ color: '#4a2f22', roughness: 0.5 });
  // svart gulv i hele teltet
  ibox(floorMat, x0 + 0.2, z0 + 0.2, x1 - 0.2, z1 - 0.2, 0, 0.03);
  // grunn scene i bakenden
  const sx0 = 31.4;
  const sx1 = 38.9;
  const sz = 9.0;
  ibox(black, sx0, -sz, sx1, sz, 0, 1.6);
  // line arrayene henger mellom LED-veggen og sideskjermene, over scenens hjørner
  const paZ = 8.6;
  const sideZ = 14.6;
  // svarte draperier langs hele bakveggen og brede maskeringsflater på hver side av scenen (bak
  // sideskjermene), opp mot taket
  {
    const drapeDS = drape.clone();
    drapeDS.side = THREE.DoubleSide;
    const roofY = (z: number) => ridge - ((ridge - eave) * Math.abs(z)) / ((z1 - z0) / 2) - 0.3;
    const sheet = (pts: [number, number][], x: number) => {
      const m = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(pts.map(([u, v]) => new THREE.Vector2(u, v)))), drapeDS);
      m.rotation.y = -Math.PI / 2; // (u, v) → (z, y), flaten vender mot salen
      m.position.x = x;
      I.add(m);
    };
    const zb = z1 - 0.25;
    sheet([[-zb, 0], [zb, 0], [zb, roofY(zb)], [0, ridge - 0.6], [-zb, roofY(zb)]], 39.55);
    for (const s of [-1, 1]) {
      const za = s * 10.2;
      const zw = s * (z1 - 0.3);
      sheet([[za, 0], [zw, 0], [zw, roofY(zw)], [za, roofY(za)]], 37.0);
    }
  }
  // bass på gulvet foran scenen, under line arrayene
  for (const z of [-paZ, paZ]) ibox(black, sx0 - 1.4, z - 1.1, sx0 + 0.2, z + 1.1, 0, 1.2);
  // frontgjerde, miksebu midt i salen og to barer langs sideveggene
  ibox(barrier, 29.6, -sz - 2, 29.75, sz + 2, 0, 1.15);
  ibox(black, -6, -3.2, 0, 3.2, 0, 1.0);
  ibox(black, -5.6, -2.6, -4.6, 2.6, 1.0, 2.0);
  for (const s of [-1, 1]) {
    const zc = s * 18.4;
    ibox(barWood, -30, zc - 0.4, -8, zc + 0.4, 0, 1.08);
    ibox(black, -30, zc - 0.45, -8, zc + 0.45, 1.08, 1.12);
  }
  for (const [m, l] of ib) I.add(instBoxes(l, m));
  for (const [m, l] of ic) I.add(instCyl(l, m, 16));
  const leds: THREE.MeshStandardMaterial[] = [];
  const led = () => {
    const m = ledLogoMaterial(128, 72, 1.0, 1.3);
    leds.push(m);
    return m;
  };
  // LED-vegg bak scenen og rette sideskjermer midt på maskeringen, med visuals (samme diodeoppløsning, så
  // de deler skyggelegger)
  {
    const W = 12.8;
    const H = 7.2;
    const yc = 1.6 + 0.7 + H / 2;
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(W, H), led());
    wall.rotation.y = -Math.PI / 2;
    wall.position.set(39.3, yc, 0);
    I.add(wall);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.15, H + 0.3, W + 0.3), black);
    back.position.set(39.4, yc, 0);
    I.add(back);
    for (const s of [-1, 1]) {
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 3.15), led());
      scr.rotation.y = -Math.PI / 2; // rett mot salen
      scr.position.set(36.8, 6.2, s * sideZ);
      I.add(scr);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.12, 3.35, 5.8), black);
      frame.position.set(36.86, 6.2, s * sideZ);
      I.add(frame);
    }
  }
  // line arrays (lineArray.ts), hengt i motorer fra en bjelke rett under sperrene, én på hver side
  {
    const pitch = Math.atan2(ridge - eave, (z1 - z0) / 2);
    const rafterBottom = (eave + ridge) / 2 - 0.75 - 0.45 * Math.cos(pitch) - Math.tan(pitch) * (paZ - (z1 - z0) / 4);
    const beamY = rafterBottom - 0.22;
    // kassene henger like høyt som i et lavere telt: lengre kjettinger opp til bjelken
    I.add(buildLineArrays([-paZ, paZ].map((z) => ({ x: 31.2, y: beamY, z, yaw: 0 })), { drop: 1.5 + (eave - 8.5) }));
    const beamMat = new THREE.MeshStandardMaterial({ color: '#3b3e42', roughness: 0.4, metalness: 0.7 });
    for (const z of [-paZ, paZ]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.2, 0.2), beamMat);
      beam.position.set(32.5, beamY + 0.1, z);
      I.add(beam);
    }
  }
  // konsertmodus: publikum, lys, røyk og visuals (skjult til den slås på)
  const concert = buildConcert({
    area: { x0: x0 + 3.5, x1: 29.0, z0: z0 + 1.1, z1: z1 - 1.1 },
    exclude: [
      [-31, 17.2, -7, 20], // barene langs sideveggene
      [-31, -20, -7, -17.2],
      [-6.6, -3.8, 0.6, 3.8], // miksebua
    ],
    stage: { x: sx0, y: 1.6, halfZ: sz },
    rigY: eave + 1.1, // trussen over scenen
    // seks rader langs hele salen, hengt rett under sperrene (som på bildet fra teltet)
    rows: {
      x0: x0 + 6,
      x1: 27,
      lines: [-16, -10, -4, 4, 10, 16].map((z) => {
        const pitch = Math.atan2(ridge - eave, (z1 - z0) / 2);
        const rafterBottom = (eave + ridge) / 2 - 0.75 - 0.45 * Math.cos(pitch) - Math.tan(pitch) * (Math.abs(z) - (z1 - z0) / 4);
        return [z, rafterBottom - 0.7] as [number, number];
      }),
    },
    tent: { x0, x1, halfZ: (z1 - z0) / 2, eave, ridge },
    leds,
    max: 6400,
  });
  I.add(concert.group);
  G.add(I);
  /**
   * Setter det som står utenfor banen på kartets bakke: UKA-skiltet i skråningen. `heightAt` gir bakkehøyden i verden (eller null der kartet mangler).
   */
  const placeOnGround = (heightAt: (x: number, z: number) => number | null) => {
    G.updateMatrixWorld(true);
    const w = new THREE.Vector3();
    const put = (o: THREE.Object3D, sink: number) => {
      o.getWorldPosition(w);
      const h = heightAt(w.x, w.z);
      if (h !== null) o.position.y = h - (SITE.ground + LIFT) - sink;
    };
    if (signRef) put(signRef, 0.1);
    for (const { obj, sink } of ground) {
      if (obj.userData.place) obj.userData.place(heightAt);
      else put(obj, sink);
    }
  };
  return { group: G, interior: I, concert, placeOnGround };
}
