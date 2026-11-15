import type { Building, Floor, Point2, Room, VisibilitySpot } from '../data/types';
import { CATEGORY_LABEL, COLORS, SPOT_LABEL } from '../data/palette';
import {
  centroid,
  circlePolygon,
  dist,
  distToSegment,
  pointInPolygon,
  polygonArea,
  pxToWorld,
  round,
  roundPt,
  similarity,
  worldToPx,
  type Transform,
} from './geometry';
import './editor.css';

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------

interface Drawing {
  id: string;
  file: string;
  floorId: string;
  label: string;
  transform: Transform | null;
  /** Satt når målestokken er kalibrert mot et kjent mål. */
  calibrated?: boolean;
}

type Tool = 'select' | 'polygon' | 'circle' | 'hole' | 'spot' | 'scale' | 'origin' | 'align';
type Selection = { kind: 'room'; id: string } | { kind: 'spot'; id: string } | null;

let building: Building;
let drawings: Drawing[];
let drawing: Drawing;

let tool: Tool = 'select';
let draft: Point2[] = []; // verdenspunkter for verktøyet som er i gang
let alignPx: Point2[] = []; // pikselpunkter i gjeldende tegning (juster-verktøyet)
let alignWorld: Point2[] = []; // tilsvarende verdenspunkter i referansen
let selection: Selection = null;
let refId = '';
let imgOpacity = 0.8;
let refOpacity = 0.45;
let showBelow = false;

const cam = { x: 0, z: 0, zoom: 8 }; // zoom = skjermpiksler per meter
let mouse: Point2 = [0, 0]; // verden
let mouseScreen: Point2 = [0, 0];
let spaceDown = false;
let shiftDown = false;

let dirty = false;
const undoStack: string[] = [];

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T;
const canvas = $<HTMLCanvasElement>('#c');
const ctx = canvas.getContext('2d')!;

const floorOf = (d: Drawing): Floor => building.floors.find((f) => f.id === d.floorId)!;
const floor = () => floorOf(drawing);

function findRoom(id: string): { room: Room; floor: Floor } | null {
  for (const f of building.floors) {
    const room = f.rooms.find((r) => r.id === id);
    if (room) return { room, floor: f };
  }
  return null;
}
const selectedRoom = () => (selection?.kind === 'room' ? findRoom(selection.id)?.room ?? null : null);
const selectedSpot = () => (selection?.kind === 'spot' ? building.spots.find((s) => s.id === selection!.id) ?? null : null);

function spotFloorId(s: VisibilitySpot): string | undefined {
  return findRoom(s.roomId)?.floor.id ?? drawings.find((d) => d.id === s.drawing)?.floorId;
}
const spotsOnFloor = (f: Floor) => building.spots.filter((s) => spotFloorId(s) === f.id);

const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

// ---------------------------------------------------------------------------
// Angre / lagre
// ---------------------------------------------------------------------------

function snapshot() {
  undoStack.push(JSON.stringify({ building, drawings }));
  if (undoStack.length > 200) undoStack.shift();
  setDirty(true);
}

function undo() {
  const prev = undoStack.pop();
  if (!prev) return;
  ({ building, drawings } = JSON.parse(prev));
  drawing = drawings.find((d) => d.id === drawing.id)!;
  if (selection?.kind === 'room' && !findRoom(selection.id)) selection = null;
  if (selection?.kind === 'spot' && !selectedSpot()) selection = null;
  draft = [];
  setDirty(true);
  refreshAll();
}

function setDirty(v: boolean) {
  dirty = v;
  $('#saveStatus').textContent = v ? 'Ulagrede endringer' : 'Lagret';
}

async function save() {
  const res = await fetch('/__editor/save', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ building, drawings: { drawings } }),
  });
  if (res.ok) setDirty(false);
  else $('#saveStatus').textContent = `Feil ved lagring: ${(await res.json()).error}`;
}

window.addEventListener('beforeunload', (e) => {
  if (dirty) e.preventDefault();
});

// ---------------------------------------------------------------------------
// Tegninger og transformasjoner
// ---------------------------------------------------------------------------

const images = new Map<string, HTMLImageElement>();

function image(d: Drawing): HTMLImageElement {
  let img = images.get(d.id);
  if (!img) {
    img = new Image();
    img.src = `/__editor/tegninger/${encodeURIComponent(d.file)}`;
    img.onload = () => {
      if (!d.transform) {
        // Standard: 2 cm per piksel, sentrert i origo. Kalibreres etterpå.
        const s = 0.02;
        d.transform = { s, r: 0, tx: (-img!.naturalWidth * s) / 2, tz: (-img!.naturalHeight * s) / 2 };
      }
      if (d === drawing) fitView();
      render();
    };
    img.onerror = () => setHint(`Fant ikke tegninger/png/${d.file}. Kjør konverteringen (se docs/romplaner.md).`);
    images.set(d.id, img);
  }
  return img;
}

