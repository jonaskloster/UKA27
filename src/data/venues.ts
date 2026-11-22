import type { Point2 } from './types';
import { SITE, tentPolyWorld } from '../scene/dodensDal';

/*
 * Lokalene som kan velges i bygg-visningen. Et valgt lokale vises i røntgen: bygget blekner, og
 * lokalet tegnes oppå med eget interiør (eller som et opplyst romvolum når det ikke er innredet ennå),
 * bygget opp nedenfra med et lysende skanneplan.
 *
 * `show` er navnene på interiørgruppene i scenen (se storsalen.ts, rundhallen.ts, gangen.ts,
 * nbInterior.ts og wingInterior.ts). `footprint` er omrisset (verdenskoordinater, x nord, z øst),
 * `floor` gulvnivået og `height` romhøyden. Lokalet klippes litt over romhøyden når det er bygget opp,
 * så himlinger og tak ikke skjuler det (Storsalen til over galleriet, Rundhallen over lysekronen).
 */

export type VenueKind = 'scene' | 'bar' | 'foaje' | 'lager';

export type Footprint =
  | { circle: [x: number, z: number, r: number] }
  | { rect: [x0: number, z0: number, x1: number, z1: number] }
  | { poly: Point2[] }
  | { rooms: string[] }
  | { gang: true };

export interface VenueDef {
  id: string;
  name: string;
  kind: VenueKind;
  where: string;
  blurb: string;
  footprint: Footprint;
  /** Gulvnivå (verden). Utelates for lokaler fra romplanen (tas fra etasjen). */
  floor?: number;
  /** Romhøyde (m). */
  height: number;
  show: string[];
  /** Rom i building.json med synlighetsflater som hører til lokalet (standard: rommene i omrisset). */
  spotRooms?: string[];
  /** Kamerastasjon inne i Storsal-modus («Gå inn»). */
  station?: string;
  /** Kameraretning mot lokalet: asimut (0 = nord, 90 = øst, 180 = sør, 270 = vest) og høyde i grader. */
  view?: { az: number; el: number };
  /** Lokaler som ikke ligger på Samfundet (eget sted som vises i stedet for Samfundet). */
  site?: 'dodensdal';
  /** Kapasitet (vises på kortet). */
  capacity?: number;
  /**
   * Næringsliv (prospektet): tettere snitt enn i Backstage, så man ser rett inn i rommet.
   * `cut`: snitthøyden over gulvet (standard: romhøyden + 0,6 m), `show`: interiørgruppene (standard: `show`).
   */
  nl?: { cut?: number; show?: string[] };
}

export const KIND_LABEL: Record<VenueKind, string> = { scene: 'Scener', bar: 'Barer og servering', foaje: 'Foajeer og ganger', lager: 'Lager' };
export const KIND_SINGLE: Record<VenueKind, string> = { scene: 'Scene', bar: 'Bar og servering', foaje: 'Foajé og gang', lager: 'Lager' };
export const KIND_COLOR: Record<VenueKind, number> = { scene: 0xd2382c, bar: 0xe39b2d, foaje: 0x3d9aa6, lager: 0x8b8f96 };

const ROT: [number, number] = [-0.056, 0.137];
/** Fløyens plan 2 ligger ca. 1,1 m over Storsalens gulv (kotene); se WING_PLAN2 i exterior.ts. */
const WING_P2 = 6.6;

