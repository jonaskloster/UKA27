/*
 * Historien til UKA (Opplev UKA): stoppene i tidsreisen. Hvert stopp har årstall, tekst, bilder med
 * kreditering, og en scene i modellen (`scene`, se histScene i main.ts).
 *
 * Kilder for tekstene: samfundet.no/en/information/history, Wikipedia (Student Society in Trondheim, UKA
 * (festival), UKErevyen, «Studentersamfundet i Trondhjem (bygning)» for utbyggingen av sørsiden; årstallet 2012 er bekreftet av UKA), uka.no og UKAs produktark for UKA-27 (byggeprosjektene).
 * Usikkert / bør bekreftes av UKA: innvielsen 1. oktober 1929 (regnet ut fra «19-årsdagen»), at
 * okkupasjonsmakten tok over huset, nybygget i august 2024, «den 54. UKA», og årstallene for byggeprosjektene.
 *
 * Gamle bilder: lastet ned fra NTNU Universitetsbiblioteket (ntnu.tind.io), Wikimedia Commons og Trondheim
 * byarkiv med åpen lisens (CC BY / CC BY-SA / fri), skalert ned til 1600 px og lagt i public/historie/.
 * Lisensene krever kreditering: `credit` vises under bildet, og alle står i kildelista på siste stopp.
 */

export interface HistPhoto {
  /** Fil i public/historie/ (eller public/synlighet/ med `syn: true`). */
  file: string;
  syn?: boolean;
  caption: string;
  /** Kreditering slik lisensen krever. */
  credit?: string;
  /** Siden bildet er hentet fra. */
  source?: string;
}

export type HistScene = 'byen' | 'sentrum' | 'cirkus' | 'bygg' | 'krig' | 'krig-sal' | 'frigjoring' | 'gul' | 'sal' | 'sal-galleri' | 'gate' | 'dal' | 'byggeprosjekter' | 'nybygg' | 'revy' | 'kveld' | 'sondre-side' | 'jubileum' | 'trafon';

export interface HistStop {
  id: string;
  /** Årstallet på tidslinja. */
  year: string;
  title: string;
  text: string;
  /** Valgfrie knapper med lenker under teksten */
  link?: { label: string; href: string } | { label: string; href: string }[];
  photos: HistPhoto[];
  scene: HistScene;
  /** Neste-pila viser først denne scenen med samme kort, før den går til neste stopp. */
  then?: HistScene;
  /** Nybygget fantes (fra 2024). */
  nybygg?: boolean;
  /** Huset i Elgeseter gate var ikke bygget ennå (før 1929). */
  noHouse?: boolean;
}

const NTNU = (who: string, rec: string, lic = 'CC BY-SA 4.0') => ({ credit: `Foto: ${who} / NTNU Universitetsbiblioteket · ${lic}`, source: `https://ntnu.tind.io/record/${rec}` });
const HR = 'J.C.F. Hilfling-Rasmussen';

