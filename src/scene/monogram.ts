import * as THREE from 'three';

/*
 * Samfundet-monogrammet i vinduene: en hvit plate med hull, målt fra bildet av inngangen.
 * Innenfor en hvit ramme ligger tre ringer med mørke ruter:
 *  - ytre ring: fire hjørne-L-er og fire midtstykker,
 *  - midtre ring: fire hjørne-L-er som møtes nesten midt på hver side,
 *  - kjernen: en kvadratisk rute delt i fire.
 * Mål i «enheter» på et 320 × 320 indre felt (bildet: 30 mørk, 25 hvit, 25 mørk, 30 hvit, 100 kjerne).
 */

const N = 320;
const FRAME = 0.068; // rammens bredde i andel av hele vinduet

type Poly = [number, number][];

/** Speiler et hull i u (vannrett) og/eller v (loddrett). */
const mirror = (p: Poly, mu: boolean, mv: boolean): Poly => p.map(([u, v]) => [mu ? N - u : u, mv ? N - v : v]);
const rect = (u0: number, v0: number, u1: number, v1: number): Poly => [
  [u0, v0],
  [u1, v0],
  [u1, v1],
  [u0, v1],
];

function holes(): Poly[] {
  const out: Poly[] = [];
  // ytre ring: hjørne-L (øverst til venstre), speilet til de fire hjørnene
  const outerL: Poly = [
    [0, 230],
    [0, 320],
    [90, 320],
    [90, 290],
    [30, 290],
    [30, 230],
  ];
  // midtre ring: hjørne-L
  const midL: Poly = [
    [55, 172],
    [55, 265],
    [148, 265],
    [148, 240],
    [80, 240],
    [80, 172],
  ];
  for (const mu of [false, true]) for (const mv of [false, true]) out.push(mirror(outerL, mu, mv), mirror(midL, mu, mv));
  // ytre ring: midtstykker
  out.push(rect(115, 290, 205, 320), rect(115, 0, 205, 30), rect(0, 115, 30, 205), rect(290, 115, 320, 205));
  // kjernen, delt i fire ruter
  out.push(rect(110, 110, 156, 156), rect(164, 110, 210, 156), rect(110, 164, 156, 210), rect(164, 164, 210, 210));
  return out;
}

let cached: THREE.BufferGeometry | null = null;

/**
 * Monogramplaten som geometri: 1 × 1 m i xy, sentrert, tykkelse 1 langs z (−0,5..0,5).
 * Skaleres per vindu (bredde, høyde, dybde).
 */
export function monogramGeometry(): THREE.BufferGeometry {
  if (cached) return cached;
  const h = 0.5 - FRAME;
  const toXY = ([u, v]: [number, number]) => new THREE.Vector2(-h + (u / N) * 2 * h, -h + (v / N) * 2 * h);
  const shape = new THREE.Shape([new THREE.Vector2(-0.5, -0.5), new THREE.Vector2(0.5, -0.5), new THREE.Vector2(0.5, 0.5), new THREE.Vector2(-0.5, 0.5)]);
  for (const p of holes()) shape.holes.push(new THREE.Path(p.map(toXY)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false });
  g.translate(0, 0, -0.5);
  g.computeVertexNormals();
  cached = g;
  return g;
}

/** Tegner monogrammet på et 2D-lerret (platen i `fg`, hullene står åpne). (x, y) er øvre venstre hjørne. */
export function drawMonogram(g: CanvasRenderingContext2D, x: number, y: number, size: number, fg: string) {
  const h = 0.5 - FRAME;
  const toXY = ([u, v]: [number, number]): [number, number] => [-h + (u / N) * 2 * h, -h + (v / N) * 2 * h];
  g.save();
  g.translate(x + size / 2, y + size / 2);
  g.scale(size, -size);
  g.beginPath();
  g.rect(-0.5, -0.5, 1, 1);
  for (const p of holes()) {
    const pts = p.map(toXY);
    g.moveTo(pts[0][0], pts[0][1]);
    for (const q of pts.slice(1)) g.lineTo(q[0], q[1]);
    g.closePath();
  }
  g.fillStyle = fg;
  g.fill('evenodd');
  g.restore();
}