const T = (d: Drawing): Transform => d.transform ?? { s: 0.02, r: 0, tx: 0, tz: 0 };

/** Bytt transformasjon og flytt alt som er sporet fra denne tegningen med. */
function setTransform(d: Drawing, next: Transform) {
  snapshot();
  const prev = T(d);
  const remap = (p: Point2): Point2 => roundPt(pxToWorld(next, worldToPx(prev, p)));
  for (const f of building.floors) {
    for (const room of f.rooms) {
      if (room.drawing !== d.id) continue;
      room.outline = room.outline.map(remap);
      room.holes = room.holes?.map((h) => h.map(remap));
    }
  }
  for (const s of building.spots) if (s.drawing === d.id) s.position = remap(s.position);
  d.transform = next;
  refreshCalibration();
  render();
}

// ---------------------------------------------------------------------------
// Visning
// ---------------------------------------------------------------------------

const W = () => canvas.clientWidth;
const H = () => canvas.clientHeight;
const toScreen = ([x, z]: Point2): Point2 => [(x - cam.x) * cam.zoom + W() / 2, (z - cam.z) * cam.zoom + H() / 2];
const toWorld = ([sx, sy]: Point2): Point2 => [(sx - W() / 2) / cam.zoom + cam.x, (sy - H() / 2) / cam.zoom + cam.z];

function fitView() {
  const img = images.get(drawing.id);
  if (!img?.naturalWidth) return;
  const t = T(drawing);
  const corners = [
    [0, 0],
    [img.naturalWidth, 0],
    [0, img.naturalHeight],
    [img.naturalWidth, img.naturalHeight],
  ].map((p) => pxToWorld(t, p as Point2));
  const xs = corners.map((c) => c[0]);
  const zs = corners.map((c) => c[1]);
  cam.x = (Math.min(...xs) + Math.max(...xs)) / 2;
  cam.z = (Math.min(...zs) + Math.max(...zs)) / 2;
  cam.zoom = Math.min(W() / (Math.max(...xs) - Math.min(...xs)), H() / (Math.max(...zs) - Math.min(...zs))) * 0.95;
}

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

function tracePath(pts: Point2[], close = true) {
  pts.forEach((p, i) => {
    const [x, y] = toScreen(p);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  if (close) ctx.closePath();
}

function drawImage(d: Drawing, opacity: number) {
  const img = image(d);
  if (!img.complete || !img.naturalWidth || opacity <= 0) return;
  const t = T(d);
  const c = Math.cos(t.r) * t.s;
  const s = Math.sin(t.r) * t.s;
  const dpr = window.devicePixelRatio;
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.setTransform(dpr * cam.zoom, 0, 0, dpr * cam.zoom, dpr * (W() / 2 - cam.x * cam.zoom), dpr * (H() / 2 - cam.z * cam.zoom));
  ctx.transform(c, s, -s, c, t.tx, t.tz);
  ctx.drawImage(img, 0, 0);
  ctx.restore();
}

function drawRoom(room: Room, faint: boolean) {
  const selected = selection?.kind === 'room' && selection.id === room.id;
  ctx.beginPath();
  tracePath(room.outline);
  for (const h of room.holes ?? []) tracePath(h);
  ctx.fillStyle = hex(COLORS.category[room.category]) + (faint ? '22' : selected ? '88' : '55');
  ctx.fill('evenodd');
  ctx.lineWidth = selected ? 2.5 : 1.5;
  ctx.strokeStyle = faint ? '#9993' : selected ? '#b3261e' : '#1f1d1acc';
  ctx.stroke();
  if (faint) return;

  const [lx, ly] = toScreen(centroid(room.outline));
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'white';
  ctx.strokeText(room.name, lx, ly);
  ctx.fillStyle = '#1f1d1a';
  ctx.fillText(room.name, lx, ly);

  if (selected) {
    for (const ring of [room.outline, ...(room.holes ?? [])]) {
      for (const p of ring) {
        const [x, y] = toScreen(p);
        ctx.fillStyle = 'white';
        ctx.strokeStyle = '#b3261e';
        ctx.lineWidth = 1.5;
        ctx.fillRect(x - 4, y - 4, 8, 8);
        ctx.strokeRect(x - 4, y - 4, 8, 8);
      }
    }
  }
}

function drawSpot(s: VisibilitySpot) {
  const [x, y] = toScreen(s.position);
  const selected = selection?.kind === 'spot' && selection.id === s.id;
  const r = selected ? 9 : 7;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r, y);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r, y);
  ctx.closePath();
  ctx.fillStyle = hex(COLORS.spot[s.type]);
  ctx.fill();
  ctx.lineWidth = selected ? 2.5 : 1.5;
  ctx.strokeStyle = selected ? '#b3261e' : '#1f1d1a';
  ctx.stroke();
}

