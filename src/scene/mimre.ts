import * as THREE from 'three';
import { CSS3DObject, CSS3DRenderer } from 'three/addons/renderers/CSS3DRenderer.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { beamGeometry, beamMaterial } from './beams';
import { SAL, type SalRig } from './storsalen';

/*
 * Mimrestund: en liten stue midt på gulvet i Storsalen (sofa, stålampe, teppe, popkorn og en gammel
 * filmprojektor bak sofaen), og en filmvisning av revyen som står på scenen. «Snurr film» setter i gang
 * sekvensen:
 *
 *   salslyset dempes -> sceneteppet går ned foran kulissene -> lerretet senkes bak teppet ->
 *   projektoren starter (stråle og støv) -> teppet glir til sidene -> nedtelling som på gammel film ->
 *   traileren -> takkekort, teppet lukkes, lyset kommer på, teppet og lerretet heises opp igjen.
 *
 * Videoen: en mp4 i public/ (best: skarpt bilde og lyset i salen følger filmen) hvis den finnes, ellers
 * YouTube-spilleren. YouTube kan ikke males inn i 3D-scenen (annet nettsted), så spilleren ligger bak
 * lerretet i en CSS3D-flate og lerretet tegnes som et hull i bildet (alfa 0). Da skjuler alt foran
 * lerretet (teppet, strålen) spilleren slik det skal.
 *
 * Alt bygges i sceneaksens system: lokal x på tvers (positiv mot nord, til venstre sett fra salen),
 * lokal z ut langs sceneaksen mot scenen, origo midt i salen på gulvet.
 */

export interface MimreDef {
  /** Revyen (id i REVYER) som vises. */
  id: string;
  title: string;
  uka: string;
  /** Videofil i public/ (brukes hvis den finnes). */
  video?: string;
  /** YouTube-id (reserve når videofila mangler). */
  youtube?: string;
}

/** Revyene som kan mimres, med traileren som vises. */
export const MIMRE: Record<string, MimreDef> = {
  chaerrity: { id: 'chaerrity', title: 'Chærrity', uka: 'UKA-25', video: '/mimre/chaerrity.mp4', youtube: 'A3k-hMNJ2FQ' },
};

type Phase = 'off' | 'room' | 'intro' | 'count' | 'film' | 'outro';
type ScreenMode = 'off' | 'light' | 'count' | 'video' | 'hole' | 'card';

const STAGE_Y = SAL.stageHeight;
const AXIS = (SAL.stageGap[0] + SAL.stageGap[1]) / 2;
const AX = [Math.cos((AXIS * Math.PI) / 180), Math.sin((AXIS * Math.PI) / 180)];
const YAW_AX = Math.atan2(AX[0], AX[1]);

/** Lerretet: hengt bak sceneteppet, foran trappa midt på revyscenen. */
const SCREEN = { z: 13.35, w: 6.0, h: 3.375, y0: 1.4, lift: 5.2 };
const SCREEN_C = new THREE.Vector3(0, SCREEN.y0 + SCREEN.h / 2, SCREEN.z);
/** Mimreteppet: bak dekorasjonene i portalen, toppen skjult bak draperiene. */
const CURTAIN = { z: 12.98, half: 4.45, y0: STAGE_Y + 0.01, y1: 5.85, lift: 5.0 };
const SOFA_Z = 1.2;
const LENS = new THREE.Vector3(0, 1.68, -1.5);
/** Kameraet: oversikt over stua, og i sofaen. */
export const MIMRE_VIEWS = {
  room: { pos: new THREE.Vector3(-2.4, 2.2, -4.9), target: new THREE.Vector3(0.3, 1.1, 1.0) },
  sofa: { pos: new THREE.Vector3(0.42, 1.12, SOFA_Z - 0.05), target: SCREEN_C.clone().add(new THREE.Vector3(0.15, -0.1, 0)) },
};

const WARM_WHITE = new THREE.Color(1, 0.95, 0.86);
const FILM_BLUE = new THREE.Color().setHSL(0.6, 0.2, 0.75);
const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** En verdi som glir fra der den er til et mål, etter en pause og over en viss tid. */
class Tween {
  private from: number;
  private to: number;
  private t0 = 0;
  private d = 0;
  constructor(public v: number) {
    this.from = this.to = v;
  }
  go(to: number, now: number, delay: number, dur: number) {
    this.from = this.v;
    this.to = to;
    this.t0 = now + delay;
    this.d = Math.max(1e-3, dur);
  }
  set(v: number) {
    this.v = this.from = this.to = v;
  }
  update(now: number) {
    this.v = this.from + (this.to - this.from) * smooth((now - this.t0) / this.d);
    return this.v;
  }
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}
function tex(c: HTMLCanvasElement, rx = 1, ry = 1) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 4;
  return t;
}

/** Et persisk-aktig teppe: dyp rød bunn, mørkeblå bord og et medaljong-mønster i midten. */
function rugTexture() {
  const [c, g] = canvas(512, 384);
  g.fillStyle = '#7a1f1c';
  g.fillRect(0, 0, 512, 384);
  const rng = mulberry(7);
  // ujevn ull
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = `rgba(${rng() < 0.5 ? '40,8,8' : '160,70,50'},${0.05 + 0.08 * rng()})`;
    g.fillRect(rng() * 512, rng() * 384, 2, 2);
  }
  const border = (m: number, w: number, col: string) => {
    g.strokeStyle = col;
    g.lineWidth = w;
    g.strokeRect(m, m, 512 - 2 * m, 384 - 2 * m);
  };
  border(14, 22, '#1d2447');
  border(28, 3, '#d9b77a');
  border(8, 3, '#d9b77a');
  // små rosetter i borden
  g.fillStyle = '#c98f45';
  for (let x = 30; x < 500; x += 26) for (const y of [14, 370]) diamond(g, x, y, 5);
  for (let y = 40; y < 360; y += 26) for (const x of [14, 498]) diamond(g, x, y, 5);
  // medaljongen
  g.save();
  g.translate(256, 192);
  g.fillStyle = '#1d2447';
  g.beginPath();
  for (let i = 0; i <= 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const r = i % 2 ? 70 : 95;
    g.lineTo(Math.cos(a) * r * 1.35, Math.sin(a) * r);
  }
  g.fill();
  g.fillStyle = '#d9b77a';
  diamond(g, 0, 0, 34);
  g.fillStyle = '#7a1f1c';
  diamond(g, 0, 0, 22);
  g.fillStyle = '#c98f45';
  diamond(g, 0, 0, 9);
  g.restore();
  // hjørnene
  g.fillStyle = '#1d2447';
  for (const [x, y] of [
    [40, 40],
    [472, 40],
    [40, 344],
    [472, 344],
  ])
    diamond(g, x, y, 22);
  return tex(c);
}
function diamond(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.beginPath();
  g.moveTo(x, y - r);
  g.lineTo(x + r * 1.3, y);
  g.lineTo(x, y + r);
  g.lineTo(x - r * 1.3, y);
  g.closePath();
  g.fill();
}
function mulberry(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Strikket pledd: kremhvite fletter. */
function knitTexture() {
  const [c, g] = canvas(128, 128);
  g.fillStyle = '#e9dcc4';
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(120,95,60,0.35)';
  g.lineWidth = 2;
  for (let x = 0; x < 128; x += 16)
    for (let y = 0; y < 128; y += 8) {
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + 8, y + 7);
      g.lineTo(x + 16, y);
      g.stroke();
    }
  g.fillStyle = '#b7453a';
  g.fillRect(0, 56, 128, 6);
  return tex(c, 3, 3);
}

