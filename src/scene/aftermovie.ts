import * as THREE from 'three';
import type { Drive, PartKind } from './concert';
import { scanMusic, type Cues } from './musicScan';
import known from '../data/aftermovie.json';

/** En del av låta: start (s), type, energi ved start og slutt, og slagnummeret der den starter. */
interface PartAt {
  t: number;
  kind: PartKind | 'end';
  e0: number;
  e1: number;
  beat: number;
}
type PartSpec = [number, string, number, number?];

/**
 * Delene i låta når den ikke er lest for hånd: kraftige partier (hype) blir dropp, de 16 slagene før blir
 * oppbygging, og resten er rolig eller jevnt driv etter lydstyrken rundt.
 */
function autoParts(c: Cues): PartSpec[] {
  const period = 60 / (c.bpm || 120);
  const L = (t: number) => c.loud[Math.max(0, Math.min(c.loud.length - 1, Math.round(t * 10)))] ?? 0;
  const avg = (t0: number, t1: number) => {
    let s = 0;
    let n = 0;
    for (let t = t0; t < t1; t += 0.1) {
      s += L(t);
      n++;
    }
    return n ? s / n : 0;
  };
  const kindAt = (t: number) => {
    for (const [a, b] of c.hype) {
      if (t >= a && t < b) return 'peak';
      if (t >= a - 16 * period && t < a) return 'build';
    }
    return avg(t - 2, t + 2) < 0.42 ? 'calm' : 'groove';
  };
  const runs: [number, string][] = [];
  for (let t = 0; t < c.duration; t += 0.1) {
    const k = kindAt(t);
    if (!runs.length || runs[runs.length - 1][1] !== k) runs.push([t, k]);
  }
  // rolige og jevne biter kortere enn 4 s slås sammen med den forrige
  const out: PartSpec[] = [];
  runs.forEach(([t, k], i) => {
    const end = runs[i + 1]?.[0] ?? c.duration;
    if ((k === 'calm' || k === 'groove') && end - t < 4 && out.length) return;
    if (out.length && out[out.length - 1][1] === k) return;
    const e = k === 'peak' ? 1 : k === 'build' ? 0.45 : k === 'calm' ? 0.15 : 0.5;
    out.push(k === 'build' ? [t, k, e, 0.95] : [t, k, e]);
  });
  out.push([c.duration, 'end', 0]);
  return out;
}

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
 *  - Pyro som holdes inne et par sekunder på utvalgte dropp ligger også der (pyro: [start, sekunder]).
 *  - Delene i låta (rolig, oppbygging, blackout, dropp, break) er lest av lydsporet for hånd og ligger i
 *    samme fil; de styrer hvor mye lysshowet gir (se concert.ts). For andre videoer utledes de av skanningen.
 *  - Mens skanningen pågår (et halvt sekund eller så), lyttes det live på bassen i stedet.
 *
 * Videoen må ligge som fil (mp4/webm): en YouTube-video kan ikke brukes som tekstur, og lyden fra en
 * innebygd spiller kan ikke analyseres. Fila velges i panelet, dras inn i vinduet, eller legges som
 * public/aftermovie.mp4 (lastes da av seg selv; ligger i git, så den finnes overalt).
 */

const CACHE = 'aftermovie-cues-v2:';

