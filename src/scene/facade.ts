import * as THREE from 'three';
import type { Point2 } from '../data/types';
import { glow } from './rotunda';

/*
 * Plane fasader med ekte åpninger (samme teknikk som rundbygget):
 *  - veggen er et rutenett med hull der vinduene er, buevinduer får utfylte
 *    sviklefelt over buen,
 *  - hver åpning har smyg, karm, sprosser, glass og et lite rom bak,
 *  - håndmalt patina per fasadeflate (smuss under gesims, sprut over sokkel,
 *    rennestriper under brett, myk skygge rundt åpninger),
 *  - lister, kapper, balusterfelt og ornamenter som geometri.
 * Lokalt system per kant: s langs kanten (m), y opp, d ut fra veggen.
 */

export interface FOpening {
  s: number; // midten langs kanten
  y: number; // midten
  w: number;
  h: number;
  kind: 'rect' | 'arch';
  lit: boolean;
  cols?: number;
  rows?: number;
  transom?: boolean;
  sill?: boolean;
  cap?: boolean;
  balust?: boolean;
}

export interface FEdge {
  a: Point2;
  b: Point2;
  n: Point2; // utovernormal
  openings: FOpening[];
  diamonds?: { s: number; y: number }[];
}

export interface FacadeOpts {
  y0: number; // bunn (under bakken)
  y1: number; // topp (gesims)
  plinthTop: number;
  color: string;
  seed: number;
  plinthColor?: string;
}

const REVEAL = 0.3;
const ROOM = 0.7;

function rng(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Samler trekanter med uv i én geometri. */
class Acc {
  pos: number[] = [];
  uv: number[] = [];
  tri(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, ua: number[], ub: number[], uc: number[]) {
    this.pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    this.uv.push(...ua, ...ub, ...uc);
  }
  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, uv = [0, 0, 1, 1]) {
    const [u0, v0, u1, v1] = uv;
    this.tri(a, b, c, [u0, v0], [u1, v0], [u1, v1]);
    this.tri(a, c, d, [u0, v0], [u1, v1], [u0, v1]);
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeVertexNormals();
    return g;
  }
}

