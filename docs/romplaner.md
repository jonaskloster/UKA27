# Fra plantegning til data

Målet er å få hver etasje over på formatet i `src/data/types.ts`: rom som
polygoner i meter, i ett felles koordinatsystem for hele bygget.

## 1. Skaff tegninger

- Spør Samfundets driftsgruppe / husforvalter eller UKA-styret om plantegninger
  (PDF eller DWG). Rømningsplaner på veggene er et godt nødalternativ.
- Bekreft at vi har lov til å bruke dem i et salgsverktøy som deles med bedrifter.
- Én tegning per etasje, helst med målestokk.

### Tegningene vi har (i `tegninger/`, holdes utenfor git)

| Etasje | Gammelt bygg (GB) | Nytt bygg (NB) |
|---|---|---|
| U2 | `GB-Plan1` | `NB-plan-U2` |
| U1 | `GB-Plan2` | `NB-plan-U1` |
| 1 | `GB-Plan3` | `NB-plan-1` |
| 2 | `GB-Plan4` | `NB-plan-2` |
| 3 | `GB-Plan5` | `NB-plan-3` |
| 4 | `GB-Plan6` | `NB-plan-4` |

`tegninger/png/` har PNG-versjoner (laget med `sips`) som brukes som bakgrunn.

Kjennetegn:
- **GB** er rene strektegninger i stående format med romnavn (Storsal, Klubben,
  Knaus, Selskapssiden …). Det er ingen synlig målestokk, så den må kalibreres
  mot et kjent mål.
- **NB** er arkitektens møbleringsplaner i liggende format, med romnummer og
  areal i m². Arealene kan brukes til å kalibrere målestokken. Tegningene viser
  også en del av det gamle bygget, og det kan brukes til å legge GB og NB riktig
  oppå hverandre.
- GB og NB har ulik målestokk, retning og utsnitt. Hver tegning trenger derfor
  sin egen transformasjon (skala, rotasjon og forskyvning) inn i det felles
  koordinatsystemet.

## 2. Felles referanse

- Nullpunktet (0, 0) er midten av den innerste sirkelen i Storsalen.
- Orienteringen følger GB-tegningene (Storsalen øverst, nybygget nederst). NB-tegningene
  er rotert 90° for å passe. +x er mot høyre og +z nedover på GB-tegningene.
- Himmelretning (fra situasjonsplanen med nordpil i Eggen-presentasjonen): opp på
  GB-tegningene er **vest** (rundbygget mot Elgeseter gate), høyre er **nord**
  (Klostergata), ned er **øst** (nybygget), venstre er **sør** (Høgskoleveien). Ca. 20°
  avvik, slik at +x ≈ nord og +z ≈ øst.
- Noter gulvhøyde (`elevation`) og takhøyde (`height`) per etasje.

## 3. Digitaliser i romplan-editoren

Start `npm run dev` og åpne <http://localhost:5173/editor.html>. Editoren finnes
bare i dev-serveren. Den leser PNG-ene fra `tegninger/png/` og lagrer til
`src/data/building.json` (rom og flater) og `src/data/drawings.json`
(kalibrering per tegning).

**Én gang per tegning – kalibrering**

1. **Første tegning (anbefalt: Plan 2, gammelt bygg).** Bruk *Nullpunkt* og klikk
   midt i Storsalen. Bruk så *Målestokk*, klikk to punkter med kjent avstand og
   skriv inn avstanden i meter. Bruk et mål vi faktisk vet, for eksempel et
   oppmålt eller oppgitt mål, eller et rom med kjent areal i NB-tegningene.
2. **Andre tegninger i gammelt bygg.** Velg en kalibrert tegning som
   *Referansetegning* og bruk *Juster mot referanse*. Klikk et punkt i denne
   tegningen, så det samme punktet i referansen, og gjenta for et punkt nr. 2
   langt unna. Trapperom og ytterhjørner fungerer godt. Det gir skala, rotasjon
   og forskyvning i én operasjon.
