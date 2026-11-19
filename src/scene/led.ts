import * as THREE from 'three';
import ukaLogoUrl from '../assets/uka-logo.png';
import { glow } from './glow';

/*
 * LED-skjermen over inngangen: nedtelling til UKA-27 (2. oktober 2027) som en punktmatrise, og UKA-logoen
 * og «27» når UKA har startet.
 *
 * Innholdet ligger i en liten tekstur med én piksel per lysdiode. Selve diodene tegnes i
 * skyggeleggeren: hver diode er en avrundet firkant med mørke fuger mellom, og kanten
 * antialiaseres med fwidth. Når kameraet er så langt unna at en diode blir mindre enn et par
 * skjermpiksler, glir mønsteret over i gjennomsnittsfargen. Da flimrer ikke skjermen når
 * kameraet beveger seg (et ferdigtegnet punktmønster i en tekstur gir moiré).
 */

const COLS = 168;
const ROWS = 18;
const SS = 4; // overprøving når innholdet tegnes

const BG: [number, number, number] = [236, 242, 244]; // «hvite» dioder, litt kjølige
const RED: [number, number, number] = [214, 26, 38]; // UKA-rødt, litt lysere enn logoen så det gløder

function paint(target: HTMLCanvasElement, logo: HTMLImageElement | null) {
  const W = COLS * SS;
  const H = ROWS * SS;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, W, H);
  // logoen (beskåret til de røde bokstavene) og «27» i samme høyde
  const capH = 12 * SS;
  const top = (H - capH) / 2;
  const src = { x: 12, y: 15, w: 118, h: 33 };
  const logoW = (src.w / src.h) * capH;
  g.font = `900 ${Math.round(capH / 0.716)}px "Arial Black", "Helvetica Neue", Arial, sans-serif`;
  const numW = g.measureText('27').width;
  const gap = 6 * SS;
  const total = (logo ? logoW + gap : 0) + numW;
  let x = (W - total) / 2;
  if (logo) {
    g.drawImage(logo, src.x, src.y, src.w, src.h, x, top, logoW, capH);
    x += logoW + gap;
  }
  g.fillStyle = '#951418';
  g.textBaseline = 'alphabetic';
  g.fillText('27', x, top + capH);
  toDiodes(target, c);
}

/** Når UKA-27 starter (lokal tid): LED-skjermen over inngangen teller ned hit. */
const UKA_START = new Date(2027, 9, 2, 0, 0, 0);

const pad = (n: number) => String(n).padStart(2, '0');

/** Teksten på nedtellingen, f.eks. «317 DAGER 14:05:33», eller null når UKA har startet. */
function countdownText(now = Date.now()): string | null {
  const s = Math.floor((UKA_START.getTime() - now) / 1000);
  if (s <= 0) return null;
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${d} ${d === 1 ? 'DAG' : 'DAGER'} ${pad(h)}:${pad(m)}:${pad(s % 60)}`;
}

/** Nedtellingen i UKA-rødt, skalert så den fyller skjermen i bredden (med litt marg). */
function paintCountdown(target: HTMLCanvasElement, text: string) {
  const W = COLS * SS;
  const H = ROWS * SS;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, W, H);
  // tallene får faste bredder (tabular-nums), så teksten ikke hopper sidelengs hvert sekund
  let capH = 12 * SS;
  const font = (h: number) => `800 ${Math.round(h / 0.716)}px "Helvetica Neue", Arial, sans-serif`;
  g.font = font(capH);
  (g as CanvasRenderingContext2D & { fontVariantNumeric?: string }).fontVariantNumeric = 'tabular-nums';
  const maxW = W - 8 * SS;
  const w0 = g.measureText(text).width;
  if (w0 > maxW) {
    capH = Math.max(7 * SS, (capH * maxW) / w0);
    g.font = font(capH);
  }
  g.fillStyle = '#951418';
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.fillText(text, W / 2, (H + capH) / 2);
  toDiodes(target, c);
}

/** Skalerer det overprøvde bildet ned til én piksel per diode og farger det som dioder. */
function toDiodes(target: HTMLCanvasElement, c: HTMLCanvasElement) {
  const d = document.createElement('canvas');
  d.width = COLS;
  d.height = ROWS;
  const dg = d.getContext('2d')!;
  dg.imageSmoothingEnabled = true;
  dg.imageSmoothingQuality = 'high';
  dg.drawImage(c, 0, 0, COLS, ROWS);
  const img = dg.getImageData(0, 0, COLS, ROWS);
  const px = img.data;
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < px.length; k += 4) {
    const t = Math.min(1, Math.max(0, (255 - px[k + 1]) / 235));
    const v = 0.94 + rnd() * 0.06;
    for (let n = 0; n < 3; n++) px[k + n] = Math.round((BG[n] + (RED[n] - BG[n]) * t) * v);
    px[k + 3] = 255;
  }
  target.getContext('2d')!.putImageData(img, 0, 0);
}

/**
 * Materialet til skjermflaten (UV 0..1 over hele skjermen): nedtelling til UKA-27 som oppdateres hvert
 * sekund, og UKA-logoen med «27» når UKA har startet.
 */
export function ledMaterial(day: number, night: number): THREE.MeshStandardMaterial {
  const c = document.createElement('canvas');
  c.width = COLS;
  c.height = ROWS;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  let logo: HTMLImageElement | null = null;
  let shown = '';
  const refresh = () => {
    const text = countdownText();
    const key = text ?? (logo ? 'logo' : 'logo-venter');
    if (key === shown) return;
    shown = key;
    if (text) paintCountdown(c, text);
    else paint(c, logo);
    tex.needsUpdate = true;
  };
  refresh();
  const img = new Image();
  img.onload = () => {
    logo = img;
    refresh();
  };
  img.src = ukaLogoUrl;
  // oppdater rett etter hvert sekundskifte
  const tick = () => {
    refresh();
    setTimeout(tick, 1000 - (Date.now() % 1000) + 5);
  };
  tick();

  const mat = new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, roughness: 0.35, metalness: 0 });
  ledShader(mat, COLS, ROWS, 'led-matrix');
  return glow(mat, day, night);
}

/** Tegner flaten som en punktmatrise med `cols` × `rows` dioder (over én teksturflis). */
function ledShader(mat: THREE.MeshStandardMaterial, cols: number, rows: number, key: string) {
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        float ledM = 1.0;
        vec3 ledCol = vec3(1.0);
        #ifdef USE_MAP
          vec2 ledGrid = vec2(${cols}.0, ${rows}.0);
          vec2 cuv = vMapUv * ledGrid;
          vec2 cellUv = (floor(cuv) + 0.5) / ledGrid;
          vec2 w2 = fwidth(cuv);
          float w = max(w2.x, w2.y); // hvor mange dioder én skjermpiksel dekker
          // nært: hver diode har sin egen farge (sentrum av cella), og fugene tegnes med myk kant.
          // Når en diode blir mindre enn ca. 10 piksler, glir både farge og mønster over i en glatt,
          // filtrert versjon, så fuger og logokanter ikke hopper mellom piksler når kameraet beveger seg.
          float far = smoothstep(0.08, 0.22, w);
          vec3 cellC = textureGrad(map, cellUv, dFdx(vMapUv), dFdy(vMapUv)).rgb;
          vec3 smoothC = texture2D(map, vMapUv).rgb;
          ledCol = mix(cellC, smoothC, far);
          vec2 f = abs(fract(cuv) - 0.5);
          float d = max(f.x, f.y) + 0.12 * min(f.x, f.y); // avrundet firkant
          float m = 1.0 - smoothstep(0.4 - w, 0.4 + w, d);
          ledM = mix(m, 0.62, far);
          diffuseColor.rgb *= mix(vec3(0.02), ledCol, ledM);
        #endif
        `,
      )
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= ledCol * ledM;');
  };
  mat.customProgramCacheKey = () => key;
  // ekstra sikring mot z-flimmer mot kassen bak
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -2;
  mat.polygonOffsetUnits = -2;
}

