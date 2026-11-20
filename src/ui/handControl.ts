import type { HandLandmarker, NormalizedLandmark } from '@mediapipe/tasks-vision';

/*
 * Styr følgespoten med hånden foran webkameraet (MediaPipe Hand Landmarker, kjører lokalt i nettleseren;
 * bildet går ingen steder). Modellen og WebAssembly-filene ligger i public/mediapipe/ og lastes først
 * når håndstyringen slås på.
 *
 * Knytt neven (eller knip tommel og pekefinger) for å ta tak i spotten, og flytt hånden: spotten flytter
 * seg like mye som hånden fra der du tok tak (som håndtaket på en ekte følgespot). Åpne hånden for å
 * slippe. Mens du holder, gir hånden nærmere kameraet en smalere stråle (irisen).
 *
 * Et lite, speilvendt bilde fra kameraet med håndskjelettet vises nede i hjørnet.
 */

export interface HandState {
  /** Hånden er i bildet. */
  tracking: boolean;
  /** Holder spotten (neve eller knip). */
  grip: boolean;
  /** Grep akkurat nå (første bilde med grep). */
  gripStart: boolean;
  /** Hvor langt hånden er flyttet siden grepet (andel av bildebredden; x mot høyre, y nedover, speilvendt). */
  dx: number;
  dy: number;
  /** 0 = langt unna kameraet, 1 = nær (irisen). */
  near: number;
}

/** Glatter støyende målinger uten å bli treg ved raske bevegelser (One Euro-filter). */
class OneEuro {
  private x: number | null = null;
  private dx = 0;
  constructor(
    private minCut = 1.2,
    private beta = 0.02,
    private dCut = 1.0,
  ) {}
  private alpha(cut: number, dt: number) {
    const r = 2 * Math.PI * cut * dt;
    return r / (r + 1);
  }
  filter(v: number, dt: number) {
    if (this.x === null) {
      this.x = v;
      return v;
    }
    const d = (v - this.x) / dt;
    this.dx += this.alpha(this.dCut, dt) * (d - this.dx);
    const cut = this.minCut + this.beta * Math.abs(this.dx) * 1000;
    this.x += this.alpha(cut, dt) * (v - this.x);
    return this.x;
  }
  reset() {
    this.x = null;
    this.dx = 0;
  }
}

const dist = (a: NormalizedLandmark, b: NormalizedLandmark, ar: number) => Math.hypot((a.x - b.x) * ar, a.y - b.y);

