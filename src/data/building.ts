import data from './building.json';
import type { Building } from './types';

/**
 * Bygningsdataene redigeres i romplan-editoren (/editor.html i dev) og lagres
 * til building.json. Etasjehøydene er foreløpig anslått.
 */
export const building = data as unknown as Building;
