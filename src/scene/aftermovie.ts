import * as THREE from 'three';
import type { Drive } from './concert';
import { scanMusic, type Cues } from './musicScan';
import known from '../data/aftermovie.json';

/*
 * Aftermovie-modus: en video (f.eks. UKA-aftermovien fra Dødens dal) spilles på skjermene, og showet
 * følger musikken og bildet:
 *
 *  - Lyden skannes på forhånd når videoen lastes (musicScan.ts): slag med styrke, tempo per låt, takter,
 *    lydstyrke, kraftige partier og dropp. Under avspillingen leses alt av på videoens tid, så publikum
 *    hopper på slaget, lysene blinker på bassen, og pyroen går på droppene. Resultatet huskes i
 *    nettleseren (samme fil skannes ikke på nytt).
 *  - Bildet leses mens det spilles (ti ganger i sekundet, nedskalert): den mest fargerike fargen styrer
 *    lyset, og et klipp i videoen gir nytt lysmønster.
 *  - Laserpartiene (alt annet lys av) er lest av bildene for hånd og ligger i data/aftermovie.json; de
 *    brukes når videoen har samme lengde. (En automatisk laserdetektor forvekslet mørke nærbilder med
 *    laser.)
 *  - Mens skanningen pågår (et halvt sekund eller så), lyttes det live på bassen i stedet.
 *
 * Videoen må ligge som fil (mp4/webm): en YouTube-video kan ikke brukes som tekstur, og lyden fra en
 * innebygd spiller kan ikke analyseres. Fila velges i panelet, dras inn i vinduet, eller legges som
 * public/aftermovie.mp4 (lastes da av seg selv; ligger i git, så den finnes overalt).
 */

const CACHE = 'aftermovie-cues-v2:';

export class Aftermovie {
  readonly video: HTMLVideoElement;
  readonly texture: THREE.VideoTexture;
  cues: Cues | null = null;
  private scanId = 0;
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  // lyden dempes og blir «innestengt» når man hører den utenfra teltet
  private muffle: BiquadFilterNode | null = null;
  private volume: GainNode | null = null;
  private bins = new Uint8Array(0);
  private url: string | null = null;
  // bildet
  private frame = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  private prevPix: Uint8ClampedArray | null = null;
  private lastSample = -1;
  private tint = new THREE.Color();
  private hasTint = false;
  private cut = false;
  // pyro fra skanningen
  private lastT = 0;
  // live-lytting (før skanningen er ferdig)
  private bassAvg = 0;
  private lastOnset = -10;
  private period = 0.47;
  private beats = 0;
  private kick = 0;
  private sm = 0;
  private peak = 0.02;
  private t = 0;

  constructor() {
    const v = document.createElement('video');
    v.crossOrigin = 'anonymous';
    v.playsInline = true;
    v.preload = 'auto';
    this.video = v;
    this.texture = new THREE.VideoTexture(v);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.frame.canvas.width = 32;
    this.frame.canvas.height = 18;
  }

  get loaded() {
    return !!this.url;
  }
  get playing() {
    return !this.video.paused && !this.video.ended;
  }

  /** Laster en video (URL eller fil) og starter skanningen av lyden. */
  load(src: string | File, onScanned?: (c: Cues) => void) {
    if (this.url?.startsWith('blob:')) URL.revokeObjectURL(this.url);
    this.url = typeof src === 'string' ? src : URL.createObjectURL(src);
    this.video.src = this.url;
    this.video.currentTime = 0;
    this.cues = null;
    this.prevPix = null;
    this.lastT = 0;
    void this.scan(src, onScanned);
  }

  private async scan(src: string | File, done?: (c: Cues) => void) {
    const id = ++this.scanId;
    const key = CACHE + (typeof src === 'string' ? src : `${src.name}:${src.size}:${src.lastModified}`);
    try {
      const hit = localStorage.getItem(key);
      if (hit) {
        this.cues = JSON.parse(hit) as Cues;
        done?.(this.cues);
        return;
      }
    } catch {
      /* ingen lagring tilgjengelig */
    }
    const data = typeof src === 'string' ? await (await fetch(src)).arrayBuffer() : await src.arrayBuffer();
    const cues = await scanMusic(data);
    if (id !== this.scanId) return; // en annen video er lastet i mellomtiden
    this.cues = cues;
    try {
      localStorage.setItem(key, JSON.stringify(cues));
    } catch {
      /* full eller blokkert lagring: skannes på nytt neste gang */
    }
    done?.(cues);
  }