function drawMarker(p: Point2, color: string, label?: string) {
  const [x, y] = toScreen(p);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x - 8, y);
  ctx.lineTo(x + 8, y);
  ctx.moveTo(x, y - 8);
  ctx.lineTo(x, y + 8);
  ctx.stroke();
  if (label) {
    ctx.fillStyle = color;
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(label, x + 8, y - 6);
  }
}

function render() {
  if (!building) return;
  const dpr = window.devicePixelRatio;
  if (canvas.width !== W() * dpr || canvas.height !== H() * dpr) {
    canvas.width = W() * dpr;
    canvas.height = H() * dpr;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W(), H());

  const ref = drawings.find((d) => d.id === refId);
  if (ref) drawImage(ref, refOpacity);
  drawImage(drawing, imgOpacity);

  if (showBelow) {
    const sorted = [...building.floors].sort((a, b) => a.elevation - b.elevation);
    const below = sorted[sorted.indexOf(floor()) - 1];
    below?.rooms.forEach((r) => drawRoom(r, true));
  }
  floor().rooms.forEach((r) => drawRoom(r, false));
  spotsOnFloor(floor()).forEach(drawSpot);

  drawMarker([0, 0], '#b3261e', '(0, 0)');

  // Pågående verktøy
  ctx.strokeStyle = '#b3261e';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  if ((tool === 'polygon' || tool === 'hole') && draft.length) {
    ctx.beginPath();
    tracePath([...draft, preview()], false);
    ctx.stroke();
  }
  if (tool === 'circle' && draft.length === 1) {
    ctx.beginPath();
    tracePath(circlePolygon(draft[0], dist(draft[0], mouse)));
    ctx.stroke();
  }
  if (tool === 'scale' && draft.length === 1) {
    ctx.beginPath();
    tracePath([draft[0], mouse], false);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  draft.forEach((p) => drawMarker(p, '#b3261e'));
  alignPx.forEach((p, i) => drawMarker(pxToWorld(T(drawing), p), '#0a7cff', `Denne ${i + 1}`));
  alignWorld.forEach((p, i) => drawMarker(p, '#ff8a00', `Ref ${i + 1}`));

  $('#coords').textContent = `x ${mouse[0].toFixed(2)} m   z ${mouse[1].toFixed(2)} m   ${cam.zoom.toFixed(1)} px/m`;
}

// ---------------------------------------------------------------------------
// Snapping
// ---------------------------------------------------------------------------

const SNAP_PX = 10;

/** Fest til hjørner i rom på samme etasje (og i utkastet). Shift låser til vannrett/loddrett. */
function snap(w: Point2, skip?: { ring: Point2[]; idx: number }): Point2 {
  let p = w;
  if (shiftDown) {
    const last = draft.at(-1);
    if (last) p = Math.abs(w[0] - last[0]) > Math.abs(w[1] - last[1]) ? [w[0], last[1]] : [last[0], w[1]];
  }
  let best: Point2 | null = null;
  let bestD = SNAP_PX / cam.zoom;
  const consider = (q: Point2) => {
    const d = dist(p, q);
    if (d < bestD) {
      bestD = d;
      best = q;
    }
  };
  for (const r of floor().rooms) {
    for (const ring of [r.outline, ...(r.holes ?? [])]) {
      ring.forEach((q, i) => {
        if (!(skip && skip.ring === ring && skip.idx === i)) consider(q);
      });
    }
  }
  draft.forEach(consider);
  return roundPt(best ?? p);
}

const preview = () => snap(mouse);

// ---------------------------------------------------------------------------
// Treff-testing
// ---------------------------------------------------------------------------

function vertexHit(room: Room, sp: Point2): { ring: Point2[]; idx: number } | null {
  for (const ring of [room.outline, ...(room.holes ?? [])]) {
    for (let i = 0; i < ring.length; i++) if (dist(toScreen(ring[i]), sp) < 8) return { ring, idx: i };
  }
  return null;
}

function spotHit(sp: Point2): VisibilitySpot | null {
  return spotsOnFloor(floor()).find((s) => dist(toScreen(s.position), sp) < 10) ?? null;
}

function roomAt(w: Point2): Room | null {
  const hits = floor().rooms.filter(
    (r) => pointInPolygon(w, r.outline) && !(r.holes ?? []).some((h) => pointInPolygon(w, h)),
  );
  hits.sort((a, b) => polygonArea(a.outline) - polygonArea(b.outline));
  return hits[0] ?? null;
}

// ---------------------------------------------------------------------------
// Verktøy
// ---------------------------------------------------------------------------

const HINTS: Record<Tool, string> = {
  select: 'Klikk for å velge. Dra i hjørner/rom/flater for å flytte. Dobbeltklikk på en kant legger til et hjørne, Alt-klikk sletter et hjørne. Dra i tomrom eller hold mellomrom for å panorere.',
  polygon: 'Klikk hjørnene i rommet. Klikk første punkt eller trykk Enter for å lukke. Shift = rett linje, Backspace = angre punkt.',
  circle: 'Klikk midtpunktet, så et punkt på kanten.',
  hole: 'Tegn et hull (f.eks. en åpning i gulvet) i det valgte rommet. Klikk første punkt eller Enter for å lukke.',
  spot: 'Klikk der synlighetsflaten skal være. Den kobles automatisk til rommet du klikker i.',
  scale: 'Klikk to punkter med kjent avstand (f.eks. tvers over Storsalen).',
  origin: 'Klikk punktet som skal være nullpunkt (0, 0) for hele bygget, f.eks. midten av Storsalen. Alle tegninger og rom flyttes samlet.',
  align: 'Klikk et punkt i DENNE tegningen, så samme punkt i REFERANSEN. Gjenta for et punkt nr. 2 langt unna.',
};

function setHint(text: string) {
  $('#hint').textContent = text;
}

function setTool(t: Tool) {
  if (t === 'align' && !refId) {
    alert('Velg en referansetegning først.');
    return;
  }
  if (t === 'hole' && !selectedRoom()) {
    alert('Velg rommet hullet skal være i først.');
    return;
  }
  tool = t;
  draft = [];
  refreshCalibration();
  alignPx = [];
  alignWorld = [];
  document.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((b) => b.classList.toggle('active', b.dataset.tool === t));
  setHint(t === 'align' ? `${HINTS.align} (Klikk 1 av 4: denne tegningen)` : HINTS[t]);
  render();
}

function finishPolygon() {
  if (draft.length < 3) return;
  snapshot();
  if (tool === 'hole') {
    const room = selectedRoom();
    if (room) (room.holes ??= []).push(draft);
  } else {
    const room: Room = { id: newId('rom'), name: 'Nytt rom', category: 'annet', outline: draft, drawing: drawing.id };
    floor().rooms.push(room);
    selection = { kind: 'room', id: room.id };
  }
  draft = [];
  refreshProps(true);
  render();
}

function handleToolClick(w: Point2) {
  switch (tool) {
    case 'polygon':
    case 'hole': {
      if (draft.length >= 3 && dist(toScreen(draft[0]), toScreen(w)) < SNAP_PX) return finishPolygon();
      draft.push(snap(w));
      break;
    }
    case 'circle': {
      if (!draft.length) {
        draft.push(snap(w));
        break;
      }
      const r = round(dist(draft[0], w));
      snapshot();
      const room: Room = {
        id: newId('rom'),
        name: 'Nytt rom',
        category: 'annet',
        outline: circlePolygon(draft[0], r),
        drawing: drawing.id,
      };
      floor().rooms.push(room);
      selection = { kind: 'room', id: room.id };
      draft = [];
      refreshProps(true);
      break;
    }
    case 'spot': {
      snapshot();
      const p = snap(w);
      const spot: VisibilitySpot = {
        id: newId('flate'),
        name: 'Ny synlighetsflate',
        type: 'banner',
        roomId: roomAt(p)?.id ?? '',
        position: p,
        height: 2,
        drawing: drawing.id,
      };
      building.spots.push(spot);
      selection = { kind: 'spot', id: spot.id };
      refreshProps(true);
      break;
    }
    case 'scale': {
      if (draft.length >= 2) break;
      draft.push(w);
      if (draft.length === 2) askScaleDistance();
      break;
    }
    case 'origin': {
      // Nullpunktet gjelder hele bygget: flytt ALLE tegninger, rom og flater
      // likt, så justeringen mellom tegningene beholdes.
      snapshot();
      const shift = (p: Point2): Point2 => roundPt([p[0] - w[0], p[1] - w[1]]);
      for (const d of drawings) {
        if (d.transform) d.transform = { ...d.transform, tx: d.transform.tx - w[0], tz: d.transform.tz - w[1] };
      }
      for (const f of building.floors) {
        for (const r of f.rooms) {
          r.outline = r.outline.map(shift);
          r.holes = r.holes?.map((h) => h.map(shift));
        }
      }
      for (const s of building.spots) s.position = shift(s.position);
      cam.x -= w[0];
      cam.z -= w[1];
      setTool('select');
      break;
    }
    case 'align': {
      const step = alignPx.length + alignWorld.length;
      if (step % 2 === 0) alignPx.push(worldToPx(T(drawing), w));
      else alignWorld.push(w);
      const next = step + 1;
      if (next < 4) {
        setHint(`${HINTS.align} (Klikk ${next + 1} av 4: ${next % 2 === 0 ? 'denne tegningen' : 'referansen'})`);
        break;
      }
      const [p1, p2] = alignPx;
      const [q1, q2] = alignWorld;
      if (dist(p1, p2) < 1 || dist(q1, q2) < 0.01) {
        alert('Punktene ligger for nær hverandre – prøv igjen med punkter lenger fra hverandre.');
      } else {
        const ref = drawings.find((d) => d.id === refId);
        drawing.calibrated = !!ref?.calibrated;
        setTransform(drawing, similarity(p1, p2, q1, q2));
      }
      setTool('select');
      break;
    }
    case 'select':
      break;
  }
  render();
}

/** Etter to klikk med målestokk-verktøyet: spør om avstanden i sidepanelet. */
function askScaleDistance() {
  const calib = $('#calib');
  const current = dist(draft[0], draft[1]).toFixed(2);
  calib.innerHTML = `
    <label>Avstand mellom punktene (m)
      <input id="scaleInput" type="text" inputmode="decimal" placeholder="nå: ${current} m" />
    </label>
    <div class="row"><button id="scaleOk" class="primary">Bruk</button><button id="scaleCancel">Avbryt</button></div>`;
  setHint('Skriv inn den faktiske avstanden mellom de to punktene i sidepanelet.');
  const input = $<HTMLInputElement>('#scaleInput');
  setTimeout(() => input.focus(), 0);
  const apply = () => {
    const meters = Number(input.value.replace(',', '.'));
    if (!(meters > 0)) return input.focus();
    const t = T(drawing);
    const [p1, p2] = draft.map((q) => worldToPx(t, q));
    const s = meters / dist(p1, p2);
    // Skaler rundt nullpunktet, så et nullpunkt som alt er satt blir liggende.
    const origin = worldToPx(t, [0, 0]);
    const moved = pxToWorld({ s, r: t.r, tx: 0, tz: 0 }, origin);
    drawing.calibrated = true;
    setTransform(drawing, { s, r: t.r, tx: -moved[0], tz: -moved[1] });
    // Hold kameraet over samme del av tegningen.
    const k = s / t.s;
    cam.x *= k;
    cam.z *= k;
    cam.zoom /= k;
    setTool('select');
  };
  $('#scaleOk').addEventListener('click', apply);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') apply();
    if (e.key === 'Escape') setTool('select');
  });
  $('#scaleCancel').addEventListener('click', () => setTool('select'));
}

