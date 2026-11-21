import * as THREE from 'three';

/*
 * Fyrverkeri (historien: UKA 100 år). Én partikkelsky (THREE.Points, additiv blanding) med fast kapasitet:
 *  - en rakett er en lys partikkel som går rett opp og drysser små gnister etter seg,
 *  - på toppen sprekker den i en kule av gnister (peon), en ring, eller en «palme» med lange, tunge hale,
 *  - gnistene bremses av lufta, faller med tyngden og blekner (additiv blanding: mørk = usynlig).
 * Ett punktlys blinker der det siste smellet var, så bygningene under lyses opp et øyeblikk.
 * Alt simuleres på CPU; med 9 000 partikler koster det lite.
 */

const CAP = 9000;
const G = 9.8;

type Kind = 'peon' | 'ring' | 'palme';

const PALETT = [
  [1.0, 0.25, 0.3], // rødt
  [1.0, 0.85, 0.35], // gull
  [0.35, 0.65, 1.0], // blått
  [0.95, 0.95, 1.0], // hvitt
  [0.5, 1.0, 0.45], // grønt
  [1.0, 0.45, 0.95], // rosa
  [1.0, 0.55, 0.15], // oransje
];

function spriteTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.8)');
  grd.addColorStop(0.6, 'rgba(255,255,255,0.15)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

interface Rocket {
  i: number; // partikkelindeksen til raketten
  apex: number; // høyden den sprekker i
  kind: Kind;
  col: number[];
  col2: number[] | null;
  size: number;
}

export class Fireworks {
  readonly group = new THREE.Group();
  private pos = new Float32Array(CAP * 3);
  private col = new Float32Array(CAP * 3);
  private vel = new Float32Array(CAP * 3);
  private base = new Float32Array(CAP * 3); // fargen uten falming
  private life = new Float32Array(CAP); // gjenstående tid (s); ≤ 0 = ledig
  private max = new Float32Array(CAP);
  private drag = new Float32Array(CAP);
  private grav = new Float32Array(CAP);
  private trail = new Uint8Array(CAP); // 1 = drysser gnister (raketter og palmer)
  private next = 0;
  private live = 0;
  private rockets: Rocket[] = [];
  private geo = new THREE.BufferGeometry();
  private flash = new THREE.PointLight(0xffffff, 0, 260, 1.6);
  private flashLevel = 0;

  constructor() {
    this.pos.fill(0);
    for (let i = 0; i < CAP; i++) this.pos[i * 3 + 1] = -1e4; // ledige partikler langt under bakken
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.PointsMaterial({
      size: 4.5,
      map: spriteTexture(),
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
      fog: false,
    });
    mat.toneMapped = false; // gnistene skal lyse fullt, ikke dempes av tonemappingen
    const pts = new THREE.Points(this.geo, mat);
    pts.frustumCulled = false;
    pts.renderOrder = 10;
    this.group.add(pts, this.flash);
    this.group.name = 'fyrverkeri';
  }

  get active() {
    return this.live > 0 || this.rockets.length > 0;
  }

  private spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, c: number[], life: number, drag: number, grav: number, trail = 0) {
    // finn en ledig plass (ringbuffer; er alt fullt, overtas den eldste)
    let i = this.next;
    for (let k = 0; k < 64 && this.life[i] > 0; k++) i = (i + 1) % CAP;
    this.next = (i + 1) % CAP;
    if (this.life[i] <= 0) this.live++;
    const j = i * 3;
    this.pos[j] = x;
    this.pos[j + 1] = y;
    this.pos[j + 2] = z;
    this.vel[j] = vx;
    this.vel[j + 1] = vy;
    this.vel[j + 2] = vz;
    this.base[j] = c[0];
    this.base[j + 1] = c[1];
    this.base[j + 2] = c[2];
    this.life[i] = this.max[i] = life;
    this.drag[i] = drag;
    this.grav[i] = grav;
    this.trail[i] = trail;
    return i;
  }

  /** Skyter opp en rakett fra `from` som sprekker i ca. `height` meter over utgangspunktet. */
  launch(from: THREE.Vector3, height = 70, kind?: Kind) {
    const pick = () => PALETT[Math.floor(Math.random() * PALETT.length)];
    const k: Kind = kind ?? (Math.random() < 0.55 ? 'peon' : Math.random() < 0.5 ? 'ring' : 'palme');
    const h = height * (0.85 + Math.random() * 0.3);
    const vy = Math.sqrt(2 * G * h) * 1.08; // litt raskere: lufta bremser
    const i = this.spawn(from.x, from.y, from.z, (Math.random() - 0.5) * 3, vy, (Math.random() - 0.5) * 3, [1, 0.8, 0.5], 12, 0.05, 1, 1);
    this.rockets.push({ i, apex: from.y + h, kind: k, col: pick(), col2: Math.random() < 0.4 ? pick() : null, size: 0.8 + Math.random() * 0.5 });
  }

  private burst(r: Rocket) {
    const j = r.i * 3;
    const x = this.pos[j], y = this.pos[j + 1], z = this.pos[j + 2];
    this.life[r.i] = 0.001; // raketten selv slukner
    const n = r.kind === 'palme' ? 60 : r.kind === 'ring' ? 140 : 220;
    const speed = (r.kind === 'palme' ? 20 : 32) * r.size;
    // en tilfeldig akse for ringen, så ikke alle ringene ligger flatt
    const ax = new THREE.Vector3(Math.random() - 0.5, 1.5, Math.random() - 0.5).normalize();
    const u = new THREE.Vector3(1, 0, 0).cross(ax).normalize();
    const w = ax.clone().cross(u);
    for (let k = 0; k < n; k++) {
      let dx: number, dy: number, dz: number;
      if (r.kind === 'ring') {
        const a = (k / n) * Math.PI * 2;
        dx = u.x * Math.cos(a) + w.x * Math.sin(a);
        dy = u.y * Math.cos(a) + w.y * Math.sin(a);
        dz = u.z * Math.cos(a) + w.z * Math.sin(a);
      } else {
        // jevnt fordelt på en kule (Fibonacci-spiral), med litt støy
        const t = (k + 0.5) / n;
        const inc = Math.acos(1 - 2 * t);
        const az = k * 2.39996;
        dx = Math.sin(inc) * Math.cos(az);
        dy = Math.cos(inc);
        dz = Math.sin(inc) * Math.sin(az);
      }
      const s = speed * (0.85 + Math.random() * 0.3);
      const c = r.col2 && k % 2 ? r.col2 : r.col;
      const palme = r.kind === 'palme';
      this.spawn(x, y, z, dx * s, dy * s + (palme ? 6 : 0), dz * s, c, palme ? 3.2 : 1.8 + Math.random() * 0.9, palme ? 0.9 : 1.6, palme ? 0.9 : 0.55, palme ? 1 : 0);
    }
    // lysglimt
    this.flash.position.set(x, y, z);
    this.flash.color.setRGB(r.col[0], r.col[1], r.col[2]);
    this.flashLevel = Math.min(1.6, this.flashLevel + 1);
  }

  update(dt: number) {
    if (!this.active && this.flashLevel <= 0) return;
    dt = Math.min(dt, 0.05);
    // rakettene sprekker når de har nådd toppen (eller begynner å falle)
    for (let k = this.rockets.length - 1; k >= 0; k--) {
      const r = this.rockets[k];
      const j = r.i * 3;
      if (this.pos[j + 1] >= r.apex || this.vel[j + 1] < 2) {
        this.burst(r);
        this.rockets.splice(k, 1);
      }
    }
    for (let i = 0; i < CAP; i++) {
      if (this.life[i] <= 0) continue;
      const j = i * 3;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.live--;
        this.pos[j + 1] = -1e4;
        this.col[j] = this.col[j + 1] = this.col[j + 2] = 0;
        continue;
      }
      const d = Math.exp(-this.drag[i] * dt);
      this.vel[j] *= d;
      this.vel[j + 1] = this.vel[j + 1] * d - G * this.grav[i] * dt;
      this.vel[j + 2] *= d;
      this.pos[j] += this.vel[j] * dt;
      this.pos[j + 1] += this.vel[j + 1] * dt;
      this.pos[j + 2] += this.vel[j + 2] * dt;
      // falmer mot slutten, og blinker litt (glitter)
      const f = this.life[i] / this.max[i];
      const a = Math.min(1, f * 2.2) * (this.trail[i] ? 1 : 0.75 + 0.25 * Math.random());
      this.col[j] = this.base[j] * a;
      this.col[j + 1] = this.base[j + 1] * a;
      this.col[j + 2] = this.base[j + 2] * a;
      // raketter og palmer drysser små gnister etter seg
      if (this.trail[i] && Math.random() < 0.5) {
        this.spawn(this.pos[j], this.pos[j + 1], this.pos[j + 2], (Math.random() - 0.5) * 1.5, -1 - Math.random() * 2, (Math.random() - 0.5) * 1.5, [this.base[j] * 0.6 + 0.4, this.base[j + 1] * 0.5 + 0.3, this.base[j + 2] * 0.3 + 0.1], 0.5 + Math.random() * 0.4, 2, 0.3);
      }
    }
    this.flashLevel = Math.max(0, this.flashLevel - dt * 4);
    this.flash.intensity = this.flashLevel * 3500;
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
  }

  /** Fjerner alt som er i lufta. */
  clear() {
    this.life.fill(0);
    this.live = 0;
    this.rockets = [];
    for (let i = 0; i < CAP; i++) this.pos[i * 3 + 1] = -1e4;
    this.col.fill(0);
    this.flashLevel = 0;
    this.flash.intensity = 0;
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
  }
}
