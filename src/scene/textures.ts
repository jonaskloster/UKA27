import * as THREE from 'three';

/*
 * Prosedyrale teksturer tegnet på canvas (samme grep som i Abela-modellen).
 * Farger er hentet fra bilder av Storsalen.
 */

export const PAL = {
  red: '#b0262a', // takstriper, søyler
  cream: '#f1dfb4',
  friezeRed: '#9a1f1b',
  navy: '#1c2436',
  wallDark: '#141a26',
  seat: '#9c1d24',
  wood: '#b07a45',
  blue: '#2c5bff',
  samfundetRed: '#b3261e',
};

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function texture(c: HTMLCanvasElement, repeat?: [number, number]): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  return t;
}

/** Deterministisk tilfeldighet, så teksturene blir like hver gang. */
function rng(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

function noise(g: CanvasRenderingContext2D, w: number, h: number, amount: number, seed: number) {
  const r = rng(seed);
  const img = g.getImageData(0, 0, w, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (r() - 0.5) * amount;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
}

/** Parkett: 8 bord i bredden per flis (flisen dekker ca. 1,6 m). */
export function parquet(): THREE.CanvasTexture {
  const [c, g] = canvas(1024, 1024);
  const r = rng(7);
  const cols = 8;
  const pw = 1024 / cols;
  for (let col = 0; col < cols; col++) {
    let y = -r() * 400;
    while (y < 1024) {
      const len = 300 + r() * 500;
      const k = r();
      g.fillStyle = `rgb(${(160 + k * 34) | 0},${(104 + k * 26) | 0},${(58 + k * 18) | 0})`;
      g.fillRect(col * pw, y, pw, len);
      for (let i = 0; i < 18; i++) {
        g.strokeStyle = `rgba(90,50,22,${0.04 + r() * 0.08})`;
        g.lineWidth = 0.8 + r() * 2;
        const x = col * pw + r() * pw;
        g.beginPath();
        g.moveTo(x, y);
        g.bezierCurveTo(x + (r() - 0.5) * 16, y + len * 0.35, x + (r() - 0.5) * 16, y + len * 0.7, x + (r() - 0.5) * 8, y + len);
        g.stroke();
      }
      g.fillStyle = 'rgba(45,24,10,0.6)';
      g.fillRect(col * pw, y, pw, 2);
      y += len;
    }
    g.fillStyle = 'rgba(45,24,10,0.65)';
    g.fillRect(col * pw, 0, 2, 1024);
  }
  noise(g, 1024, 1024, 10, 11);
  return texture(c);
}

/** Røde og kremhvite striper rundt taket (u = rundt, v = fra kant mot midten). */
export function tentStripes(count = 28): THREE.CanvasTexture {
  const [c, g] = canvas(2048, 256);
  const w = 2048 / count;
  for (let i = 0; i < count; i++) {
    g.fillStyle = i % 2 ? PAL.cream : PAL.red;
    g.fillRect(i * w, 0, w + 1, 256);
    // myk søm mellom stripene
    g.fillStyle = 'rgba(60,20,10,0.18)';
    g.fillRect(i * w - 2, 0, 4, 256);
  }
  // litt skygge mot gesimsen og mot midten
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, 'rgba(0,0,0,0.25)');
  gr.addColorStop(0.2, 'rgba(0,0,0,0)');
  gr.addColorStop(0.9, 'rgba(0,0,0,0)');
  gr.addColorStop(1, 'rgba(0,0,0,0.2)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 2048, 256);
  noise(g, 2048, 256, 8, 3);
  return texture(c);
}

/** Tegner et meanderbord (gresk border) i rektangelet. */
function drawMeander(g: CanvasRenderingContext2D, x0: number, y0: number, w: number, h: number, units: number, fg: string, bg: string) {
  g.fillStyle = bg;
  g.fillRect(x0, y0, w, h);
  const U = w / units;
  const a = U / 8;
  const top = y0 + h * 0.16;
  const bot = y0 + h * 0.84;
  const H = bot - top;
  const yy = (f: number) => top + H * f;
  g.strokeStyle = fg;
  g.lineWidth = Math.max(2, h * 0.075);
  g.lineJoin = 'miter';
  g.lineCap = 'square';
  for (let u = 0; u < units; u++) {
    const x = x0 + u * U;
    g.beginPath();
    g.moveTo(x, yy(1));
    g.lineTo(x + a, yy(1));
    g.lineTo(x + a, yy(0));
    g.lineTo(x + 7 * a, yy(0));
    g.lineTo(x + 7 * a, yy(0.75));
    g.lineTo(x + 3 * a, yy(0.75));
    g.lineTo(x + 3 * a, yy(0.3));
    g.lineTo(x + 5 * a, yy(0.3));
    g.lineTo(x + 5 * a, yy(0.5));
    g.moveTo(x + a, yy(1));
    g.lineTo(x + U, yy(1));
    g.stroke();
  }
  // kantlinjer
  g.fillStyle = 'rgba(20,10,8,0.85)';
  g.fillRect(x0, y0, w, h * 0.06);
  g.fillRect(x0, y0 + h * 0.94, w, h * 0.06);
}

/** Frisen under taket: kremhvit meander på rødt. */
export function frieze(): THREE.CanvasTexture {
  const [c, g] = canvas(1024, 128);
  drawMeander(g, 0, 0, 1024, 128, 4, PAL.cream, PAL.friezeRed);
  noise(g, 1024, 128, 6, 5);
  return texture(c);
}

/** Kransen midt i taket: mørkerød meander på krem (som båndet rundt den hvite takflata). */
export function kransBand(): THREE.CanvasTexture {
  const [c, g] = canvas(1024, 160);
  drawMeander(g, 0, 0, 1024, 160, 5, PAL.friezeRed, PAL.cream);
  noise(g, 1024, 160, 6, 11);
  return texture(c);
}

/** Sceneskjørtet: rødt med meanderbord nederst (v = 1 er nederst på sidene av ekstruderingen). */
export function stageSkirt(): THREE.CanvasTexture {
  const [c, g] = canvas(512, 256);
  g.fillStyle = PAL.samfundetRed;
  g.fillRect(0, 0, 512, 256);
  drawMeander(g, 0, 0, 512, 70, 4, PAL.cream, '#7e1714');
  noise(g, 512, 256, 8, 9);
  return texture(c);
}

/** Sceneteppet i portalen: mørkerød fløyel med en krem firkantbølge like over nederkanten.
 *  Én flis er ca. 2 m bred og hele teppehøyden (ca. 5,3 m). */
export function stageCurtain(): THREE.CanvasTexture {
  const [c, g] = canvas(512, 1360);
  g.fillStyle = '#4c0913';
  g.fillRect(0, 0, 512, 1360);
  // svake, loddrette striper i fløyelen
  const r = rng(31);
  for (let i = 0; i < 60; i++) {
    const x = r() * 512;
    g.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.10)' : 'rgba(255,90,110,0.06)';
    g.fillRect(x, 0, 2 + r() * 10, 1360);
  }
  // firkantbølgen: bunnen ca. 0,1 m og toppen ca. 0,4 m over nederkanten, ca. 0,4 m per periode
  const pxm = 512 / 2;
  const yb = 1360 - 0.1 * pxm;
  const yt = 1360 - 0.42 * pxm;
  const P = 0.4 * pxm;
  g.strokeStyle = '#e9dcc0';
  g.lineWidth = 0.045 * pxm;
  g.lineJoin = 'miter';
  g.beginPath();
  g.moveTo(0, yb);
  for (let x = 0; x < 512; x += P) {
    g.lineTo(x + P * 0.25, yb);
    g.lineTo(x + P * 0.25, yt);
    g.lineTo(x + P * 0.75, yt);
    g.lineTo(x + P * 0.75, yb);
    g.lineTo(x + P, yb);
  }
  g.stroke();
  noise(g, 512, 1360, 10, 33);
  return texture(c);
}

/** Bildet på projektorlerretene over utgangene: en mørk presentasjonsside med tittel, tekst og logo. */
export function projectorSlide(): THREE.CanvasTexture {
  const [c, g] = canvas(1024, 576);
  const bg = g.createLinearGradient(0, 0, 1024, 576);
  bg.addColorStop(0, '#15171f');
  bg.addColorStop(1, '#22252f');
  g.fillStyle = bg;
  g.fillRect(0, 0, 1024, 576);
  g.fillStyle = '#e0457b';
  g.font = 'bold 30px Inter, Helvetica, Arial, sans-serif';
  g.fillText('UKA-27 · STORSALEN', 300, 52);
  g.fillStyle = '#f2f2f4';
  g.font = 'bold 44px Inter, Helvetica, Arial, sans-serif';
  g.fillText('Velkommen til Samfundet', 60, 130);
  // tekstlinjer
  const r = rng(77);
  g.fillStyle = 'rgba(230,232,238,0.75)';
  for (let i = 0; i < 9; i++) {
    if (i === 5) continue;
    g.fillRect(60, 180 + i * 34, 420 + r() * 220, 12);
  }
  // logo: en enkel lysende sirkel med «U»
  const lg = g.createRadialGradient(850, 320, 10, 850, 320, 150);
  lg.addColorStop(0, 'rgba(255,255,255,0.25)');
  lg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = lg;
  g.fillRect(680, 160, 340, 340);
  g.strokeStyle = '#f5f5f7';
  g.lineWidth = 10;
  g.beginPath();
  g.arc(850, 320, 95, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = '#f5f5f7';
  g.font = 'bold 120px Inter, Helvetica, Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('U', 850, 328);
  return texture(c);
}

/** Blå lyspaneler ved scenen, med cyan lamper. Brukes som både farge og emissive. */
export function bluePanel(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 1024);
  const gr = g.createLinearGradient(0, 1024, 0, 0);
  gr.addColorStop(0, '#0b1a66');
  gr.addColorStop(0.45, '#2347e6');
  gr.addColorStop(0.75, '#2c5bff');
  gr.addColorStop(1, '#0c1650');
  g.fillStyle = gr;
  g.fillRect(0, 0, 256, 1024);
  for (const y of [260, 470]) {
    const rg = g.createRadialGradient(128, y, 4, 128, y, 70);
    rg.addColorStop(0, '#d8ffff');
    rg.addColorStop(0.35, '#48e0ff');
    rg.addColorStop(1, 'rgba(40,120,255,0)');
    g.fillStyle = rg;
    g.beginPath();
    g.ellipse(128, y, 60, 90, 0, 0, Math.PI * 2);
    g.fill();
  }
  return texture(c);
}

/** Puss/maling med svak struktur. */
export function plaster(color: string, seed = 1): THREE.CanvasTexture {
  const [c, g] = canvas(512, 512);
  g.fillStyle = color;
  g.fillRect(0, 0, 512, 512);
  noise(g, 512, 512, 14, seed);
  return texture(c);
}

/** Takplater med falser. */
export function roofSeams(): THREE.CanvasTexture {
  const [c, g] = canvas(512, 512);
  g.fillStyle = '#5c6166';
  g.fillRect(0, 0, 512, 512);
  for (let x = 0; x < 512; x += 32) {
    g.fillStyle = 'rgba(255,255,255,0.08)';
    g.fillRect(x, 0, 3, 512);
    g.fillStyle = 'rgba(0,0,0,0.18)';
    g.fillRect(x + 3, 0, 2, 512);
  }
  noise(g, 512, 512, 10, 4);
  return texture(c);
}

/** Plassholder for en bedrifts logo på en synlighetsflate. */
export function logoPlaceholder(label: string, kind: string): THREE.CanvasTexture {
  const [c, g] = canvas(1024, 512);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 1024, 512);
  g.strokeStyle = PAL.samfundetRed;
  g.lineWidth = 14;
  g.setLineDash([36, 20]);
  g.strokeRect(24, 24, 976, 464);
  g.setLineDash([]);
  g.fillStyle = '#1f1d1a';
  g.textAlign = 'center';
  g.font = '700 116px system-ui, -apple-system, sans-serif';
  g.fillText('DIN LOGO HER', 512, 270);
  g.font = '500 40px system-ui, -apple-system, sans-serif';
  g.fillStyle = '#6f6a62';
  g.fillText(`${kind} · ${label}`.slice(0, 60), 512, 350);
  g.fillStyle = PAL.samfundetRed;
  g.font = '700 34px system-ui, -apple-system, sans-serif';
  g.fillText('UKA-27', 512, 430);
  const t = texture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Himmel for miljøkartet utendørs (equirektangulær gradient med sol). */
export function skyCanvas(): HTMLCanvasElement {
  const [c, g] = canvas(1024, 512);
  const gr = g.createLinearGradient(0, 0, 0, 512);
  gr.addColorStop(0, '#6f9ccc');
  gr.addColorStop(0.45, '#d6e4ef');
  gr.addColorStop(0.5, '#eef2f4');
  gr.addColorStop(0.52, '#a7a297');
  gr.addColorStop(1, '#4b4741');
  g.fillStyle = gr;
  g.fillRect(0, 0, 1024, 512);
  const sg = g.createRadialGradient(300, 110, 0, 300, 110, 60);
  sg.addColorStop(0, '#ffffff');
  sg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = sg;
  g.fillRect(200, 20, 200, 200);
  return c;
}

// ---------------------------------------------------------------------------
// Fasader (fra bilder av Samfundet og nybygget)
// ---------------------------------------------------------------------------

function glassFill(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, seed: number) {
  const gr = g.createLinearGradient(x, y, x + w * 0.4, y + h);
  const r = rng(seed);
  const warm = r() < 0.35; // noen vinduer har lys innenfor
  gr.addColorStop(0, warm ? '#6b5a48' : '#4d6577');
  gr.addColorStop(0.55, warm ? '#3a2f28' : '#26323d');
  gr.addColorStop(1, '#151b22');
  g.fillStyle = gr;
  g.fillRect(x, y, w, h);
}

/** Høyt vindu med hvit karm og sprosser (2 × 3 ruter). */
export function windowTall(): THREE.CanvasTexture {
  const [c, g] = canvas(128, 256);
  g.fillStyle = '#f4f0e8';
  g.fillRect(0, 0, 128, 256);
  glassFill(g, 14, 14, 100, 228, 3);
  g.fillStyle = '#f4f0e8';
  g.fillRect(60, 14, 8, 228);
  for (const y of [86, 160]) g.fillRect(14, y, 100, 7);
  const t = texture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Kvadratisk gittervindu med meander-motiv (midtre rad på rundbygget). */
export function windowLattice(): THREE.CanvasTexture {
  const [c, g] = canvas(128, 128);
  g.fillStyle = '#f4f0e8';
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#1b1d22';
  g.fillRect(16, 16, 96, 96);
  g.strokeStyle = '#f4f0e8';
  g.lineWidth = 7;
  g.strokeRect(34, 34, 60, 60);
  g.beginPath();
  g.moveTo(16, 64);
  g.lineTo(34, 64);
  g.moveTo(94, 64);
  g.lineTo(112, 64);
  g.moveTo(64, 16);
  g.lineTo(64, 34);
  g.moveTo(64, 94);
  g.lineTo(64, 112);
  g.stroke();
  g.fillStyle = '#f4f0e8';
  g.fillRect(56, 56, 16, 16);
  const t = texture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Buevindu med vifte-sprosser; gjennomsiktig utenfor buen (brukes med alphaTest). */
export function windowArch(): THREE.CanvasTexture {
  const [c, g] = canvas(128, 192);
  g.clearRect(0, 0, 128, 192);
  const path = () => {
    g.beginPath();
    g.moveTo(4, 188);
    g.lineTo(4, 64);
    g.arc(64, 64, 60, Math.PI, 0);
    g.lineTo(124, 188);
    g.closePath();
  };
  path();
  g.fillStyle = '#f4f0e8';
  g.fill();
  g.save();
  g.beginPath();
  g.moveTo(16, 180);
  g.lineTo(16, 64);
  g.arc(64, 64, 48, Math.PI, 0);
  g.lineTo(112, 180);
  g.closePath();
  g.clip();
  glassFill(g, 0, 0, 128, 192, 8);
  g.restore();
  g.strokeStyle = '#f4f0e8';
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(16, 64);
  g.lineTo(112, 64);
  g.moveTo(64, 64);
  g.lineTo(64, 180);
  for (const a of [-2.4, -1.57, -0.74]) {
    g.moveTo(64, 64);
    g.lineTo(64 + Math.cos(a) * 48, 64 + Math.sin(a) * 48);
  }
  g.stroke();
  const t = texture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Gul- og rødstripete markise. */
export function awning(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 64);
  for (let i = 0; i < 8; i++) {
    g.fillStyle = i % 2 ? '#e2b33a' : '#b9302a';
    g.fillRect(i * 32, 0, 32, 64);
  }
  noise(g, 256, 64, 10, 12);
  return texture(c);
}

/** Perforert teglfasade (nybygget): murstein i forband med åpne fuger. */
export function brickLattice(): THREE.CanvasTexture {
  const [c, g] = canvas(512, 512);
  g.fillStyle = '#3c1d17';
  g.fillRect(0, 0, 512, 512);
  const r = rng(31);
  const bw = 32;
  const bh = 16;
  for (let row = 0; row < 512 / bh; row++) {
    const off = row % 2 ? bw / 2 : 0;
    for (let x = -bw; x < 512; x += bw) {
      const k = r();
      g.fillStyle = `rgb(${(150 + k * 30) | 0},${(66 + k * 18) | 0},${(48 + k * 12) | 0})`;
      // annenhver stein står litt fra hverandre -> «hullmur»
      const gap = row % 2 ? 9 : 3;
      g.fillRect(x + off + gap / 2, row * bh + 2, bw - gap, bh - 4);
    }
  }
  noise(g, 512, 512, 12, 33);
  return texture(c);
}

/** Ornamentvindu med kvadrater i kvadrater (nybyggets fasade). */
export function nestedSquares(): THREE.CanvasTexture {
  const [c, g] = canvas(128, 128);
  g.fillStyle = '#7c3427';
  g.fillRect(0, 0, 128, 128);
  for (const [s, col] of [[112, '#1a1312'], [84, '#9c4a37'], [60, '#1a1312'], [32, '#9c4a37'], [14, '#1a1312']] as const) {
    g.fillStyle = col;
    g.fillRect(64 - s / 2, 64 - s / 2, s, s);
  }
  const t = texture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Glassfasade med mørke sprosser; alfakanal for gjennomsiktighet. */
export function glassGrid(cols = 4, rows = 6, tint = 'rgba(70,95,110,0.45)'): THREE.CanvasTexture {
  const [c, g] = canvas(256, 384);
  g.clearRect(0, 0, 256, 384);
  g.fillStyle = tint;
  g.fillRect(0, 0, 256, 384);
  g.fillStyle = '#15171b';
  for (let i = 0; i <= cols; i++) g.fillRect((i * 256) / cols - 4, 0, 8, 384);
  for (let j = 0; j <= rows; j++) g.fillRect(0, (j * 384) / rows - 3, 256, 6);
  return texture(c);
}

/** Hvit tekst på gjennomsiktig bakgrunn (skilt). */
export function signText(text: string, w = 2048, h = 160): THREE.CanvasTexture {
  const [c, g] = canvas(w, h);
  g.clearRect(0, 0, w, h);
  g.fillStyle = '#f6f2ea';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `700 ${Math.round(h * 0.72)}px "Arial Narrow", "Helvetica Neue", Arial, sans-serif`;
  g.fillText(text, w / 2, h / 2 + 4);
  const t = texture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Hvitt gesimsbånd med tannsnitt (inngangspartiet). */
export function corniceBand(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 64);
  g.fillStyle = '#f2ede4';
  g.fillRect(0, 0, 256, 64);
  g.fillStyle = 'rgba(80,70,60,0.35)';
  for (let x = 0; x < 256; x += 16) g.fillRect(x + 4, 30, 8, 14);
  g.fillRect(0, 22, 256, 2);
  g.fillRect(0, 50, 256, 2);
  return texture(c);
}

/** Asfalt og belegg. */
export function asphalt(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#4b4d50';
  g.fillRect(0, 0, 256, 256);
  noise(g, 256, 256, 22, 41);
  return texture(c);
}

export function pavers(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#cdb6a6';
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(90,70,60,0.35)';
  g.lineWidth = 2;
  for (let y = 0; y <= 256; y += 32) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(256, y);
    g.stroke();
    for (let x = (y / 32) % 2 ? 0 : 32; x <= 256; x += 64) {
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x, y + 32);
      g.stroke();
    }
  }
  noise(g, 256, 256, 10, 43);
  return texture(c);
}

// ---------------------------------------------------------------------------
// Detaljer fra kveldsbildet av fasaden
// ---------------------------------------------------------------------------

/** Vindu med kraftig hvit karm, midtpost og overlys (rundbygget). lit = varmt lys innenfor. */
export function windowCased(cols: number, rows: number, transom: boolean, lit: boolean, seed = 1): THREE.CanvasTexture {
  const W = 160;
  const H = Math.round(W * (rows >= 3 ? 2.1 : 1.45));
  const [c, g] = canvas(W, H);
  g.fillStyle = '#f4f0e8';
  g.fillRect(0, 0, W, H);
  // smal skyggekant innerst i karmen
  g.fillStyle = '#cfc8bb';
  g.fillRect(18, 18, W - 36, H - 36);
  const x0 = 24;
  const y0 = 24;
  const w = W - 48;
  const h = H - 48;
  const r = rng(seed);
  const gr = g.createLinearGradient(x0, y0, x0 + w * 0.3, y0 + h);
  if (lit) {
    gr.addColorStop(0, '#ffd9a0');
    gr.addColorStop(0.6, '#e8a35c');
    gr.addColorStop(1, '#8a5a34');
  } else {
    gr.addColorStop(0, r() < 0.5 ? '#5c7182' : '#6c7d88');
    gr.addColorStop(0.6, '#2a3640');
    gr.addColorStop(1, '#161c22');
  }
  g.fillStyle = gr;
  g.fillRect(x0, y0, w, h);
  g.fillStyle = '#f4f0e8';
  const tH = transom ? h * 0.24 : 0;
  if (transom) g.fillRect(x0, y0 + tH - 3, w, 7);
  for (let i = 1; i < cols; i++) g.fillRect(x0 + (w * i) / cols - 3, y0 + tH, 7, h - tH);
  for (let j = 1; j < rows; j++) g.fillRect(x0, y0 + tH + ((h - tH) * j) / rows - 2, w, 5);
  if (transom) g.fillRect(x0 + w / 2 - 3, y0, 7, tH);
  const t = texture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Hvitt brystningsfelt med baluster (under de høye vinduene i fløyen). */
export function balusters(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 96);
  g.fillStyle = '#f4f0e8';
  g.fillRect(0, 0, 256, 96);
  g.fillStyle = '#8f2a22';
  for (let x = 22; x < 240; x += 26) {
    g.beginPath();
    g.ellipse(x + 8, 50, 6, 26, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = '#f4f0e8';
  g.fillRect(0, 0, 256, 18);
  g.fillRect(0, 80, 256, 16);
  const t = texture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Lite rombeornament i mørkere rødt (mellom vinduene i fløyen). */
export function diamond(): THREE.CanvasTexture {
  const [c, g] = canvas(64, 64);
  g.clearRect(0, 0, 64, 64);
  g.fillStyle = '#7d2019';
  g.beginPath();
  g.moveTo(32, 4);
  g.lineTo(60, 32);
  g.lineTo(32, 60);
  g.lineTo(4, 32);
  g.closePath();
  g.fill();
  g.fillStyle = '#b13a2e';
  g.fillRect(24, 24, 16, 16);
  const t = texture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Opplyst skiltkasse med tekst. */
export function lightbox(text: string, w = 1024, h = 192): THREE.CanvasTexture {
  const [c, g] = canvas(w, h);
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, '#fffaf0');
  gr.addColorStop(1, '#ffe7b8');
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#8e1f18';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `700 ${Math.round(h * 0.5)}px "Arial Narrow", "Helvetica Neue", Arial, sans-serif`;
  if (text) g.fillText(text, w / 2, h / 2 + 2);
  const t = texture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Varmt opplyst interiør sett gjennom dør/glass. */
export function warmInterior(): THREE.CanvasTexture {
  const [c, g] = canvas(128, 256);
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#ffe2a8');
  gr.addColorStop(0.5, '#f0a95e');
  gr.addColorStop(1, '#9a5a2e');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 256);
  g.fillStyle = 'rgba(60,30,15,0.5)';
  g.fillRect(60, 0, 8, 256);
  g.fillRect(0, 120, 128, 6);
  const t = texture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/**
 * Fronten foran første rad i Storsalen (bilde): liggende trepanel med en mørk ventilasjonsrist midt på.
 * Én flis = ca. 0,6 m bredde og hele fronthøyden.
 */
export function ventFront(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 256);
  const r = rng(77);
  // liggende bord med fuger og litt variasjon i fargen
  const boards = 6;
  for (let i = 0; i < boards; i++) {
    const l = 0.92 + r() * 0.14;
    g.fillStyle = `rgb(${Math.round(184 * l)},${Math.round(136 * l)},${Math.round(90 * l)})`;
    g.fillRect(0, (i * 256) / boards, 256, 256 / boards);
    g.fillStyle = 'rgba(60,35,15,0.45)';
    g.fillRect(0, ((i + 1) * 256) / boards - 2, 256, 2);
    // årer
    g.strokeStyle = 'rgba(90,55,25,0.18)';
    g.lineWidth = 1;
    for (let k = 0; k < 4; k++) {
      const y = (i * 256) / boards + 6 + r() * (256 / boards - 12);
      g.beginPath();
      g.moveTo(0, y);
      g.bezierCurveTo(80, y + (r() - 0.5) * 6, 170, y + (r() - 0.5) * 6, 256, y);
      g.stroke();
    }
  }
  // ventilasjonsrist: mørk ramme med liggende lameller
  const [x0, y0, w, h] = [42, 92, 172, 72];
  g.fillStyle = '#3a3330';
  g.fillRect(x0 - 4, y0 - 4, w + 8, h + 8);
  g.fillStyle = '#1c1917';
  g.fillRect(x0, y0, w, h);
  g.fillStyle = '#4f4741';
  for (let y = y0 + 4; y < y0 + h - 2; y += 7) g.fillRect(x0 + 2, y, w - 4, 2);
  noise(g, 256, 256, 6, 5);
  return texture(c);
}
