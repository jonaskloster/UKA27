/*
 * Skanner lydsporet i en video på forhånd, så showet kan følge musikken presist (med «fasit» for hele
 * låta i stedet for å lytte live):
 *
 *  1. Lyden dekodes og regnes om til 11 025 Hz i tre bånd: bass (< 150 Hz), diskant (> 3 kHz) og alt.
 *  2. Energi per vindu (ca. 23 ms) og «nyhet» (hvor mye energien stiger) i bassen og diskanten.
 *  3. Tempo: autokorrelasjon av nyheten i glidende vinduer (12 s, 75–180 BPM) med desimalpresisjon,
 *     medianfiltrert (en aftermovie kan bytte låt og tempo underveis).
 *  4. Slag: dynamisk programmering (Ellis 2007): slagene legges på sterk nyhet med jevn avstand etter
 *     tempoet. Hvert slag får en styrke (bassen der) og en sikkerhet (er det faktisk et slag der?).
 *  5. Takter: fasen i 4-takten velges der bassen er sterkest (1-slaget), så mønstrene skifter på takt.
 *  6. Lydstyrke (glattet, normalisert mot 95-persentilen), kraftige partier («hype») og dropp: der
 *     lydstyrken og bassen hopper kraftig opp etter et roligere parti. Pyro legges på droppene.
 */

export interface Cues {
  duration: number;
  /** Tidspunkt for hvert slag (s), styrke 0–1 og sikkerhet 0–1. */
  beats: number[];
  strength: number[];
  confidence: number[];
  /** Slagnummer i takt: 1-slagene er delelige med 4 (justert for hver låt når tempoet skifter). */
  count: number[];
  /** Lydstyrke 0–1 med 10 verdier i sekundet. */
  loud: number[];
  /** Kraftige partier [start, slutt] (s). */
  hype: [number, number][];
  /** Dropp (s): pyro. */
  drops: number[];
  bpm: number;
}

const SR = 11025;
const HOP = 256;
const FPS = SR / HOP; // ca. 43 vinduer i sekundet

async function bands(data: ArrayBuffer) {
  const ctx = new AudioContext();
  const buf = await ctx.decodeAudioData(data);
  void ctx.close();
  const len = Math.ceil(buf.duration * SR);
  const off = new OfflineAudioContext(3, len, SR);
  const src = off.createBufferSource();
  src.buffer = buf;
  const lp = off.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 150;
  const hp = off.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 3000;
  const merge = off.createChannelMerger(3);
  src.connect(lp).connect(merge, 0, 0);
  src.connect(hp).connect(merge, 0, 1);
  src.connect(merge, 0, 2);
  merge.connect(off.destination);
  src.start();
  const out = await off.startRendering();
  return { duration: buf.duration, ch: [out.getChannelData(0), out.getChannelData(1), out.getChannelData(2)] };
}

function envelope(x: Float32Array) {
  const n = Math.floor(x.length / HOP);
  const e = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = i * HOP; k < (i + 1) * HOP; k++) s += x[k] * x[k];
    e[i] = Math.sqrt(s / HOP);
  }
  return e;
}

function flux(e: Float32Array) {
  const f = new Float32Array(e.length);
  for (let i = 1; i < e.length; i++) f[i] = Math.max(0, Math.log(e[i] + 1e-4) - Math.log(e[i - 1] + 1e-4));
  return f;
}

function smooth(x: Float32Array, w: number) {
  const out = new Float32Array(x.length);
  let s = 0;
  for (let i = 0; i < x.length; i++) {
    s += x[i];
    if (i >= w) s -= x[i - w];
    out[i] = s / Math.min(i + 1, w);
  }
  // sentrer
  const half = Math.floor(w / 2);
  return out.map((_, i) => out[Math.min(out.length - 1, i + half)]);
}

function percentile(x: ArrayLike<number>, p: number) {
  const a = Array.from(x).sort((u, v) => u - v);
  return a[Math.min(a.length - 1, Math.floor(p * a.length))];
}

