import * as THREE from 'three';

/*
 * Canvas-teksturer til Rundhallen (etter bildene): stjernegulvet, de egyptiske kapitelene, Rundbaren
 * (front, lameller, velursofa), glasstavene i lysekronen, draperiene og garderobeskiltene.
 */

function rng(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

function tex(c: HTMLCanvasElement, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * Mørkt terrazzogulv med stor tolvtakket stjerne i to toner (radius R meter dekker hele lerretet).
 * `a0` = retningen til første stråle i grader (samme vinkel som `polar()` i rundhallen.ts).
 */
export function starFloor(R: number, a0 = 0) {
  const S = 2048;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const k = S / (2 * R);
  g.fillStyle = '#2b2d2a';
  g.fillRect(0, 0, S, S);
  g.translate(S / 2, S / 2);
  // svak terrazzo-prikking
  const R0 = rng(5);
  for (let i = 0; i < 26000; i++) {
    const x = (R0() - 0.5) * S;
    const y = (R0() - 0.5) * S;
    g.fillStyle = R0() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)';
    g.fillRect(x, y, 2, 2);
  }
  // stjernen: hver stråle delt i en lys og en mørk halvdel (kompassrose)
  const n = 12;
  const rOut = 10.2 * k;
  const rIn = 3.2 * k;
  for (let i = 0; i < n; i++) {
    const a = ((a0 + (i * 360) / n) * Math.PI) / 180;
    const aL = a - Math.PI / n;
    const aR = a + Math.PI / n;
    const tip = [Math.cos(a) * rOut, Math.sin(a) * rOut];
    const l = [Math.cos(aL) * rIn, Math.sin(aL) * rIn];
    const r = [Math.cos(aR) * rIn, Math.sin(aR) * rIn];
    g.fillStyle = '#6b705f';
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(l[0], l[1]);
    g.lineTo(tip[0], tip[1]);
    g.closePath();
    g.fill();
    g.fillStyle = '#4a4f44';
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(tip[0], tip[1]);
    g.lineTo(r[0], r[1]);
    g.closePath();
    g.fill();
  }
  // ring ytterst og rundt midten
  g.strokeStyle = '#5c6153';
  g.lineWidth = 0.18 * k;
  g.beginPath();
  g.arc(0, 0, 10.6 * k, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = '#3a3d37';
  g.beginPath();
  g.arc(0, 0, 1.0 * k, 0, Math.PI * 2);
  g.fill();
  const t = tex(c);
  // ShapeGeometry har uv = meter: skaler og flytt så lerretet dekker −R..R
  t.repeat.set(1 / (2 * R), 1 / (2 * R));
  t.offset.set(0.5, 0.5);
  return t;
}

/** Egyptisk kapitel: mørk bjelle med lyse blad-/papyrusstreker. */
export function capitalTex() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#2a2a2c';
  g.fillRect(0, 0, 256, 128);
  g.strokeStyle = '#c9c6bd';
  g.lineWidth = 3;
  for (let i = 0; i < 16; i++) {
    const x = i * 16 + 8;
    g.beginPath();
    g.moveTo(x, 120);
    g.quadraticCurveTo(x - 6, 60, x, 10);
    g.quadraticCurveTo(x + 6, 60, x, 120);
    g.stroke();
  }
  g.fillStyle = '#c9c6bd';
  g.fillRect(0, 0, 256, 8);
  const t = tex(c);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

/**
 * Glassveggene i gangen opp til Origo: sandblåst, bakbelyst glass (lyst grønnlig beige) med
 * tusjaktige figurer: planter med store blader, mennesker og fugler.
 */
export function muralGlass(lengthM: number, heightM: number, seed = 31) {
  const H = 320;
  const W = Math.min(8192, Math.round((lengthM / heightM) * H));
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#dfe0c9');
  bg.addColorStop(0.55, '#d3d6b9');
  bg.addColorStop(1, '#c4c8a6');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  const R = rng(seed);
  // myke lysflekker (lyskildene bak glasset)
  for (let i = 0; i < W / 90; i++) {
    const x = R() * W;
    const y = H * (0.2 + R() * 0.6);
    const gr = g.createRadialGradient(x, y, 2, x, y, 60 + R() * 60);
    gr.addColorStop(0, 'rgba(255,255,235,0.35)');
    gr.addColorStop(1, 'rgba(255,255,235,0)');
    g.fillStyle = gr;
    g.fillRect(x - 120, y - 120, 240, 240);
  }
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const ink = () => `rgba(${55 + R() * 30},${62 + R() * 25},${40 + R() * 20},${0.6 + R() * 0.3})`;
  const plant = (x: number) => {
    g.strokeStyle = ink();
    g.lineWidth = 2.2;
    const top = H * (0.05 + R() * 0.3);
    const sway = (R() - 0.5) * 60;
    g.beginPath();
    g.moveTo(x, H);
    g.quadraticCurveTo(x + sway, (H + top) / 2, x + sway * 0.6, top);
    g.stroke();
    const n = 3 + Math.floor(R() * 4);
    for (let k = 0; k < n; k++) {
      const t = 0.25 + (k / n) * 0.7;
      const px = x + sway * t * 0.9;
      const py = H - (H - top) * t;
      const side = k % 2 ? 1 : -1;
      const len = 30 + R() * 40;
      const ang = side * (0.5 + R() * 0.6) - Math.PI / 2;
      g.beginPath();
      g.ellipse(px + Math.cos(ang) * len * 0.5, py + Math.sin(ang) * len * 0.5, len * 0.5, len * 0.18, ang, 0, Math.PI * 2);
      g.stroke();
      g.beginPath();
      g.moveTo(px, py);
      g.lineTo(px + Math.cos(ang) * len, py + Math.sin(ang) * len);
      g.stroke();
    }
  };
  const person = (x: number) => {
    g.strokeStyle = ink();
    g.lineWidth = 2;
    const s = 0.75 + R() * 0.35;
    const foot = H * (0.92 + R() * 0.05);
    const head = foot - 190 * s;
    g.beginPath();
    g.arc(x, head, 13 * s, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.moveTo(x, head + 13 * s);
    g.bezierCurveTo(x - 22 * s, head + 70 * s, x - 18 * s, foot - 60 * s, x - 14 * s, foot);
    g.moveTo(x, head + 13 * s);
    g.bezierCurveTo(x + 22 * s, head + 70 * s, x + 18 * s, foot - 60 * s, x + 14 * s, foot);
    const up = R() < 0.5;
    g.moveTo(x - 6 * s, head + 32 * s);
    g.quadraticCurveTo(x - 40 * s, head + (up ? 0 : 60) * s, x - 46 * s, head + (up ? -30 : 95) * s);
    g.moveTo(x + 6 * s, head + 32 * s);
    g.quadraticCurveTo(x + 40 * s, head + 40 * s, x + 44 * s, head + 90 * s);
    g.stroke();
  };
  const bird = (x: number, y: number) => {
    g.strokeStyle = ink();
    g.lineWidth = 1.6;
    const s = 6 + R() * 8;
    g.beginPath();
    g.moveTo(x - s, y);
    g.quadraticCurveTo(x - s / 2, y - s * 0.7, x, y);
    g.quadraticCurveTo(x + s / 2, y - s * 0.7, x + s, y);
    g.stroke();
  };
  for (let x = 30; x < W - 20; x += 45 + R() * 80) {
    const k = R();
    if (k < 0.5) plant(x);
    else if (k < 0.85) person(x);
    else for (let i = 0; i < 4; i++) bird(x + (R() - 0.5) * 80, H * (0.1 + R() * 0.3));
  }
  const t = tex(c);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

/** Trinnflisene i gangen: grå og beige ruter i sjakk (8 på tvers, 2 i dybden), `shift` forskyver én rute. */
export function stairTiles(shift = 0) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d')!;
  const R = rng(41 + shift);
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < 8; i++) {
      const l = 0.94 + R() * 0.1;
      const grey = (i + j + shift) % 2 === 0;
      const [r, gg, b] = grey ? [126, 129, 131] : [206, 193, 166];
      g.fillStyle = `rgb(${Math.round(r * l)},${Math.round(gg * l)},${Math.round(b * l)})`;
      g.fillRect(i * 64, j * 64, 64, 64);
    }
  g.strokeStyle = 'rgba(60,60,60,0.35)';
  g.lineWidth = 2;
  for (let i = 0; i <= 8; i++) {
    g.beginPath();
    g.moveTo(i * 64, 0);
    g.lineTo(i * 64, 128);
    g.stroke();
  }
  g.beginPath();
  g.moveTo(0, 64);
  g.lineTo(512, 64);
  g.stroke();
  const t = tex(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Lyse, smale lameller på toppen av ringen rundt Rundbaren. */
export function paleSlatsTex() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#2a2a2c';
  g.fillRect(0, 0, 256, 64);
  const R = rng(17);
  for (let x = 0; x < 256; x += 16) {
    const l = 0.88 + R() * 0.12;
    g.fillStyle = `rgb(${Math.round(232 * l)},${Math.round(228 * l)},${Math.round(218 * l)})`;
    g.fillRect(x + 3, 0, 10, 64);
  }
  const t = tex(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Marineblå velur med knapper (sofaryggen rundt Rundbaren). */
export function tuftTex() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#1d2a4a';
  g.fillRect(0, 0, 256, 256);
  const R = rng(5);
  for (let i = 0; i < 3000; i++) {
    g.fillStyle = `rgba(${R() < 0.5 ? '255,255,255' : '0,0,0'},0.04)`;
    g.fillRect(R() * 256, R() * 256, 2, 2);
  }
  // knapperader forskjøvet annenhver rad, med små folder ut fra hver knapp
  for (const [x, y] of [
    [64, 64],
    [192, 64],
    [0, 192],
    [128, 192],
    [256, 192],
  ]) {
    const gr = g.createRadialGradient(x, y, 2, x, y, 40);
    gr.addColorStop(0, 'rgba(0,0,0,0.45)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x - 40, y - 40, 80, 80);
    g.fillStyle = '#b4566a';
    g.beginPath();
    g.arc(x, y, 5, 0, Math.PI * 2);
    g.fill();
  }
  const t = tex(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Bardiskens front: dyp grønn med messingbokstavene RUNDBAREN. */
export function rundbarenTex() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 384;
  const g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 0, 384);
  gr.addColorStop(0, '#2c6a5c');
  gr.addColorStop(0.5, '#164a44');
  gr.addColorStop(1, '#0d2c33');
  g.fillStyle = gr;
  g.fillRect(0, 0, 1024, 384);
  g.fillStyle = '#e8c48a';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '600 74px "Futura", "Avenir Next Condensed", "Arial Narrow", sans-serif';
  (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '14px';
  g.fillText('RUNDBAREN', 512, 120);
  return tex(c);
}

/** Skilt over garderobeluka: mørke bokstaver rett på veggen (gjennomsiktig bakgrunn). */
export function signTex(text: string) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 160;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 1024, 160);
  g.fillStyle = '#2b2d2c';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '700 112px "Futura", "Avenir Next Condensed", "Arial Narrow", sans-serif';
  g.fillText(text, 512, 84);
  return tex(c);
}

/** Draperiene øverst på veggen: røde festonger med folder og hengende kaskader mellom (gjennomsiktig under). */
export function drapeTex() {
  const W = 1024;
  const H = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, W, H);
  const n = 2; // festonger per flis
  const w = W / n;
  // festongene: lagvise buer, mørkere i foldene
  for (let i = 0; i < n; i++) {
    const x0 = i * w;
    const layers = 6;
    for (let k = layers; k >= 0; k--) {
      const sag = 40 + (k / layers) * 150;
      g.beginPath();
      g.moveTo(x0 - 4, 0);
      g.lineTo(x0 + w + 4, 0);
      g.lineTo(x0 + w + 4, 18);
      g.quadraticCurveTo(x0 + w / 2, 18 + sag * 2, x0 - 4, 18);
      g.closePath();
      const gr = g.createLinearGradient(0, 0, 0, 20 + sag);
      const lit = 0.55 + 0.45 * (1 - k / layers);
      gr.addColorStop(0, `rgb(${Math.round(90 * lit)},${Math.round(22 * lit)},${Math.round(18 * lit)})`);
      gr.addColorStop(0.75, `rgb(${Math.round(200 * lit)},${Math.round(80 * lit)},${Math.round(44 * lit)})`);
      gr.addColorStop(1, `rgb(${Math.round(120 * lit)},${Math.round(34 * lit)},${Math.round(22 * lit)})`);
      g.fillStyle = gr;
      g.fill();
    }
  }
  // kaskadene der festongene møtes
  for (let i = 0; i <= n; i++) {
    const x = i * w;
    for (let k = 0; k < 5; k++) {
      const dx = (k - 2) * 9;
      const gr = g.createLinearGradient(x + dx - 9, 0, x + dx + 9, 0);
      gr.addColorStop(0, '#4a1210');
      gr.addColorStop(0.5, '#b34a2a');
      gr.addColorStop(1, '#4a1210');
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(x + dx - 9, 0);
      g.lineTo(x + dx + 9, 0);
      g.lineTo(x + dx + 7, H - 20 - Math.abs(k - 2) * 26);
      g.lineTo(x + dx - 7, H - 34 - Math.abs(k - 2) * 26);
      g.closePath();
      g.fill();
    }
  }
  // stanga/kappen øverst
  g.fillStyle = '#3c0f0c';
  g.fillRect(0, 0, W, 14);
  const t = tex(c);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

/** Glasstavene i lysekronen: tette, loddrette staver med lys kant nederst (hvit, fargelegges i materialet). */
export function glassRodsTex() {
  const W = 512;
  const H = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, W, H);
  const R = rng(41);
  for (let x = 2; x < W; x += 7) {
    const a = 0.35 + R() * 0.45;
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, `rgba(255,255,255,${a * 0.5})`);
    gr.addColorStop(0.85, `rgba(255,255,255,${a})`);
    gr.addColorStop(1, 'rgba(255,255,255,1)');
    g.fillStyle = gr;
    g.fillRect(x, 0, 3, H);
  }
  const t = tex(c);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}
