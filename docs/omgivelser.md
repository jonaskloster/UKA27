# Omgivelser: byen rundt Samfundet og Dødens dal

`public/kontekst/omgivelser.glb` (12,6 MB) inneholder byen rundt Samfundet og Dødens dal i **prosjektets
koordinater**, i lys, stilisert stil: hvite bygg, terreng med en malt tekstur (samme grunnfarge som
prosjektets eget terreng, grønne parker og skog, svak skygge i hjørner), et veinett fra OpenStreetMap,
en blank vannflate i Nidelva, og Nidarosdomen, Elgeseter bru, Gamle Bybro og Høgskolebrua. Lages av
`tools/bygg_omgivelser.py`, med `tools/landemerker.py` (domen og bruene), `tools/natur.py` (fargene),
`tools/realisme.py` (teksturen) og `tools/veier.py` (veinettet). Kommandoen står under «Lage fila på nytt»
(med `--realistisk --veinett --hvite-bygg`).

| Mesh | Innhold | Trekanter |
|---|---|---|
| `omgivelser_terreng` | Terreng, 4 m rutenett, med hull der prosjektets eget terreng ligger. Tekstur 2048² (ca. 0,7 m per piksel) | 242 900 |
| `omgivelser_veier` | Gater, gang-/sykkelveier og fotgjengeroverganger (hvite striper), glattet og draperet 8–27 cm over terrenget, med runde kryss, delt opp hver 3. m på tvers så de følger bakken (`tools/veier.py`, `src/scene/kartVeier.ts`) | 245 000 |
| `omgivelser_vann` | Flat vannflate på kote 0,3 i Nidelva, materialet `vann` (dyp blågrønn, blank) | 2 |
| `omgivelser_bygg` | Bygg fra bymodellen fra 2014, hvite | 106 000 |
| `omgivelser_bygg_midtby` | Midtbyen nord for Elgeseter bru, fra bymodellens ravnkloa-fil, hvite (`tools/legg_til_midtby.py`) | 24 700 |
| `omgivelser_nidarosdomen` | Nidarosdomen fra 161 OSM-deler, med lyse steinvegger og grønne kobbertak | 3 800 |
| `omgivelser_bruer` | Gamle Bybro (detaljert modell fra NTNU), Elgeseter bru og Høgskolebrua (fra OSM) | 27 100 |

I appen gjør `prepareMapRoads` (`src/scene/kartVeier.ts`) veiene klare: de skyves fram i dybden
(`polygonOffset`, så de ikke flimrer mot bakken) og kaster ikke skygge.
Prosjektet tegner ingen gater eller gatelys selv.
Kryss står fast når svingene glattes, så veiene møtes nøyaktig. Fortau som ligger delvis under en kjørebane, skyves ut
ved siden av den, og gangveier tas bort der de krysser under en kjørebane. I hullet rundt Samfundet ligger
veiene på prosjektets eget terreng, og veier merket `bridge` i OSM legges på dekket til Elgeseter bru og
Høgskolebrua (Gamle Bybro fra monumentfila har ingen vei på dekket). Solskyggene tegnes av three.js; ingen skygge er bakt inn.
Trærne i Elgeseterparken og Høgskoleparken (ca. 180) legges til av `src/scene/parkTraer.ts` (posisjoner fra laserdataene i
`src/data/parkTraer.ts`). Forrige,
enklere versjon (5,3 MB, farger per terrengpunkt i stedet for tekstur) lages uten `--realistisk`.

Alle unntatt terrenget mangler normaler, så three.js tegner dem med flat skyggelegging (skarpe kanter).
Utsnittet er x −560…780 og z −400…1080 (ca. 1,3 × 1,5 km). Sju tegnekall til sammen.

Fila er komprimert med `KHR_mesh_quantization`, som GLTFLoader leser uten ekstra dekoder: posisjoner som
int16 (ca. 2 cm oppløsning), normaler som int8 og indekser som uint16. Terrenget og byggene er derfor
delt i to biter hver (`omgivelser_terreng_1` og `_2` under gruppen `omgivelser_terreng`, og det samme for
byggene). Skala og forskyvning ligger i nodene: bruk `gltf.scene` som den er. Hvis dere tar geometrien ut
av scenen, kjør `geometry.applyMatrix4(mesh.matrixWorld)` først.

Fargene ligger som vertex-farger (`COLOR_0`), så materialene `terreng` og `farget` er hvite og tar fargen
fra punktene.