/**
 * LED-skjerm som viser et bilde (f.eks. visuals på storskjermene i Dødens dal). `repeatX` gjentar bildet
 * bortover når skjermen er bredere enn bildet; `cols` og `rows` er diodene per gjentakelse.
 */
export function ledImageMaterial(url: string, cols: number, rows: number, day: number, night: number, repeatX = 1) {
  const tex = new THREE.TextureLoader().load(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.x = repeatX;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  const mat = new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, roughness: 0.35, metalness: 0 });
  ledShader(mat, cols, rows, `led-${cols}x${rows}`);
  return glow(mat, day, night);
}

/**
 * LED-skjerm med UKA-logoen (lysende rødt) midt på svart, slik skjermene i Dødens dal står når konserten ikke går.
 * Logoen beskjæres og fargelegges på samme måte som i konsertvisualsene (concert.ts).
 */
export function ledLogoMaterial(cols: number, rows: number, day: number, night: number) {
  const W = 256;
  const H = Math.round((W * rows) / cols);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  const img = new Image();
  img.onload = () => {
    const src = { x: 12, y: 15, w: 118, h: 33 };
    const k = 4;
    const lc = document.createElement('canvas');
    lc.width = src.w * k;
    lc.height = src.h * k;
    const lg = lc.getContext('2d')!;
    lg.imageSmoothingQuality = 'high';
    lg.drawImage(img, src.x, src.y, src.w, src.h, 0, 0, lc.width, lc.height);
    const d = lg.getImageData(0, 0, lc.width, lc.height);
    const px = d.data;
    for (let i = 0; i < px.length; i += 4) {
      const t = Math.min(1, Math.max(0, (255 - px[i + 1]) / 235)) * (px[i + 3] / 255);
      px[i] = 240;
      px[i + 1] = 32;
      px[i + 2] = 44;
      px[i + 3] = Math.round(255 * t);
    }
    lg.putImageData(d, 0, 0);
    const w = W * 0.78;
    const h = (w * lc.height) / lc.width;
    g.drawImage(lc, (W - w) / 2, (H - h) / 2, w, h);
    tex.needsUpdate = true;
  };
  img.src = ukaLogoUrl;
  const mat = new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, roughness: 0.35, metalness: 0 });
  ledShader(mat, cols, rows, `led-${cols}x${rows}`);
  return glow(mat, day, night);
}

/** Skjermens størrelsesforhold (bredde / høyde), så skjermflaten får kvadratiske dioder. */
export const LED_ASPECT = COLS / ROWS;