export const HISTORIE: HistStop[] = [
  {
    id: '1910',
    year: '1910',
    title: 'Studentersamfundet stiftes',
    text: 'Noen uker etter at Norges tekniske høgskole åpnet, stiftet studentene sitt eget samfunn, 1. oktober 1910. De første årene møttes de i Rådssalen i hovedbygningen på Gløshaugen.',
    photos: [
      {
        // Levert av UKA; kilden er ikke funnet ennå (ikke på Commons eller i NTNUs bildearkiv under «Rådssalen»)
        file: 'radssalen-1910.jpg',
        caption: 'Rådssalen i hovedbygningen på Gløshaugen',
        credit: 'Kilde må føres opp (bildet er levert av UKA)',
      },
      {
        file: 'nth-1910.jpg',
        caption: 'Åpningen av NTH, 15. september 1910',
        credit: 'Postkort / NTNU Universitetsbiblioteket · CC BY-SA 3.0',
        source: 'https://commons.wikimedia.org/wiki/File:NTH_opening_September_15th_1910.jpg',
      },
    ],
    scene: 'byen',
    noHouse: true,
  },
  {
    id: '1912',
    year: '1912',
    title: 'Et gammelt sirkus',
    text: 'Samfundet kjøpte et nedlagt sirkusbygg, «Cirkus», i Prinsens gate. Her holdt studentene til i 17 år, og sirkuset skulle sette spor i huset de bygde senere.',
    photos: [
      { file: 'cirkus-ute.jpg', caption: 'Cirkus i Prinsens gate, 1922', ...NTNU(HR, '342401') },
      { file: 'cirkus-inne.jpg', caption: 'Cirkus innvendig, før Samfundet tok over', ...NTNU('Erik Olsen', '943') },
    ],
    scene: 'cirkus',
    noHouse: true,
  },
  {
    id: '1917',
    year: '1917',
    title: 'Den første UKA',
    text: 'Samfundet slet med økonomien, og studentene satte opp en revy for å skaffe penger. Den gikk i én uke og ga festivalen navnet: UKA. Den første revyen het Baccarat, og siden har UKA vært arrangert annethvert år.',
    link: { label: 'Les mer om Baccarat', href: 'https://sit.samfundet.no/produksjon/353/' },
    photos: [
      { file: 'baccarat-1917.jpg', caption: 'Skuespillerne i den første UKErevyen, Baccarat, 1917', ...NTNU(HR, '94947') },
      { file: 'ko-1933.jpg', caption: 'I kø til UKA, 1933', ...NTNU('Fredrik Borchsenius', '385704') },
    ],
    scene: 'sentrum',
    noHouse: true,
  },
  {
    id: '1929',
    year: '1929',
    title: 'Det røde runde huset',
    text: 'Kronprins Olav la ned grunnsteinen i 1927, og høsten 1929 flyttet studentene inn i det nye huset i Elgeseter gate. Det runde bygget tok vare på sirkuset: Storsalen ser fortsatt ut som en manesje.',
    photos: [
      { file: 'nytt-hus-1929.jpg', caption: 'Det nye huset sett fra Elgeseter gate, 1929', ...NTNU(HR, '343709') },
      { file: 'grunnstein-1927.jpg', caption: 'Grunnsteinen legges, 23. november 1927', ...NTNU(HR, '94725') },
      { file: 'bygging-1928.jpg', caption: 'Huset bygges, 1928', ...NTNU(HR, '343577') },
    ],
    scene: 'bygg',
  },
  {
    id: '1941',
    year: '1941',
    title: 'Krigsårene',
    // Varieté Nordland, Soldatenheim, styret til Uppsala og protokollen: no.wikipedia.org/wiki/Studentersamfundet_i_Trondhjem.
    // Ponniene i Storsalen: fra UKA, ikke funnet i kildene ennå.
    text: 'Høsten 1941 dro hele styret over til Sverige i protest, og drev Samfundet videre fra Uppsala. Før de dro, gravde de ned styreprotokollen. Tyskerne tok over huset: fløyen ble «Soldatenheim» for tyske soldater, og rundbygningen ble fast scene for varietéteateret «Varieté Nordland», med sirkusnumre og ponnier i Storsalen. I 1941 og 1943 ble det ingen UKA.',
    photos: [
      {
        file: 'protokoll-1941.jpg',
        caption: 'Styreprotokollen ble gravd ned i september 1941 og gravd opp igjen sommeren 1945',
        credit: 'Foto: Kjersti Lie / Wikimedia Commons · fri (public domain)',
        source: 'https://commons.wikimedia.org/wiki/File:The_board_minutes_were_hidden_underground_in_1941.jpg',
      },
      {
        file: 'ns-1941.jpg',
        caption: 'Nasjonal Samling-møte i Studentersamfundet, november 1941',
        credit: 'Riksarkivet · ingen kjente opphavsrettsbegrensninger',
        source: 'https://commons.wikimedia.org/wiki/File:Vidkun_Quisling_in_Drontheim._1941-11-14-15._(8617888103).jpg',
      },
    ],
    scene: 'krig',
    then: 'krig-sal', // neste-pila: inn i den mørklagte Storsalen før mai 1945
  },
  {
    id: 'mai-1945',
    year: 'Mai 1945',
    title: 'Huset tas tilbake',
    text: 'Dagen etter kapitulasjonen gikk to studenter og en professor inn den ramponerte hovedinngangen. NS-studentene som fortsatt var i huset, skrev under på overgivelsen og leverte fra seg nøklene. 17. mai gikk flagget til topps, og 9. juni talte kronprins Olav, senere kong Olav V, i en fullsatt Storsal.',
    photos: [
      {
        file: 'flagg-1945.jpg',
        caption: 'Flagget til topps på Samfundet, 17. mai 1945',
        credit: 'Foto: Hilfling / Nasjonalbiblioteket · oppgitt som fri (public domain) på Wikimedia Commons',
        source: 'https://commons.wikimedia.org/wiki/File:Raising_of_the_national_flag_on_May_17th_1945.jpg',
      },
      { file: 'kronprins-1945.jpg', caption: 'Kronprins Olav taler i Storsalen, 9. juni 1945', ...NTNU('Hilfling-Rasmussen', '19690') },
    ],
    scene: 'frigjoring',
  },
  {
    id: '1945',
    year: 'Høsten 1945',
    title: 'UKA er tilbake',
    text: 'Allerede høsten 1945 var UKA i gang igjen, med revyen Go-a-head. Den ble en stor suksess, både for publikum og for økonomien. Studentene bygde og malte kulissene selv, slik de fortsatt gjør.',
    link: [
      { label: 'Les mer om Go-a-head', href: 'https://sit.samfundet.no/produksjon/589/' },
      { label: '▶ Se UKA i 1945 hos NRK', href: 'https://www.nrk.no/video/e9e56e2a-175f-4e72-8931-db5c11c0c5e8' },
    ],
    photos: [
      { file: 'go-a-head-1945.jpg', caption: 'Studentene maler kulisser til Go-a-head, 1945', ...NTNU('Skjold Hilfling-Rasmussen', '128808') },
      { file: 'fandango-1947.jpg', caption: 'Revyen Fandango på scenen, UKA-47', ...NTNU('Fotogjengen ved Studentersamfundet', '360204') },
    ],
    scene: 'sal',
  },
  {
    id: 'gult',
    year: 'Før 1963',
    title: 'Da huset var gult',
    text: 'Cassa Rossa, «det røde huset», har ikke alltid vært rødt. En periode var det malt gult, slik dette postkortet viser. Siden 1963 har huset vært rødt.',
    photos: [{ file: 'gult-hus.jpg', caption: 'Studentersamfundet i gult, postkort (udatert)', credit: 'Foto: Knut Aune Kunstforlag / NTNU Universitetsbiblioteket · CC BY-SA 4.0', source: 'https://ntnu.tind.io/record/21721' }],
    scene: 'gul',
  },
  {
    id: '1989',
    year: '1989',
    title: 'Første kvinnelige UKEsjef',
    // UKA- og Studentersamfundet-sidene på no.wikipedia.org (Ødegården 2017, s. 145)
    text: 'UKA-89 fikk sin første kvinnelige UKEsjef, Netten Østberg, og halvparten av UKEstyret var kvinner. Revyen het «Jaggumæ» og ble spilt i Storsalen, slik UKErevyen hadde vært siden 1929.',
    link: { label: 'Les mer om Jaggumæ', href: 'https://sit.samfundet.no/produksjon/109/' },
    photos: [
      {
        file: 'jaggumae-1989.jpg',
        caption: 'Plakatmotivet til UKErevyen «Jaggumæ», 1989',
        credit: 'Kilde: Studentersamfundets Interne Teater (sit.samfundet.no)',
        source: 'https://sit.samfundet.no/produksjon/109/',
      },
    ],
    scene: 'sal-galleri',
  },
  {
    id: '1991',
    year: '1991',
    title: 'Fra revy til festival',
    // Studentersamfundet-siden på no.wikipedia.org, «1991: UKA – fra studentrevy til festival»
    text: 'Til UKA-91 ble Storsalen for trang, og det ble reist et sirkustelt i Høgskoleparken rett utenfor Samfundet, med konserter. UKA var i ferd med å bli en festival. Samtidig gikk UKA-toget gjennom Trondheim med hjemmelagde vogner og kostymer.',
    link: { label: 'Les mer om Bom-t-bom', href: 'https://sit.samfundet.no/produksjon/526/' },
    photos: [
      {
        file: 'ukatog-1991.jpg',
        caption: 'UKA-toget i Trondheim, 1991',
        credit: 'Trondheim byarkiv · CC BY 2.0',
        source: 'https://commons.wikimedia.org/wiki/File:UKA-tog_i_Trondheim_%22Burger_King%22_Marvin_Wiseth_(1991)_(9390006201).jpg',
      },
    ],
    scene: 'gate',
  },
  {
    id: '1995',
    year: '1995',
    title: 'Samfundet kjøper Trafon',
    text: 'Trafon i Høgskoleparken har aldri vært noen transformatorstasjon. Bygget ble reist i 1910, samtidig med Norges tekniske høgskole på Gløshaugen, og rommet bryterne som fordelte strøm til blant annet Gløshaugen og Strinda. I 1995 kjøpte Samfundet bygget fra TEV, og siden har det vært Samfundets.',
    photos: [
      {
        // Levert av UKA; fotografen er ikke kjent ennå
        file: 'trafon.jpg',
        caption: 'Trafon i Høgskoleparken, med monogrammet «TEV» over dørene',
        credit: 'Kilde må føres opp (bildet er levert av UKA)',
      },
    ],
    scene: 'trafon',
  },
  {
    id: '2009',
    year: '2009',
    title: 'Dødens dal',
    text: 'Senere flyttet de største konsertene til et enda større telt i Dødens dal ved Gløshaugen, og under UKA-09 hoppet 6 500 mennesker til Jay-Z og Franz Ferdinand.',
    link: { label: 'Les mer om Skabaré', href: 'https://sit.samfundet.no/produksjon/328/' },
    photos: [
      { file: 'dal-oversikt.jpg', syn: true, caption: 'Dødens dal under UKA-25', credit: 'Foto: UKA' },
      { file: 'dal-bar.jpg', syn: true, caption: 'Konsert i festivalteltet, UKA-25', credit: 'Foto: UKA' },
    ],
    scene: 'dal',
  },
  {
    id: '2012',
    year: '2012',
    title: 'Et hus for alle',
    text: 'Sørsiden ble bygd ut. Foran de gamle buevinduene kom Lyche, med buer i glass og metall formet etter vinduene bak. I hjørnet mot den runde delen kom en ny inngang i glass, «Søndre side», med eget trappetårn. Den skulle gjøre huset lettere tilgjengelig for bevegelseshemmede: herfra kommer man til heisen, som går til alle de offentlige lokalene unntatt Knaus.',
    photos: [
      {
        file: 'sondre-side-2025.jpg',
        caption: 'Glassinngangen «Søndre side» mellom rundbygget og Lyche, 2025',
        credit: 'Foto: Kjersti Lie / Wikimedia Commons · CC BY 4.0',
        source: 'https://commons.wikimedia.org/wiki/File:Studentersamfundet_i_Trondhjem_from_South-West.jpg',
      },
      {
        file: 'sorfasade-opprinnelig.jpg',
        caption: 'Før utbyggingen: den opprinnelige sørfasaden med buevinduene, postkort (udatert)',
        credit: 'Ukjent fotograf / Trondheim byarkiv · CC BY 2.0',
        source: 'https://commons.wikimedia.org/wiki/File:Studentersamfundet_-_Elgesetergate_1_(3947231496).jpg',
      },
    ],
    scene: 'sondre-side',
  },
  {
    id: 'uka-100',
    year: '2017',
    title: 'UKA 100 år',
    text: 'Hundre år etter Baccarat og den første UKA var det tid for jubileum. UKA-17 feiret hundreårsdagen med revyen «Ta-De-Du!» i Storsalen, konserter i Dødens dal og byggeprosjektet Selskapssiden. Martin Garrix spilte i Dødens dal, og konserten ble utsolgt på fire minutter. Skru opp lyden!',
    link: [
      { label: 'Les mer om Ta-De-Du!', href: 'https://sit.samfundet.no/produksjon/520/' },
      { label: 'Les jubileumsmagasinet', href: 'https://apps.uka.no/static//pdfs/uno_navbar/Jubileumsmagasinet.pdf' },
    ],
    photos: [
      {
        // Levert av UKA; fotografen er ikke kjent ennå
        file: 'ta-de-du-2017.jpg',
        caption: 'Fullt foran Samfundet under UKA-17, med revyen «Ta-De-Du!» i lys over inngangen',
        credit: 'Kilde må føres opp (bildet er levert av UKA)',
      },
    ],
    scene: 'jubileum',
    nybygg: false,
  },
  {
    id: 'byggeprosjekter',
    year: 'UKA-17–25',
    title: 'Hver UKA setter spor',
    text: 'UKA bygger også huset. Byggeprosjektene har gitt Samfundet nye og fornyede lokaler: Selskapssiden (UKA-17), Strossa (UKA-19), Rundhallen (UKA-21), Klubben (UKA-23) og Bodegaen (UKA-25).',
    photos: [
      { file: 'selskapssiden.jpg', syn: true, caption: 'Selskapssiden, byggeprosjektet til UKA-17', credit: 'Foto: UKA' },
      { file: 'strossa.jpg', syn: true, caption: 'Strossa, pusset opp til UKA-19', credit: 'Foto: UKA' },
      { file: 'rundhallen-1.jpg', syn: true, caption: 'Rundhallen, pusset opp før UKA-21', credit: 'Foto: UKA' },
    ],
    scene: 'byggeprosjekter',
  },
  {
    id: '2024',
    year: '2024',
    title: 'Nybygget',
    text: 'I 2024 åpnet nybygget på den gamle Vollan-tomta bak huset, med nye lokaler som kafeen Edgar og karaokebaren Vollan.',
    photos: [
      {
        // Levert av UKA; kilden er ikke ført opp ennå
        file: 'nybygg-kveld.jpg',
        caption: 'Nybygget mot parken om kvelden, med UKA-logoen som lyser gjennom hullmuren (illustrasjon)',
        credit: 'Kilde må føres opp (illustrasjonen er levert av UKA)',
      },
      { file: 'vollan.jpg', syn: true, caption: 'Karaokebaren Vollan i nybygget', credit: 'Foto: UKA' },
      { file: 'edgar.jpg', syn: true, caption: 'Edgar i nybygget (illustrasjon)', credit: 'Illustrasjon: UKA' },
    ],
    scene: 'nybygg',
    nybygg: true,
  },
  {
    id: 'uka-25',
    year: 'UKA-25',
    title: 'Chærrity',
    text: 'Den siste UKErevyen het Chærrity, og scenen i Storsalen ble bygd om for anledningen. Revyen spilles i over tre uker for fulle hus.',
    link: { label: 'Les mer om Chærrity', href: 'https://sit.samfundet.no/produksjon/689/' },
    photos: [
      {
        // Levert av UKA; fotografen er ikke kjent ennå
        file: 'chaerrity-2025.jpg',
        caption: 'Ensemblet i UKErevyen Chærrity på scenen i Storsalen, 2025',
        credit: 'Kilde må føres opp (bildet er levert av UKA)',
      },
    ],
    scene: 'revy',
    nybygg: true,
  },
  {
    id: 'uka-27',
    year: 'UKA-27',
    title: 'Neste kapittel',
    text: 'Høsten 2027 er det tid for UKA igjen. Over hundre år etter den første revyen lages alt fortsatt av studenter, som frivillige.',
    photos: [
      {
        // Levert av UKA; fotografen er ikke kjent ennå
        file: 'uka-27.jpg',
        caption: 'UKEstyret for UKA-27',
        credit: 'Kilde må føres opp (bildet er levert av UKA)',
      },
    ],
    scene: 'kveld',
    nybygg: true,
  },
];

