/*
 * Synlighet: stedene der en bedrift kan bli synlig under UKA-27, hentet fra produktarkene
 * («Produktinfo UKA-27» og «Produktinfo Dødens dal UKA-27»). Bevisst uten priser: dette er for å vise
 * fram huset i møter, ikke en prisliste.
 *
 * `venue` er lokalet i modellen (id i venues.ts) som vises når stedet velges. Mangler den, vises bare kortet
 * med bilde og tekst. `exact: false` betyr at stedet ligger i/ved lokalet, men at selve flaten (veggen,
 * plakaten, toalettet …) ikke er merket i modellen ennå.
 *
 * Bildene ligger i public/synlighet/ (fra produktarkene, skalert ned til 1600 px).
 */

export type SynGroup = 'lokale' | 'vegg' | 'plakat' | 'dal' | 'annet';

export interface SynDef {
  id: string;
  name: string;
  group: SynGroup;
  /** Kort stedsangivelse («Fløyen, plan 2»). */
  where: string;
  text: string;
  /** Bildefiler i public/synlighet/. Første bilde er forsidebildet. */
  photos: string[];
  /** Bildetekst når bildet ikke er fra akkurat dette stedet. */
  photoNote?: string;
  /** Lokalet i modellen som vises (venues.ts). */
  venue?: string;
  /** Stedet ligger i lokalet, men selve flaten er ikke merket i modellen ennå. */
  exact?: false;
  /**
   * Kameravinkel i Dødens dal i teltets koordinater (se dalToWorld): [x, y, z, mål x, mål y, mål z].
   * Brukes i stedet for `venue` for stedene på festivalområdet.
   */
  dalView?: [number, number, number, number, number, number];
}

export const SYN_GROUP_LABEL: Record<SynGroup, string> = {
  lokale: 'Konseptlokaler',
  vegg: 'Veggmalerier',
  plakat: 'Plakater',
  dal: 'Dødens dal',
  annet: 'Utenfor lokalene',
};

export const SYN_GROUP_COLOR: Record<SynGroup, number> = {
  lokale: 0xe39b2d,
  vegg: 0x3d9aa6,
  plakat: 0xd2382c,
  dal: 0x5a35c9,
  annet: 0x8b8f96,
};

