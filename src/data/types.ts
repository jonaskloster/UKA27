/**
 * Dataformat for bygningen. Alt er i meter, i et felles koordinatsystem for
 * hele bygget (origo = et fast referansepunkt, f.eks. midten av Storsalen).
 *
 * Planet er x/z (sett ovenfra): x ≈ nord, z ≈ øst (ca. 20° avvik), y = opp.
 * Origo er sentrum av Storsalen. Det tilsvarer GB-tegningene: opp = vest, høyre = nord.
 * Polygoner er lister av [x, z]-punkter, i rekkefølge rundt rommet.
 */

export type Point2 = [x: number, z: number];

export type RoomCategory =
  | 'scene' // konsertsaler, scener
  | 'bar' // barer, serveringssteder
  | 'foaje' // ganger, haller, trapperom
  | 'backstage' // ikke tilgjengelig for publikum
  | 'annet';

export interface Room {
  id: string;
  name: string;
  category: RoomCategory;
  /** Gulvflaten sett ovenfra. */
  outline: Point2[];
  /** Hull i gulvet (f.eks. åpning over en sal). */
  holes?: Point2[][];
  /** Overstyr etasjens takhøyde for dette rommet. */
  ceilingHeight?: number;
  /** Gulvet heves så mye over etasjegulvet (f.eks. scenepodium på 0,8 m). */
  raised?: number;
  capacity?: number;
  description?: string;
  /** Hvilken tegning rommet er sporet fra (editoren flytter rommet med når tegningen kalibreres om). */
  drawing?: string;
}

export type SpotType =
  | 'banner' // stoff/print på vegg eller rekkverk
  | 'skjerm' // digital skjerm
  | 'stand' // fysisk stand-plass
  | 'navnerett' // navnerett på et rom/scene
  | 'produkt'; // produktplassering (bar, garderobe, ...)

export interface VisibilitySpot {
  id: string;
  name: string;
  type: SpotType;
  roomId: string;
  /** Posisjon i planet; høyde over etasjegulvet settes med `height`. */
  position: Point2;
  height?: number;
  /** Estimert antall som ser flaten i løpet av UKA. */
  reach?: number;
  priceTier?: 'A' | 'B' | 'C';
  description?: string;
  drawing?: string;
  /**
   * Fysisk flate (banner, skjerm) som vises med «Din logo her».
   * `height` over er midten av flaten. yaw i grader: 0 = vender mot +z, 90 = mot +x, 180 = mot −z.
   */
  mount?: { width: number; height: number; yaw: number };
}

/** Grovt volum for eksteriøret. */
export interface Massing {
  id: string;
  name: string;
  outline?: Point2[];
  circle?: { center: Point2; radius: number };
  base: number;
  eave: number;
  ridge?: number;
  roof: 'flat' | 'hip' | 'cone';
  /** Hvor langt inn taket trekkes ved mønet (valmtak). */
  roofInset?: number;
  glass?: boolean;
  kilde?: string;
}

export interface Floor {
  id: string;
  name: string;
  /** Gulvnivå i meter relativt til Rundhallens gulv (ca. kote 17,7 = 0). */
  elevation: number;
  /** Standard takhøyde for etasjen. */
  height: number;
  /**
   * Gulvnivå i nybygget (rom tegnet fra NB-tegningene). Nybygget står høyere i skråningen, og
   * etasjene ligger forskutt i forhold til gammelt bygg (langsnittet). Mangler den, brukes `elevation`.
   */
  nbElevation?: number;
  rooms: Room[];
}

/** Gulvnivået et rom ligger på: rom tegnet fra NB-tegningene bruker nybyggets nivå. */
export function roomElevation(floor: Floor, room: Room): number {
  return room.drawing?.startsWith('NB') && floor.nbElevation !== undefined ? floor.nbElevation : floor.elevation;
}

export interface Building {
  name: string;
  /** Ytterkontur for hele bygget (brukes til fasade/tomt). Valgfri. */
  footprint?: Point2[];
  floors: Floor[];
  spots: VisibilitySpot[];
  massing?: Massing[];
}