export async function scanMusic(data: ArrayBuffer): Promise<Cues> {
  const { duration, ch } = await bands(data);
  const [eb, eh, ea] = ch.map(envelope);
  const n = ea.length;
  // nyhet: bass veier mest, diskanten fyller inn (hi-hat/clap)
  const fb = flux(eb);
  const fh = flux(eh);
  const nov = new Float32Array(n);
  for (let i = 0; i < n; i++) nov[i] = fb[i] + 0.5 * fh[i];
  // fjern sakte variasjon og normaliser
  const base = smooth(nov, Math.round(FPS));
  for (let i = 0; i < n; i++) nov[i] = Math.max(0, nov[i] - base[i]);
  const sd = Math.sqrt(nov.reduce((s, v) => s + v * v, 0) / n) || 1;
  for (let i = 0; i < n; i++) nov[i] /= sd;

  // ---------- tempo: autokorrelasjon i glidende vinduer (12 s), med desimalpresisjon ----------
  // (en aftermovie kan bytte låt og tempo underveis)
  const lagMin = Math.round((60 / 180) * FPS);
  const lagMax = Math.round((60 / 75) * FPS);
  const W = Math.round(12 * FPS);
  const STEP = Math.round(2 * FPS);
  const raw: number[] = [];
  for (let s0 = 0; s0 < n; s0 += STEP) {
    const a0 = Math.max(0, Math.min(s0 - (W >> 1), n - W));
    const a1 = Math.min(n, a0 + W);
    const ac = new Float32Array(lagMax + 2);
    for (let lag = lagMin - 1; lag <= lagMax + 1; lag++) {
      let r = 0;
      for (let i = a0; i < a1 - lag; i++) r += nov[i] * nov[i + lag];
      ac[lag] = r / Math.max(1, a1 - a0 - lag);
    }
    let bestLag = lagMin;
    let best = -1;
    for (let lag = lagMin; lag <= lagMax; lag++) {
      // svak preferanse for 90–140 BPM, så dobbelt/halvt tempo ikke vinner
      const bpm = (60 * FPS) / lag;
      const v = ac[lag] * Math.exp(-0.5 * (Math.log2(bpm / 115) / 0.9) ** 2);
      if (v > best) {
        best = v;
        bestLag = lag;
      }
    }
    // parabel gjennom toppen gir perioden med desimaler
    const y0 = ac[bestLag - 1];
    const y1 = ac[bestLag];
    const y2 = ac[bestLag + 1];
    raw.push(bestLag + (0.5 * (y0 - y2)) / (y0 - 2 * y1 + y2 || 1));
  }
  // medianfilter over ca. 14 s, så enkeltvinduer med synkoper ikke drar tempoet
  const periods = raw.map((_, i) => {
    const w = raw.slice(Math.max(0, i - 3), i + 4).sort((u, v) => u - v);
    return w[Math.floor(w.length / 2)];
  });
  const periodAt = (i: number) => periods[Math.min(periods.length - 1, Math.round(i / STEP))];

  // ---------- slag: dynamisk programmering ----------
  const score = new Float32Array(n);
  const prev = new Int32Array(n).fill(-1);
  const TIGHT = 60;
  for (let i = 0; i < n; i++) {
    const p = periodAt(i);
    let best = 0;
    let arg = -1;
    for (let j = i - Math.round(p * 1.5); j <= i - Math.round(p * 0.7); j++) {
      if (j < 0) continue;
      const d = Math.log((i - j) / p);
      const v = score[j] - TIGHT * d * d;
      if (v > best || arg < 0) {
        best = v;
        arg = j;
      }
    }
    score[i] = nov[i] + Math.max(0, best);
    prev[i] = best > 0 ? arg : -1;
  }
  // slutt i det beste punktet den siste perioden, og følg tilbake
  let end = n - 1;
  for (let i = n - 1 - periodAt(n - 1); i < n; i++) if (score[i] > score[end]) end = i;
  const frames: number[] = [];
  for (let i = end; i >= 0; i = prev[i]) frames.push(i);
  frames.reverse();

  // ---------- styrke og sikkerhet per slag ----------
  const bassPeak = percentile(eb, 0.97) || 1;
  const localNov = smooth(nov, Math.round(4 * FPS));
  const beats: number[] = [];
  const strength: number[] = [];
  const confidence: number[] = [];
  for (const f of frames) {
    let nv = 0;
    let bv = 0;
    for (let k = Math.max(0, f - 2); k <= Math.min(n - 1, f + 3); k++) {
      nv = Math.max(nv, nov[k]);
      bv = Math.max(bv, eb[k]);
    }
    beats.push(f / FPS);
    strength.push(Math.min(1, bv / bassPeak));
    confidence.push(Math.min(1, nv / (2.5 * (localNov[f] + 0.15))));
  }

  // ---------- takt: for hver låt (tempoet skifter mer enn 6 %) er 1-slaget der bassen er sterkest ----------
  const count: number[] = new Array(beats.length).fill(0);
  {
    const segs: [number, number][] = [];
    let s0 = 0;
    for (let i = 1; i <= beats.length; i++) {
      const p0 = periodAt(frames[s0]);
      if (i === beats.length || Math.abs(periodAt(frames[i]) / p0 - 1) > 0.06) {
        segs.push([s0, i]);
        s0 = i;
      }
    }
    let base = 0;
    for (const [a0, a1] of segs) {
      const sums = [0, 0, 0, 0];
      for (let i = a0; i < a1; i++) sums[(i - a0) % 4] += strength[i] * confidence[i];
      const off = sums.indexOf(Math.max(...sums)); // første 1-slag i låta
      // nummerer så 1-slagene havner på et multiplum av 4
      const start = Math.ceil(base / 4) * 4 + (4 - off) % 4;
      for (let i = a0; i < a1; i++) count[i] = start + (i - a0);
      base = count[a1 - 1] + 1;
    }
  }

  // ---------- lydstyrke, hype og dropp ----------
  const loudF = smooth(ea, Math.round(0.6 * FPS));
  const ref = percentile(loudF, 0.95) || 1;
  const loud: number[] = [];
  for (let t = 0; t < duration; t += 0.1) loud.push(Math.min(1, loudF[Math.min(n - 1, Math.round(t * FPS))] / ref));
  const L = (t: number) => loud[Math.max(0, Math.min(loud.length - 1, Math.round(t * 10)))];
  const avg = (t0: number, t1: number) => {
    let s = 0;
    let c = 0;
    for (let t = t0; t < t1; t += 0.1) {
      s += L(t);
      c++;
    }
    return c ? s / c : 0;
  };
  // hype: sammenhengende partier med høy lydstyrke og tydelige slag (minst 8 slag)
  const hype: [number, number][] = [];
  let start = -1;
  beats.forEach((t, i) => {
    const on = avg(t - 0.5, t + 1.5) > 0.78 && confidence[i] > 0.35;
    if (on && start < 0) start = i;
    if ((!on || i === beats.length - 1) && start >= 0) {
      if (i - start >= 8) hype.push([beats[start], beats[i]]);
      start = -1;
    }
  });
  // dropp: lydstyrken og bassen hopper opp etter et roligere parti (minst 6 s mellom)
  const drops: number[] = [];
  beats.forEach((t, i) => {
    const before = avg(t - 4, t - 0.3);
    const after = avg(t, t + 2);
    const bassJump = strength[i] > 0.7 && (i < 4 || Math.max(...strength.slice(i - 4, i)) < strength[i] * 0.8);
    if (t > 4 && after > 0.8 && (after > before * 1.35 || bassJump) && confidence[i] > 0.4 && (!drops.length || t - drops[drops.length - 1] > 6)) drops.push(t);
  });
  // starten på hvert kraftige parti er også et dropp
  for (const [t0] of hype) if (!drops.some((d) => Math.abs(d - t0) < 3)) drops.push(t0);
  drops.sort((u, v) => u - v);

  const bpm = (60 * FPS) / percentile(periods, 0.5);
  return { duration, beats, strength, confidence, count, loud, hype, drops, bpm };
}