// ---------------------------------------------------------------------------
// Mus og tastatur
// ---------------------------------------------------------------------------

type Drag =
  | { kind: 'pan'; start: Point2; cam: Point2 }
  | { kind: 'vertex'; ring: Point2[]; idx: number; moved: boolean; wasDirty: boolean }
  | { kind: 'move'; start: Point2; room?: Room; spot?: VisibilitySpot; orig: string; moved: boolean; wasDirty: boolean };
let drag: Drag | null = null;

const eventPoint = (e: MouseEvent): Point2 => {
  const r = canvas.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
};

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('pointerdown', (e) => {
  // Slipp fokus fra sidepanelet (lagrer feltet via change), men la handleren
  // under få fokusere navnefeltet uten at nettleseren tar fokuset tilbake.
  (document.activeElement as HTMLElement | null)?.blur();
  e.preventDefault();
  canvas.setPointerCapture(e.pointerId);
  const sp = eventPoint(e);
  const w = toWorld(sp);
  if (e.button === 1 || e.button === 2 || spaceDown) {
    drag = { kind: 'pan', start: sp, cam: [cam.x, cam.z] };
    return;
  }
  if (e.button !== 0) return;
  if (tool !== 'select') return handleToolClick(w);

  const room = selectedRoom();
  if (room) {
    const v = vertexHit(room, sp);
    if (v) {
      if (e.altKey) {
        if (v.ring.length > 3) {
          snapshot();
          v.ring.splice(v.idx, 1);
          render();
        }
        return;
      }
      const wasDirty = dirty;
      snapshot();
      drag = { kind: 'vertex', ring: v.ring, idx: v.idx, moved: false, wasDirty };
      return;
    }
  }

  const spot = spotHit(sp);
  const hitRoom = spot ? null : roomAt(w);
  if (spot || hitRoom) {
    selection = spot ? { kind: 'spot', id: spot.id } : { kind: 'room', id: hitRoom!.id };
    const wasDirty = dirty;
    snapshot();
    drag = {
      kind: 'move',
      start: w,
      room: hitRoom ?? undefined,
      spot: spot ?? undefined,
      orig: JSON.stringify(spot ? spot.position : [hitRoom!.outline, hitRoom!.holes ?? []]),
      moved: false,
      wasDirty,
    };
    refreshProps();
    render();
    return;
  }

  selection = null;
  refreshProps();
  drag = { kind: 'pan', start: sp, cam: [cam.x, cam.z] };
  render();
});