/** Revyheftet fra Chærrity: rosa og blått som kulissene, med tittelen i art deco. */
function bookletTexture(def: MimreDef) {
  const [c, g] = canvas(256, 360);
  const grd = g.createLinearGradient(0, 0, 0, 360);
  grd.addColorStop(0, '#1f3296');
  grd.addColorStop(1, '#14205e');
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 360);
  g.strokeStyle = '#ff6fae';
  g.lineWidth = 6;
  g.strokeRect(14, 14, 228, 332);
  g.fillStyle = '#ff6fae';
  g.textAlign = 'center';
  g.font = 'bold 34px Georgia, serif';
  g.fillText(def.title.toUpperCase(), 128, 150);
  g.font = '18px Georgia, serif';
  g.fillStyle = '#f2e6ff';
  g.fillText('UKErevyen', 128, 190);
  g.fillText(def.uka, 128, 300);
  for (let i = 0; i < 5; i++) {
    g.fillStyle = `rgba(255,111,174,${0.5 - i * 0.08})`;
    g.fillRect(40 + i * 36, 220, 24, 40 - i * 4);
  }
  return tex(c);
}

/** Mykt, rundt korn (støvet i strålen). */
function dotTexture() {
  const [c, g] = canvas(32, 32);
  const r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.35, 'rgba(255,255,255,0.5)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

/** Filmspolen: mørk skive med tre hull. */
function reelTexture() {
  const [c, g] = canvas(128, 128);
  g.clearRect(0, 0, 128, 128);
  g.fillStyle = '#2b2d2f';
  g.beginPath();
  g.arc(64, 64, 62, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#4a3a2a'; // filmen på spolen
  g.beginPath();
  g.arc(64, 64, 44, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#9aa0a6';
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    g.beginPath();
    g.arc(64 + Math.cos(a) * 24, 64 + Math.sin(a) * 24, 11, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = '#c9ced3';
  g.beginPath();
  g.arc(64, 64, 6, 0, Math.PI * 2);
  g.fill();
  const t = tex(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Lyden av projektoren (WebAudio): klapring i 24 bilder i sekundet, motorbrumming og et pip i nedtellingen. */
class ProjectorSound {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private nodes: AudioScheduledSourceNode[] = [];
  private level = 0;
  start() {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
    }
    const ctx = this.ctx;
    void ctx.resume();
    this.stop();
    const out = ctx.createGain();
    out.gain.value = 0;
    out.connect(ctx.destination);
    this.out = out;
    // klapringen: støy gjennom et båndpass, pulset av en firkant på 24 Hz
    const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2600;
    bp.Q.value = 0.9;
    const clack = ctx.createGain();
    clack.gain.value = 0.25;
    const lfo = ctx.createOscillator();
    lfo.type = 'square';
    lfo.frequency.value = 24;
    const lfoAmp = ctx.createGain();
    lfoAmp.gain.value = 0.25;
    lfo.connect(lfoAmp).connect(clack.gain);
    noise.connect(bp).connect(clack).connect(out);
    // motoren
    const hum = ctx.createOscillator();
    hum.type = 'sawtooth';
    hum.frequency.value = 96;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 260;
    const humG = ctx.createGain();
    humG.gain.value = 0.22;
    hum.connect(lp).connect(humG).connect(out);
    noise.start();
    lfo.start();
    hum.start();
    this.nodes = [noise, lfo, hum];
  }
  /** Hvor høyt (0–1). */
  set(level: number) {
    if (!this.ctx || !this.out || Math.abs(level - this.level) < 0.002) return;
    this.level = level;
    this.out.gain.setTargetAtTime(0.055 * level, this.ctx.currentTime, 0.08);
  }
  beep() {
    const ctx = this.ctx;
    if (!ctx) return;
    const o = ctx.createOscillator();
    o.frequency.value = 1000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + 0.01);
    g.gain.setValueAtTime(0.18, ctx.currentTime + 0.11);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.13);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.15);
  }
  stop() {
    for (const n of this.nodes)
      try {
        n.stop();
      } catch {
        /* allerede stoppet */
      }
    this.nodes = [];
    this.out?.disconnect();
    this.out = null;
    this.level = 0;
  }
}

/** YouTube-spilleren bak lerretet (CSS3D), styrt med meldingene fra IFrame-API-et. */
class YouTubeScreen {
  readonly renderer = new CSS3DRenderer();
  private scene = new THREE.Scene();
  private obj: CSS3DObject | null = null;
  private frame: HTMLIFrameElement | null = null;
  private ready = false;
  private listenTimer = 0;
  state = -1;
  time = 0;
  duration = 0;
  onEnded: (() => void) | null = null;
  constructor() {
    const el = this.renderer.domElement;
    el.className = 'mimre-yt';
    window.addEventListener('message', (e) => {
      if (!this.frame || e.source !== this.frame.contentWindow) return;
      let d: { event?: string; info?: unknown } | null = null;
      try {
        d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
      } catch {
        return;
      }
      if (!d?.event) return;
      if (d.event === 'onReady' || d.event === 'initialDelivery') this.ready = true;
      if (d.event === 'onStateChange' && typeof d.info === 'number') this.setState(d.info);
      if (d.event === 'infoDelivery' && d.info && typeof d.info === 'object') {
        const i = d.info as { playerState?: number; currentTime?: number; duration?: number };
        this.ready = true;
        if (typeof i.playerState === 'number') this.setState(i.playerState);
        if (typeof i.currentTime === 'number') this.time = i.currentTime;
        if (typeof i.duration === 'number') this.duration = i.duration;
      }
    });
  }
  private setState(s: number) {
    const was = this.state;
    this.state = s;
    if (s === 0 && was !== 0) this.onEnded?.();
  }
  get active() {
    return !!this.frame;
  }
  /** Lag spilleren (uten å starte), så den er lastet når nedtellingen er ferdig. */
  load(id: string) {
    this.unload();
    const wrap = document.createElement('div');
    wrap.style.width = '1280px';
    wrap.style.height = '720px';
    wrap.style.background = '#000';
    wrap.style.overflow = 'hidden'; // tittelen øverst og YouTube-logoen nederst klippes bort (se under)
    const f = document.createElement('iframe');
    const q = new URLSearchParams({ enablejsapi: '1', controls: '0', rel: '0', modestbranding: '1', playsinline: '1', iv_load_policy: '3', disablekb: '1', fs: '0', origin: location.origin });
    f.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?${q}`;
    f.allow = 'autoplay; encrypted-media; picture-in-picture';
    f.referrerPolicy = 'strict-origin-when-cross-origin';
    f.title = 'Trailer';
    // spilleren er høyere enn lerretet: videoen (16:9) fyller midten, og tittelen, «Flere videoer» og
    // YouTube-logoen ligger i de svarte feltene over og under, utenfor lerretet
    f.style.cssText = `position:relative;top:-${YT_CROP}px;width:1280px;height:${720 + 2 * YT_CROP}px;border:0;display:block;pointer-events:none;`;
    wrap.appendChild(f);
    this.frame = f;
    this.ready = false;
    this.state = -1;
    this.time = 0;
    this.duration = 0;
    this.obj = new CSS3DObject(wrap);
    this.scene.add(this.obj);
    // be om tilstanden fra spilleren til den svarer
    const listen = () => f.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 'mimre', channel: 'widget' }), '*');
    f.addEventListener('load', listen);
    this.listenTimer = window.setInterval(() => {
      if (this.ready) window.clearInterval(this.listenTimer);
      else listen();
    }, 300);
  }
  command(func: string, args: unknown[] = []) {
    this.frame?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
  }
  /** Vis spilleren (bak hullet i lerretet). */
  show(on: boolean) {
    this.renderer.domElement.classList.toggle('on', on);
  }
  unload() {
    window.clearInterval(this.listenTimer);
    if (this.obj) {
      this.scene.remove(this.obj);
      this.obj.element.remove();
    }
    this.obj = null;
    this.frame = null;
    this.ready = false;
    this.state = -1;
    this.show(false);
  }
  render(screen: THREE.Object3D, w: number, camera: THREE.Camera) {
    if (!this.obj) return;
    screen.updateWorldMatrix(true, false);
    screen.matrixWorld.decompose(this.obj.position, this.obj.quaternion, tmpScale);
    const s = (w * tmpScale.x) / 1280;
    this.obj.scale.set(s, s, s);
    this.renderer.render(this.scene, camera);
  }
}
const tmpScale = new THREE.Vector3();
/** Hvor mye (px) som klippes bort over og under videoen i YouTube-spilleren. */
const YT_CROP = 140;

/** Et sceneteppe i to halvdeler som kan senkes og trekkes til sidene (folder som samles mot kanten). */
function buildCurtain(material: THREE.Material) {
  const nu = 72;
  const nv = 7;
  const halves = [-1, 1].map((g) => {
    const pos = new Float32Array((nu + 1) * (nv + 1) * 3);
    const uv = new Float32Array((nu + 1) * (nv + 1) * 2);
    const idx: number[] = [];
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const k = j * (nu + 1) + i;
        // uv.x går over hele teppet (0 ved sørkanten, 1 ved nordkanten), som på det vanlige teppet
        const u = i / nu; // 0 ytterst, 1 i midten
        uv[k * 2] = g > 0 ? 1 - u * 0.5 : u * 0.5;
        uv[k * 2 + 1] = j / nv;
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = j * (nu + 1) + i;
        const b = a + nu + 1;
        idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    const m = new THREE.Mesh(geo, material);
    m.receiveShadow = true;
    m.frustumCulled = false;
    return { g, m, pos, geo };
  });
  let lastKey = '';
  /** `open` 0 = lukket, 1 = trukket til sidene; `lift` hvor høyt over gulvet (m). */
  const shape = (open: number, lift: number, sway: number) => {
    const key = `${open.toFixed(4)}|${lift.toFixed(3)}|${sway.toFixed(3)}`;
    if (key === lastKey) return;
    lastKey = key;
    const H = CURTAIN.y1 - CURTAIN.y0;
    const width = 1 - 0.83 * open; // samlet til ca. 0,75 m ved kanten
    const amp = 0.05 + 0.16 * open;
    for (const h of halves) {
      for (let j = 0; j <= nv; j++) {
        const v = j / nv;
        for (let i = 0; i <= nu; i++) {
          const k = j * (nu + 1) + i;
          const u = i / nu;
          // nederst henger teppet litt etter når det dras (og svinger litt tilbake når det stopper)
          const lag = sway * u * (1 - v) * 0.55;
          const s = h.g * CURTAIN.half * (1 - u * width) + h.g * lag;
          const ph = (u * CURTAIN.half) / 0.3;
          const off = amp * Math.sin(ph * Math.PI * 2) + 0.02 * Math.sin(ph * 1.7 + 1.3) + 0.012 * Math.sin(ph * 4.3);
          h.pos[k * 3] = s;
          h.pos[k * 3 + 1] = CURTAIN.y0 + H * v + lift;
          h.pos[k * 3 + 2] = CURTAIN.z + off;
        }
      }
      h.geo.attributes.position.needsUpdate = true;
      h.geo.computeVertexNormals();
      h.geo.computeBoundingSphere();
    }
  };
  const group = new THREE.Group();
  group.name = 'mimre-teppe';
  for (const h of halves) group.add(h.m);
  shape(0, CURTAIN.lift, 0);
  return { group, shape };
}

/** Nedtellingen som på gammel film (5, 4, 3, 2, svart), og takkekortet til slutt. */
function makeLeader() {
  const W = 640;
  const H = 360;
  const [c, g] = canvas(W, H);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const rng = Math.random;
  const grain = () => {
    // støv, riper og flimmer
    for (let i = 0; i < 26; i++) {
      g.fillStyle = rng() < 0.5 ? 'rgba(20,18,15,0.55)' : 'rgba(255,250,235,0.5)';
      const r = 0.6 + rng() * 2.2;
      g.beginPath();
      g.arc(rng() * W, rng() * H, r, 0, Math.PI * 2);
      g.fill();
    }
    if (rng() < 0.6) {
      g.strokeStyle = `rgba(25,22,18,${0.2 + rng() * 0.3})`;
      g.lineWidth = 1;
      const x = rng() * W;
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x + (rng() - 0.5) * 6, H);
      g.stroke();
    }
    const v = g.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, W * 0.62);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,0.55)');
    g.fillStyle = v;
    g.fillRect(0, 0, W, H);
    g.fillStyle = `rgba(0,0,0,${rng() * 0.09})`;
    g.fillRect(0, 0, W, H);
  };
  const count = (time: number) => {
    g.save();
    g.translate((rng() - 0.5) * 3, (rng() - 0.5) * 3);
    if (time >= 4) {
      g.fillStyle = '#0b0a09';
      g.fillRect(-4, -4, W + 8, H + 8);
      g.restore();
      grain();
      t.needsUpdate = true;
      return;
    }
    const n = 5 - Math.floor(time);
    const f = time % 1;
    const cx = W / 2;
    const cy = H / 2;
    g.fillStyle = '#cfc7b3';
    g.fillRect(-4, -4, W + 8, H + 8);
    g.fillStyle = '#857d6d';
    g.beginPath();
    g.moveTo(cx, cy);
    g.arc(cx, cy, 420, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2);
    g.closePath();
    g.fill();
    g.strokeStyle = '#1b1a17';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, cy);
    g.lineTo(W, cy);
    g.moveTo(cx, 0);
    g.lineTo(cx, H);
    g.stroke();
    g.lineWidth = 7;
    g.strokeStyle = '#f3efe6';
    g.beginPath();
    g.arc(cx, cy, 122, 0, Math.PI * 2);
    g.stroke();
    g.lineWidth = 4;
    g.strokeStyle = '#1b1a17';
    for (const r of [108, 138]) {
      g.beginPath();
      g.arc(cx, cy, r, 0, Math.PI * 2);
      g.stroke();
    }
    g.fillStyle = '#121110';
    g.font = 'bold 190px Georgia, "Times New Roman", serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(n), cx, cy + 10);
    g.restore();
    grain();
    t.needsUpdate = true;
  };
  const card = (def: MimreDef, time: number) => {
    g.fillStyle = '#0d0b0a';
    g.fillRect(0, 0, W, H);
    const a = smooth(time / 0.8);
    g.globalAlpha = a;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#ff6fae';
    g.font = 'bold 54px Georgia, serif';
    g.fillText(def.title.toUpperCase(), W / 2, H / 2 - 30);
    g.fillStyle = '#efe6d6';
    g.font = 'italic 24px Georgia, serif';
    g.fillText(`UKErevyen · ${def.uka}`, W / 2, H / 2 + 22);
    g.font = '18px Georgia, serif';
    g.fillStyle = 'rgba(239,230,214,0.75)';
    g.fillText('Takk for at du mimret med oss', W / 2, H / 2 + 66);
    g.globalAlpha = 1;
    grain();
    t.needsUpdate = true;
  };
  return { texture: t, count, card };
}

export function buildMimre(rig: SalRig, roomLights: THREE.Object3D | null) {
  const root = new THREE.Group();
  root.name = 'mimre';
  root.rotation.y = YAW_AX;
  const M = new THREE.Group(); // stua, teppet og lerretet (vises bare i mimremodus)
  M.visible = false;
  root.add(M);
  const L = new THREE.Group(); // lysene står alltid i salen (styrke 0 når de er av), så shaderne ikke bygges om
  root.add(L);

  // ---------- stua ----------
  const velour = new THREE.MeshPhysicalMaterial({ color: '#8f3d22', roughness: 0.82, sheen: 1, sheenColor: new THREE.Color('#e9925e'), sheenRoughness: 0.45 });
  const mustard = new THREE.MeshPhysicalMaterial({ color: '#c08a26', roughness: 0.85, sheen: 1, sheenColor: new THREE.Color('#ffd27a'), sheenRoughness: 0.5 });
  const teal = new THREE.MeshPhysicalMaterial({ color: '#215a5a', roughness: 0.85, sheen: 1, sheenColor: new THREE.Color('#6fc2b8'), sheenRoughness: 0.5 });
  const wood = new THREE.MeshStandardMaterial({ color: '#5a3820', roughness: 0.55 });
  const brass = new THREE.MeshStandardMaterial({ color: '#b48a45', roughness: 0.35, metalness: 0.85 });
  const box = (w: number, h: number, d: number, r: number, m: THREE.Material, x: number, y: number, z: number) => {
    const b = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, r), m);
    b.position.set(x, y, z);
    b.castShadow = b.receiveShadow = true;
    M.add(b);
    return b;
  };

  // teppet på gulvet
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.7), new THREE.MeshStandardMaterial({ map: rugTexture(), roughness: 0.95 }));
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(0, 0.006, SOFA_Z + 0.55);
  rug.receiveShadow = true;
  M.add(rug);

  // sofaen (vender mot scenen)
  box(2.14, 0.26, 0.94, 0.05, velour, 0, 0.22, SOFA_Z);
  for (const x of [-0.47, 0.47]) box(0.93, 0.17, 0.7, 0.07, velour, x, 0.43, SOFA_Z + 0.1);
  const back = box(2.12, 0.54, 0.24, 0.09, velour, 0, 0.62, SOFA_Z - 0.36);
  back.rotation.x = -0.12;
  for (const x of [-1.0, 1.0]) box(0.2, 0.34, 0.94, 0.08, velour, x, 0.5, SOFA_Z);
  const legGeo = new THREE.CylinderGeometry(0.025, 0.018, 0.1, 10);
  for (const x of [-0.98, 0.98])
    for (const z of [-0.4, 0.4]) {
      const l = new THREE.Mesh(legGeo, wood);
      l.position.set(x, 0.05, SOFA_Z + z);
      M.add(l);
    }
  const p1 = box(0.44, 0.4, 0.14, 0.07, mustard, 0.66, 0.68, SOFA_Z - 0.18);
  p1.rotation.set(-0.25, 0.1, 0.22);
  const p2 = box(0.42, 0.38, 0.14, 0.07, teal, -0.7, 0.67, SOFA_Z - 0.18);
  p2.rotation.set(-0.25, -0.12, -0.2);
  // pleddet over armlenet til høyre (sett fra sofaen)
  const knit = new THREE.MeshStandardMaterial({ map: knitTexture(), roughness: 1 });
  box(0.28, 0.035, 0.62, 0.015, knit, -1.0, 0.685, SOFA_Z + 0.05);
  const hang = box(0.035, 0.44, 0.62, 0.015, knit, -1.115, 0.47, SOFA_Z + 0.05);
  hang.rotation.z = -0.05;
  const lap = box(0.6, 0.03, 0.5, 0.012, knit, -0.55, 0.53, SOFA_Z + 0.2);
  lap.rotation.y = 0.3;

  // stålampen (til venstre for sofaen)
  const LAMP = new THREE.Vector3(1.42, 0, SOFA_Z - 0.1);
  {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.035, 28), brass);
    base.position.set(LAMP.x, 0.018, LAMP.z);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.42, 10), brass);
    pole.position.set(LAMP.x, 0.73, LAMP.z);
    base.castShadow = pole.castShadow = true;
    M.add(base, pole);
  }
  const shadeMat = new THREE.MeshStandardMaterial({ color: '#f0d2a0', emissive: new THREE.Color('#ffae5c'), emissiveIntensity: 0, roughness: 0.9, side: THREE.DoubleSide });
  {
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.27, 0.33, 32, 1, true), shadeMat);
    shade.position.set(LAMP.x, 1.5, LAMP.z);
    M.add(shade);
    const fringe = new THREE.Mesh(new THREE.CylinderGeometry(0.272, 0.276, 0.04, 32, 1, true), new THREE.MeshStandardMaterial({ color: '#8a4b1f', roughness: 1, side: THREE.DoubleSide }));
    fringe.position.set(LAMP.x, 1.32, LAMP.z);
    M.add(fringe);
  }
  const bulbMat = new THREE.MeshBasicMaterial({ color: '#ffd9a0' });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.045, 14, 10), bulbMat);
  bulb.position.set(LAMP.x, 1.44, LAMP.z);
  M.add(bulb);

  // sidebordet med popkorn og kaffe (til høyre)
  const TABLE = new THREE.Vector3(-1.48, 0, SOFA_Z + 0.15);
  {
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.035, 32), wood);
    top.position.set(TABLE.x, 0.56, TABLE.z);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.54, 12), wood);
    stem.position.set(TABLE.x, 0.28, TABLE.z);
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.03, 24), wood);
    foot.position.set(TABLE.x, 0.015, TABLE.z);
    top.castShadow = stem.castShadow = true;
    M.add(top, stem, foot);
    // popkornbollen
    const bowlMat = new THREE.MeshStandardMaterial({ color: '#c3262b', roughness: 0.35, side: THREE.DoubleSide });
    const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.14, 24, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), bowlMat);
    bowl.position.set(TABLE.x + 0.07, 0.72, TABLE.z - 0.04);
    M.add(bowl);
    const corn = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.024, 0), new THREE.MeshStandardMaterial({ color: '#f6ecc9', roughness: 0.9, flatShading: true }), 90);
    const rng = mulberry(3);
    const mtx = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    for (let i = 0; i < 90; i++) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * 0.13;
      const h = 0.005 + (1 - r / 0.13) * 0.05 * rng();
      q.setFromEuler(new THREE.Euler(rng() * 6, rng() * 6, rng() * 6));
      const s = 0.8 + rng() * 0.6;
      mtx.compose(new THREE.Vector3(bowl.position.x + Math.cos(a) * r, 0.72 + h - 0.01, bowl.position.z + Math.sin(a) * r), q, new THREE.Vector3(s, s * 0.8, s));
      corn.setMatrixAt(i, mtx);
    }
    M.add(corn);
    // to kopper i Samfundet-rødt
    const cup = new THREE.MeshStandardMaterial({ color: '#a3161d', roughness: 0.3 });
    for (const [dx, dz] of [
      [-0.15, 0.1],
      [-0.08, -0.17],
    ]) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.036, 0.09, 18), cup);
      c.position.set(TABLE.x + dx, 0.623, TABLE.z + dz);
      const h = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.007, 8, 14), cup);
      h.position.set(TABLE.x + dx + 0.048, 0.625, TABLE.z + dz);
      h.rotation.y = Math.PI / 2;
      const coffee = new THREE.Mesh(new THREE.CircleGeometry(0.036, 18), new THREE.MeshStandardMaterial({ color: '#2b160b', roughness: 0.15 }));
      coffee.rotation.x = -Math.PI / 2;
      coffee.position.set(TABLE.x + dx, 0.66, TABLE.z + dz);
      M.add(c, h, coffee);
    }
  }

  // revyheftet på sofaen
  const booklet = new THREE.Mesh(
    new THREE.BoxGeometry(0.2, 0.008, 0.28),
    [0, 0, 1, 0, 0, 0].map((i) => (i ? new THREE.MeshStandardMaterial({ map: bookletTexture(MIMRE.chaerrity), roughness: 0.6 }) : new THREE.MeshStandardMaterial({ color: '#f3efe6' }))),
  );
  booklet.position.set(-0.5, 0.52, SOFA_Z + 0.18);
  booklet.rotation.set(0.08, 0.5, 0);
  M.add(booklet);
  const bookletMats = booklet.material as THREE.MeshStandardMaterial[];

  // ---------- projektoren bak sofaen ----------
  const reels: THREE.Mesh[] = [];
  {
    const P = new THREE.Group();
    P.position.set(0, 0, -1.82);
    M.add(P);
    // trillebordet
    const cart = new THREE.MeshStandardMaterial({ color: '#2a2b2e', roughness: 0.5, metalness: 0.6 });
    const topB = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.035, 0.5), cart);
    topB.position.y = 1.44;
    const shelf = topB.clone();
    shelf.position.y = 0.32;
    P.add(topB, shelf);
    const legG = new THREE.CylinderGeometry(0.014, 0.014, 1.42, 8);
    for (const x of [-0.25, 0.25])
      for (const z of [-0.22, 0.22]) {
        const l = new THREE.Mesh(legG, cart);
        l.position.set(x, 0.72, z);
        P.add(l);
      }
    // ekstra filmbokser på hylla
    const can = new THREE.MeshStandardMaterial({ color: '#7d8a94', roughness: 0.35, metalness: 0.8 });
    for (let i = 0; i < 3; i++) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.035, 28), can);
      c.position.set(0.02 * i, 0.36 + 0.037 * i, 0.01 * i);
      P.add(c);
    }
    // selve projektoren
    const body = new THREE.MeshStandardMaterial({ color: '#3d4b40', roughness: 0.45, metalness: 0.55 });
    const chrome = new THREE.MeshStandardMaterial({ color: '#c8cdd2', roughness: 0.2, metalness: 1 });
    const housing = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.24, 0.36, 3, 0.03), body);
    housing.position.set(0, 1.6, 0.02);
    housing.castShadow = true;
    P.add(housing);
    const motor = new THREE.Mesh(new RoundedBoxGeometry(0.18, 0.12, 0.2, 2, 0.02), body);
    motor.position.set(-0.17, 1.52, -0.02);
    P.add(motor);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.05, 0.16, 20), chrome);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(0, LENS.y, 0.26);
    P.add(lens);
    const glass = new THREE.Mesh(new THREE.CircleGeometry(0.036, 20), new THREE.MeshBasicMaterial({ color: '#2a2a30' }));
    glass.position.set(0, LENS.y, 0.341);
    glass.name = 'linse';
    P.add(glass);
    // armene og spolene
    const reelMat = new THREE.MeshStandardMaterial({ map: reelTexture(), transparent: true, alphaTest: 0.5, roughness: 0.5, metalness: 0.4, side: THREE.DoubleSide });
    for (const [z, y] of [
      [0.2, 2.02],
      [-0.2, 1.98],
    ]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.02, y - 1.7, 0.03), chrome);
      arm.position.set(0.04, (y + 1.7) / 2, z * 0.7);
      arm.rotation.x = z > 0 ? -0.35 : 0.35;
      P.add(arm);
      const r = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.44), reelMat);
      r.rotation.y = Math.PI / 2;
      r.position.set(0.06, y, z);
      P.add(r);
      reels.push(r);
    }
  }
  const lensMat = (M.getObjectByName('linse') as THREE.Mesh).material as THREE.MeshBasicMaterial;

  // strålen fra projektoren og støvet i den
  const beamMat = beamMaterial('#fff1d6', 2.0, 0.55);
  const beamDir = SCREEN_C.clone().sub(LENS);
  const beamLen = beamDir.length() - 0.05;
  beamDir.normalize();
  const beamQ = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), beamDir);
  const beam = new THREE.Mesh(beamGeometry(beamLen, 0.035, 2.05, 32), beamMat);
  beam.position.copy(LENS);
  beam.quaternion.copy(beamQ);
  beam.renderOrder = 2;
  M.add(beam);
  const DUST = 420;
  const dustBase = new Float32Array(DUST * 4);
  {
    const rng = mulberry(11);
    for (let i = 0; i < DUST; i++) {
      const t = 0.3 + rng() * 0.55; // foran sofaen (rett over hodet blir kornene for store)
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * (0.035 + 2.0 * t) * 0.85;
      dustBase[i * 4] = t * beamLen;
      dustBase[i * 4 + 1] = Math.cos(a) * r;
      dustBase[i * 4 + 2] = Math.sin(a) * r;
      dustBase[i * 4 + 3] = rng() * 100;
    }
  }
  const dustGeo = new THREE.BufferGeometry();
  const dustPos = new Float32Array(DUST * 3);
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({ color: '#fff3dc', size: 0.022, map: dotTexture(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.position.copy(LENS);
  dust.quaternion.copy(beamQ);
  dust.frustumCulled = false;
  M.add(dust);

  // ---------- sceneteppet og lerretet ----------
  const curtain = buildCurtain(rig.drape.material as THREE.Material);
  M.add(curtain.group);

  const S = new THREE.Group();
  S.name = 'mimre-lerret';
  S.position.set(0, SCREEN.lift, SCREEN.z);
  S.rotation.y = Math.PI; // flaten (+z) mot salen
  M.add(S);
  const black = new THREE.MeshStandardMaterial({ color: '#0c0c0e', roughness: 0.8 });
  {
    const fr = new THREE.Mesh(new THREE.BoxGeometry(SCREEN.w + 0.18, SCREEN.h + 0.18, 0.04), black);
    fr.position.set(0, SCREEN_C.y, 0);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, SCREEN.w + 0.5, 12), black);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, SCREEN.y0 + SCREEN.h + 0.15, 0);
    S.add(fr, bar);
    const steel = new THREE.MeshStandardMaterial({ color: '#55585e', roughness: 0.4, metalness: 0.8 });
    for (const x of [-SCREEN.w / 2 + 0.3, SCREEN.w / 2 - 0.3]) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 6, 4), steel);
      c.position.set(x, SCREEN.y0 + SCREEN.h + 3.15, 0);
      S.add(c);
    }
  }
  const screenOff = new THREE.MeshStandardMaterial({ color: '#e8e6e0', roughness: 0.95 });
  const screenLit = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
  // hullet for YouTube-spilleren: skriver svart med alfa 0, så spilleren bak lerretet syns
  const screenHole = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: false, opacity: 0, blending: THREE.NoBlending });
  const screen = new THREE.Mesh<THREE.PlaneGeometry, THREE.Material>(new THREE.PlaneGeometry(SCREEN.w, SCREEN.h), screenOff);
  screen.position.set(0, SCREEN_C.y, 0.025);
  S.add(screen);

  // ---------- lysene ----------
  const lampLight = new THREE.PointLight(0xffb066, 0, 9, 2);
  lampLight.position.set(LAMP.x, 1.46, LAMP.z);
  L.add(lampLight);
  const screenLight = new THREE.SpotLight(0xffffff, 0, 30, 0.95, 1, 1.4);
  screenLight.position.copy(SCREEN_C).add(new THREE.Vector3(0, -0.3, -0.6));
  screenLight.target.position.set(0, 0.6, SOFA_Z - 1.5);
  L.add(screenLight, screenLight.target);

  // salslyset som dempes (samme lys som konserten styrer, se storsalKonsert.ts)
  const room: { l: THREE.Light; i0: number }[] = [];
  roomLights?.traverse((o) => {
    const l = o as THREE.Light;
    if (l.isLight) room.push({ l, i0: l.intensity });
  });
  const panelsE0 = rig.bluePanels.emissiveIntensity;
  // kulissene på scenen (revy.ts): LED-lysene dempes med salslyset, de blå strålene slås av
  const stageMats: { m: THREE.MeshStandardMaterial; e0: number }[] = [];
  const stageBeams: { m: THREE.ShaderMaterial; i0: number }[] = [];
  // blinderne og parkannene i salens rigg lyser svakt selv når de er av
  for (const m of [rig.blinderMat, rig.parLens]) if (m && m.emissiveIntensity > 0) stageMats.push({ m, e0: m.emissiveIntensity });

  // ---------- video ----------
  const leader = makeLeader();
  const yt = new YouTubeScreen();
  const sound = new ProjectorSound();
  const video = document.createElement('video');
  video.crossOrigin = 'anonymous';
  video.playsInline = true;
  video.preload = 'auto';
  const videoTex = new THREE.VideoTexture(video);
  videoTex.colorSpace = THREE.SRGBColorSpace;
  const [sampleC, sampleG] = canvas(8, 5);
  const sampleCtx = sampleC.getContext('2d', { willReadFrequently: true }) ?? sampleG;
  const screenColor = new THREE.Color(1, 1, 1);
  const sampleColor = new THREE.Color();
  let screenLum = 1;
  let sampleN = 0;

  // ---------- tilstanden ----------
  let def: MimreDef | null = null;
  let phase: Phase = 'off';
  let mode: ScreenMode = 'off';
  let source: 'mp4' | 'youtube' | null = null;
  let now = 0;
  let phaseT = 0;
  let needSound = false;
  let playCheck = -1;
  let warm = false;
  let leaveAfter = false;
  const tw = { drop: new Tween(0), open: new Tween(0), screen: new Tween(0), beam: new Tween(0), house: new Tween(1), lamp: new Tween(0), spots: new Tween(1), zoom: new Tween(0) };
  let events: { t: number; fn: () => void }[] = [];
  const at = (dt: number, fn: () => void) => events.push({ t: now + dt, fn });
  let lastOpen = 0;
  let sway = 0;
  let swayV = 0;
  let onChange: (() => void) | null = null;
  const changed = () => onChange?.();

  const setPhase = (p: Phase) => {
    phase = p;
    phaseT = now;
    changed();
  };

  async function prepareVideo(d: MimreDef) {
    source = null;
    if (d.video) {
      const ok = await fetch(d.video, { method: 'HEAD' })
        .then((r) => r.ok && (r.headers.get('content-type') ?? '').startsWith('video'))
        .catch(() => false);
      if (ok) {
        if (!video.src.endsWith(d.video)) video.src = d.video;
        video.currentTime = 0;
        video.load();
        source = 'mp4';
        return;
      }
    }
    if (d.youtube) {
      yt.load(d.youtube);
      source = 'youtube';
    }
  }

  function startFilm() {
    setPhase('film');
    needSound = false;
    if (source === 'mp4') {
      mode = 'video';
      video.currentTime = 0;
      video.play().catch(() => {
        // uten lyd hvis nettleseren stopper avspillingen
        video.muted = true;
        needSound = true;
        void video.play().catch(() => {});
        changed();
      });
    } else if (source === 'youtube') {
      mode = 'hole';
      yt.show(true);
      yt.command('unMute');
      yt.command('setVolume', [100]);
      yt.command('playVideo');
      playCheck = now + 3;
    } else {
      outro(); // ingen video å vise
    }
  }

  function outro() {
    if (phase === 'outro' || phase === 'off' || phase === 'room') return;
    events = [];
    setPhase('outro');
    needSound = false;
    video.pause();
    if (yt.active) yt.command('pauseVideo');
    yt.unload();
    mode = 'card';
    tw.beam.go(1, now, 0, 0.2);
    tw.zoom.go(0, now, 0.4, 3.2);
    tw.spots.go(1, now, 7.4, 2.0);
    tw.drop.go(1, now, 0, 1.5);
    tw.screen.go(1, now, 0, 1.5);
    tw.open.go(0, now, 2.8, 2.8);
    at(5.7, () => {
      tw.beam.go(0, now, 0, 0.6);
      mode = 'off';
    });
    tw.house.go(1, now, 6.0, 2.6);
    tw.lamp.go(1, now, 6.0, 2.0);
    tw.drop.go(0, now, 7.4, 2.6);
    tw.screen.go(0, now, 7.6, 2.8);
    at(10.6, () => {
      sound.stop();
      if (leaveAfter) api.set(null); // reiste seg fra sofaen: stua forsvinner når lyset er på igjen
      else setPhase('room');
    });
  }

  const api = {
    group: root,
    get phase() {
      return phase;
    },
    get active() {
      return phase !== 'off';
    },
    get playing() {
      return phase === 'intro' || phase === 'count' || phase === 'film';
    },
    /** Spilleren stoppet lyden (nettleseren tillot ikke lyd): «Slå på lyden» vises. */
    get needSound() {
      return needSound;
    },
    /** Salslyset: 1 = vanlig, 0 = mørkt (miljølyset dimmes med det). */
    get house() {
      return tw.house.v;
    },
    /** Kalles når tilstanden endrer seg (knappene i panelet). */
    set onChange(f: (() => void) | null) {
      onChange = f;
    },
    /** CSS3D-laget med YouTube-spilleren (legges bak lerretet/canvas). */
    get cssElement() {
      return yt.renderer.domElement;
    },
    setSize(w: number, h: number) {
      yt.renderer.setSize(w, h);
    },
    /** Kulissene (revyene) som dempes under filmen. */
    setStage(stage: THREE.Object3D) {
      const seen = new Set<THREE.Material>();
      stage.traverse((o) => {
        const mm = (o as THREE.Mesh).material;
        if (!mm) return;
        for (const m of Array.isArray(mm) ? mm : [mm]) {
          if (seen.has(m)) continue;
          seen.add(m);
          const sm = m as THREE.ShaderMaterial;
          if (sm.isShaderMaterial && sm.uniforms?.intensity) stageBeams.push({ m: sm, i0: sm.uniforms.intensity.value });
          else if ((m as THREE.MeshStandardMaterial).isMeshStandardMaterial && (m as THREE.MeshStandardMaterial).emissiveIntensity > 0)
            stageMats.push({ m: m as THREE.MeshStandardMaterial, e0: (m as THREE.MeshStandardMaterial).emissiveIntensity });
        }
      });
    },
    /** Hvor mye kameraet er zoomet inn på lerretet (0–1). */
    get zoom() {
      return tw.zoom.v;
    },
    /** Vis stua for revyen (eller ta den bort med null). */
    set(id: string | null) {
      const d = id ? (MIMRE[id] ?? null) : null;
      if (!d) {
        leaveAfter = false;
        if (phase === 'off') return;
        events = [];
        video.pause();
        yt.unload();
        sound.stop();
        mode = 'off';
        for (const t of Object.values(tw)) t.set(0);
        tw.house.set(1);
        tw.spots.set(1);
        setPhase('off');
        api.update(0);
        for (const r of room) r.l.intensity = r.i0;
        rig.bluePanels.emissiveIntensity = panelsE0;
        for (const m of stageMats) m.m.emissiveIntensity = m.e0;
        for (const b of stageBeams) b.m.uniforms.intensity.value = b.i0;
        return;
      }
      def = d;
      (bookletMats[2].map as THREE.CanvasTexture).image = bookletTexture(d).image;
      bookletMats[2].map!.needsUpdate = true;
      if (phase === 'off') {
        for (const t of Object.values(tw)) t.set(0);
        tw.house.set(1);
        tw.spots.set(1);
        tw.lamp.set(0);
        tw.lamp.go(1, now, 0.3, 1.2);
        setPhase('room');
      }
    },
    /** Snurr film. */
    play() {
      if (!def || (phase !== 'room' && phase !== 'outro')) return;
      events = [];
      leaveAfter = false;
      video.muted = false;
      const prep = prepareVideo(def);
      sound.start();
      setPhase('intro');
      mode = 'off';
      tw.house.go(0, now, 0, 3.6);
      tw.lamp.go(0.55, now, 0.4, 3.0);
      tw.spots.go(0, now, 0, 1.6); // de blå spottene over scenen lyser ned der lerretet kommer
      tw.drop.go(1, now, 0.2, 2.6);
      tw.screen.go(1, now, 1.6, 2.6);
      tw.zoom.go(1, now, 8.6, 4.2); // kameraet zoomer inn på lerretet under nedtellingen
      at(3.7, () => {
        tw.beam.go(1, now, 0, 0.9);
        mode = 'light';
      });
      tw.open.go(1, now, 4.6, 3.4);
      at(8.2, () => {
        setPhase('count');
        mode = 'count';
      });
      at(11.2, () => sound.beep());
      // filmen starter når nedtellingen er ferdig (og videoen er funnet)
      at(13.2, () => void prep.then(() => phase === 'count' && startFilm()));
    },
    /** Reis deg fra sofaen: går filmen, avsluttes den som når den er ferdig (teppet lukkes, lyset
     * kommer gradvis på, lerretet heises opp), og stua forsvinner etterpå. Ellers forsvinner den med en gang. */
    leave() {
      if (phase === 'intro' || phase === 'count' || phase === 'film' || phase === 'outro') {
        leaveAfter = true;
        if (phase === 'outro') changed();
        else outro();
      } else api.set(null);
    },
    /** Stua forsvinner når filmen er avsluttet. */
    get leaving() {
      return leaveAfter && phase !== 'off';
    },
    /** Stopp filmen (teppet lukkes og lyset kommer på). */
    stop() {
      if (phase === 'intro' || phase === 'count' || phase === 'film') outro();
    },
    /** Slå på lyden når nettleseren startet videoen uten. */
    unmute() {
      needSound = false;
      if (source === 'mp4') video.muted = false;
      else {
        yt.command('unMute');
        yt.command('setVolume', [100]);
      }
      changed();
    },
    /** Vis alt (for å kompilere skyggeleggerne mens siden laster), eller gå tilbake. */
    warm(on: boolean) {
      warm = on;
      M.visible = on || phase !== 'off';
      if (on) {
        beamMat.uniforms.intensity.value = 0.3;
        curtain.shape(0, 0, 0);
        S.position.y = 0;
      } else api.update(0);
    },
    update(dt: number) {
      now += dt;
      if (events.length) {
        const due = events.filter((e) => e.t <= now);
        events = events.filter((e) => e.t > now);
        for (const e of due) e.fn();
      }
      if (warm) return;
      M.visible = phase !== 'off';
      for (const t of Object.values(tw)) t.update(now);
      if (phase === 'off') {
        lampLight.intensity = 0;
        screenLight.intensity = 0;
        return;
      }

      // teppet: senkes, trekkes til sidene, og svinger litt etter
      const open = tw.open.v;
      const vel = dt > 0 ? (open - lastOpen) / dt : 0;
      lastOpen = open;
      swayV += (-vel * 0.5 - sway) * 18 * dt - swayV * 4 * dt;
      sway = THREE.MathUtils.clamp(sway + swayV * dt, -0.6, 0.6);
      curtain.shape(open, (1 - tw.drop.v) * CURTAIN.lift, sway);
      S.position.y = (1 - tw.screen.v) * SCREEN.lift;

      // salslyset og stålampen
      const h = tw.house.v;
      for (const r of room) r.l.intensity = r.i0 * (0.012 + 0.988 * h);
      rig.bluePanels.emissiveIntensity = panelsE0 * (0.15 + 0.85 * h);
      for (const m of stageMats) m.m.emissiveIntensity = m.e0 * (0.1 + 0.9 * h);
      for (const b of stageBeams) b.m.uniforms.intensity.value = b.i0 * tw.spots.v;
      const lamp = tw.lamp.v;
      lampLight.intensity = 2.4 * lamp;
      shadeMat.emissiveIntensity = 0.9 * lamp;
      bulbMat.color.setRGB(1, 0.85, 0.63).multiplyScalar(0.25 + 0.75 * lamp);

      // projektoren: strålen flimrer når den slås på
      let b = tw.beam.v;
      if (b > 0 && b < 0.999) b *= Math.random() < 0.35 ? 0.2 : 1;
      // flimmer når projektoren starter og i nedtellingen, men jevnt lys under selve filmen
      const flick = phase === 'film' ? 1 : 0.92 + 0.08 * Math.sin(now * 151) * Math.sin(now * 37);
      const running = phase === 'count' || phase === 'film' || (phase === 'intro' && tw.beam.v > 0.05) || (phase === 'outro' && tw.beam.v > 0.05);
      for (const r of reels) r.rotation.x += dt * (running ? 3.2 : 0);
      sound.set(running ? (phase === 'film' ? 0.26 : 1) * Math.min(1, tw.beam.v * 2) : 0);
      lensMat.color.setRGB(0.16 + 0.9 * b, 0.16 + 0.86 * b, 0.19 + 0.75 * b);

      // lerretet
      let lum = 0.75;
      let col = WARM_WHITE;
      if (mode === 'off') screen.material = screenOff;
      else if (mode === 'hole') screen.material = screenHole;
      else {
        screen.material = screenLit;
        if (mode === 'light') {
          screenLit.map = null;
          screenLit.color.setRGB(0.8, 0.77, 0.7).multiplyScalar(b * flick);
        } else if (mode === 'count') {
          leader.count(now - phaseT);
          screenLit.map = leader.texture;
          screenLit.color.setScalar(0.95 * flick);
          lum = now - phaseT >= 4 ? 0.05 : 0.6;
        } else if (mode === 'card') {
          leader.card(def!, now - phaseT);
          screenLit.map = leader.texture;
          screenLit.color.setScalar(b);
          lum = 0.25;
        } else if (mode === 'video') {
          screenLit.map = videoTex;
          screenLit.color.setScalar(1);
          // fargen på lyset fra lerretet: snittet av bildet
          if (++sampleN % 4 === 0 && video.readyState >= 2) {
            try {
              sampleCtx.drawImage(video, 0, 0, 8, 5);
              const px = sampleCtx.getImageData(0, 0, 8, 5).data;
              let r = 0;
              let g = 0;
              let bl = 0;
              for (let i = 0; i < px.length; i += 4) {
                r += px[i];
                g += px[i + 1];
                bl += px[i + 2];
              }
              const n = (px.length / 4) * 255;
              // mykt etter bildet, så lyset i salen ikke hopper
              sampleColor.setRGB(r / n, g / n, bl / n, THREE.SRGBColorSpace);
              screenColor.lerp(sampleColor, 0.2);
              screenLum = 0.2126 * screenColor.r + 0.7152 * screenColor.g + 0.0722 * screenColor.b;
            } catch {
              screenLum = 0.4;
            }
          }
          col = screenColor;
          lum = screenLum;
        }
        if (screenLit.map !== (screenLit.userData.map ?? null)) {
          screenLit.userData.map = screenLit.map;
          screenLit.needsUpdate = true;
        }
      }
      if (mode === 'hole') {
        // YouTube: lyset kan ikke leses av bildet, så det flimrer mykt som en film
        col = FILM_BLUE;
        lum = 0.45;
        if (playCheck > 0 && now > playCheck) {
          playCheck = -1;
          if (yt.state !== 1) {
            // ingen lyd uten et klikk i spilleren: start dempet og vis «Slå på lyden»
            yt.command('mute');
            yt.command('playVideo');
            needSound = true;
            changed();
          }
        }
      }
      const glow = mode === 'off' ? 0 : b;
      screenLight.color.copy(col);
      screenLight.intensity = 55 * glow * Math.max(0.05, lum);
      beamMat.uniforms.intensity.value = 0.6 * b * flick * (0.55 + 0.6 * Math.min(1, lum));

      // støvet i strålen
      dustMat.opacity = 0.55 * b;
      if (b > 0.01) {
        for (let i = 0; i < DUST; i++) {
          const ph = dustBase[i * 4 + 3];
          dustPos[i * 3] = dustBase[i * 4 + 1] + 0.05 * Math.sin(now * 0.31 + ph);
          dustPos[i * 3 + 1] = dustBase[i * 4] + 0.25 * Math.sin(now * 0.07 + ph * 1.3);
          dustPos[i * 3 + 2] = dustBase[i * 4 + 2] + 0.05 * Math.cos(now * 0.23 + ph * 0.7);
        }
        dustGeo.attributes.position.needsUpdate = true;
      }
    },
    /** YouTube-spilleren tegnes på lerretets plass (etter at scenen er tegnet). */
    renderCss(camera: THREE.Camera) {
      if (yt.active) yt.render(screen, SCREEN.w, camera);
    },
  };
  video.addEventListener('ended', () => outro());
  yt.onEnded = () => outro();
  return api;
}
