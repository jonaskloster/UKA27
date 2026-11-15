import type { RoomCategory, SpotType } from './types';

/** Felles farger for 3D-visningen og editoren. */
export const COLORS = {
  samfundetRed: 0xb3261e,
  category: {
    scene: 0x3b4a6b,
    bar: 0xc98a3a,
    foaje: 0xd9d2c5,
    backstage: 0x8a8a8a,
    annet: 0xa8b5a2,
  } satisfies Record<RoomCategory, number>,
  wall: 0xf3efe7,
  spot: {
    banner: 0xff3d7f,
    skjerm: 0x2fd4ff,
    stand: 0xffc233,
    navnerett: 0xa66bff,
    produkt: 0x5bea8a,
  } satisfies Record<SpotType, number>,
};

export const CATEGORY_LABEL: Record<RoomCategory, string> = {
  scene: 'Scene/sal',
  bar: 'Bar/servering',
  foaje: 'Foajé/gang',
  backstage: 'Backstage/internt',
  annet: 'Annet',
};

export const SPOT_LABEL: Record<SpotType, string> = {
  banner: 'Banner',
  skjerm: 'Skjerm',
  stand: 'Stand',
  navnerett: 'Navnerett',
  produkt: 'Produktplassering',
};