3. **Nytt bygg.** Gjør det samme, med GB-tegningen for samme etasje som
   referanse. NB-tegningene viser en del av gammelt bygg på vestsiden fordi
   nybygget er et påbygg. Bruk hjørner i den delen som felles punkter.

Hvis du kalibrerer en tegning på nytt etter at rommene er tegnet, flytter
rommene seg med, fordi editoren husker hvilken tegning hvert rom er sporet fra.

**Tegne**

| Tast | Verktøy |
|---|---|
| `V` | Velg/flytt. Dra hjørner, rom og flater. Dobbeltklikk på en kant legger til et hjørne, Alt-klikk sletter et hjørne. |
| `P` | Rom som polygon. Klikk hjørnene, Enter eller klikk på første punkt lukker. Shift gir rett linje. |
| `C` | Rom som sirkel (midtpunkt, deretter kant) |
| `H` | Hull i valgt rom (åpninger, galleri over sal) |
| `M` | Synlighetsflate. Den kobles til rommet du klikker i. |
| `⌘Z` / `⌘S` | Angre / lagre |
| Mellomrom + dra, høyreklikk + dra | Panorer |
| Knip / Ctrl + rull | Zoom |

Nye hjørner fester seg til hjørner i rom som alt er tegnet, så rom som ligger
inntil hverandre får felles vegger.

Forenkle! Stilen er stilisert: rett opp vegger, slå sammen små rom, og dropp alt
publikum ikke ser (backstage, interne ganger, tekniske rom).

## Kalibreringslogg

| Tegning | Hvordan | Kontroll |
|---|---|---|
| NB plan 2 | Rotert 90°. Målestokk fra Skala-scenen (rom 219), 11 m vegg til vegg, gir 2,83 cm/px. | Scenedybde målt til 4,87 m (oppgitt 4,9 m). Arealet på tegningen er 54,30 m², mot 11 × 4,9 = 53,9 m². |
| GB plan 2 | Justert mot NB plan 2 med 8 felles vinduer i østveggen (Klubben–Knaus, nederst på GB-arket) og veggflaten. Minste kvadraters metode gir 2,27 cm/px og −0,26°. | Restavvik 0–12 cm per vindu. Veggene ligger visuelt oppå hverandre i editoren. |
| NB U2, U1, 1, 3, 4 | Samme transformasjon som NB plan 2. Alle NB-arkene har aksesystemet (A–G, 1–11) på nøyaktig samme pikselposisjoner. | Aksene er funnet automatisk på alle seks arkene. Ingen avvik. |
| GB plan 1, 3, 4 | Chamfer-matching mot GB plan 2: strekene i tegningen tilpasses strekene i plan 2 med skala, rotasjon og forskyvning. | Rundbyggets sentrum havner innenfor 0,3 m fra (0, 0), med radius 13,8–14,3 m (plan 2: 14,3 m). Kontrolltilpasning mot NB-veggene i samme etasje gir samme lille GB/NB-forskjell som i plan 2 (0,1–0,8 m). |
| GB U2 | Chamfer-matching mot NB U2-veggene, med rundbyggets sentrum låst i (0, 0). Matching mot plan 2 feilet, fordi kjellerplanet er for ulikt. | Radius 14,5 m. Øst- og sørvegg og innerveggene treffer NB. Rotundaen treffer plan 2. |
| GB U1 | Arket er rotert ca. 90° og viser bare en del av rundbygget. Tilpasset mot NB U1, GB plan 1 og GB U2 samtidig. | Øst- og sørvegg treffer NB og plan 1. Nordsiden slutter ca. 5 m før NB-veggen, noe som ser ut til å være virkelig (port på denne etasjen). |

Forholdet mellom de gamle GB-tegningene og NB-arkitektens innmåling av gammelt bygg
varierer med opptil ca. 0,5–0,8 m utenfor østveggen. Det merkes bare i rom som
tegnes delvis fra GB og delvis fra NB. Tegn derfor hvert rom fra én tegning.