  /** Starter avspillingen (må skje etter et klikk, så nettleseren tillater lyd). */
  async play() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      const srcNode = this.ctx.createMediaElementSource(this.video);
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 2048;
      this.analyser.smoothingTimeConstant = 0.5;
      srcNode.connect(this.analyser);
      this.muffle = this.ctx.createBiquadFilter();
      this.muffle.type = 'lowpass';
      this.muffle.frequency.value = 20000;
      this.muffle.Q.value = 0.7;
      this.volume = this.ctx.createGain();
      srcNode.connect(this.muffle).connect(this.volume).connect(this.ctx.destination);
      this.bins = new Uint8Array(this.analyser.frequencyBinCount);
    }
    await this.ctx.resume();
    await this.video.play();
  }

  pause() {
    this.video.pause();
  }

  /**
   * Hvor lytteren (kameraet) er: inne i teltet høres alt klart; utenfor tar teltduken diskanten
   * (lavpass ned mot ca. 350 Hz, bassen går igjennom), og lyden blir svakere jo lenger unna.
   */
  setListener(inside: boolean, distance: number) {
    if (!this.ctx || !this.muffle || !this.volume) return;
    const now = this.ctx.currentTime;
    const freq = inside ? 20000 : Math.max(220, 650 - distance * 1.2);
    const gain = inside ? 1 : Math.max(0.12, Math.min(0.7, 0.7 - (distance - 20) / 500));
    this.muffle.frequency.setTargetAtTime(freq, now, 0.25);
    this.volume.gain.setTargetAtTime(gain, now, 0.25);
  }

  /** Leser bildet: den mest fargerike fargen og om det klippet. */
  private sampleFrame() {
    const v = this.video;
    const now = v.currentTime;
    this.cut = false;
    if (Math.abs(now - this.lastSample) < 0.1 || v.readyState < 2) return;
    this.lastSample = now;
    const g = this.frame;
    g.drawImage(v, 0, 0, 32, 18);
    const px = g.getImageData(0, 0, 32, 18).data;
    let r = 0;
    let gg = 0;
    let b = 0;
    let w = 0;
    let diff = 0;
    for (let i = 0; i < px.length; i += 4) {
      const R = px[i];
      const G = px[i + 1];
      const B = px[i + 2];
      const mx = Math.max(R, G, B);
      const sat = mx ? (mx - Math.min(R, G, B)) / mx : 0;
      const wt = sat * sat * (mx / 255); // fargerike og lyse piksler teller mest
      r += R * wt;
      gg += G * wt;
      b += B * wt;
      w += wt;
      if (this.prevPix) diff += Math.abs(R - this.prevPix[i]) + Math.abs(G - this.prevPix[i + 1]) + Math.abs(B - this.prevPix[i + 2]);
    }
    this.cut = !!this.prevPix && diff / (px.length * 0.75) > 60; // stort bildeskifte = klipp
    this.prevPix = px;
    this.hasTint = w > 4;
    if (this.hasTint) this.tint.setRGB(r / w / 255, gg / w / 255, b / w / 255, THREE.SRGBColorSpace);
  }

  /** Gir showet takt, styrke og farge for øyeblikket videoen er på. */
  update(dt: number): Drive {
    this.t += dt;
    this.sampleFrame();
    const tint = this.hasTint ? this.tint : null;
    const c = this.cues;
    if (c) {
      // det vi hører kommer litt etter videoens tid (lydutgangens forsinkelse)
      const t = this.video.currentTime - (this.ctx?.outputLatency ?? 0);
      if (t < this.lastT - 0.5) this.lastT = t; // spolt tilbake
      // siste slag før t (binærsøk)
      let lo = 0;
      let hi = c.beats.length - 1;
      if (!c.beats.length || t < c.beats[0]) hi = -1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (c.beats[mid] <= t) lo = mid;
        else hi = mid - 1;
      }
      let beat = 0;
      let kick = 0;
      if (hi >= 0) {
        const i = hi;
        const next = c.beats[i + 1] ?? c.beats[i] + 0.5;
        const since = t - c.beats[i];
        beat = c.count[i] + Math.min(0.999, since / (next - c.beats[i]));
        const sure = c.confidence[i] > 0.35 ? 1 : 0.25;
        kick = since < 0.6 ? Math.exp(-since * 7) * (0.35 + 0.65 * c.strength[i]) * sure : 0;
      }
      const level = c.loud[Math.max(0, Math.min(c.loud.length - 1, Math.round(t * 10)))] ?? 0;
      const hype = c.hype.some(([a, b]) => t >= a && t <= b);
      // pyro litt før droppet, så flammene står oppe når det smeller
      const pyro = this.playing && c.drops.some((d) => d - 0.06 > this.lastT && d - 0.06 <= t);
      this.lastT = t;
      // laserpartier lest av bildene (data/aftermovie.json), når det er samme video
      const laser = Math.abs(this.video.duration - known.duration) < 0.6 && known.lasers.some(([a, b]) => t >= a && t <= b);
      return { beat, kick, level: this.playing ? level : level * 0.5, hype: this.playing && hype, pyro, tint, cut: this.cut, laser };
    }
    return { ...this.live(dt), tint, cut: this.cut };
  }

  /** Lytter live på bassen (brukes til skanningen er ferdig). */
  private live(dt: number): Drive {
    const a = this.analyser;
    if (!a || !this.playing) {
      this.kick *= Math.exp(-dt * 6);
      return { beat: this.beats, kick: this.kick, level: 0.5, hype: false, pyro: false };
    }
    a.getByteFrequencyData(this.bins);
    const hz = this.ctx!.sampleRate / a.fftSize;
    const band = (f0: number, f1: number) => {
      let s = 0;
      const i0 = Math.max(1, Math.floor(f0 / hz));
      const i1 = Math.min(this.bins.length - 1, Math.ceil(f1 / hz));
      for (let i = i0; i <= i1; i++) s += this.bins[i];
      return s / ((i1 - i0 + 1) * 255);
    };
    const bass = band(40, 160);
    const all = band(40, 8000);
    this.sm += (all - this.sm) * (1 - Math.exp(-dt * 6));
    this.peak = Math.max(this.sm, this.peak * Math.exp(-dt * 0.05));
    const prev = this.bassAvg;
    this.bassAvg += (bass - this.bassAvg) * (1 - Math.exp(-dt * 3));
    const since = this.t - this.lastOnset;
    if (bass > prev * 1.18 + 0.03 && bass > 0.25 && since > 0.28) {
      if (since < 1.2) this.period += (since - this.period) * 0.25;
      this.lastOnset = this.t;
      this.beats = Math.floor(this.beats) + 1;
      this.kick = 1;
    } else {
      this.kick *= Math.exp(-dt * 6);
      this.beats = Math.floor(this.beats) + Math.min(0.97, since / this.period);
    }
    return { beat: this.beats, kick: this.kick, level: Math.min(1, this.sm / this.peak), hype: false, pyro: false };
  }
}