export const SYNLIGHET: SynDef[] = [
  // ---------- konseptlokaler ----------
  {
    id: 'rundhallen',
    name: 'Rundhallen',
    group: 'lokale',
    where: 'Rundbygget, innenfor hovedinngangen',
    text: 'Knutepunktet på huset: alle som kommer inn hovedinngangen, skal til Storsalen eller henter jakka i garderoben, går gjennom her. Baren står midt i rommet, og mange blir stående før konsertene. Lokalet kan innredes etter et eget konsept.',
    photos: ['rundhallen-1.jpg', 'rundhallen-2.jpg'],
    venue: 'rundhallen',
  },
  {
    id: 'strossa',
    name: 'Strossa',
    group: 'lokale',
    where: 'Fløyen, nederst under Lyche',
    text: 'Gin-bar med plass til spill og aktiviteter, og mange sitteplasser. Pusset opp til UKA-19, og et sted det nesten alltid er folk.',
    photos: ['strossa.jpg'],
    venue: 'strossa',
  },
  {
    id: 'selskapssiden',
    name: 'Selskapssiden',
    group: 'lokale',
    where: 'Fløyen, plan 2',
    text: 'Byggeprosjektet til UKA-17 og en av de mest levende barene på huset. Mange tar seg noe å drikke her før de går inn i Storsalen, og under UKA holdes det også kurs her, for eksempel bartenderkurs.',
    photos: ['selskapssiden.jpg'],
    venue: 'selskapssiden',
  },
  {
    id: 'edgar',
    name: 'Edgar',
    group: 'lokale',
    where: 'Nybygget',
    text: 'Samfundets kafé og stue, oppkalt etter Samfundets første leder. Lesesal og kafé på dagtid, bar om kvelden, og quiz hver tirsdag. Flyttet inn i nybygget og har stor trafikk hele dagen.',
    photos: ['edgar.jpg'],
    photoNote: 'Illustrasjon',
    venue: 'minglehallen',
  },
  {
    id: 'bodegaen',
    name: 'Bodegaen',
    group: 'lokale',
    where: 'Rundbygget, kjelleren',
    text: 'Samfundets nattklubb og dansegulv nederst i kjelleren, full av tradisjoner og rykter. Byggeprosjektet til UKA-25.',
    photos: ['bodegaen.jpg', 'bodegaen-konsept.jpg'],
    venue: 'bodegaen',
  },
  {
    id: 'vollan',
    name: 'Vollan',
    group: 'lokale',
    where: 'Nybygget',
    text: 'Samfundets karaokebar, åpnet med nybygget i 2024. Et enkelt og røft rom i betong med et tydelig særpreg, og allerede et av de mest populære stedene på huset.',
    photos: ['vollan.jpg'],
  },
  {
    id: 'storsal-barer',
    name: 'Barene i Storsalen',
    group: 'lokale',
    where: 'Storsalen, Sør og Nord',
    text: 'To barer med utsikt over salen. De sees av alle som er på revyen, Storsal-konsertene, konferanser og alt annet som skjer i Storsalen. Hver bar kan få sitt eget design.',
    photos: ['storsal-bar.jpg', 'storsal-bar-bali.jpg'],
    venue: 'storsalen',
    exact: false,
  },
  {
    id: 'toalett-daglighallen',
    name: 'Toalettene ved Daglighallen',
    group: 'lokale',
    where: 'Fløyen, plan 1',
    text: 'Blant de mest besøkte rommene på huset, midt i knutepunktet mellom Edgar, Daglighallen, Selskapssiden og Klubben.',
    photos: [],
    venue: 'edgar',
    exact: false,
  },
  {
    id: 'toalett-rundhallen',
    name: 'Toalettene ved Rundhallen',
    group: 'lokale',
    where: 'Rundbygget, ved Rundhallen',
    text: 'Brukes av nesten alle som kommer inn hovedinngangen, rett ved Rundhallen, Storsalen og garderoben.',
    photos: [],
    venue: 'rundhallen',
    exact: false,
  },

  // ---------- veggmalerier ----------
  {
    id: 'tyskland-nord',
    name: 'Tyskland-trappen nord',
    group: 'vegg',
    where: 'Trappen fra Origo opp til gangen utenfor Knaus, nordveggen',
    text: 'Den ene veggen i trappen fra Origo opp til gangen utenfor Knaus. Mange går her på vei videre i huset, så et maleri på veggen blir lagt merke til.',
    photos: ['veggmaleri-origo.jpg'],
    venue: 'origo',
    exact: false,
  },
  {
    id: 'tyskland',
    name: 'Tyskland-trappen sør',
    group: 'vegg',
    where: 'Trappen fra Origo opp til gangen utenfor Knaus, sørveggen',
    text: 'Den andre veggen i trappen fra Origo opp til gangen utenfor Knaus, på vei mot Klubben og Knaus. Et maleri her sees av alle som går opp trappen.',
    photos: ['tysklandtrappen.jpg'],
    venue: 'origo',
    exact: false,
  },
  {
    id: 'rotunde-klubben',
    name: 'Rotunden mot Klubben',
    group: 'vegg',
    where: 'Plan 3, mellom Storsalen og Klubben',
    text: 'Hovedveien mellom Storsalen og Klubben, som etter oppussingen til UKA-23 er det mest populære dansegulvet på huset.',
    photos: ['rotunde-klubben.jpg'],
  },
  {
    id: 'rotunde-selskapssiden',
    name: 'Rotunden mot Selskapssiden',
    group: 'vegg',
    where: 'Plan 3, mellom Storsalen og Selskapssiden',
    text: 'Hovedveien mellom Storsalen og Selskapssiden, med jevn strøm av folk hele kvelden.',
    photos: [],
  },
  {
    id: 'rotunde-daglighallen',
    name: 'Rotunden ved Daglighallen',
    group: 'vegg',
    where: 'Plan 2, mellom Daglighallen og Rundhallen',
    text: 'Forbindelsen mellom Daglighallen og Rundhallen, og en av de travleste passasjene på huset.',
    photos: [],
  },
  {
    id: 'rotunde-lyche',
    name: 'Rotunden ved Lyche',
    group: 'vegg',
    where: 'Plan 1, ved Lyche',
    text: 'Bindeleddet mellom restaurant Lyche og resten av Samfundet.',
    photos: [],
  },
  {
    id: 'rotunde-kjeller',
    name: 'Kjellerrotunden mot Strossa og Bodegaen',
    group: 'vegg',
    where: 'Plan 0, fra medlemsinngangen',
    text: 'Veien ned til Bodegaen og Strossa fra medlemsinngangen. Svært mye folk her, særlig etter at Bodegaen ble pusset opp til UKA-25.',
    photos: [],
  },

  // ---------- plakater ----------
  {
    id: 'krans',
    name: 'Kransen i Storsalen',
    group: 'plakat',
    where: 'Storsalen, under taket',
    text: 'Åtte håndmalte plakater (120 × 350 cm) henger i ring under taket i Storsalen, godt synlige for alle på revyen og konsertene. Noen artister vil ikke ha profilering under konserten, og da dekkes plakatene til.',
    photos: ['storsal-krans.jpg'],
    venue: 'storsalen',
    exact: false,
  },
  {
    id: 'enkel-plakat',
    name: 'Håndmalte plakater i Ryttergangen',
    group: 'plakat',
    where: 'Ryttergangen, fra Rundhallen opp til Origo',
    text: 'Håndmalte plakater (120 × 80 cm) langs Ryttergangen, den lange, slake trappa fra Rundhallen opp til Origo, der svært mange går forbi i løpet av en kveld.',
    photos: ['enkel-plakat.jpg'],
    venue: 'gangen',
  },

  // ---------- Dødens dal ----------
  {
    id: 'dal-skraning',
    name: 'Kreativt skilt i skråningen',
    group: 'dal',
    where: 'Skråningen over festivalområdet',
    text: 'Et skilt i samme stil som UKA-bokstavene i skråningen. Det sees fra hele festivalområdet og av alle som går eller kjører forbi utenfor.',
    photos: ['dal-skraning-1.jpg', 'dal-skraning-2.jpg'],
    dalView: [-76, 9, 0, -58, 6.5, 40],
    exact: false,
  },
  {
    id: 'dal-inngang',
    name: 'Banner ved inngangen',
    group: 'dal',
    where: 'Stillaset ved inngangen',
    text: 'Det første gjestene møter og det siste de ser når de går. Banneret kan stå ved siden av, over eller under Dødens dal-logoen.',
    photos: ['dal-inngang-1.jpg', 'dal-inngang-2.jpg', 'dal-inngang-3.jpg'],
    dalView: [-120, 12, 2, -92, 4, -8],
    exact: false,
  },
  {
    id: 'dal-utgang',
    name: 'Utgangen: «Går du ut, går du hjem»',
    group: 'dal',
    where: 'Ved utgangen',
    text: 'Skiltet ved utgangen kan få en egen vri, for eksempel «… og nattmat finner du hos [dere]». Det siste gjestene leser før de går hjem.',
    photos: ['dal-utgang.jpg'],
    dalView: [-58, 6, -4, -92, 3.5, -8],
    exact: false,
  },
  {
    id: 'dal-urinal',
    name: 'Gjerdet foran urinalene',
    group: 'dal',
    where: 'Ved urinalene',
    text: 'En uventet plass som passer godt for humor: sitater, gåter eller små historier som gir gjestene noe å smile av.',
    photos: ['dal-urinal.jpg'],
    dalView: [-70, 6, -8, -51, 1.5, 12],
    exact: false,
  },
  {
    id: 'dal-bar',
    name: 'Baren i festivalteltet',
    group: 'dal',
    where: 'Inne i teltet',
    text: 'Samlingspunktet i teltet gjennom hele UKA. Baren kan bygges etter eget ønske, på samme måte som konseptlokalene på Samfundet.',
    photos: ['dal-bar.jpg', 'dal-telt.jpg'],
    dalView: [0, 4.5, 2, -20, 1.0, 18.4],
    exact: false,
  },

  // ---------- utenfor lokalene ----------
  {
    id: 'dagens-bedrift',
    name: 'Dagens Bedrift',
    group: 'annet',
    where: 'Hele campus, én dag',
    text: 'En hel dag i søkelyset, i samarbeid med UKA og linjeforeningene: stands, presentasjoner, kurs, speedintervjuer, konserter eller måltider. Dere bestemmer innholdet, og vi stiller med folk som hjelper til med idéer og gjennomføring.',
    photos: ['dagens-bedrift.jpg'],
  },
  {
    id: 'teaterprogram',
    name: 'Teaterprogrammet',
    group: 'annet',
    where: 'Trykksak til revyen',
    text: 'Programmet for UKErevyen og intimteateret, med artikler om forestillingene. Mange tar vare på det som et minne i mange år.',
    photos: [],
  },
];

/** Bildeadressen for en fil i public/synlighet/. */
export const synPhoto = (f: string) => `${import.meta.env.BASE_URL}synlighet/${f}`;