canvas.addEventListener('pointermove', (e) => {
  mouseScreen = eventPoint(e);
  mouse = toWorld(mouseScreen);
  shiftDown = e.shiftKey;
  if (drag?.kind === 'pan') {
    cam.x = drag.cam[0] - (mouseScreen[0] - drag.start[0]) / cam.zoom;
    cam.z = drag.cam[1] - (mouseScreen[1] - drag.start[1]) / cam.zoom;
    canvas.classList.add('pan');
  } else if (drag?.kind === 'vertex') {
    drag.ring[drag.idx] = snap(mouse, { ring: drag.ring, idx: drag.idx });
    drag.moved = true;
  } else if (drag?.kind === 'move') {
    const dx = round(mouse[0] - drag.start[0]);
    const dz = round(mouse[1] - drag.start[1]);
    if (Math.abs(dx) + Math.abs(dz) > 0) drag.moved = true;
    const shift = (p: Point2): Point2 => roundPt([p[0] + dx, p[1] + dz]);
    if (drag.spot) {
      drag.spot.position = shift(JSON.parse(drag.orig));
    } else if (drag.room) {
      const [outline, holes] = JSON.parse(drag.orig) as [Point2[], Point2[][]];
      drag.room.outline = outline.map(shift);
      if (drag.room.holes) drag.room.holes = holes.map((h) => h.map(shift));
    }
  }
  render();
});