### Fargene
Fargene står øverst i `tools/natur.py` (sRGB): `BASE` (terreng, samme som `#cfcac0` i `exterior.ts`, så skjøten
mot prosjektets terreng ikke synes), `GRASS`, `WOOD`, `WATER` og `COPPER` (kobbertakene på domen). Bygg fra bymodellen og bruene er hvite.

- **Vann:** OSM-vannflatene (Nidelva), og alt der Kartverkets terreng ligger under kote 0,7.
- **Gress:** parker, hager, plener, idrettsbaner, kirkegårder og enger i OSM.
- **Skog og kratt:** `natural=wood`, `natural=scrub`, `landuse=forest`.

## Testvariant: `omgivelser_realistisk.glb`

Samme innhold med mer detalj (12,8 MB, 11 tegnekall). Bytt filnavn i innlastingen for å bruke den. Den er
laget for å vises med ekte skygger fra three.js (som kan slås av), så ingen solskygge er bakt inn.

- **Terrengtekstur** 2048 × 2048 (ca. 0,7 m per piksel, malt i dobbel oppløsning for glatte kanter):
  gress, skog og elvebunn uten trappete 4 m-ruter, og svak skygge i hjørner og trange gater (ambient
  occlusion). Ca. 16 MB skjermkortminne.
- **Veinett som egen mesh** (`omgivelser_veier`, materialet `vei`, ca. 146 000 trekanter): gater og
  gang-/sykkelveier fra OSM, glattet (Chaikin) og draperet over terrengnettet 9–14 cm over bakken, med
  runde ender og kryss. Skarpe kanter uansett hvor nær kameraet er. Gi materialet `polygonOffset`
  (faktor og enheter −2) så veiene aldri flimrer mot terrenget, og la dem bare motta skygge.
- **Vannflate i Nidelva** (`omgivelser_vann`): ett flatt rektangel i dyp blågrønn (materialet `vann`) på
  kote 0,3. Elvebreddene stikker opp gjennom den. I appen bør materialet byttes til et blankt
  `MeshPhysicalMaterial` (ruhet 0,08, clearcoat 0,6) med krusninger i normalen (seks bølger fra skrå
  retninger som beveger seg, svakere på avstand); se `waterMaterial` i testvisningen `kart.html`. Det
  speiler himmelen når scenen har `scene.environment` (himmelen fra `makeEnvironments` i `look.ts`).
- **Skygger:** byggene, Nidarosdomen og bruene kaster skygge (`castShadow`), terreng og veier mottar.
  Sola i testvisningen har et skyggekart på 4096² over hele kartet (±780 m). Med `--bakt-solskygge`
  bakes skyggen inn i teksturen i stedet (for visning uten skyggekart).
- **Tak og vegger i hver sin tone:** takene er lys kjølig grå, veggene nesten hvite. Hvert bygg har også
  et tilfeldig tall og et tak-flagg i attributtet `_BYGG` (brukes ikke ennå).

Tonene og solretningen står i `tools/realisme.py`, veinettet i `tools/veier.py`. Lages med
`--realistisk --veinett --veier veier.json --gangveier gangveier.json` (valgfritt `--tekstur 1024` for
mindre fil). Uten `--veinett` males veiene i teksturen. Med `--dom dom2m.tif --traer-json
public/kontekst/traer.json` skrives trærne fra laserdataene (x, bakke-y, z, høyde, kroneradius; ca. 2100
stk.) til en egen fil. Veiene hentes slik:

```bash
curl -A kartbygger/1.0 -o gangveier.json --data-urlencode 'data=[out:json][timeout:170];way["highway"~"^(footway|cycleway|path|steps|track|bridleway)$"](63.4135,10.3825,63.4310,10.4222);out geom tags;' https://overpass-api.de/api/interpreter
curl -o veier.json --data-urlencode 'data=[out:json][timeout:170];way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|pedestrian|service|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link)$"](63.4135,10.3825,63.4310,10.4222);out geom tags;' https://overpass-api.de/api/interpreter
```

## Koordinater

Samme som i resten av modellen: +x «nord», +z «øst», +y opp, meter, origo i Storsalens sentrum, y = 0 i
kote 17,7 (NN2000).

- Prosjektets origo ligger i UTM32 (EUREF89) Ø 569 639,79, N 7 033 423,46.
- **Prosjektets +x peker 20,0° øst for kartnord** (21,25° øst for sann nord). «Nord» i modellen er altså
  nordnordøst. Det har betydning for solretning og himmelretninger i teksten.