export function createHandControl(onClose: () => void) {
  const box = document.createElement('div');
  box.className = 'hand-cam';
  box.innerHTML = `
    <div class="hand-view"><video playsinline muted></video><canvas></canvas></div>
    <div class="hand-status"><span class="hand-dot"></span><span class="hand-text">Starter kameraet …</span><button class="hand-x" aria-label="Slå av håndstyring">✕</button></div>`;
  document.body.appendChild(box);
  const video = box.querySelector('video')!;
  const cv = box.querySelector('canvas')!;
  const g = cv.getContext('2d')!;
  const text = box.querySelector<HTMLElement>('.hand-text')!;
  box.querySelector<HTMLButtonElement>('.hand-x')!.onclick = () => onClose();
  box.addEventListener('pointerdown', (e) => e.stopPropagation());

  let landmarker: HandLandmarker | null = null;
  let connections: { start: number; end: number }[] = [];
  let loading: Promise<void> | null = null;
  let stream: MediaStream | null = null;
  let active = false;
  let lastVideoT = -1;
  let lastT = performance.now();
  let pinch = false;
  let fist = false;
  let grip = false;
  let anchor: [number, number] | null = null;
  const fx = new OneEuro();
  const fy = new OneEuro();
  const fs = new OneEuro(0.8, 0.01);
  const state: HandState = { tracking: false, grip: false, gripStart: false, dx: 0, dy: 0, near: 0.5 };
  let status = '';
  const setStatus = (s: string, cls = '') => {
    if (s === status) return;
    status = s;
    text.textContent = s;
    box.dataset.state = cls;
  };

  async function load() {
    const { HandLandmarker: HL } = await import('@mediapipe/tasks-vision');
    const fileset = { wasmLoaderPath: '/mediapipe/wasm/vision_wasm_internal.js', wasmBinaryPath: '/mediapipe/wasm/vision_wasm_internal.wasm' };
    const opts = (delegate: 'GPU' | 'CPU') => ({
      baseOptions: { modelAssetPath: '/mediapipe/hand_landmarker.task', delegate },
      runningMode: 'VIDEO' as const,
      numHands: 1,
      minHandDetectionConfidence: 0.6,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    landmarker = await HL.createFromOptions(fileset, opts('GPU')).catch(() => HL.createFromOptions(fileset, opts('CPU')));
    connections = HL.HAND_CONNECTIONS;
    // første kjøring bygger skyggeleggerne på grafikkortet (kan ta et sekund): gjør det mens det står «laster»
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 48;
    c.getContext('2d')!.fillRect(0, 0, 64, 48);
    landmarker.detectForVideo(c, performance.now());
  }

  function draw(lm: NormalizedLandmark[] | null) {
    const W = (cv.width = video.videoWidth || 320);
    const H = (cv.height = video.videoHeight || 240);
    g.clearRect(0, 0, W, H);
    if (!lm) return;
    const X = (p: NormalizedLandmark) => (1 - p.x) * W; // speilvendt, som videoen
    const Y = (p: NormalizedLandmark) => p.y * H;
    g.lineWidth = Math.max(2, W / 160);
    g.strokeStyle = grip ? 'rgba(120,255,150,0.95)' : 'rgba(255,255,255,0.85)';
    g.beginPath();
    for (const c of connections) {
      g.moveTo(X(lm[c.start]), Y(lm[c.start]));
      g.lineTo(X(lm[c.end]), Y(lm[c.end]));
    }
    g.stroke();
    g.fillStyle = grip ? '#7dff9a' : '#ffd27a';
    for (const p of lm) {
      g.beginPath();
      g.arc(X(p), Y(p), W / 110, 0, Math.PI * 2);
      g.fill();
    }
  }

  return {
    get active() {
      return active;
    },
    /** Slå på kameraet og håndsporingen (spør om tilgang til kameraet). */
    async start() {
      if (active) return;
      active = true;
      box.classList.add('on');
      setStatus('Starter kameraet …');
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' }, audio: false });
      } catch {
        setStatus('Fikk ikke tilgang til kameraet', 'error');
        return;
      }
      if (!active) {
        for (const t of stream.getTracks()) t.stop();
        stream = null;
        return;
      }
      video.srcObject = stream;
      await video.play().catch(() => {});
      if (!landmarker) {
        setStatus('Laster håndsporing …');
        loading ??= load();
        try {
          await loading;
        } catch {
          loading = null;
          setStatus('Klarte ikke å laste håndsporingen', 'error');
          return;
        }
      }
      setStatus('Vis hånden til kameraet');
    },
    stop() {
      active = false;
      box.classList.remove('on');
      for (const t of stream?.getTracks() ?? []) t.stop();
      stream = null;
      video.srcObject = null;
      grip = pinch = fist = false;
      anchor = null;
      state.tracking = state.grip = state.gripStart = false;
      draw(null);
    },
    /** Les hånden i det nyeste kamerabildet (kalles hver frame). */
    update(): HandState {
      state.gripStart = false;
      if (!active || !landmarker || video.readyState < 2 || video.currentTime === lastVideoT) return state;
      lastVideoT = video.currentTime;
      const now = performance.now();
      const dt = Math.max(1 / 120, Math.min(0.2, (now - lastT) / 1000));
      lastT = now;
      const res = landmarker.detectForVideo(video, now);
      const lm = res.landmarks[0] ?? null;
      draw(lm);
      if (!lm) {
        state.tracking = false;
        if (grip) {
          grip = false;
          anchor = null;
        }
        state.grip = false;
        fx.reset();
        fy.reset();
        setStatus('Vis hånden til kameraet');
        return state;
      }
      state.tracking = true;
      const ar = (video.videoWidth || 4) / (video.videoHeight || 3);
      const size = dist(lm[0], lm[9], ar) / ar; // håndflata, i andel av bildebredden
      // grep: knip (tommel mot pekefinger) eller neve (fingertuppene nær håndleddet), med hysterese
      const pr = dist(lm[4], lm[8], ar) / dist(lm[0], lm[9], ar);
      pinch = pinch ? pr < 0.45 : pr < 0.28;
      const curl = [8, 12, 16, 20].reduce((s, i) => s + dist(lm[i], lm[0], ar), 0) / 4 / dist(lm[0], lm[9], ar);
      fist = fist ? curl < 1.35 : curl < 1.1;
      // midt i håndflata (stabil også når neven knyttes), speilvendt
      const px = 1 - (lm[0].x + lm[5].x + lm[9].x + lm[17].x) / 4;
      const py = (lm[0].y + lm[5].y + lm[9].y + lm[17].y) / 4;
      const x = fx.filter(px, dt);
      const y = fy.filter(py / ar, dt); // samme målestokk som x
      const s = fs.filter(size, dt);
      const g2 = pinch || fist;
      if (g2 && !grip) {
        anchor = [x, y];
        state.gripStart = true;
      }
      grip = g2;
      if (!grip) anchor = null;
      state.grip = grip;
      state.dx = anchor ? x - anchor[0] : 0;
      state.dy = anchor ? y - anchor[1] : 0;
      state.near = Math.max(0, Math.min(1, (s - 0.09) / 0.2));
      setStatus(grip ? 'Du holder spotten – åpne hånden for å slippe' : 'Knytt neven for å ta tak i spotten', grip ? 'grip' : 'hand');
      return state;
    },
  };
}