canvas.addEventListener('pointerup', () => {
  if ((drag?.kind === 'vertex' || drag?.kind === 'move') && !drag.moved) {
    undoStack.pop();
    setDirty(drag.wasDirty);
  }
  if (drag?.kind === 'move' && drag.spot && drag.moved) {
    // Koble flaten til rommet den ble sluppet i.
    const r = roomAt(drag.spot.position);
    if (r) drag.spot.roomId = r.id;
    refreshProps();
  }
  drag = null;
  canvas.classList.remove('pan');
});

canvas.addEventListener('dblclick', (e) => {
  const room = selectedRoom();
  if (tool !== 'select' || !room) return;
  const sp = eventPoint(e);
  const w = toWorld(sp);
  for (const ring of [room.outline, ...(room.holes ?? [])]) {
    for (let i = 0; i < ring.length; i++) {
      const { d } = distToSegment(w, ring[i], ring[(i + 1) % ring.length]);
      if (d * cam.zoom < 8) {
        snapshot();
        ring.splice(i + 1, 0, snap(w));
        render();
        return;
      }
    }
  }
});

canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const isMouseWheel = e.deltaX === 0 && Number.isInteger(e.deltaY) && Math.abs(e.deltaY) >= 50;
    if (e.ctrlKey || e.metaKey || isMouseWheel) {
      const sp = eventPoint(e);
      const before = toWorld(sp);
      cam.zoom = Math.min(400, Math.max(0.5, cam.zoom * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002))));
      const after = toWorld(sp);
      cam.x += before[0] - after[0];
      cam.z += before[1] - after[1];
    } else {
      cam.x += e.deltaX / cam.zoom;
      cam.z += e.deltaY / cam.zoom;
    }
    mouse = toWorld(mouseScreen);
    render();
  },
  { passive: false },
);

const typing = () => {
  const el = document.activeElement;
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement;
};

window.addEventListener('keydown', (e) => {
  shiftDown = e.shiftKey;
  if ((e.metaKey || e.ctrlKey) && e.key === 's') {
    e.preventDefault();
    save();
    return;
  }
  if (typing()) return;
  if ((e.metaKey || e.ctrlKey) && e.key === 'z') {
    e.preventDefault();
    undo();
    return;
  }
  if (e.key === ' ') {
    spaceDown = true;
    canvas.classList.add('pan');
    e.preventDefault();
    return;
  }
  const keyTools: Record<string, Tool> = { v: 'select', p: 'polygon', c: 'circle', h: 'hole', m: 'spot' };
  if (!e.metaKey && !e.ctrlKey && keyTools[e.key.toLowerCase()]) return setTool(keyTools[e.key.toLowerCase()]);
  if (e.key === 'Escape') {
    if (draft.length || alignPx.length) setTool(tool);
    else {
      selection = null;
      setTool('select');
      refreshProps();
    }
  }
  if (e.key === 'Enter' && (tool === 'polygon' || tool === 'hole')) finishPolygon();
  if (e.key === 'Backspace' || e.key === 'Delete') {
    e.preventDefault();
    if (draft.length) draft.pop();
    else deleteSelection();
  }
  render();
});

