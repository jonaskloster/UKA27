import type { Point2 } from './types';

/*
 * Gatene rundt Samfundet, fra OpenStreetMap (© OpenStreetMap-bidragsytere, ODbL), regnet om til
 * prosjektets koordinater med samme formel som kartet over omgivelsene (tools/bygg_omgivelser.py:
 * EUREF89 → UTM32 → prosjektet). Hentet 16.11.2026.
 *
 * Elgeseter gate er delt i to kjørebaner forbi Samfundet: nordgående nærmest bygget og sørgående lenger
 * vest. De møtes ved Elgeseter bru i nord og ved krysset med Høgskoleveien sør for Samfundet. Klostergata
 * går langs nordsiden og Høgskoleveien langs sørsiden. Bredder er anslått fra antall felt (ca. 3,3 m per felt).
 */

export interface Street {
  name: string;
  /** Bredde i meter. */
  width: number;
  kind: 'vei' | 'fortau';
  pts: Point2[];
}

export const STREETS: Street[] = [
  // Elgeseter gate sør for krysset med Høgskoleveien (fire felt)
  { name: 'Elgeseter gate', width: 14, kind: 'vei', pts: [[-56.5, -2.5], [-93.1, 22.9], [-113.4, 36.7], [-118.5, 40.2], [-128.5, 46.7]] },
  // nordgående kjørebane forbi Samfundet (tre felt, så to)
  { name: 'Elgeseter gate', width: 10, kind: 'vei', pts: [[-56.5, -2.5], [-43.0, -4.8], [5.9, -34.6], [22.1, -49.2]] },
  // sørgående kjørebane
  { name: 'Elgeseter gate', width: 10, kind: 'vei', pts: [[22.1, -49.2], [1.7, -44.8], [-49.0, -12.2], [-56.5, -2.5]] },
  // starten på Elgeseter bru (fem felt); brudekket i kartet tar over fra x ≈ 28
  { name: 'Elgeseter bru', width: 17, kind: 'vei', pts: [[22.1, -49.2], [30.7, -53.5], [36, -56.4]] },
  { name: 'Klostergata', width: 7, kind: 'vei', pts: [[22.1, -49.2], [19.8, -41.2], [20.0, -32.7], [27.6, 15.3], [31.3, 44.6], [31.9, 62.9], [33.4, 102.4], [34.3, 155.0], [34.1, 163.5]] },
  { name: 'Høgskoleveien', width: 8, kind: 'vei', pts: [[-56.5, -2.5], [-44.1, -0.8], [-36.7, 3.4], [-32.1, 9.7], [-30.1, 17.4], [-30.7, 42.2], [-31.6, 100.5], [-33.3, 207.3]] },
  // fortauet langs Elgeseter gate foran Samfundet (mellom gata og inngangen)
  { name: 'fortau', width: 4.5, kind: 'fortau', pts: [[-52.5, 9.2], [-42.3, 7.2], [-36.7, 3.4], [-30.5, -0.8], [-1.6, -18.9], [3.8, -22.2], [9.3, -26.8], [14.9, -30.0], [20.0, -32.7], [27.6, -36.4]] },
];

/** Avstand fra et punkt til midtlinja i nærmeste gate (for å holde trær og gatelys ute av veibanen). */
export function distToStreet(x: number, z: number, kinds: Street['kind'][] = ['vei']) {
  let best = Infinity;
  for (const s of STREETS) {
    if (!kinds.includes(s.kind)) continue;
    for (let i = 0; i < s.pts.length - 1; i++) {
      const [ax, az] = s.pts[i];
      const [bx, bz] = s.pts[i + 1];
      const dx = bx - ax;
      const dz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      best = Math.min(best, Math.hypot(x - (ax + dx * t), z - (az + dz * t)) - s.width / 2);
    }
  }
  return best;
}