Nullpunktet er lagt i sentrum av Storsalen på GB plan 2. Det er funnet ved å
tilpasse en sirkel til kanten av åpningen (Ø 13,0 m).

Merk: I NB-tegningene er to av de gamle vinduene i østveggen blitt dører, og
Knaus har fått nye innervegger mot gjennomgangene. Bruk derfor ytterveggen og
vinduene, ikke innerveggene, når GB og NB skal justeres mot hverandre.

## Etasjehøyder

Lest av originalsnittet på side 8 i *STUDENTERSAMFUNDET PRESENTATSJON sm.pdf*
(Eggen Arkitekter). Det er et skannet, eldre langsnitt og tverrsnitt med koter
(meter over havet). Kryssjekket mot terrengkotene i situasjonsplanen på side 2.
Avlesningsusikkerheten er ca. ±0,2 m.

| Plan | Kote | `elevation` | Kilde/merknad |
|---|---|---|---|
| U2 (Bodegaen, Strossa) | ca. 13,4 | −4,3 | «cote 13.40», laveste gulv i fløyen. Bodegaen er merket «ikke tegnet» i snittet. |
| U1 (Rundhallen, Lyche) | ca. 17,7 | 0,0 | «cote 17.60/17.80» (utydelig), gulvet i søylehallen under Storsalen |
| 1 (Daglighallen, Edgar) | ca. 20,1 | 2,4 | Gulvet i fløyen. Terrenget ved «Adkomst Daglighallen» er 20,3. |
| 2 (Storsalen, Klubben, Selskapssiden) | ca. 23,2 | 5,5 | «cote 23.20/23.30» (Storsalens gulv) og «cote 22.90» i ringen. **Fløyen ligger ca. 1,1 m høyere (ca. 24,3).** |
| 3 (galleri, sideloft) | ca. 26,8 | 9,1 | 22,90 + 3,90 fra målkjeden |
| 4 (loft rundt kuppelen) | ca. 30,8 | 13,1 | + 4,00. Gesims ca. 33,2, kuppeltopp ca. 5 m over. |

Terreng: ca. 15,6–16,1 mot Elgeseter gate (vest), 16,65 i gårdsplassen, 17,8
i sør, 18,7 mot Klostergata og 20,3 i øst. Bygget står i en skråning som
stiger mot øst, og derfor ligger etasjene forskutt.

### Nybyggets etasjer (`nbElevation`)

Lest av et nyere langsnitt gjennom rundbygget, fløyen og nybygget (presentasjonstegning uten
koter). Målestokken er satt med Rundhallens gulv (0,0) og Storsalens gulv (+5,5), som gir ca.
12,7 px/m. Usikkerhet ca. ±0,5 m. Rom tegnet fra NB-tegningene (`drawing` starter med «NB»)
bruker `nbElevation`; rom fra GB-tegningene bruker `elevation`.

| Plan | `elevation` (GB) | `nbElevation` (NB) | Merknad |
|---|---|---|---|
| U2 | −4,3 | −5,2 | laveste kjeller i nybygget |
| U1 | 0,0 | −1,3 | |
| 1 | +2,4 | +2,0 | søyleetasjen, i høyde med terrenget øst for nybygget |
| 2 | +5,5 | +6,3 | Skala, Minglehallen; teglvolumet starter rett under |
| 3 | +9,1 | +10,3 | |
| 4 | +13,1 | +14,4 | taknivå (usikkert hva plan 4 er i nybygget) |

Nybyggets tak ligger ca. +14,4 og det tekniske rommet på taket går til ca. +18,7.