/** Patina for én fasadeflate. */
function patina(len: number, o: FacadeOpts, e: FEdge, R: () => number) {
  const ppm = 40;
  const W = Math.min(2048, Math.max(128, Math.round(len * ppm)));
  const H = Math.round((o.y1 - o.y0) * ppm);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const sx = (s: number) => (s / len) * W;
  const vy = (y: number) => ((o.y1 - y) / (o.y1 - o.y0)) * H;
  const mx = W / len;
  g.fillStyle = o.color;
  g.fillRect(0, 0, W, H);
  // lyse vegger (Lyche) får nøytral skygge i stedet for rødbrun
  const light = parseInt(o.color.slice(1, 3), 16) > 200;
  const dk = light ? '60,56,50' : '25,6,4';
  const cornerW = Math.round((light ? 0.3 : 1.0) * mx);
  for (let i = 0; i < len * 2.5; i++) {
    const x = R() * W;
    const y = R() * H;
    const rr = 30 + R() * 160;
    const dark = R() < 0.55;
    const gr = g.createRadialGradient(x, y, 0, x, y, rr);
    gr.addColorStop(0, dark ? 'rgba(70,10,8,0.10)' : 'rgba(230,120,100,0.07)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x - rr, y - rr, rr * 2, rr * 2);
  }
  let gr = g.createLinearGradient(0, 0, 0, vy(o.y1 - 1.4));
  gr.addColorStop(0, `rgba(${dk},${light ? 0.25 : 0.55})`);
  gr.addColorStop(1, `rgba(${dk},0)`);
  g.fillStyle = gr;
  g.fillRect(0, 0, W, vy(o.y1 - 1.4));
  gr = g.createLinearGradient(0, vy(o.plinthTop + 1.3), 0, vy(o.plinthTop));
  gr.addColorStop(0, 'rgba(30,12,8,0)');
  gr.addColorStop(1, 'rgba(30,12,8,0.3)');
  g.fillStyle = gr;
  g.fillRect(0, vy(o.plinthTop + 1.3), W, vy(o.plinthTop) - vy(o.plinthTop + 1.3));
  // mørkere hjørner (der veggene møtes)
  for (const x of [0, W]) {
    const s = g.createLinearGradient(x, 0, x === 0 ? cornerW : W - cornerW, 0);
    s.addColorStop(0, `rgba(${dk},0.22)`);
    s.addColorStop(1, `rgba(${dk},0)`);
    g.fillStyle = s;
    g.fillRect(x === 0 ? 0 : W - cornerW, 0, cornerW, H);
  }
  for (const op of e.openings) {
    const x = sx(op.s);
    const w = op.w * mx;
    const top = vy(op.y + op.h / 2);
    const bot = vy(op.y - op.h / 2);
    g.save();
    g.shadowColor = 'rgba(20,4,2,0.2)';
    g.shadowBlur = 14;
    g.strokeStyle = 'rgba(20,4,2,0.07)';
    g.lineWidth = 5;
    if (op.kind === 'arch') {
      const rr = w / 2;
      g.beginPath();
      g.moveTo(x - rr - 5, bot);
      g.lineTo(x - rr - 5, top + rr);
      g.arc(x, top + rr, rr + 5, Math.PI, 0);
      g.lineTo(x + rr + 5, bot);
      g.stroke();
    } else g.strokeRect(x - w / 2 - 5, top - 5, w + 10, bot - top + 10);
    g.restore();
  }
  const img = g.getImageData(0, 0, W, H);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (R() - 0.5) * 12;
    img.data[i] += n;
    img.data[i + 1] += n * 0.8;
    img.data[i + 2] += n * 0.8;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function roomTex(lit: boolean) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const wall = g.createLinearGradient(0, 0, 0, 128);
  if (lit) {
    wall.addColorStop(0, '#d98a48');
    wall.addColorStop(0.7, '#b8662f');
    wall.addColorStop(1, '#6a3518');
  } else {
    wall.addColorStop(0, '#2c3238');
    wall.addColorStop(1, '#121519');
  }
  g.fillStyle = wall;
  g.fillRect(0, 0, 128, 128);
  if (lit) {
    const lamp = g.createRadialGradient(64, 18, 2, 64, 30, 70);
    lamp.addColorStop(0, 'rgba(255,236,190,0.95)');
    lamp.addColorStop(1, 'rgba(255,200,130,0)');
    g.fillStyle = lamp;
    g.fillRect(0, 0, 128, 128);
  }
  g.fillStyle = lit ? 'rgba(255,230,190,0.18)' : 'rgba(255,255,255,0.05)';
  g.fillRect(0, 0, 18, 128);
  g.fillRect(110, 0, 18, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

interface Inst {
  pos: THREE.Vector3;
  q: THREE.Quaternion;
  s: THREE.Vector3;
}

export function buildFacades(edges: FEdge[], o: FacadeOpts, bump: THREE.Texture) {
  const G = new THREE.Group();
  const R = rng(o.seed);
  const plinth = new Acc();
  const reveal = new Acc();
  const roomLit = new Acc();
  const roomDark = new Acc();
  const backLit = new Acc();
  const backDark = new Acc();
  const white: Inst[] = [];
  const dark: Inst[] = [];
  const balusters: Inst[] = [];
  const glass: Inst[] = [];
  const up = new THREE.Vector3(0, 1, 0);

  edges.forEach((e, ei) => {
    const [ax, az] = e.a;
    const len = Math.hypot(e.b[0] - ax, e.b[1] - az);
    const ex = (e.b[0] - ax) / len;
    const ez = (e.b[1] - az) / len;
    const [nx, nz] = e.n;
    const W = (s: number, y: number, d = 0) => new THREE.Vector3(ax + ex * s + nx * d, y, az + ez * s + nz * d);
    const yaw = Math.atan2(nx, nz);
    const qYaw = new THREE.Quaternion().setFromAxisAngle(up, yaw);
    // lokal x (etter yaw) = (nz, −nx). Er det motsatt av kantretningen, speiles s.
    const sign = nz * ex - nx * ez > 0 ? 1 : -1;
    const put = (list: Inst[], s: number, y: number, d: number, sx: number, sy: number, sz: number, roll = 0) => {
      const q = qYaw.clone();
      if (roll) q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), roll * sign));
      list.push({ pos: W(s, y, d), q, s: new THREE.Vector3(sx, sy, sz) });
    };
    // vending: (W(s1)−W(s0)) × opp skal peke langs normalen
    const flip = ex * nz - ez * nx < 0;
    const wall = new Acc();
    const tri = (A: Acc, p: THREE.Vector3[], uvs: number[][]) => {
      if (flip) A.tri(p[0], p[2], p[1], uvs[0], uvs[2], uvs[1]);
      else A.tri(p[0], p[1], p[2], uvs[0], uvs[1], uvs[2]);
    };
    const quadW = (A: Acc, s0: number, s1: number, y0: number, y1: number, d: number, uvf: (s: number, y: number) => number[]) => {
      const p = [W(s0, y0, d), W(s1, y0, d), W(s1, y1, d), W(s0, y1, d)];
      tri(A, [p[0], p[1], p[2]], [uvf(s0, y0), uvf(s1, y0), uvf(s1, y1)]);
      tri(A, [p[0], p[2], p[3]], [uvf(s0, y0), uvf(s1, y1), uvf(s0, y1)]);
    };
    const uvWall = (s: number, y: number) => [s / len, (y - o.y0) / (o.y1 - o.y0)];

    // ---------- rutenett med hull ----------
    const holes = e.openings.map((op) => ({ s0: op.s - op.w / 2, s1: op.s + op.w / 2, y0: op.y - op.h / 2, y1: op.y + op.h / 2, op }));
    const sb = new Set<number>([0, len]);
    for (let s = 0.5; s < len; s += 0.5) sb.add(+s.toFixed(4));
    for (const h of holes) {
      sb.add(+h.s0.toFixed(4));
      sb.add(+h.s1.toFixed(4));
    }
    const yb = new Set<number>([o.y0, o.plinthTop, o.y1]);
    for (const h of holes) {
      yb.add(+h.y0.toFixed(4));
      yb.add(+h.y1.toFixed(4));
    }
    const ss = [...sb].filter((s) => s >= 0 && s <= len).sort((a, b) => a - b);
    const ys = [...yb].filter((y) => y >= o.y0 && y <= o.y1).sort((a, b) => a - b);
    for (let i = 0; i < ss.length - 1; i++) {
      for (let j = 0; j < ys.length - 1; j++) {
        const sc = (ss[i] + ss[i + 1]) / 2;
        const yc = (ys[j] + ys[j + 1]) / 2;
        if (holes.some((h) => sc > h.s0 && sc < h.s1 && yc > h.y0 && yc < h.y1)) continue;
        const isP = ys[j + 1] <= o.plinthTop + 1e-6;
        quadW(isP ? plinth : wall, ss[i], ss[i + 1], ys[j], ys[j + 1], isP ? 0.06 : 0, isP ? (s, y) => [s, y] : uvWall);
      }
    }
    // sviklefelt over buene (veggen fyller hjørnene over halvsirkelen)
    for (const h of holes) {
      if (h.op.kind !== 'arch') continue;
      const rr = h.op.w / 2;
      const ys0 = h.y1 - rr;
      const N = 14;
      for (let k = 0; k < N; k++) {
        const a0 = Math.PI - (k / N) * Math.PI;
        const a1 = Math.PI - ((k + 1) / N) * Math.PI;
        const p0s = h.op.s + rr * Math.cos(a0);
        const p0y = ys0 + rr * Math.sin(a0);
        const p1s = h.op.s + rr * Math.cos(a1);
        const p1y = ys0 + rr * Math.sin(a1);
        // trapes fra buen opp til toppen av hullet
        const P = [W(p0s, p0y), W(p1s, p1y), W(p1s, h.y1), W(p0s, h.y1)];
        tri(wall, [P[0], P[1], P[2]], [uvWall(p0s, p0y), uvWall(p1s, p1y), uvWall(p1s, h.y1)]);
        tri(wall, [P[0], P[2], P[3]], [uvWall(p0s, p0y), uvWall(p1s, h.y1), uvWall(p0s, h.y1)]);
      }
    }
    const bmp = bump.clone();
    bmp.repeat.set(len / 1.6, (o.y1 - o.y0) / 1.6);
    bmp.needsUpdate = true;
    const mat = new THREE.MeshStandardMaterial({ map: patina(len, o, e, R), bumpMap: bmp, bumpScale: 1.2, roughness: 0.92 });
    const wm = new THREE.Mesh(wall.geo(), mat);
    wm.castShadow = wm.receiveShadow = true;
    wm.name = `fasade-${ei}`;
    G.add(wm);

    // ---------- åpningene ----------
    for (const op of e.openings) {
      const hw = op.w / 2;
      const hh = op.h / 2;
      const b0 = op.y - hh;
      const t0 = op.y + hh;
      const springY = op.kind === 'arch' ? t0 - hw : t0;
      // smyg: sider, bunn og topp/bue
      const side = (s: number) => {
        const p = [W(s, b0, 0), W(s, b0, -REVEAL), W(s, springY, -REVEAL), W(s, springY, 0)];
        reveal.quad(p[0], p[1], p[2], p[3]);
      };
      side(op.s - hw);
      side(op.s + hw);
      reveal.quad(W(op.s - hw, b0, 0), W(op.s + hw, b0, 0), W(op.s + hw, b0, -REVEAL), W(op.s - hw, b0, -REVEAL));
      if (op.kind === 'arch') {
        const N = 14;
        for (let k = 0; k < N; k++) {
          const a0 = Math.PI - (k / N) * Math.PI;
          const a1 = Math.PI - ((k + 1) / N) * Math.PI;
          const s0 = op.s + hw * Math.cos(a0);
          const y0 = springY + hw * Math.sin(a0);
          const s1 = op.s + hw * Math.cos(a1);
          const y1 = springY + hw * Math.sin(a1);
          reveal.quad(W(s0, y0, 0), W(s1, y1, 0), W(s1, y1, -REVEAL), W(s0, y0, -REVEAL));
          // buet karm: små biter langs buen
          const ang = Math.atan2(y1 - y0, s1 - s0);
          const midS = (s0 + s1) / 2;
          const midY = (y0 + y1) / 2;
          const segL = Math.hypot(s1 - s0, y1 - y0) + 0.01;
          const cx = op.s + (hw + 0.07) * Math.cos((a0 + a1) / 2);
          const cy = springY + (hw + 0.07) * Math.sin((a0 + a1) / 2);
          put(white, cx, cy, 0.035, segL * ((hw + 0.07) / hw), 0.14, 0.07, ang);
          put(white, midS, midY, -0.18, segL, 0.07, 0.08, ang);
        }
      } else {
        reveal.quad(W(op.s - hw, t0, -REVEAL), W(op.s + hw, t0, -REVEAL), W(op.s + hw, t0, 0), W(op.s - hw, t0, 0));
      }
      // rommet bak glasset
      const ex2 = 0.25;
      const z0 = -REVEAL;
      const z1 = -REVEAL - ROOM;
      const A = op.lit ? roomLit : roomDark;
      const sL = op.s - hw - ex2;
      const sR = op.s + hw + ex2;
      const yB = b0 - ex2;
      const yT = t0 + ex2;
      A.quad(W(sL, yB, z1), W(sL, yB, z0), W(sL, yT, z0), W(sL, yT, z1));
      A.quad(W(sR, yB, z0), W(sR, yB, z1), W(sR, yT, z1), W(sR, yT, z0));
      A.quad(W(sL, yT, z1), W(sL, yT, z0), W(sR, yT, z0), W(sR, yT, z1));
      A.quad(W(sL, yB, z0), W(sL, yB, z1), W(sR, yB, z1), W(sR, yB, z0));
      (op.lit ? backLit : backDark).quad(W(sL, yB, z1), W(sR, yB, z1), W(sR, yT, z1), W(sL, yT, z1));
      glass.push({ pos: W(op.s, op.y, -0.2), q: qYaw.clone(), s: new THREE.Vector3(op.w, op.h, 1) });
      // omramming utenpå muren
      const cw = 0.16;
      const cb = op.balust ? b0 - 0.78 : b0; // omrammingen går ned rundt balusterfeltet
      put(white, op.s - hw - cw / 2, (cb + springY) / 2, 0.035, cw, springY - cb + cw, 0.07);
      put(white, op.s + hw + cw / 2, (cb + springY) / 2, 0.035, cw, springY - cb + cw, 0.07);
      if (op.balust) put(white, op.s, cb - cw / 2, 0.06, op.w + cw * 2 + 0.1, cw, 0.12);
      if (op.kind === 'rect') {
        put(white, op.s, t0 + cw / 2, 0.035, op.w + cw * 2, cw, 0.07);
        put(white, op.s, b0 - cw / 2, 0.035, op.w + cw * 2, cw, 0.07);
      }
      // ramme og sprosser
      const fz = -0.18;
      const f = 0.07;
      put(white, op.s - hw + f / 2, (b0 + springY) / 2, fz, f, springY - b0, 0.08);
      put(white, op.s + hw - f / 2, (b0 + springY) / 2, fz, f, springY - b0, 0.08);
      put(white, op.s, b0 + f / 2, fz, op.w, f, 0.08);
      if (op.kind === 'rect') {
        put(white, op.s, t0 - f / 2, fz, op.w, f, 0.08);
        const cols = op.cols ?? 2;
        const rows = op.rows ?? 2;
        const tH = op.transom ? op.h * 0.22 : 0;
        if (op.transom) put(white, op.s, t0 - tH, fz, op.w, 0.06, 0.08);
        for (let k = 1; k < cols; k++) put(white, op.s - hw + (op.w * k) / cols, op.y - tH / 2, fz, 0.055, op.h - tH, 0.07);
        for (let k = 1; k < rows; k++) put(white, op.s, b0 + ((op.h - tH) * k) / rows, fz, op.w, 0.04, 0.06);
      } else {
        // buevindu: tverrpost ved buefoten, midtpost og vifte
        put(white, op.s, springY, fz, op.w, 0.06, 0.08);
        put(white, op.s, (b0 + springY) / 2, fz, 0.055, springY - b0, 0.07);
        for (const a of [Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4]) {
          put(white, op.s + (hw / 2) * Math.cos(a), springY + (hw / 2) * Math.sin(a), fz, hw, 0.045, 0.06, a);
        }
      }
      if (op.sill) put(white, op.s, b0 - 0.05, 0.08, op.w + 0.34, 0.08, 0.26);
      if (op.cap) {
        put(white, op.s, t0 + 0.22, 0.09, op.w + 0.5, 0.12, 0.22);
        put(white, op.s, t0 + 0.32, 0.12, op.w + 0.62, 0.08, 0.28);
      }
      if (op.balust) {
        const by = b0 - 0.38;
        put(white, op.s, by + 0.3, 0.12, op.w + 0.3, 0.07, 0.24); // håndlist
        put(white, op.s, by - 0.28, 0.12, op.w + 0.3, 0.07, 0.24); // bunnlist
        const nb = 4;
        for (let k = 0; k < nb; k++) {
          const s = op.s - (op.w + 0.1) / 2 + ((k + 0.5) * (op.w + 0.1)) / nb;
          balusters.push({ pos: W(s, by, 0.12), q: new THREE.Quaternion(), s: new THREE.Vector3(1, 1, 1) });
        }
      }
    }
    for (const dm of e.diamonds ?? []) put(dark, dm.s, dm.y, 0.03, 0.42, 0.42, 0.06, Math.PI / 4);
  });

  const plMat = new THREE.MeshStandardMaterial({ color: o.plinthColor ?? '#4d4844', roughness: 0.85 });
  const revMat = new THREE.MeshStandardMaterial({ color: '#c25445', roughness: 0.95, side: THREE.DoubleSide });
  const litT = roomTex(true);
  const darkT = roomTex(false);
  const litMat = glow(new THREE.MeshStandardMaterial({ map: litT, emissive: 0xffffff, emissiveMap: litT, roughness: 1, side: THREE.DoubleSide }), 0.3, 0.95);
  const litSide = glow(new THREE.MeshStandardMaterial({ color: '#8a4a24', emissive: '#b8622c', roughness: 1, side: THREE.DoubleSide }), 0.12, 0.55);
  const darkMat = glow(new THREE.MeshStandardMaterial({ map: darkT, emissive: '#ffb878', roughness: 1, side: THREE.DoubleSide }), 0, 0.22);
  const darkSide = new THREE.MeshStandardMaterial({ color: '#202327', roughness: 1, side: THREE.DoubleSide });
  const pm = new THREE.Mesh(plinth.geo(), plMat);
  pm.receiveShadow = true;
  const rm = new THREE.Mesh(reveal.geo(), revMat);
  rm.castShadow = rm.receiveShadow = true;
  G.add(pm, rm, new THREE.Mesh(roomLit.geo(), litSide), new THREE.Mesh(roomDark.geo(), darkSide), new THREE.Mesh(backLit.geo(), litMat), new THREE.Mesh(backDark.geo(), darkMat));

  const inst = (list: Inst[], geo: THREE.BufferGeometry, m: THREE.Material, shadow = true) => {
    if (!list.length) return;
    const im = new THREE.InstancedMesh(geo, m, list.length);
    const M4 = new THREE.Matrix4();
    list.forEach((x, i) => im.setMatrixAt(i, M4.compose(x.pos, x.q, x.s)));
    im.castShadow = shadow;
    im.receiveShadow = true;
    G.add(im);
    return im;
  };
  const whiteMat = new THREE.MeshStandardMaterial({ color: '#f1ece2', roughness: 0.55 });
  inst(white, new THREE.BoxGeometry(1, 1, 1), whiteMat);
  inst(dark, new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: '#8a2a20', roughness: 0.85 }));
  // baluster: dreid profil
  const bal = new THREE.LatheGeometry(
    [[0.0, -0.27], [0.06, -0.27], [0.06, -0.21], [0.085, -0.1], [0.045, 0.04], [0.07, 0.13], [0.045, 0.21], [0.06, 0.27], [0.0, 0.27]].map(([x, y]) => new THREE.Vector2(x, y)),
    10,
  );
  inst(balusters, bal, whiteMat);
  const im = inst(glass, new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ color: '#0f161b', roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.3, envMapIntensity: 2.2, depthWrite: false }), false);
  if (im) im.renderOrder = 2;
  return G;
}
