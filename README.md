# Samfundet 3D – UKA-27

Interaktiv, stilisert 3D-modell av Studentersamfundet i Trondheim for salgsgruppa
i UKA-27. Viser lokalene etasje for etasje og hvor bedrifter kan bli synlige.

Romplanene tegnes inn i **romplan-editoren** (`/editor.html` i dev) oppå
Sikringskomiteens plantegninger. Se [docs/romplaner.md](docs/romplaner.md).

## Kom i gang

```bash
npm install
npm run dev
```

- 3D-visning: <http://localhost:5173/>
- Romplan-editor: <http://localhost:5173/editor.html> (krever tegningene i `tegninger/png/`)

## Bidra

Repoet er åpent, og alle kan foreslå endringer. Ingenting kommer inn i `main`
uten at eieren ([@jonaskloster](https://github.com/jonaskloster)) har sett
gjennom og godkjent det: `main` er beskyttet, så endringer må komme som en
pull request.

1. **Fork** repoet (knappen «Fork» øverst til høyre) og klon forken din.
2. Lag en egen gren for endringen: `git checkout -b min-endring`
3. Gjør endringen, sjekk at `npm run dev` fortsatt fungerer, og commit.
4. Push grenen og åpne en **pull request** mot `main`. Beskriv hva du har
   endret og hvorfor, gjerne med et skjermbilde.
5. Eieren går gjennom pull requesten og godkjenner, ber om endringer eller
   avslår. Kommer det nye commits etter en godkjenning, må den godkjennes på
   nytt før den kan flettes inn.

Plantegningene fra Sikringskomiteen er passordbeskyttet og ligger ikke i
repoet (`tegninger/` er i `.gitignore`). Ikke legg dem, eller andre filer du
ikke har lov til å dele, i en pull request.

## Visninger

- **Bygget:** eksteriøret etter bilder av huset: rundbygget med inngangsparti, gittervinduer og flatt tak,
  fløyen med Lyche-arkaden (8 buer à ca. 3,4 m, stikker 3,6 m ut, ett stripete tønnehvelv per bue, og
  fløyens vinduskolonner står rett over buene), glasstrappetårnet (sørfasaden i flukt med fløyen, mørkt
  speilende glass, bare trapper inni med løp øst–vest) og hovedinngangen: en lukket svart boks i flukt
  med Lyche fra tårnet og bort til arkaden, med «STUDENTER ▣ SAMFUNDET» på gesimsbåndet, glass og
  dobbeltdør under, trapp ned mot Elgeseter gate og hevet gangvei med rekkverk langs fronten. Nybygget har perforert teglfasade på søyler.
  Kamerastasjoner som matcher bildene (Elgeseter gate, Inngangen, Fra luften) og **Dag/Kveld**.
  Om kvelden lyser to skybeams (`src/scene/skybeams.ts`) på det flate taket på gamlebygget opp himmelen.
  De veksler mellom de vanlige «sky motion»-mønstrene: kryss («Hollywood»), sirkel («Sky Tracer»),
  vifte («Sweep») og langsomme ovaler («Searchlight»), med myke overganger. Lampene er laget etter et
  produktbilde: sokkel med rister og display, åk og hode med stor linse, på en ballastramme.
  Rundbygget (`src/scene/rotunda.ts`) er modellert som hovedvisning: ekte vindusåpninger med smyg,
  karm og rom bak glasset, ren rød puss (samme farge som fløyen), smalt grått takutstikk med tynn lys takkant og nedløpsrør.
  Inngangspartiet (`src/scene/entrance.ts`) er målt fra frontbildet: bredt og grunt, LED-skjerm med
  UKA-logoen (`src/assets/uka-logo.png`; diodene tegnes i skyggeleggeren i `led.ts`, så de ikke flimrer), frise med U-buer,
  monogramvindu, «STUDENTERSAMFUNDET» i 3D-bokstaver, riflet portalomramming og svart fyllingsdør.
  Samfundet-monogrammet (`src/scene/monogram.ts`) brukes også i de firkantede vinduene rundt rotunden.
  Restauranten Sesam (`src/scene/sesam.ts`) ligger på hver side av inngangspartiet: grå steinomramming,
  rødt skiltbånd «stedet for god mat», rundt «sesam»-skilt, svart aluminiumsfront, menytavle og søppelbøtte.
  Fløyen bruker den samme teknikken via `src/scene/facade.ts` (plane fasader med ekte åpninger,
  buevinduer, kapper, balusterfelt og ornamenter).
  Nybygget (`src/scene/newbuilding.ts`) har hullmur i to lag (gjennomsiktige fuger foran en indre
  vegg som gløder om kvelden), avrundede hjørner, søyleetasje med glassfasade og relieff-ornamenter.
  Overgangen til gammelt bygg følger NB plan 1 og bilde fra gata: foajeen (glassforbindelsen med
  vindeltrappa og tre dobbeltdører mot sør, den første med «PARKINNGANGEN») går inn under teglvolumet, med
  sørfasaden i flukt med glassfasaden under teglvolumet og en søyle under hjørnet. Ved siden av står en rød
  vegg med svart monogram mot gata. Langs den går en trapp østover opp til reposet foran nybygget, med
  rekkverk på veggen, og sittetrappene går rundt hjørnet (mot sør og vest) og blir lavere østover.
  **Plan 1 i nybygget er innredet** (`src/scene/nbInterior.ts`): båser, langbord med barkrakker, L-baren,
  bord og stoler, hentet ut av NB plan 1 med `tools/extract_nb1.py` (hvite flater → møbler; bare den
  avledede geometrien ligger i `src/data/nb-plan1.json`). Veggene er lagt inn for hånd etter tegningen:
  bare romveggene rundt Minglehallen, servering A og B og kiosken, trapperom T1 og heisen i servering B.
  Bakrommene og de tekniske rommene er lukkede blokker. Interiøret synes alltid gjennom glasset utenfra
  (glasset i glassgården er gjort mindre mørkt), og i røntgen når Minglehallen velges.
  **Terreng:** bakken stiger ca. 4 m fra Elgeseter gate mot nybygget (`src/scene/terrain.ts`), og nybygget
  har egne etasjehøyder (`nbElevation`, se docs/romplaner.md).
  **Lokaler:** lista i panelet (scener, barer og servering, foajeer) er hovedmåten å vise fram
  lokalene. Hold musa over et navn, så lyser lokalet opp gjennom bygget. Klikk, så vises lokalet i
  røntgen: bygget blekner (lyst om dagen, mørkt med blått omriss om kvelden), byggets omriss tegnes som
  tynne linjer, og lokalet tegnes oppå med eget interiør, farget gulv og lysende kanter. Lokalet bygges
  opp nedenfra med et lysende skanneplan og synker ned igjen når det lukkes. Kortet viser hvor lokalet
  ligger, synlighetsflater og «Gå inn» der det finnes en kamerastasjon inne. Alle lokalene er innredet:
  Skala, Servering D, Sitatet, Vuelie, Lyche og Strossa i `src/scene/venueInteriors.ts` (etter
  tegningene der de viser noe, ellers skjønnsmessig).
  **Plan 2 i fløyen** (`src/scene/wingPlan2.ts`) er innredet: Klubben (rektangulær, scene i østenden, bar
  langs nordveggen), Knaus (bar, bord, sofaer og lerret) og Selskapssiden (trappet bar, langbord, podium,
  buffet). Vegger og gulv er hentet ut av NB plan 2 med `tools/extract_wing1.py … 5 NB-plan-2`. Fra døra
  der gangen fra Rundhallen ender, går to trapper opp til Knausgangen mellom Storsalens scene og Knaus. Lokalene er definert i `src/data/venues.ts`. Røntgenbildet tegnes i to
  omganger (bygget, så lokalet i eget lag oppå), så ingen materialer endres og ingenting kompileres på nytt.
  **Omgivelser:** kartet over byen rundt (`public/kontekst/omgivelser.glb`, se `docs/omgivelser.md`) lastes i
  utevisningen: terreng, bygg fra bymodellen, Nidarosdomen og bruene, allerede i prosjektets koordinater.
  Prosjektets eget terreng dekker bare hullet i kartet (128 m). Gatene ligger etter OpenStreetMap
  (`src/data/streets.ts`): kjørebanene tegnes ikke (i samme lyse stil som kartet), og trær holdes ute av
  gatene.
  Tåka følger hvor langt ut kameraet er, så kanten av kartet ikke synes. Kildene står under «Kilder for
  kartet» nederst i panelet.
  **Dødens dal** (`src/scene/dodensDal.ts`, stedskortet i panelet): UKAs konserttelt på fotballbanen i
  dalbunnen, der det faktisk står (`SITE`: dreid langs banen, inngangen mot Samfundet; flyttet 8 m mot
  sceneenden så plassen foran også står på det flate). Begge stedene vises samtidig, og stedskortene flytter
  kameraet. UKA-skiltet settes på kartets bakke når kartet er lastet. Svart halltelt på 80 × 40 m med
  plass til 6400, lyse takflater, aluminiumsstolper, og åpne porter;
  foran teltet et svart dekke med toalettrader, pyramidetelt, byggegjerder og lysmast, og et UKA-skilt i logoens
  bokstavformer (3,4 m høye og 1,2 m dype)
  i skråningen bak toalettene på høyre side. Om kvelden: fargede uplights langs teltveggene, LED-list langs
  takfoten, og lysslynger over plassen. Innsiden synes
  gjennom portene: svart gulv, fagverk under svart tak, en grunn scene med LED-vegg bak, rette sideskjermer
  midt på brede svarte draperier, line arrays (åtte kasser i J-kurve under bumper, i kjettinger fra taket)
  mellom LED-veggen og sideskjermene, bass, frontgjerde, miksebu, to barer og rullestolpodium. Skjermene viser visuals
  (`src/assets/led-visual.png`) som punktmatrise (`ledImageMaterial` i `led.ts`).
  **Konsertmodus** (`src/scene/concert.ts`): fullt telt med ca. 6000 figurer
  som hopper i takt (128 slag i minuttet), moving heads på truss og scenekant som sveiper i mønstre med
  fargebytte og strobe på droppene, røyk, og visuals som veksler mellom bildet, UKA 27 og et spektrum.
  Lysriggen: moving heads på truss og scenekant (seks bevegelsesmønstre og av/på-jakt), blindere som
  smeller på 1-slaget i kraftige partier, strobe-lister i 1/16-deler på droppene, LED-bars som jager på
  scenen, seks lysrader i taket over publikum (ca. 150 lamper som pulserer, jager fra scenen og bakover eller
  bølger, tegnet instansiert), og lasere (vifter, tunnel og skann) i egne laserpartier der alt annet lys er av.
  Tre kameravinkler (fra publikum, fra scenen og oversikt), **Pyro** (bare fra knappen: åtte flammekastere
  langs scenekanten, tegnet som urolige flammesøyler med røyk etterpå; kort trykk fyrer alle, holdes knappen
  inne fyrer annenhver halvdel, hver i 0,4 s og av like lenge), og **Cinematic**
  (`src/scene/cinematic.ts`): kameraet klipper mellom 16 vinkler på takten som på en konsertsending (2–4
  takter per klipp med sakte kjøring og eget objektiv: vidvinkel ved frontgjerdet og bak artisten, tele fra
  miksebua og på trussen, kran over publikum mot scenen, og to helikopterbaner som sirkler rundt teltet
  utenfra). Rett til laservinkler i laserpartiene (pyroknappen bytter ikke vinkel).
  Avbrytes når man drar i bildet. ◀ ▶ i panelet blar mellom klippene. Cinematic vises i kinoformat, og
  helikopterklippene (langt unna og høyt oppe, med langt tele) har vignett og «LIVE»-merking. To vinkler
  med aftermovie-preg: kameraet sirkler i publikum og ruller sakte, eller snurrer rett over publikum.
  Lyden fra aftermovien er klar inne i teltet; utenfor blir den dempet (lavpass, som gjennom teltduken)
  og svakere jo lenger unna kameraet er. Ingen nye lyskilder (alt er
  additivt eller selvlysende), så det kompileres ingen skyggeleggere når konserten starter.
  **Aftermovie** (`src/scene/aftermovie.ts`, `musicScan.ts`): en videofil spilles på LED-veggen og
  sideskjermene. Lydsporet skannes når videoen lastes (ca. 0,5 s, huskes i nettleseren): slag med styrke,
  tempo per låt (aftermovien har tre: ca. 120, 128 og 103 BPM), takter, lydstyrke, kraftige partier og dropp.
  Under avspillingen leses alt av på videoens tid, så publikum hopper på slaget, lysene blinker på bassen,
  strobe på starten av de kraftige partiene, og CO2 går på droppene. Bildet leses også mens det
  spilles: den mest fargerike fargen i videoen styrer lyset, og klipp gir nytt lysmønster. Laserpartiene i
  aftermovien (16–18 s og 37–40 s) er lest av bildene og ligger i `src/data/aftermovie.json`. Videoen må ligge som fil (en
  YouTube-video kan ikke brukes som tekstur, og lyden i en innebygd spiller kan ikke analyseres): velg fila
  med «Aftermovie …», dra den inn i vinduet, eller legg den som `public/aftermovie.mp4` (lastes da av seg
  selv). Videoen ligger i git (`public/aftermovie.mp4`, 12 MB), så den spilles av overalt prosjektet kjører.
  «Til Samfundet» på kortet (eller en kamerastasjon) går tilbake.
  **Snitt gjennom hele bygget:** slideren (eller etasjeknappene) skjærer hele bygget ovenfra og viser
  etasjeskillere og alle lokalene, men ikke bakrommene (bryggeri, kontorer, lager o.l.). Klikk på
  rundbygget for å gå inn i Storsalen.
  **Ytelse:** interiørene tegnes bare når de vises, lysene inne bare i Storsal-modus (så lysoppsettet ute
  er det samme om bygget er lukket eller åpent), små deler slås sammen per materiale (`src/scene/merge.ts`),
  snittet bruker alltid de samme fem klippeplanene, og alle shaderne varmes opp mens siden laster.
- **Storsalen:** detaljert interiør med kamerastasjoner (Galleriet, Sidegalleriet, Gulvet, Scenen,
  Rundhallen, Gangen): fire amfiblokker med oppslåtte teaterstoler og bord på stolper foran første rad,
  og en line array på hver side av portalen (samme modell som i Dødens dal, i 65 % størrelse).
  Under salen ligger **Rundhallen** (`src/scene/rundhallen.ts`, teksturer i `rundhallenTex.ts`): én etasje
  (ca. 3,9 m), innredet etter bilde: tolv mørke søyler med egyptiske kapiteler, ringbjelke med hvit
  muralfrise rundt en høyere takkasse, sylinderformet lysekrone av gulgrønne lysfibrer, mørkt terrazzogulv
  med stor stjerne, bar med treslåfront (banner og lysvegg bak), garderobe med turkise paneler, ståbord,
  sorte sofaer og TV over trappeåpningen. Under den ligger **Bodegaen** (GB-Plan1) med buet bar.
  Hovedinngangen ligger nær gatenivå (ca. 1,1 m under Rundhallen): fra vindfanget går en trapp opp til
  åpningen i ringveggen. Kameraet kan stå i Rundhallen (stasjonen «Rundhallen»). I ytterringen går de to lange,
  buede trappene (nordvest og sørvest) opp til foajeen ved salinngangen. Synlig når bygget åpnes.
  Mot øst går **Gangen** (`src/scene/gangen.ts`, stasjonen «Gangen»): flatt ut av Rundhallen og så en lang,
  slak trapp (13 dype trinn med grå og beige ruter) mellom bakbelyste glassvegger med figurer, opp til en
  grønn dør inn mot Origo på +2,0.
- **Plan 1 i fløyen** (`src/scene/wingInterior.ts`, vises når bygget snittes): Origo (Daglighallen på
  tegningene) med sittegrupper, sofaer og bar, Edgar Pub med U-formet bar og bord, og bryggeriet, kontorer,
  lager, UD og trapperom. Vegger, gulvsoner og møblene i Origo er hentet ut av NB plan 1 med
  `tools/extract_wing1.py`.
- **Panelet** (`src/ui/panel.ts`): øverst velges stedet, Samfundet eller Dødens dal (to kort med hver sin
  farge: rødt og lilla). Samfundet har «Utsiden» og «Inne i Storsalen», lokalene, kamera og snitt under
  «Avansert». Dødens dal har fakta om teltet, konserten (start/stopp, aftermovie, cinematic, pyro) og
  kameravinkler. Dag/kveld nederst, og panelet kan skjules (‹) for presentasjon og hentes fram med «Meny».
- **Omvisning** (`src/scene/tour.ts`, knappen under stedskortene): svart bilde som toner opp med tittelen
  «Studentersamfundet», kameraet sirkler rundt bygget, tar av som en drone over taket og flyr i full fart
  til Dødens dal, under lysslyngene på plassen og inn gjennom den midterste porten. Aftermovien går fra
  start (dempet langt unna, høyere og klarere jo nærmere), og tidslinjen følger videoens tid, så dronen
  kommer inn i teltet akkurat på et dropp (ca. 25,6 s), med pyro, CO2 og blindere. Deretter tar cinematic
  over i fullskjerm. Klikk i bildet eller Esc avbryter.
  Etasjeplan-visningen er tatt ut av panelet (koden ligger igjen, men vises ikke).

### Storsalen – kilder og forbehold

Modellen er bygget i kode (`src/scene/storsalen.ts`), samme grep som Abela-modellen.

| Del | Kilde |
|---|---|
| Radius 11,5 m; åtte midtganger (ca. 17°, 41°, 128°, 154°, 206°, 253°, 283°, 327°); hovedinngangen i vest med seks buede trinn ned fra gulvet til en gang under det tekniske båset; galleriet rundt bak søylene (mellom salveggen og ytterveggen, med monogramvinduene); scenekant som bue (r ≈ 9 m) mellom sidetårnene; sidevegger som snevrer inn mot en portal på ca. 8,6 m; scenerom x −4,0…8,8 med bakvegg ved z ≈ 19,7; tolv søyler på galleriet (ca. 21° mellomrom) | GB-tegningene for plan 2 og 3 (kalibrert) |
| Amfi opp til galleriet (ca. 3,3 m), søyler, frise (6,1–6,8 m), tak (7–11 m) | Originalsnittet (side 8 i Eggen-presentasjonen) og sidesnittet |
| Farger og detaljer: stripete tak, meanderfrise, røde søyler og stoler, marineblå brystninger, parkett, blå paneler, rigg | Bilder av salen |
| Antall stolrader (5), sceneskjørt 1,0 m, rigghøyder, kafébord | Anslått fra bildene |

Eksteriøret er stilisert etter bilder: vindusantall, paviljonger, arkadens lengde og nybyggets
ornamenter er anslått, mens høydene er fra snittet. Når bygget åpnes, vises bare Storsalen innredet;
de andre rommene er tomme etasjeskillere til de blir modellert.

## Struktur

| Fil | Hva |
|---|---|
| `src/data/types.ts` | Dataformatet: etasjer → rom (polygoner) + synlighetsflater |
| `src/data/building.json` | Bygningsdataene, skrevet av editoren |
| `src/data/drawings.json` | Kalibrering for hver plantegning (kun brukt av editoren) |
| `src/editor/` | Romplan-editoren (kun dev) |
| `vite.config.ts` | Dev-API som serverer tegningene og lagrer data |
| `src/scene/storsalen.ts` | Storsalen-interiøret |
| `src/scene/exterior.ts` | Grovt eksteriør fra `massing` i building.json |
| `src/scene/textures.ts` | Canvas-teksturer (parkett, takstriper, frise, sceneskjørt, logo-plassholder …) |
| `src/scene/look.ts`, `signs.ts` | Lys/miljø og monterte logo-flater |
| `src/scene/skybeams.ts` | To skybeams på taket som lyser opp himmelen om kvelden |
| `src/scene/concert.ts`, `aftermovie.ts`, `musicScan.ts`, `cinematic.ts`, `beams.ts` | Konsertmodus og aftermovie i Dødens dal; felles stråle-materiale (også skybeams) |
| `src/scene/tour.ts` | Omvisningen: tittel, sirkel rundt Samfundet, drone inn i teltet på droppet |
| `src/scene/lineArray.ts` | Line arrays (kasser i J-kurve under bumper, i kjettinger), brukt i Dødens dal og Storsalen |
| `src/scene/extrude.ts` | Etasjeplan-visningen: gulvplater og lave vegger fra romplanene |
| `src/ui/panel.ts` | Etasjevalg, eksplodert visning, infopanel |
| `src/main.ts` | Scene, kamera, lys, interaksjon, animasjon |

Prinsipp: **all bygningskunnskap ligger i data**, ikke i koden. Når salgsgruppa vil
endre en synlighetsflate eller pris, skal det bare være å redigere data.

## Veikart

1. **Grunnmur (ferdig)** – pipeline fra polygon → 3D, etasjevalg, eksplodert visning, klikk for info.
2. **Ekte romplaner** – romplan-editor (ferdig), alle 12 tegninger kalibrert (se kalibreringsloggen i docs/romplaner.md). Neste: etasjehøyder fra snittegningene, og tegne inn rommene.
3. **Resten av etasjene** + trapper/åpninger mellom etasjer.
4. **Synlighet (startet)** – lista «Synlighet» i panelet viser stedene fra produktarkene for UKA-27
   (`src/data/synlighet.ts`, bilder i `public/synlighet/`), med bilde, kort tekst og lokalet eller
   kameravinkelen i modellen. Med vilje uten priser. **Neste:** merke flatene som mangler i modellen
   (Vollan, Tyskland-trappen, de fem rotundene, Storsal-barene, toalettene og kransen),
   og plassere de fem stedene i Dødens dal nøyaktig (skiltet ved utgangen og gjerdet ved urinalene finnes ikke i modellen).
5. **Salgsfunksjoner** – filtrer på type/pris, "pakker" som lyser opp flere flater, kamera-turer til hver flate, delbar lenke til en flate.
6. **Polish** – dører/vinduer, enkle møbler/scener, fasade, etiketter i 3D, mobil.
7. **Publisering** – statisk bygg (`npm run build`), host på f.eks. GitHub Pages / Netlify.
