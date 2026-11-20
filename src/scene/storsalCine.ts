import type { CineSet, Shot, V } from './cinematic';
import { SAL } from './storsalen';

/*
 * Cinematic i Storsalen: kameravinklene for konserten (se cinematic.ts for hvordan det klippes). Få vinkler,
 * for det er et lite lokale, men hver med sin egen bevegelse:
 *  - fra teknikken over inngangen (total og tele på vokalisten),
 *  - over hodene på folk oppe på galleriet (balkongen), som glir sidelengs (nord og sør),
 *  - fra sidescenen bak portalen, ut mot publikum, og bak trommisen,
 *  - i fotografgrava rett foran barrikadene (opp mot scenen), og fra scenekanten ned mot publikum,
 *  - kran over publikum, lavt over hodene fram mot scenen (FPV), rett ned fra kransen mens bildet roterer,
 *    og rundt discokula.
 * Koordinatene er salens lokale (origo midt i salen på gulvet, +z mot scenen); `ax` regner langs
 * sceneaksen. Banene holder seg over hodene til publikum og under riggen (ca. 8 m).
 */

const AXIS = ((SAL.stageGap[0] + SAL.stageGap[1]) / 2) * (Math.PI / 180);
const SIDE = AXIS - Math.PI / 2;
/** Punkt `along` ut langs sceneaksen fra sentrum, `side` på tvers (positiv mot nord). */
const ax = (along: number, side: number, y: number): V => [along * Math.cos(AXIS) + side * Math.cos(SIDE), y, along * Math.sin(AXIS) + side * Math.sin(SIDE)];
/** Punkt i avstand r fra sentrum i vinkel `deg` (0 = nord, 90 = øst/scenen). */
const pol = (r: number, deg: number, y: number): V => [r * Math.cos((deg * Math.PI) / 180), y, r * Math.sin((deg * Math.PI) / 180)];

const STAGE = ax(12, 0, 3.0);
const BALCONY_R = 10.95; // rett foran søylerekka, over hodene til dem som står bak bakerste rad
const BALCONY_Y = 5.6; // like over hodene til dem som står der (gulvet er 3,3 m)

const SHOTS: Shot[] = [
  // ---------- teknikken over inngangen ----------
  { cat: 'still', name: 'teknikken', from: ax(-10.3, 0.8, 5.2), to: ax(-10.3, -0.8, 5.25), look: ax(12, 0.4, 3.2), lookTo: ax(12, -0.4, 3.2), fov: 50, laser: true },
  { cat: 'still', name: 'tele fra teknikken', from: ax(-10.4, 0.25, 5.3), to: ax(-10.4, -0.25, 5.3), look: ax(11.8, 0.25, 2.6), lookTo: ax(11.8, -0.3, 2.6), fov: 12, shake: 0.008 },
  // ---------- over hodene på galleriet, glir sidelengs bak søylene ----------
  { cat: 'move', name: 'balkong nord', path: [pol(BALCONY_R, 322, BALCONY_Y), pol(BALCONY_R, 342, BALCONY_Y + 0.1), pol(BALCONY_R, 2, BALCONY_Y)], look: STAGE, fov: 55, ease: 'linear', laser: true },
  { cat: 'move', name: 'balkong sør', path: [pol(BALCONY_R, 207, BALCONY_Y), pol(BALCONY_R, 187, BALCONY_Y + 0.1), pol(BALCONY_R, 167, BALCONY_Y)], look: STAGE, fov: 55, ease: 'linear', laser: true },
  // ---------- på scenen ----------
  // fra sidescenen bak portalen (nord), på skrå over scenen og ut mot publikum
  { cat: 'still', name: 'fra sidescenen', from: [5.9, 2.7, 13.9], to: [5.2, 2.75, 13.3], look: ax(-3, -3.2, 2.2), fov: 62, roll: 0.03 },
  { cat: 'still', name: 'bak trommisen', from: ax(17.2, 0.6, 3.3), to: ax(17.2, -0.6, 3.4), look: ax(-6, 0, 1.8), fov: 72, laser: true },
  // ---------- fotografgrava foran barrikadene ----------
  { cat: 'move', opener: true, name: 'grava', from: ax(8.6, -2.2, 1.35), to: ax(8.6, 2.2, 1.35), look: ax(12.3, 0, 3.6), fov: 84, shake: 0.02, drop: true },
  { cat: 'still', name: 'publikum fra scenekanten', from: ax(9.5, 1.6, 2.75), to: ax(9.5, -0.6, 2.8), look: ax(0, 0.8, 1.1), lookTo: ax(0, -0.6, 1.1), fov: 62, shake: 0.03, drop: true },
  // ---------- over publikum ----------
  { cat: 'move', opener: true, name: 'kran over publikum', path: [ax(-6, 2.5, 3.0), ax(-1, 1, 4.6), ax(4.5, 0, 6.2)], look: ax(12, 0, 3), fov: 60, ease: 'smooth', laser: true },
  { cat: 'fpv', opener: true, name: 'lavt over publikum', path: [ax(-6.3, -2.5, 2.9), ax(-1.5, 1.0, 2.75), ax(3.5, -1.0, 2.7), ax(7.1, 0.4, 2.9)], look: ax(12, 0, 3), fov: 82, bank: 0.8, ease: 'linear', len: 8, drop: true },
  // rett ned fra kransen: bildet roterer sakte over publikum som hopper
  { cat: 'fpv', name: 'rett ned fra kransen', look: [0, 0, 0], fov: 72, orbit: { r: 0.5, h: 7.2, sweep: 1.6, center: [0, 0] }, len: 8 },
  { cat: 'move', w: 0.6, name: 'discokula', look: [0, 8.3, 0], fov: 46, orbit: { r: 1.7, h: 7.6, sweep: 1.2, center: [0, 0] } },
];

export const SAL_CINE: CineSet = {
  shots: SHOTS,
  // lite lokale: flere rolige bilder, litt FPV, ikke helikopter
  mix: {
    still: { share: 0.4, gap: 0 },
    move: { share: 0.45, gap: 0 },
    fpv: { share: 0.15, gap: 3 },
    heli: { share: 0, gap: 0 },
  },
  notAfter: [
    ['teknikken', 'tele fra teknikken'],
    ['grava', 'publikum fra scenekanten'],
    ['balkong nord', 'balkong sør'],
    ['rett ned fra kransen', 'discokula'],
  ],
};