Merk: Snittet viser også fløyens gulv nær +2,0 og +5,6, mens tabellen over (fra det gamle
snittet med koter) gir +2,4 og ca. +6,6 for fløyen. GB-nivåene i `building.json` er ikke endret,
men **fløyens plan 1 er modellert på +2,0** (platen og interiøret): det gamle langsnittet uten koter
viser toppen av gangen fra Rundhallen ved ca. +1,9, og NB plan 1 tegner Origo (Daglighallen) og
glassgården/nybyggets plan 1 (+2,0) som ett gulv uten trinn.

### Terreng

Terrenget er modellert i `src/scene/terrain.ts` som en høyde som følger z (vest → øst), med en
liten stigning mot Klostergata i nord: ca. −2,0 i Elgeseter gate, −1,3 ved hovedinngangen, −0,75
ved glasstårnet, ca. 0 langs Lyche, +2,0 øst for nybygget og +2,6 lenger øst. Inne i bygningene
senkes bakken under laveste kjeller, så den ikke stikker opp gjennom gulvene når bygget snittes.
Hovedinngangen, Sesam, den svarte inngangsboksen og Lyche har trapper ned til terrenget.

## Status per etasje

| Plan | Status |
|---|---|
| 2 | **Førsteutkast.** Storsalen (sirkel, r = 11,5 m), Storsalen – scene, Klubben, Klubben – scene, Knaus, Selskapssiden, Knausgangen, Skala, Skala – scene (hevet 0,8 m), Minglehallen (galleri), Servering D (dans). I tillegg 6 synlighetsflater merket «Eksempel». |
| U2, U1, 1, 3, 4 | Ikke påbegynt. |

Utkastet for plan 2 er hentet halvautomatisk: rommet flomfylles fra et punkt inne i
det, med døråpninger tettet, og omrisset forenkles. Der det ikke fungerte
(navnelapper som stenger, møbelblokker, stiplede riggelinjer), er rommene lagt inn
for hånd fra tegningen. Kontroll mot arealene på NB-tegningen: Skala-scenen
54,1 m² (54,30), Servering D 119,8 m² (121,25), Skala-salen 170,5 m² (163,51).

Må sjekkes av noen som kjenner huset:
- Romnavn og kategorier, særlig Selskapssiden, Servering D og Minglehallen.
- Om Storsalens scene og Klubbens scene er hevet, og i så fall hvor mye.
- Fløyen (Klubben, Knaus, Selskapssiden) ligger ca. 1,1 m høyere enn Storsalens
  gulv, men alle rom i plan 2 står foreløpig på samme nivå i modellen.
- Det runde rommet i nordøst-hjørnet av GB plan 2 er ikke tatt med, fordi bruken er ukjent.

## 4. Sjekkliste per etasje

- [x] Tegningen er kalibrert (alle 12 er gjort, se loggen over)
- [x] Gulvnivå og takhøyde er satt fra originalsnittet (se «Etasjehøyder»)
- [ ] Alle publikumsrom har navn og kategori
- [ ] Etasjen ligger riktig over/under nabotegningene (sjekk trapper og Storsalen)
- [ ] Synlighetsflater er plassert og koblet til riktig `roomId`

## Innredning av nybyggets plan 1

`tools/extract_nb1.py` leser NB plan 1 med kalibreringen i `drawings.json`, legger tegningen i
verdenskoordinater (40 px/m) og henter ut:

- **Vegger:** mørke piksler, «åpnet» så tynne streker (tekst, møbelkanter, dørbuer) forsvinner, og
  uten store mørke flater (utenfor bygget). Kompakte mørke blokker blir benker. Slås sammen til rektangler.
- **Møbler:** hvite flater på det grå gulvet, klassifisert etter størrelse og form: stol/sete, bord
  (rundt eller firkantet), langbord, disk/bar (også L-formet) og båspodium. Stoler ved langbordene blir barkrakker.
- Trapperom, heissjakter, vindeltrappa og inngangen fra Klostergata er unntatt og modellert for seg.

Kjør på nytt etter endringer i tegningen eller kalibreringen:

```bash
python3 tools/extract_nb1.py . src/data/nb-plan1.json /tmp/nb1_preview.png
```

Merk: Interiøret er avledet fra Sikringskomiteens tegninger. Avklar med dem hva som kan vises før publisering.

## Rundhallen, Bodegaen og inngangen

- **Langsnittet fra siden** (målestokk ca. 24,7 px/m, Rundhallen 0 og salgulvet +5,5): Rundhallen er én
  etasje, ca. 3,9 m under taket. Over taket ligger dekket opp til salgulvet. Vestibylen ved
  hovedinngangen ligger ca. 1,1 m under Rundhallen. Galleriet i salen ligger ca. 3,3 m over salgulvet.
  Under Rundhallen var det kryperom på snittet; der ligger nå Bodegaen.
- **Bilde av Rundhallen** (tatt fra midten mot inngangen) styrer innredningen: takkassen er høyere enn
  snittet antyder (modellert til ca. +5,1 innerst, med muralfrise fra +3,6 til +4,95 rundt ringbjelken),
  trappa fra vestibylen ligger utenfor ringveggen (fra ca. r 13,6 opp til åpningen ved r 11,5, TV over),
  baren står til venstre (sørvest) og garderoben til høyre (nordvest). Plasseringen av ståbord, sofaer,
  lysvegg og banner er skjønnsmessig. Vindfanget med glassdører ved r ca. 14,25 er antatt.
- **GB-Plan1** viser Bodegaen (U2, kote ca. 13,4) under Rundhallen: søyleringen fortsetter ned (tolv søyler,
  r ca. 5,5, tolvkantet ring), buet bar i sørvest og toaletter mot øst. Strossa ligger ved siden av.
- **GB-tegningen for plan 1** viser de lange trappene i ytterringen og kryperom under amfiet.
- Rundhallens egen plan (GB-Plan2, U1) viser bare østkanten av rundbygget.

## Gangen og plan 1 i fløyen

- **Gangen fra Rundhallen til Origo** (`src/scene/gangen.ts`): veggene langs gangen er målt opp på NB
  plan U1 og plan 1 og tilpasset to parallelle linjer (avvik ca. 7 cm). Gangen er ca. 2,85 m bred innvendig
  og går ca. 4,6° mot venstre (nord) sett fra Rundhallen. Forlenget bakover går aksen bare ca. 9 cm fra
  Rundhallens sentrum: gangen er forlengelsen av inngangsaksen, mellom søylene, gjennom ringen,
  rotundaveggen og den tykke bærende veggen ved z ca. 20,5, fram til fløyen ca. 25,9 m fra sentrum. Det gamle
  langsnittet viser at gulvet går flatt ut av Rundhallen og at en lang, slak trapp med dype trinn starter ved
  rotundaveggen. Modellert som 13 trinn à 0,8 m med ca. 15 cm opptrinn fra 0,0 til +2,0, skrått tak ca.
  3,0 m over trappa og en grønn dobbeltdør øverst. Glassveggene med figurer, rutene på trinnene og
  downlights er laget etter bilde; figurene er tegnet fritt (ikke kopi av kunstverket). Åpningen i
  Rundhallen, rotundaveggen og innerveggen følger gangens akse og bredde, og plan 1-platen har hull over
  gangen. Uttrekket av fløyen (`tools/extract_wing1.py`) bruker samme mål for å holde gangen utenfor.
- **Plan 1 i fløyen** (`src/scene/wingInterior.ts`): NB plan 1 viser også den eksisterende fløyen
  («Eksist.bygg»). `tools/extract_wing1.py` henter ut:
  - **Vegger:** teal fyll (bærende vegger) og lange, rette teal-streker (tynne skillevegger, minst 1,2 m),
    utenom trapper og heiser. Vegger som stopper ved ytterveggen forlenges ut til fasaden i modellen.
    Noen korte skillevegger mangler.
  - **Gulv:** beige = publikumsrom (tregulv), grått = bakrom.
  - **Møbler:** bare i Origo (hvite flater): sittegrupper, bord, sofaer og baren. Andre hvite flater er
    heiser, trapper og sjakter.