window.addEventListener('keyup', (e) => {
  shiftDown = e.shiftKey;
  if (e.key === ' ') {
    spaceDown = false;
    canvas.classList.remove('pan');
  }
});

function deleteSelection() {
  if (!selection) return;
  snapshot();
  if (selection.kind === 'room') {
    const hit = findRoom(selection.id);
    if (hit) hit.floor.rooms = hit.floor.rooms.filter((r) => r !== hit.room);
  } else {
    const id = selection.id;
    building.spots = building.spots.filter((s) => s.id !== id);
  }
  selection = null;
  refreshProps();
}

// ---------------------------------------------------------------------------
// Sidepanel
// ---------------------------------------------------------------------------

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function refreshDrawingSelect() {
  const opts = building.floors
    .map(
      (f) =>
        `<optgroup label="${esc(f.name)}">${drawings
          .filter((d) => d.floorId === f.id)
          .map((d) => `<option value="${d.id}">${esc(f.name)} – ${esc(d.label)}</option>`)
          .join('')}</optgroup>`,
    )
    .join('');
  $<HTMLSelectElement>('#drawing').innerHTML = opts;
  $<HTMLSelectElement>('#drawing').value = drawing.id;
  $<HTMLSelectElement>('#ref').innerHTML =
    '<option value="">Ingen</option>' +
    drawings
      .filter((d) => d.id !== drawing.id)
      .map((d) => `<option value="${d.id}">${esc(floorOf(d).name)} – ${esc(d.label)}</option>`)
      .join('');
  $<HTMLSelectElement>('#ref').value = refId;
}

function refreshCalibration() {
  const t = T(drawing);
  $<HTMLInputElement>('#rotation').value = ((t.r * 180) / Math.PI).toFixed(1);
  $('#calib').innerHTML = drawing.calibrated
    ? `Målestokk: ${(t.s * 100).toFixed(2)} cm per piksel`
    : '<span class="warn">Målestokken er ikke kalibrert ennå.</span>';
}

function refreshFloor() {
  const f = floor();
  $('#floorName').textContent = f.name;
  $<HTMLInputElement>('#elev').value = String(f.elevation);
  $<HTMLInputElement>('#height').value = String(f.height);
}

/** Bygg egenskapspanelet for valgt rom/flate. */
function refreshProps(focusName = false) {
  const el = $('#props');
  const room = selectedRoom();
  const spot = selectedSpot();
  if (!room && !spot) {
    const f = floor();
    el.innerHTML = `<h2>Denne etasjen</h2><p class="muted">${f.rooms.length} rom, ${spotsOnFloor(f).length} synlighetsflater. Velg et rom eller en flate for å redigere.</p>`;
    return;
  }

  if (room) {
    el.innerHTML = `
      <h2>Rom</h2>
      <label>Navn <input data-k="name" value="${esc(room.name)}" /></label>
      <label>Kategori <select data-k="category">${Object.entries(CATEGORY_LABEL)
        .map(([k, v]) => `<option value="${k}" ${k === room.category ? 'selected' : ''}>${v}</option>`)
        .join('')}</select></label>
      <div class="row">
        <label>Kapasitet <input data-k="capacity" type="number" value="${room.capacity ?? ''}" /></label>
        <label>Takhøyde (m) <input data-k="ceilingHeight" type="number" step="0.1" placeholder="${floor().height}" value="${room.ceilingHeight ?? ''}" /></label>
      </div>
      <label>Hevet gulv (m) – f.eks. scenepodium <input data-k="raised" type="number" step="0.1" placeholder="0" value="${room.raised ?? ''}" /></label>
      <label>Beskrivelse <textarea data-k="description">${esc(room.description ?? '')}</textarea></label>
      <p class="muted">${room.outline.length} hjørner · ${polygonArea(room.outline).toFixed(1)} m²${room.holes?.length ? ` · ${room.holes.length} hull` : ''}</p>
      <button class="danger" id="del">Slett rom</button>`;
  } else if (spot) {
    const rooms = floor().rooms;
    el.innerHTML = `
      <h2>Synlighetsflate</h2>
      <label>Navn <input data-k="name" value="${esc(spot.name)}" /></label>
      <label>Type <select data-k="type">${Object.entries(SPOT_LABEL)
        .map(([k, v]) => `<option value="${k}" ${k === spot.type ? 'selected' : ''}>${v}</option>`)
        .join('')}</select></label>
      <label>Rom <select data-k="roomId"><option value="">– ikke koblet –</option>${rooms
        .map((r) => `<option value="${r.id}" ${r.id === spot.roomId ? 'selected' : ''}>${esc(r.name)}</option>`)
        .join('')}</select></label>
      ${spot.roomId ? '' : '<p class="warn">Flaten må kobles til et rom for å vises i 3D.</p>'}
      <div class="row">
        <label>Høyde (m) <input data-k="height" type="number" step="0.1" value="${spot.height ?? ''}" /></label>
        <label>Prisklasse <select data-k="priceTier"><option value=""></option>${['A', 'B', 'C']
          .map((t) => `<option ${t === spot.priceTier ? 'selected' : ''}>${t}</option>`)
          .join('')}</select></label>
      </div>
      <label>Estimert eksponering (gjester) <input data-k="reach" type="number" value="${spot.reach ?? ''}" /></label>
      <label>Beskrivelse <textarea data-k="description">${esc(spot.description ?? '')}</textarea></label>
      <button class="danger" id="del">Slett flate</button>`;
  }

  const target = (room ?? spot) as unknown as Record<string, unknown>;
  const numeric = new Set(['capacity', 'ceilingHeight', 'raised', 'height', 'reach']);
  el.querySelectorAll<HTMLInputElement>('[data-k]').forEach((input) => {
    input.addEventListener('change', () => {
      snapshot();
      const k = input.dataset.k!;
      const raw = input.value.trim();
      if (raw === '') delete target[k];
      else target[k] = numeric.has(k) ? Number(raw.replace(',', '.')) : raw;
      if (k === 'roomId' || k === 'type' || k === 'category') refreshProps();
      render();
    });
  });
  $('#del').addEventListener('click', () => {
    deleteSelection();
    render();
  });
  if (focusName) {
    const name = el.querySelector<HTMLInputElement>('[data-k="name"]')!;
    name.focus();
    name.select();
  }
}