/** Sekunder lyden (og blinderne) toner ut før videoen slutter. */
const FADE_OUT = 3;
/** Sekunder overlapp mellom rundene av publikumslyden. */
const CROWD_XFADE = 4;
/** Hvor høyt publikumslyden går inne i teltet. */
const CROWD_GAIN = 0.7;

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
  // publikumslyd (public/publikum.mp3) i loop i teltet etter at aftermovien er over
  private crowdBuf: AudioBuffer | null = null;
  private crowdSrc = false; // går publikumslyden
  private crowdVoices: AudioBufferSourceNode[] = [];
  private crowdTrim: [number, number] | null = null;
  private crowdNext = 0;
  private crowdFirst = true;
  private crowdTimer = 0;
  private crowdGain: GainNode | null = null;
  private crowdMuffle: BiquadFilterNode | null = null;
  private crowdLevel = 0; // hvor høyt lytteren hører den (inne/ute, avstand)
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
  // delene i låta (rolig, oppbygging, dropp …), trukket til slagene
  private parts: PartAt[] = [];
  private partsKey = '';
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
    this.stopCrowd();
    if (!this.crowdBuf) {
      const ctx = this.ctx;
      fetch('/publikum.mp3')
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))
        .then((b) => ctx.decodeAudioData(b))
        .then((b) => (this.crowdBuf = b))
        .catch(() => {});
    }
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
    const gain = (inside ? 1 : Math.max(0.12, Math.min(0.7, 0.7 - (distance - 20) / 500))) * this.endFade * this.fadeIn;
    this.muffle.frequency.setTargetAtTime(freq, now, 0.25);
    this.volume.gain.setTargetAtTime(gain, now, 0.25);
    // publikumslyden: klar inne, dempet utenfor, og borte når man zoomer langt ut
    this.crowdLevel = inside ? 1 : Math.max(0, 0.6 - distance / 250);
    if (this.crowdMuffle) this.crowdMuffle.frequency.setTargetAtTime(freq, now, 0.25);
    if (this.crowdSrc && this.crowdGain) this.crowdGain.gain.setTargetAtTime(CROWD_GAIN * this.crowdLevel, now, 1);
  }

  /** Publikumslyden går (fra slutten av aftermovien til konserten stoppes eller videoen startes igjen). */
  get crowdOn() {
    return this.crowdSrc;
  }

  /** Starter publikumslyden i loop, tonet inn over de siste sekundene av videoen. */
  private startCrowd() {
    if (this.crowdSrc || !this.ctx || !this.crowdBuf) return;
    const ctx = this.ctx;
    this.crowdMuffle ??= ctx.createBiquadFilter();
    this.crowdMuffle.type = 'lowpass';
    this.crowdGain = ctx.createGain();
    this.crowdGain.gain.value = 0;
    this.crowdGain.gain.setTargetAtTime(CROWD_GAIN * this.crowdLevel, ctx.currentTime, FADE_OUT / 3);
    this.crowdGain.connect(this.crowdMuffle).connect(ctx.destination);
    // runder av fila som overlapper og tones inn i hverandre, så skjøten ikke høres
    this.crowdTrim ??= crowdTrim(this.crowdBuf);
    this.crowdSrc = true;
    this.crowdNext = ctx.currentTime + 0.05;
    this.crowdFirst = true;
    this.scheduleCrowd();
    this.crowdTimer = window.setInterval(() => this.scheduleCrowd(), 500);
  }

  /** Legger inn nye runder av publikumslyden et par sekunder fram i tid. */
  private scheduleCrowd() {
    const ctx = this.ctx;
    const out = this.crowdGain;
    if (!ctx || !out || !this.crowdBuf || !this.crowdTrim) return;
    const [a, b] = this.crowdTrim;
    const len = b - a;
    const x = Math.min(CROWD_XFADE, len / 3);
    while (this.crowdNext < ctx.currentTime + 3) {
      const t0 = this.crowdNext;
      const src = ctx.createBufferSource();
      src.buffer = this.crowdBuf;
      const g = ctx.createGain();
      // lik effekt gjennom overgangen (sinus/cosinus), første runde starter for fullt (masteren toner inn)
      const n = 32;
      const up = new Float32Array(n);
      const down = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        up[i] = Math.sin(((i / (n - 1)) * Math.PI) / 2);
        down[i] = Math.cos(((i / (n - 1)) * Math.PI) / 2);
      }
      if (this.crowdFirst) g.gain.setValueAtTime(1, t0);
      else g.gain.setValueCurveAtTime(up, t0, x);
      g.gain.setValueCurveAtTime(down, t0 + len - x, x);
      src.connect(g).connect(out);
      src.start(t0, a, len);
      this.crowdVoices.push(src);
      src.onended = () => {
        g.disconnect();
        this.crowdVoices = this.crowdVoices.filter((v) => v !== src);
      };
      this.crowdFirst = false;
      this.crowdNext = t0 + len - x;
    }
  }

  /** Toner ut og stopper publikumslyden. */
  stopCrowd() {
    if (!this.crowdSrc || !this.ctx || !this.crowdGain) return;
    const now = this.ctx.currentTime;
    window.clearInterval(this.crowdTimer);
    this.crowdGain.gain.cancelScheduledValues(now);
    this.crowdGain.gain.setTargetAtTime(0, now, 0.15);
    const gain = this.crowdGain;
    for (const v of this.crowdVoices) {
      v.onended = null;
      try {
        v.stop(now + 1);
      } catch {
        /* ikke startet ennå */
      }
    }
    this.crowdVoices = [];
    window.setTimeout(() => gain.disconnect(), 1200);
    this.crowdSrc = false;
    this.crowdGain = null;
  }

  /** Ekstra styrke 0–1 (inntoning når lyden starter midt i låta, f.eks. i historien). */
  fadeIn = 1;

  /** 1 til de siste sekundene av videoen, så ned mot 0 når den slutter: lyden og blinderne toner ut. */
  get endFade() {
    const d = this.video.duration;
    if (!Number.isFinite(d) || d <= 0) return 1;
    const x = Math.min(1, Math.max(0, (d - this.video.currentTime) / FADE_OUT));
    return x * x * (3 - 2 * x);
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

  /** Indeksen til siste slag før `t` (−1 før første slag). */
  private beatIndex(c: Cues, t: number) {
    let lo = 0;
    let hi = c.beats.length - 1;
    if (!c.beats.length || t < c.beats[0]) return -1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (c.beats[mid] <= t) lo = mid;
      else hi = mid - 1;
    }
    return hi;
  }

  /**
   * Delene i låta: lest for hånd (data/aftermovie.json) når det er samme video, ellers utledet av skanningen.
   * Hver start trekkes til nærmeste slag, så overgangene treffer takten.
   */
  private partsFor(c: Cues) {
    const same = Math.abs(this.video.duration - known.duration) < 0.6;
    const key = `${c.duration}:${c.beats.length}:${same}`;
    if (key === this.partsKey) return this.parts;
    this.partsKey = key;
    const spec = same ? (known.deler as PartSpec[]) : autoParts(c);
    this.parts = spec.map(([t0, kind, e0, e1]) => {
      let t = t0;
      let beat = 0;
      let i = this.beatIndex(c, t0 + 0.25);
      if (i > 0 && Math.abs(c.beats[i - 1] - t0) < Math.abs(c.beats[i] - t0)) i--;
      if (i >= 0 && Math.abs(c.beats[i] - t0) < 0.25) {
        t = c.beats[i];
        beat = c.count[i];
      } else if (i >= 0) {
        const next = c.beats[i + 1] ?? c.beats[i] + 0.47;
        beat = c.count[i] + Math.min(0.999, (t0 - c.beats[i]) / (next - c.beats[i]));
      }
      return { t, kind: kind as PartKind | 'end', e0, e1: e1 ?? e0, beat };
    });
    return this.parts;
  }

  /**
   * Pyroen holdes inne nå (data/aftermovie.json, f.eks. et par sekunder fra droppet ved 55 s), når det er
   * samme video og den spilles.
   */
  /** Satt i update(): alle flammekasterne skal fyre ett skudd nå (data/aftermovie.json, «pyro_alle»). */
  pyroShot = false;
  private shotT = 0;

  get pyroHold() {
    if (!this.playing || Math.abs(this.video.duration - known.duration) >= 0.6) return false;
    const t = this.video.currentTime - (this.ctx?.outputLatency ?? 0);
    return known.pyro.some(([a, s]) => t >= a - 0.06 && t < a + s);
  }

  /** Gir showet takt, styrke og farge for øyeblikket videoen er på. */
  update(dt: number): Drive {
    this.t += dt;
    {
      // ett skudd fra alle når videoen passerer tidene i «pyro_alle» (litt før, så flammene står oppe på tiden)
      const t = this.video.currentTime;
      if (t < this.shotT - 0.5) this.shotT = t; // spolt tilbake
      const same = Math.abs(this.video.duration - known.duration) < 0.6;
      this.pyroShot = this.playing && same && known.pyro_alle.some((a) => a - 0.06 > this.shotT && a - 0.06 <= t);
      this.shotT = t;
    }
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
      // blinderne på for fullt mot slutten (data/aftermovie.json, «blindere_fra»)
      const blind = Math.abs(this.video.duration - known.duration) < 0.6 && t >= known.blindere_fra ? this.endFade : 0;
      // publikumslyden kommer inn mens aftermovien toner ut
      if (this.playing && this.endFade < 1) this.startCrowd();
      // delen av låta vi er i, og hvor langt i den
      const parts = this.partsFor(c);
      let pi = -1;
      for (let k = 0; k < parts.length - 1 && parts[k].t <= t; k++) pi = k;
      let part: Drive['part'];
      if (pi >= 0 && parts[pi].kind !== 'end') {
        const p = parts[pi];
        const progress = Math.min(1, Math.max(0, (t - p.t) / Math.max(0.1, parts[pi + 1].t - p.t)));
        part = { kind: p.kind as PartKind, energy: p.e0 + (p.e1 - p.e0) * progress, progress, start: p.beat, index: pi };
      }
      return { beat, kick, level: this.playing ? level : level * 0.5, hype: this.playing && hype, pyro, tint, cut: this.cut, laser, blind, part };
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

/**
 * Hvor publikumslyden faktisk går for fullt (sekunder inn i fila): fila kan være tonet inn og ut i endene,
 * så de stille kantene hoppes over og rundene overlapper bare der lyden er jevn.
 */
function crowdTrim(buf: AudioBuffer): [number, number] {
  const win = Math.round(buf.sampleRate * 0.25);
  const n = Math.floor(buf.length / win);
  const rms: number[] = [];
  for (let w = 0; w < n; w++) {
    let sum = 0;
    for (let c = 0; c < buf.numberOfChannels; c++) {
      const d = buf.getChannelData(c);
      for (let i = w * win; i < (w + 1) * win; i += 4) sum += d[i] * d[i];
    }
    rms.push(Math.sqrt(sum / ((win / 4) * buf.numberOfChannels)));
  }
  const med = [...rms].sort((p, q) => p - q)[Math.floor(n / 2)] ?? 0;
  let i0 = 0;
  while (i0 < n - 1 && rms[i0] < med * 0.7) i0++;
  let i1 = n - 1;
  while (i1 > i0 && rms[i1] < med * 0.7) i1--;
  const a = (i0 * win) / buf.sampleRate;
  const b = ((i1 + 1) * win) / buf.sampleRate;
  return b - a > 4 ? [a, b] : [0, buf.duration];
}