- Edgar Pub har ingen møbler på tegningen. Den U-formede baren mot nordveggen er lagt inn etter tegningen;
  bordene og barkrakkene er skjønnsmessige. Edgars vestende (z ca. 10,7–14) ligger utenfor NB-tegningen og
  er lagt inn etter GB plan 1.
- Brukeren kaller det store rommet før nybygget **Origo**; tegningene kaller det Daglighallen.

Kjør på nytt etter endringer i tegningen eller kalibreringen:

```bash
python3 tools/extract_wing1.py . src/data/wing-plan1.json /tmp/wing_preview.png
```

Merk: Interiøret er avledet fra Sikringskomiteens tegninger. Avklar med dem hva som kan vises før publisering.

## Lyche, Edgar og fløyens plan 2

- **Bilde av Lyche fra sør** (målestokk fra vinduene i plan 1, 1,85 m høye): Lyche-arkaden går til ca. 4,1 m
  over fortauet, Edgar-vinduene (plan 1, 3 × 4 ruter) står rett på arkadetaket, balusterfeltet til plan 2
  rett over dem, og plan 2-vinduene går opp til under gesimskonsollene. Fasaden på sørsiden er justert etter
  dette (plan 1-vinduene var ca. 1 m for lave og overlappet buene).
- Det gir **Lyche på ca. 0,0** (U1, samme som Rundhallen i kotetabellen), **Edgar på ca. +3,3** (vinduene ca.
  0,75 m over gulvet) og **fløyens plan 2 på +6,6** (kotene: fløyen ligger ca. 1,1 m over Storsalens gulv).
  Edgar ligger altså ca. 1,3 m høyere enn Origo (+2,0); interntrappa i hjørnet mellom dem (NB plan 1) tar
  høydeforskjellen. Platen under Edgar og fløyens plan 2-plate er flyttet tilsvarende; ringen øst for salen
  og Storsalens scene ligger fortsatt på salens nivå (+5,5).
- **Strossa** står på GB plan 1 (U2, −4,3) i sørstripa av fløyen, under Lyche.
- **Nybyggets kjeller** (NB U2, −5,2): to saler i dobbel høyde (U2 og U1): «blackbox» (U2-07, ca. 199 m²,
  uttrekkbart amfi, teknisk bro i U1) og «intimkonsert» (U2-28, ca. 148 m², galleri i U1). Tegningen bruker
  arbeidsnavn: blackboxen er **Sitatet** og intimkonsertsalen er **Vuelie**.
- **Skala** går over plan 2 og 3 (hull i plan 3-platen); volumet i lokalvelgeren er 7,6 m høyt.

## Plan 2 i fløyen (Klubben, Knaus, Selskapssiden)

NB plan 2 viser fløyen slik den er i dag («Eksist.bygg»), og romomrissene i `building.json` for disse
lokalene er nå tegnet fra den (de gamle GB-omrissene hadde blant annet en avknekk på Klubben):

- **Klubben** (183 m²): rektangulær sal langs sørfasaden, x ca. −17,4 til −9,4, z 14,4 til 37,6. Scenekanten
  er tegnet ved z ca. 30,7; scenen ligger i østenden (samme sted som på GB plan 4), med interntrappa i
  nordøsthjørnet.
- **Knaus** (109 m²): langt rom langs østfasaden, x ca. −6,5 til 12,0, z 31,7 til 37,8. Brukes i dag som
  lager (pallreoler langs Knaus-veggen, flightcaser og øltønner under vinduene, scenepodier, truss og de gamle
  Knaus-møblene), og gulvet ligger på platånivå (+7,41). **Knausgangen** ligger vest for Knaus.