- Funnet ved å tilpasse fotavtrykkene i `building.json` (fløyen, glasstårnet og rundbygget) til Samfundets
  omriss i OpenStreetMap: median avvik 0,6 m. Rundbygget i bymodellen fra 2014 stemmer også.
- Fra UTM til prosjekt: `dE = E − 569639.79`, `dN = N − 7033423.46`, `x = 0.3420·dE + 0.9397·dN`,
  `z = 0.9397·dE − 0.3420·dN`.

| Sted | x | z | Bakke |
|---|---|---|---|
| Dødens dal (fotballbanen i dalbunnen) | −144 | 670 | y 17,4 (kote 35,1) |
| Nidarosdomen | 451…523 | −150…−48 | y −4,1 (kote 13,6) |
| Elgeseter bru | 25…223 | −165…−44 | |
| Gamle Bybro | 697…718 | 10…105 | |

I dag bygges Dødens dal ved `SITE.origin` [0, 25] i `dodensDal.ts`, med egen bakke (`groundY`). For å vise
begge stedene samtidig må teltet flyttes dit og bakken hentes fra terrenget.

## Slik legges den inn

```ts
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const gltf = await new GLTFLoader().loadAsync('/kontekst/omgivelser.glb');
gltf.scene.traverse((o) => {
  if (!(o as THREE.Mesh).isMesh) return;
  const m = o as THREE.Mesh;
  m.receiveShadow = true;
  m.castShadow = !m.name.startsWith('omgivelser_terreng');
});
scene.add(gltf.scene);
```

- **Prosjektets terreng må krympes til hullet:** `terrainMesh(height, mat, 128)` i `exterior.ts`
  (x −64…64, z −44…84: Samfundet, forplassen og Elgeseter gate). Med dagens 320 m ville det overlappet
  glb-terrenget og dekket elva.
- **Elgeseter gate og fortauet** (`flat(200, 16, 0, -32, …)` og `flat(200, 5, 0, -21.5, …)`) må kortes ned
  til 128 m, ellers stikker de utenfor hullet der glb-terrenget har en annen høyde. Kanten av glb-terrenget har nøyaktig `terrainHeight()` og
  glir over til Kartverkets terreng over 25 m, så skjøten blir sømløs.
- **Elgeseter gate:** Den sørlige enden av Elgeseter bru ligger ved x ≈ 25–36, z ≈ −44…−66, altså 5–25 m
  vest for prosjektets Elgeseter gate-flate (z −40…−24), og brua går skrått mot −z nordover. Gateflaten
  går rett langs x helt til x = 100, så den bør stoppe ved brua eller dreie inn mot den. Det er også verdt
  å sjekke om gata ligger riktig i z.
- Kameraets `far` (800) må opp til ca. 2500, og tåka kan skjule kanten av utsnittet.
- Materialene er hvite og matte (`terreng_hvit`, `bygg_hvit`). Bytt dem gjerne ut i `traverse`, for
  eksempel for å fremheve domen.

## Kilder og navngivelse

Lisensene krever kildeangivelse i appen, for eksempel i en infoboks:

> Omgivelser: Digital 3D-bymodell Trondheim © Trondheim kommune (NLOD), via NTNU PyGemini.
> Nidarosdomen, bruer, grøntområder og vann: © OpenStreetMap-bidragsytere (ODbL).
> Terreng: © Kartverket (CC BY 4.0).

## Forbehold

- **Midtbyen** finnes ikke i `Trondheim_buildings_inner.fbx`; den ligger i `Trondheim_buildings_ravnkloa.fbx` fra
  samme sted. `tools/legg_til_midtby.py` legger den inn etterpå som `omgivelser_bygg_midtby` og endrer ikke resten
  av fila. Bygg som overlapper noe som allerede står i kartet (bygg, OSM-domen, bruene), hoppes over, så domen og
  kanten mot inner-fila ikke blir doble. Bunnen senkes 1 m under kartets eget terreng. Nordre Midtbyen (Torvet og
  nordover, x > 780) ligger utenfor utsnittet.
- Byggene er fra **2014**. Det som er bygget eller revet senere, er ikke med.
- Samfundets egen versjon i bymodellen er fjernet: alt innenfor fotavtrykkene i `building.json` + 4 m.
- **Nybygget-tomta:** Laserdataene fra 2022 viser en 5–7 m dyp byggegrop der. Derfor brukes prosjektets
  eget terreng nærmest Samfundet.