/** Bildeadressen for et bilde i historien. */
export const histPhoto = (p: HistPhoto) => `${import.meta.env.BASE_URL}${p.syn ? 'synlighet' : 'historie'}/${p.file}`;

/*
 * Bakgrunnsmusikk i historien: fem stemninger som deler tidslinja mellom seg. Tre spor er av Kevin MacLeod
 * (incompetech.com, CC BY 4.0); frigjøringen er Elgars Pomp and Circumstance med US Army Band (public domain,
 * klippet fra 1:58, rett før trioen), og festivalsporet er «Synth Pop» av AudioERA fra Pixabay (Pixabay Content License).
 * Alle er gjort om til mono AAC 64 kbit/s og lagt i public/historie/musikk/.
 * Kan byttes ut med UKA-musikk ved å legge inn nye filer og rette tittel/kreditering her.
 */
/** `stille`: ingen bakgrunnsmusikk (stoppet har sin egen lyd, f.eks. UKA 100 år). */
export type HistMood = 'revy' | 'krig' | 'frigjoring' | 'fest' | 'festival' | 'speed' | 'stille';

export interface HistTrack {
  mood: HistMood;
  file: string;
  title: string;
  credit: string;
  source: string;
}

const MACLEOD = 'Kevin MacLeod (incompetech.com) · CC BY 4.0';
export const HIST_MUSIKK: HistTrack[] = [
  { mood: 'revy', file: 'revy.m4a', title: 'Maple Leaf Rag (Scott Joplin)', credit: MACLEOD, source: 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Maple%20Leaf%20Rag.mp3' },
  { mood: 'krig', file: 'krig.m4a', title: 'Heartbreaking', credit: MACLEOD, source: 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Heartbreaking.mp3' },
  { mood: 'frigjoring', file: 'frigjoring.m4a', title: 'Pomp and Circumstance, marsj nr. 1 (Edward Elgar)', credit: 'United States Army Band · fri (public domain)', source: 'https://commons.wikimedia.org/wiki/File:Pomp_and_Circumstance,_Op._39_-_No._1_-_United_States_Army_Band.mp3' },
  { mood: 'fest', file: 'fest.m4a', title: 'Hep Cats', credit: MACLEOD, source: 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Hep%20Cats.mp3' },
  { mood: 'festival', file: 'festival.m4a', title: 'Synth Pop', credit: 'AudioERA (Pixabay) · Pixabay Content License', source: 'https://pixabay.com/music/synth-pop-synth-pop-637720/' },
  { mood: 'speed', file: 'uka100.m4a', title: 'Speed (UKA 100 år og årene etter)', credit: 'Jim Yosef · NCS (NoCopyrightSounds)', source: 'https://ncs.io/' },
];


const MOOD_AV: Record<string, HistMood> = {
  '1910': 'revy', '1912': 'revy', '1917': 'revy', '1929': 'revy',
  '1941': 'krig',
  'mai-1945': 'frigjoring', '1945': 'frigjoring', // Pomp and Circumstance går videre til den første revyen høsten 1945
  'uka-100': 'stille', // scenen spiller «Speed» selv (main.ts: jub), og bakgrunnen tar over etterpå
  byggeprosjekter: 'speed', '2024': 'speed', 'uka-25': 'speed', 'uka-27': 'speed',
  gult: 'fest', '1989': 'fest', '1991': 'fest', '1995': 'fest',
};
export const histMood = (s: HistStop): HistMood => MOOD_AV[s.id] ?? 'festival';
export const histTrackUrl = (t: HistTrack) => `${import.meta.env.BASE_URL}historie/musikk/${t.file}`;