- **Knausgangen** (NB plan 2 og brukerens beskrivelse): inngangen til Klubben (sør) og gangen til Selskapssiden
  (nord) ligger på +6,6. Midt i gangen, foran døra til Knaus, ligger et lite platå 0,81 m høyere (seks
  opptrinn), med en liten trapp langs Knaus-veggen i hver ende (x 6,1–7,9 og −1,75 til −3,55). Fra platået
  går en gangbro over hallen der trappene fra Origo starter, mellom to buede, massive rekkverk (r 2,25 m),
  til baksiden av Storsalens scene og en stor, svart dobbeltdør (x ca. 1,25–3,45). Bak døra er det en repos og
  en kort trapp ned til scenegulvet. Trappeåpningene i platen (og himlingen i Origo) følger buene.
- **Selskapssiden**: langs nordfasaden, mellom den skrå veggen mot gangen og fasaden, fra veggen mot rotunden
  (z ca. 8,4, GB plan 4) til Sangerhallen (z ca. 23,9). NB-tegningen dekker bare fløyen fra z ca. 13,5 og
  østover (113 m² er bare den østre delen); den vestre delen er tatt fra GB plan 4.
  **Sangerhallen** (67 m²) ligger øst for den (ikke innredet, bare veggene). Mellom den skrå veggen og
  Sangerhallen går en liten gang fra Selskapssiden: en dobbeltdør ved z ca. 26,1 (der tregulvet slutter), så en
  dobbeltdør i den skrå veggen (z ca. 27,6–29,1) inn til Knausgangen. Det er ingen enkeltdører her. Rommene nord
  for scenen (mellom scenerommet og den skrå veggen) hører til scenerommet og er stengt av mot gangene.
- **Storsalens scenerom** («scene 162 m²» på NB plan 2) går helt bak til veggen mot Knausgangen (z ca. 26,2),
  ikke bare til z ca. 19,8 som før. Bakerst (z > 20) er det smalere mot sør, der rommet R 41 m² ligger.
  Mellomteppet med lerretet står fortsatt ved z ca. 19,8, med baksceneområdet bak.
- **Trappene i Knausgangen** (GB plan 1 og 2, NB plan 1 og 2): døra der gangen fra Rundhallen ender, fører inn
  i en liten hall på plan 1 (x ca. 0,4–4,3, z 26,6–28,7). Derfra går to løp opp hver sin vei (pilene på GB
  plan 1 peker utover), mot nord til x ca. 10,7 og mot sør til x ca. −6,0, og ender i Knausgangen på plan 2
  mellom scenen og Knaus. NB plan 1 viser lager under de øvre delene av løpene. Modellert som 26 trinn à
  ca. 0,24 × 0,18 m per løp, med åpninger i plan 2-platen over løpene og rekkverk langs den åpne siden.

Tegningen viser ingen møbler i lokalene, bare noen omriss. Innredningen (`src/scene/wingPlan2.ts`) er lagt
inn etter omrissene der de finnes og ellers skjønnsmessig (Klubbens bar, miksebord, scene med bakteppe og
lysrigg; lageret i Knaus).

- **Selskapssiden** er innredet etter et bilde tatt mot Storsalen og omrissene på GB plan 4: slipt betonggulv,
  mørkeblå vegger, nakne lyspærer i ledning fra taket, lang bar langs vinduene (hvit, opplyst front, lys topp,
  barkrakker) med bakdisk under vinduene, innebygde benker med konjakkfargede skinnputer langs den skrå veggen
  og i hver ende, svarte småbord, akustikkplater, tre svarte søyler med sokkel (sirklene på tegningen) og en
  høy kloss av lyst tre midt på vestveggen med TV-er over benkene.
