import * as THREE from 'three';

/*
 * Canvas-teksturer til Rundhallen (etter bildet): stjernegulvet, muralfrisen, de egyptiske
 * kapitelene, treslåene på bardisken, lysfibrene i lysekronen, lysveggen og banneret.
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

/** Muralfrisen: hvit flate med svarte tusjtegninger av trær, skyer og bølger. */
export function muralFrieze(lengthM: number, heightM: number) {
  const H = 256;
  const W = Math.min(8192, Math.round((lengthM / heightM) * H));
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#e9e7e1';
  g.fillRect(0, 0, W, H);
  const R = rng(17);
  g.strokeStyle = '#1d1d1f';
  g.lineCap = 'round';
  // skyer: rader av buer
  for (let i = 0; i < W / 70; i++) {
    const x = R() * W;
    const y = H * (0.35 + R() * 0.45);
    const n = 3 + Math.floor(R() * 5);
    g.lineWidth = 2;
    g.beginPath();
    for (let k = 0; k < n; k++) {
      const r = 10 + R() * 18;
      g.moveTo(x + k * r * 1.4 + r, y);
      g.arc(x + k * r * 1.4, y, r, 0, Math.PI, true);
    }
    g.stroke();
  }
  // bølger med spiraler
  for (let i = 0; i < W / 260; i++) {
    const x0 = R() * W;
    const y0 = H * (0.7 + R() * 0.2);
    g.lineWidth = 2.5;
    g.beginPath();
    for (let x = 0; x < 200; x += 4) g.lineTo(x0 + x, y0 + Math.sin(x / 14) * 9);
    g.stroke();
    g.beginPath();
    for (let a = 0; a < Math.PI * 5; a += 0.2) g.lineTo(x0 + 200 + Math.cos(a) * a * 2.2, y0 - 10 + Math.sin(a) * a * 2.2);
    g.stroke();
  }
  // trær: stamme og greiner som forgreiner seg
  const branch = (x: number, y: number, a: number, len: number, w: number, depth: number) => {
    if (depth <= 0 || len < 3) return;
    const x2 = x + Math.cos(a) * len;
    const y2 = y + Math.sin(a) * len;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x2, y2);
    g.stroke();
    branch(x2, y2, a - 0.35 - R() * 0.3, len * (0.62 + R() * 0.15), w * 0.7, depth - 1);
    branch(x2, y2, a + 0.35 + R() * 0.3, len * (0.62 + R() * 0.15), w * 0.7, depth - 1);
    if (depth < 3) for (let k = 0; k < 3; k++) {
      g.beginPath();
      g.arc(x2 + (R() - 0.5) * 14, y2 + (R() - 0.5) * 14, 2 + R() * 4, 0, Math.PI * 2);
      g.stroke();
    }
  };
  for (let i = 0; i < W / 520; i++) branch(R() * W, H * 0.98, -Math.PI / 2 + (R() - 0.5) * 0.4, 48 + R() * 30, 6, 7);
  // tynne linjer over og under
  g.fillStyle = '#9d9a92';
  g.fillRect(0, 0, W, 4);
  g.fillRect(0, H - 4, W, 4);
  const t = tex(c);
  t.wrapS = THREE.RepeatWrapping;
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

/** Treslåer i honningfarge (bardisken). */
export function slatsTex() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d')!;
  const R = rng(9);
  for (let x = 0; x < 256; x += 16) {
    const l = 0.85 + R() * 0.25;
    g.fillStyle = `rgb(${Math.round(196 * l)},${Math.round(132 * l)},${Math.round(58 * l)})`;
    g.fillRect(x, 0, 14, 128);
    g.fillStyle = 'rgba(60,30,10,0.6)';
    g.fillRect(x + 14, 0, 2, 128);
  }
  const t = tex(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Lysfibrene i lysekronen: loddrette tråder med lyspunkter, ujevn underkant. */
export function fiberTex() {
  const W = 1024;
  const H = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, W, H);
  const R = rng(23);
  for (let i = 0; i < 260; i++) {
    const x = R() * W;
    const len = H * (0.55 + R() * 0.45);
    g.strokeStyle = `rgba(220,245,120,${0.25 + R() * 0.35})`;
    g.lineWidth = 1 + R() * 1.2;
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x + (R() - 0.5) * 6, len);
    g.stroke();
    for (let k = 0; k < 8; k++) {
      const y = R() * len;
      g.fillStyle = `rgba(250,255,190,${0.6 + R() * 0.4})`;
      g.beginPath();
      g.arc(x, y, 1.2 + R() * 1.6, 0, Math.PI * 2);
      g.fill();
    }
  }
  const t = tex(c);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

/** Lysvegg med firkantede lyspaneler (blåhvite). */
export function lightWallTex() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 384;
  const g = c.getContext('2d')!;
  g.fillStyle = '#1b1d24';
  g.fillRect(0, 0, 256, 384);
  for (let r = 0; r < 3; r++)
    for (let k = 0; k < 2; k++) {
      const x = 28 + k * 116;
      const y = 28 + r * 118;
      const gr = g.createRadialGradient(x + 50, y + 50, 4, x + 50, y + 50, 60);
      gr.addColorStop(0, '#ffffff');
      gr.addColorStop(0.4, '#b9c9ff');
      gr.addColorStop(1, '#3a4a8a');
      g.fillStyle = gr;
      g.fillRect(x, y, 100, 100);
    }
  return tex(c);
}

/** «Velkommen til Samfundet»-banner med fargerike penselstrøk. */
export function welcomeBanner() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 384;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f2f0ea';
  g.fillRect(0, 0, 512, 384);
  g.fillStyle = '#1b1b1d';
  g.font = '700 34px "Helvetica Neue", Arial, sans-serif';
  g.fillText('VELKOMMEN TIL SAMFUNDET', 24, 56);
  const cols = ['#e63b2e', '#f39c1f', '#f4d03f', '#3cae5a', '#2f80c9', '#7b4bbf', '#d6336c'];
  cols.forEach((col, i) => {
    g.fillStyle = col;
    g.beginPath();
    const y = 110 + i * 34;
    g.moveTo(30, y);
    g.bezierCurveTo(160, y - 18, 300, y + 22, 470, y - 6);
    g.lineTo(470, y + 22);
    g.bezierCurveTo(300, y + 40, 160, y + 6, 30, y + 26);
    g.closePath();
    g.fill();
  });
  return tex(c);
}

/** TV-skjermen over trappeåpningen: UKA 27 på mørkeblå bunn. */
export function tvTex() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 288;
  const g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 512, 288);
  gr.addColorStop(0, '#0f1f4a');
  gr.addColorStop(1, '#2a5fb0');
  g.fillStyle = gr;
  g.fillRect(0, 0, 512, 288);
  g.fillStyle = '#ffffff';
  g.textAlign = 'center';
  g.font = '800 96px "Helvetica Neue", Arial, sans-serif';
  g.fillText('UKA 27', 256, 160);
  g.font = '500 30px "Helvetica Neue", Arial, sans-serif';
  g.fillText('Studentersamfundet i Trondheim', 256, 220);
  return tex(c);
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
