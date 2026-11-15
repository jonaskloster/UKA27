import type { Point2 } from '../data/types';

/**
 * Likedannethetstransformasjon fra tegningspiksler til verdenskoordinater (meter):
 *   verden = s · R(r) · piksel + (tx, tz)
 * Piksel-y peker nedover i bildet, verdens-z peker sørover – så en tegning med
 * nord opp og r = 0 blir liggende riktig.
 */
export interface Transform {
  s: number; // meter per piksel
  r: number; // rotasjon i radianer
  tx: number;
  tz: number;
}

export function pxToWorld(T: Transform, [x, y]: Point2): Point2 {
  const c = Math.cos(T.r);
  const s = Math.sin(T.r);
  return [T.s * (c * x - s * y) + T.tx, T.s * (s * x + c * y) + T.tz];
}

export function worldToPx(T: Transform, [wx, wz]: Point2): Point2 {
  const dx = (wx - T.tx) / T.s;
  const dz = (wz - T.tz) / T.s;
  const c = Math.cos(T.r);
  const s = Math.sin(T.r);
  return [c * dx + s * dz, -s * dx + c * dz];
}

/** Transformasjonen som sender pikselpunktene p1, p2 til verdenspunktene q1, q2. */
export function similarity(p1: Point2, p2: Point2, q1: Point2, q2: Point2): Transform {
  const dp: Point2 = [p2[0] - p1[0], p2[1] - p1[1]];
  const dq: Point2 = [q2[0] - q1[0], q2[1] - q1[1]];
  const s = Math.hypot(...dq) / Math.hypot(...dp);
  const r = Math.atan2(dq[1], dq[0]) - Math.atan2(dp[1], dp[0]);
  const rotated = pxToWorld({ s, r, tx: 0, tz: 0 }, p1);
  return { s, r, tx: q1[0] - rotated[0], tz: q1[1] - rotated[1] };
}

export const dist = (a: Point2, b: Point2) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function pointInPolygon([x, z]: Point2, poly: Point2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

export function polygonArea(poly: Point2[]): number {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    a += (poly[j][0] + poly[i][0]) * (poly[j][1] - poly[i][1]);
  }
  return Math.abs(a / 2);
}

export function centroid(poly: Point2[]): Point2 {
  let x = 0;
  let z = 0;
  for (const p of poly) {
    x += p[0];
    z += p[1];
  }
  return [x / poly.length, z / poly.length];
}

/** Avstand fra punkt til linjestykke, og parameteren t (0–1) langs stykket. */
export function distToSegment(p: Point2, a: Point2, b: Point2): { d: number; t: number } {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len2 = dx * dx + dz * dz || 1e-12;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / len2));
  return { d: dist(p, [a[0] + t * dx, a[1] + t * dz]), t };
}

export function circlePolygon(c: Point2, r: number, segments = 48): Point2[] {
  const pts: Point2[] = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push([round(c[0] + Math.cos(a) * r), round(c[1] + Math.sin(a) * r)]);
  }
  return pts;
}

/** Rund av til centimeter. */
export const round = (v: number) => Math.round(v * 100) / 100;
export const roundPt = (p: Point2): Point2 => [round(p[0]), round(p[1])];