- **Den runde gangen** (GB plan 3 og 4): et åttekantet rom rett utenfor Storsalens nordre utgang (29°, «venstre
  dør» sett mot scenen), x ca. 10,3–13,7, z 3,95–7,65, på salens nivå (+5,5). Dører til Storsalen, Bordlageret
  (nordvest) og et lager (nord), en trapp ned langs ytterringen mot bl.a. Rundhallen (vest), og en kort trapp
  (seks opptrinn) opp til dobbeltdøra i vestenden av Selskapssiden, som ligger 1,1 m høyere. Fløyens plate har
  hull over rommet, platen i ytterringen har hull over trappa ned, og rotundamuren har en åpning der. Hvor
  trappa ned faktisk går og hvordan nivåforskjellen tas opp, er antatt.

Veggene og gulvene i plan 2 er tegnet for hånd i `wingPlan2.ts` (som i Origo): hele, rette vegger med jevn
tykkelse, de skrå veggene (mot gangen til Selskapssiden, Sangerhallens sørvegg og Knaus' nordvegg) som én skrå
vegg hver, og ett gulv per rom. Klubbens nordvegg er rett; utstikkeren fra rommet på 41 m² er ikke tatt med.
Uttrekket under (`wing-plan2.json`) brukes ikke lenger i modellen, men er nyttig som kontroll mot tegningen:

```bash
python3 tools/extract_wing1.py . src/data/wing-plan2.json /tmp/wing2_preview.png 5 NB-plan-2
```

## Innredning av Skala, Servering D, Sitatet, Vuelie, Lyche og Strossa

`src/scene/venueInteriors.ts`, plassert etter tegningene:

- **Skala** (NB plan 2 og 3): scenen +0,8 m i nordenden; «11 rader à 16 stoler – totalt 176 stoler»
  (illustrert stoloppstilling); miksebord bakerst; trapp langs vestveggen opp til galleriet i plan 3 langs
  sørsiden, med buet hjørne mot øst; motortrekk over salen.
- **Servering D** (NB plan 2): «bar D» er buet i østenden; sofaer og småbord langs nordveggen; dansegulv i
  midten; miksebord i sørvest.
- **Sitatet** (blackbox, NB U2/U1): uttrekkbart amfi (ca. 10 rader). Rullestolplassene står på første rad i
  nord, så scenen ligger i nordenden og radene stiger mot sør; teknisk bro med miksebord i sørenden på U1.
- **Vuelie** (intimkonsert, NB U2/U1): miksebordet står vest i salen, så scenen er lagt i østenden; galleri
  på U1 i vestenden.
- **Lyche** (NB U1, «LYCHE 245 m²»): bar med buet ende og L-formet disk, spiraltrapp i vest, kjøkken bak
  skilleveggen ved z ca. 32 i østenden, bord i salen og to bord per bue i glassarkaden.
- **Strossa** (NB U2, «STROSSA 260 m²»): åpen sal med smårom og trapp i nordøst. Tegningen viser ingen
  møbler; scene i vestenden, bar langs nordveggen, miksebord, ståbord og sofaer er skjønnsmessige.

Ytterveggene i disse lokalene er lave, så lokalet kan sees fra alle kanter i røntgenvisningen.

## Amfiet i Storsalen

Plantegningen viser fire amfiblokker, ikke seks: der de to blokkene inntil scenen lå (ca. 17–41° og
128–154°), er det utganger. De to blokkene nærmest scenen (154–206° og 327–17°) og de to på hver side av det
tekniske båset (206–253° og 283–327°) har hver 11 stoler i bredden og 5 rader, til sammen 220 stoler.
Midtgangene er ca. 0,9 m brede. Kafébordene og stolene på gulvet er fjernet (gulvet er åpent).
Stolene er teaterstoler med setet slått opp (standard), med sorte armlener mellom. Fronten foran første rad
er et liggende trepanel med ventilasjonsrister, uten opphøyet kant: kanten går rett ned til gulvet. På kanten
står et smalt, mørkt bord på enkle, dreide runde stolper (bilde). «Din logo her»-flatene vises ikke lenger i 3D-visningen;
synlighetsflatene står fortsatt i lokalkortene og i etasjeplanene.