- Kartverkets terreng ligger ca. 1 m lavere enn `terrain.ts` langs Elgeseter gate (kote ca. 14,8 mot 15,7).
  Overgangssonen tar opp forskjellen.
- **Nidarosdomen** er så god som OSM-delene: tak er laget som saltak, pulttak, pyramider og ett løktak,
  uten detaljer i fasadene. Spiret er 82 m i OSM. Hele domen står på én bakkehøyde (medianen rundt omrisset).
- **Elgeseter bru** er laget fra omrisset av brudekket: dekke (1,4 m), rekkverk og søyler. Søylene er satt
  jevnt (ca. hver 33. m) der det er klaring under, fordi den virkelige plasseringen ikke er registrert.
  Brubanen går rett mellom bakken ved de to endene.
- **Gamle Bybro** er NTNUs detaljerte modell, med portalene. Den står for 26 600 av trekantene.
- **Elva** er en flat flate på kote 0 (y −17,7) med lyseblå farge.
- Bunnen av byggene fra bymodellen er senket 1 m under terrenget, så ingenting svever.

## Lage fila på nytt

Bare standardbiblioteket i Python. Inndata (lastes ned først, hver til sin egen mappe):

1. Bymodellen og monumentene fra <https://www.itk.ntnu.no/milliampere-data/gemini/3d_models/Trondheim/>:
   `Trondheim_buildings_inner.fbx` (94 MB) og `Trondheim_monuments.fbx` (1,6 MB).
2. Terreng fra Kartverket som GeoTIFF med 2 m rutenett:

```bash
curl -o dtm.tif "https://wcs.geonorge.no/skwms1/wcs.hoyde-dtm-nhm-25832?service=WCS&version=1.0.0&request=GetCoverage&coverage=nhm_dtm_topo_25832&crs=EPSG:25832&bbox=569050,7032500,570950,7034320&width=950&height=910&format=GeoTIFF"
```

3. Nidarosdomen og bruomrissene fra OpenStreetMap (Overpass):

```bash
curl -o landemerker.json --data-urlencode 'data=[out:json][timeout:60];(way(417245741);way["building:part"](around:90,63.42686,10.39686);way(301227950);way(342168270);way(1377574851););out geom tags;' https://overpass-api.de/api/interpreter
```

4. Grøntområder og vann fra OpenStreetMap (Overpass, ca. 4,5 MB):

```bash
curl -o natur.json --data-urlencode 'data=[out:json][timeout:170];(way["leisure"~"^(park|garden|pitch|playground|golf_course|nature_reserve)$"](63.4135,10.3825,63.4310,10.4222);relation["leisure"~"^(park|garden)$"](63.4135,10.3825,63.4310,10.4222);way["landuse"~"^(grass|meadow|forest|cemetery|recreation_ground|village_green|allotments|orchard)$"](63.4135,10.3825,63.4310,10.4222);relation["landuse"~"^(grass|meadow|forest|cemetery|recreation_ground)$"](63.4135,10.3825,63.4310,10.4222);way["natural"~"^(wood|scrub|grassland|heath|water)$"](63.4135,10.3825,63.4310,10.4222);relation["natural"~"^(wood|scrub|grassland|water)$"](63.4135,10.3825,63.4310,10.4222);way["waterway"="riverbank"](63.4135,10.3825,63.4310,10.4222);way["building"](63.4135,10.3825,63.4310,10.4222);node["natural"="tree"](63.4135,10.3825,63.4310,10.4222););out geom;' https://overpass-api.de/api/interpreter
```

```bash
python3 tools/bygg_omgivelser.py Trondheim_buildings_inner.fbx dtm.tif public/kontekst/omgivelser.glb --monumenter Trondheim_monuments.fbx --osm landemerker.json --natur natur.json
```

Legg så til Midtbyen (`Trondheim_buildings_ravnkloa.fbx`, 12 MB, fra samme NTNU-mappe som bymodellen):

```bash
python3 tools/legg_til_midtby.py Trondheim_buildings_ravnkloa.fbx public/kontekst/omgivelser.glb
```

Skriptet leser `src/data/building.json` (hva som skal fjernes) og `ALONG`-tabellen i `src/scene/terrain.ts`
(kanten av hullet). Det stopper hvis `terrainHeight()` er endret på en måte det ikke kjenner igjen.

Trær er tatt ut. `--dom` (Kartverkets overflatemodell) finner fortsatt trær i laserdataene hvis de skal
prøves igjen i en annen stil; formen lages i `tools/natur.py`.