function refreshAll() {
  refreshDrawingSelect();
  refreshCalibration();
  refreshFloor();
  refreshProps();
  render();
}

function selectDrawing(id: string) {
  drawing = drawings.find((d) => d.id === id)!;
  if (refId === id) refId = '';
  selection = null;
  setTool('select');
  try {
    localStorage.setItem('editor.drawing', id);
  } catch {
    /* privat modus o.l. */
  }
  refreshAll();
  fitView();
  render();
}

// ---------------------------------------------------------------------------
// Oppstart
// ---------------------------------------------------------------------------

async function main() {
  const res = await fetch('/__editor/data');
  if (!res.ok) {
    setHint('Fant ikke editor-API-et. Editoren fungerer bare via `npm run dev`.');
    return;
  }
  const data = await res.json();
  building = data.building;
  drawings = data.drawings.drawings;

  let start = drawings[0].id;
  try {
    start = localStorage.getItem('editor.drawing') ?? start;
  } catch {
    /* ignorer */
  }
  drawing = drawings.find((d) => d.id === start) ?? drawings[0];

  $<HTMLSelectElement>('#drawing').addEventListener('change', (e) => selectDrawing((e.target as HTMLSelectElement).value));
  $<HTMLSelectElement>('#ref').addEventListener('change', (e) => {
    refId = (e.target as HTMLSelectElement).value;
    render();
  });
  $<HTMLInputElement>('#imgOpacity').addEventListener('input', (e) => {
    imgOpacity = Number((e.target as HTMLInputElement).value);
    render();
  });
  $<HTMLInputElement>('#refOpacity').addEventListener('input', (e) => {
    refOpacity = Number((e.target as HTMLInputElement).value);
    render();
  });
  $<HTMLInputElement>('#rotation').addEventListener('change', (e) => {
    const deg = Number((e.target as HTMLInputElement).value.replace(',', '.'));
    if (!Number.isFinite(deg)) return;
    const t = T(drawing);
    // Roter rundt nullpunktet så resten av bygget står stille.
    const origin = worldToPx(t, [0, 0]);
    const r = (deg * Math.PI) / 180;
    const moved = pxToWorld({ s: t.s, r, tx: 0, tz: 0 }, origin);
    setTransform(drawing, { s: t.s, r, tx: -moved[0], tz: -moved[1] });
  });
  $<HTMLInputElement>('#elev').addEventListener('change', (e) => {
    snapshot();
    floor().elevation = Number((e.target as HTMLInputElement).value.replace(',', '.'));
  });
  $<HTMLInputElement>('#height').addEventListener('change', (e) => {
    snapshot();
    floor().height = Number((e.target as HTMLInputElement).value.replace(',', '.'));
  });
  $<HTMLInputElement>('#others').addEventListener('change', (e) => {
    showBelow = (e.target as HTMLInputElement).checked;
    render();
  });
  document.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((b) =>
    b.addEventListener('click', () => setTool(b.dataset.tool as Tool)),
  );
  $('#save').addEventListener('click', save);

  new ResizeObserver(() => render()).observe(canvas);
  setDirty(false);
  selectDrawing(drawing.id);
}

main();