export const VENUES: VenueDef[] = [
  // ---------- scener ----------
  {
    id: 'storsalen',
    name: 'Storsalen',
    kind: 'scene',
    where: 'Rundbygget, plan 2',
    blurb: 'Den store salen i rundbygget, med galleri rundt og scene mot øst.',
    footprint: { rooms: ['storsalen', 'storsalen-scene'] },
    height: 5.0,
    show: ['salen'],
    station: 'Galleriet',
    view: { az: 235, el: 38 },
  },
  {
    id: 'klubben',
    name: 'Klubben',
    kind: 'scene',
    where: 'Fløyen, plan 2 mot sør',
    blurb: 'Klubbscene langs sørfasaden, med scenen i østenden og bar langs nordveggen.',
    footprint: { rect: [-17.5, 14.4, -9.45, 37.6] },
    floor: WING_P2,
    height: 4.6,
    show: ['klubben'],
    spotRooms: ['klubben', 'klubben-scene'],
    view: { az: 205, el: 36 },
  },
  {
    id: 'skala',
    name: 'Skala',
    kind: 'scene',
    where: 'Nybygget, plan 2 og 3',
    blurb: 'Konsertsalen i nybygget: hevet scene, 176 stoler på gulvet og galleri i plan 3. Går over to etasjer.',
    footprint: { rooms: ['skala', 'skala-scene'] },
    height: 7.8,
    show: ['lokale-skala'],
    view: { az: 215, el: 34 },
  },
  {
    id: 'vuelie',
    name: 'Vuelie',
    kind: 'scene',
    where: 'Nybygget, kjelleren (U2 og U1)',
    blurb: 'Intimkonsertsal med galleri rundt, i dobbel høyde under nybygget.',
    footprint: { rect: [-16.1, 48.6, -6.75, 64.6] },
    floor: -5.2,
    height: 6.9,
    show: ['lokale-vuelie'],
    view: { az: 200, el: 40 },
  },
  {
    id: 'sitatet',
    name: 'Sitatet',
    kind: 'scene',
    where: 'Nybygget, kjelleren (U2 og U1)',
    blurb: 'Blackbox-scene med stoler på gulvet og midtgang, i dobbel høyde under nybygget.',
    footprint: { rect: [-6.25, 46.6, 9.4, 59.9] },
    floor: -5.2,
    height: 6.9,
    show: ['lokale-sitatet'],
    view: { az: 220, el: 40 },
  },
  // ---------- barer og servering ----------
  {
    id: 'rundhallen',
    name: 'Rundhallen',
    kind: 'bar',
    where: 'Rundbygget, under Storsalen',
    blurb: 'Den runde hallen innenfor hovedinngangen, med bar, garderobe og lysekrone.',
    footprint: { circle: [ROT[0], ROT[1], 11.6] },
    floor: 0,
    height: 5.2,
    show: ['rundhallen-hall', 'trappene'],
    station: 'Rundhallen',
    view: { az: 240, el: 40 },
    nl: { cut: 3.5, show: ['rundhallen-hall'] }, // under himlingen (3,6 m); lysekronen henger over snittet
  },
  {
    id: 'bodegaen',
    name: 'Bodegaen',
    kind: 'bar',
    where: 'Rundbygget, kjelleren',
    blurb: 'Baren i kjelleren under Rundhallen.',
    footprint: { circle: [ROT[0], ROT[1], 11.6] },
    floor: -4.3,
    height: 3.9,
    show: ['bodegaen'],
    view: { az: 240, el: 42 },
    nl: { cut: 3.0 }, // under ringen over dansegulvet
  },
  {
    id: 'lyche',
    name: 'Lyche',
    kind: 'bar',
    where: 'Fløyen, gateplan mot sør',
    blurb: 'Kjøkken og bar bak buene i sørfasaden, under Daglighallen, med bord i salen og i glassarkaden.',
    footprint: { rect: [-21.5, 10.2, -9.6, 37.9] },
    floor: 0,
    height: 3.0,
    show: ['lokale-lyche'],
    view: { az: 195, el: 30 },
  },
  {
    id: 'edgar',
    name: 'Daglighallen',
    kind: 'bar',
    where: 'Fløyen, plan 1 mot sør (over Lyche)',
    blurb: 'Lokalet langs sørfasaden, rett over Lyche, med U-formet bar.',
    footprint: { rect: [-17.5, 10.6, -9.45, 37.9] },
    floor: 3.3,
    height: 2.9,
    show: ['edgar'],
    view: { az: 195, el: 34 },
  },
  {
    id: 'origo',
    name: 'Origo',
    kind: 'bar',
    where: 'Fløyen, plan 1 mot nybygget',
    blurb: 'Den store, grønne hallen før nybygget, med kobbersøyler, bar i hjørnet og tre dobbeltdører til glassgården. Ryttergangen fra Rundhallen ender her i en stor bue.',
    footprint: { rect: [-9.45, 25.9, 14.7, 38.3] },
    floor: 2.0,
    height: 2.16, // snittet går rett under bjelken over søylene (himlingen er 3,2 m)
    show: ['origo', 'knausgangen'],
    view: { az: 210, el: 38 },
  },
  {
    id: 'strossa',
    name: 'Strossa',
    kind: 'bar',
    where: 'Fløyen, nederst (U2), under Lyche',
    blurb: 'Lokalet nederst i gamlebygget, under Lyche, med scene i vestenden og bar langs nordveggen.',
    footprint: { rect: [-17.5, 14.4, -9.7, 38.0] },
    floor: -4.3,
    height: 3.6,
    show: ['lokale-strossa'],
    view: { az: 200, el: 38 },
  },
  {
    id: 'minglehallen',
    name: 'Edgar',
    kind: 'bar',
    where: 'Glassgården og nybyggets gateplan',
    blurb: 'Foajeen mellom gamlebygget og nybygget, med servering og kiosk.',
    footprint: {
      poly: [
        [-16.4, 38.7],
        [21.9, 38.7],
        [21.9, 65.25],
        [-16.45, 65.25],
      ],
    },
    floor: 2.0,
    height: 4.0,
    show: ['nybygg-plan1'],
    view: { az: 215, el: 38 },
  },
  {
    id: 'selskapssiden',
    name: 'Selskapssiden',
    kind: 'bar',
    where: 'Fløyen, plan 2 mot nord',
    blurb: 'Selskapslokale langs nordfasaden, fra rotunden til Sangerhallen: lang bar under vinduene, benker med skinnputer langs veggene, mørkeblå vegger og nakne lyspærer fra taket. Dobbeltdøra i vestenden går til den runde gangen ved Storsalen.',
    footprint: {
      poly: [
        [11.75, 8.4],
        [13.45, 23.85],
        [21.0, 23.85],
        [19.15, 8.4],
      ],
    },
    floor: WING_P2,
    height: 3.4,
    show: ['selskapssiden'],
    spotRooms: ['selskapssiden'],
    view: { az: 20, el: 38 },
  },
  {
    id: 'servering-d',
    name: 'Servering D',
    kind: 'bar',
    where: 'Nybygget, plan 2',
    blurb: 'Servering og dans i nybygget, med buet bar, sofaer og dansegulv.',
    footprint: { rooms: ['servering-d'] },
    height: 3.6,
    show: ['lokale-servering-d'],
    view: { az: 200, el: 36 },
  },
  // ---------- foajeer og ganger ----------
  {
    id: 'gangen',
    name: 'Ryttergangen',
    kind: 'foaje',
    where: 'Fra Rundhallen til Origo',
    blurb: 'Den lange, slake trappa fra Rundhallen opp til Origo, mellom glassvegger med kunst, og gjennom en stor bue inn i Origo øverst.',
    footprint: { gang: true },
    floor: 0,
    height: 5.0,
    show: ['gangen', 'knausgangen'],
    station: 'Ryttergangen',
    view: { az: 195, el: 42 },
  },
  // ---------- lager ----------
  {
    id: 'knaus',
    name: 'Knaus',
    kind: 'lager',
    where: 'Fløyen, plan 2 mot øst',
    blurb: 'Brukes i dag som lager: pallreoler, flightcaser, scenepodier, øltønner og de gamle Knaus-møblene. Ligger på et lite platå i Knausgangen, med gangbro rett over til Storsalens scene.',
    footprint: { rect: [-6.5, 31.7, 12.05, 37.85] },
    floor: WING_P2 + 0.81,
    height: 2.6,
    show: ['knaus'],
    spotRooms: ['knaus'],
    view: { az: 120, el: 38 },
  },
  // ---------- andre steder ----------
  {
    id: 'dodensdal',
    name: 'Dødens dal',
    kind: 'scene',
    where: 'Konserttelt i Dødens dal ved Gløshaugen',
    blurb: 'Stort konserttelt, 80 m dypt og 40 m bredt, med scene, LED-vegg, sideskjermer og hengende line arrays i enden.',
    footprint: { poly: tentPolyWorld() },
    floor: SITE.ground,
    height: 16.8,
    show: ['dodensdal-inne'],
    site: 'dodensdal',
    capacity: 6400,
    view: { az: 240, el: 28 },
  },
];
