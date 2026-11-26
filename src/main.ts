import * as THREE from 'three';
import { inject } from '@vercel/analytics';
inject();
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { building } from './data/building';
import { buildBuilding, type FloorObject } from './scene/extrude';
import { buildStorsalen, SAL } from './scene/storsalen';
import { RUNDHALL } from './scene/rundhallen';
import { GANG, gangFloorLocal, gangToLocal, gangToWorld, localToGang } from './scene/gangen';
import { VENUES, KIND_COLOR, KIND_LABEL, KIND_SINGLE, type VenueDef } from './data/venues';
import { SYNLIGHET, type SynDef } from './data/synlighet';
import { roomElevation, type Point2, type VisibilitySpot } from './data/types';
import { buildExterior, buildSlabs } from './scene/exterior';
import { buildDodensDal, dalToWorld, worldToDal, SITE } from './scene/dodensDal';
const tmpLocal = new THREE.Vector3();
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Aftermovie } from './scene/aftermovie';
import { Fireworks } from './scene/fireworks';
import { createFyrverkeriLyd } from './scene/fyrverkeriLyd';
import { buildStorsalKonsert } from './scene/storsalKonsert';
import { buildRevyer, REVYER } from './scene/revy';
import { buildMimre, MIMRE, MIMRE_VIEWS } from './scene/mimre';
import { createWalk } from './scene/walk';
import { buildLysbord, PRESETS } from './scene/lysbord';
import { createLightDeskUI } from './ui/lightDesk';
import { createHandControl } from './ui/handControl';
import { buildTyven } from './scene/tyven';
import { createMusicCard, createTyvHud } from './ui/tyvSpill';
import { prepareMapRoads, texturePlate } from './scene/kartVeier';
import { buildParkTrees } from './scene/parkTraer';
import { createCinematic } from './scene/cinematic';
import { SAL_CINE } from './scene/storsalCine';
import { createTour } from './scene/tour';
import { buildSigns } from './scene/signs';
import { buildSkybeams } from './scene/skybeams';
import { terrainHeight } from './scene/terrain';
import { addSamfundetsBygg } from './scene/samfundetsBygg';
import { TRAFON } from './scene/trafon';
import { configureRenderer, makeEnvironments, outdoorLights } from './scene/look';
import { createUI, type Mode } from './ui/panel';
import { createFeedback } from './ui/feedback';
import { createVisning } from './ui/visning';
import type { NlView } from './ui/naringsliv';
import { createHvaErUka } from './scene/hvaErUka';
import type { HistStop } from './data/historie';
import './style.css';

// --- Grunnoppsett ---------------------------------------------------------
const app = document.getElementById('app')!;
// alfa: lerretet i Mimrestund er et hull i bildet der YouTube-spilleren ligger bak (se mimre.ts)
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
configureRenderer(renderer);
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 2500); // langt nok til kanten av kartet over omgivelsene
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
const envs = makeEnvironments(renderer);

// --- Innhold --------------------------------------------------------------
const floor2 = building.floors.find((f) => f.id === '2');
const salRoom = floor2?.rooms.find((r) => r.id === 'storsalen');
const salCenter = new THREE.Vector3(0, floor2?.elevation ?? 0, 0);
if (salRoom) {
  const n = salRoom.outline.length;
  salCenter.x = salRoom.outline.reduce((a, p) => a + p[0], 0) / n;
  salCenter.z = salRoom.outline.reduce((a, p) => a + p[1], 0) / n;
}
const sal = buildStorsalen();
sal.group.position.copy(salCenter);
scene.add(sal.group);
sal.group.updateMatrixWorld(true);
// konsertmodus i Storsalen (se storsalKonsert.ts): ligger i «salen», så den bare vises når salen vises
const salKonsert = buildStorsalKonsert(sal.rig, sal.group.getObjectByName('storsalen-lys') ?? null, sal.stations);
sal.group.getObjectByName('salen')!.add(salKonsert.group);
// UKErevyene (se revy.ts): kulissene fra tidligere UKEr, lagt oppå scenen
const revy = buildRevyer(sal.rig);
sal.group.getObjectByName('salen')!.add(revy.group);
// Mimrestund (se mimre.ts): stua på gulvet og filmvisningen av revyen. YouTube-laget ligger bak canvas.
const mimre = buildMimre(sal.rig);
sal.group.getObjectByName('salen')!.add(mimre.group);
app.insertBefore(mimre.cssElement, renderer.domElement);
// lysbordet på teknikkplassen (se lysbord.ts): eier salslyset; Mimrestund demper gjennom det
const lysbord = buildLysbord(sal.rig, sal.group.getObjectByName('storsalen-lys') ?? null);
sal.group.getObjectByName('salen')!.add(lysbord.group);
lysbord.setStage(revy.group);
const syncDesk = () => deskUI.setState({ preset: lysbord.preset, master: lysbord.master, follow: lysbord.follow, disco: lysbord.disco, hand: hand.active, game: !!tyvGame });

// --- Minispillet «Fang Kirsebærtyven» (se tyven.ts): startes fra lysbordet ---
/** Musikken (YouTube). Ved ca. 3,5 s kommer lyden av at lyset skrus av: da går salen i blackout. */
const TYV_MUSIC = 'HhHwnrlZRus';
const TYV_BLACKOUT_AT = 3.5;
const tyven = buildTyven();
sal.group.getObjectByName('salen')!.add(tyven.group);
const music = createMusicCard();
const tyvHud = createTyvHud({ onStop: () => stopTyv(), onAgain: () => startTyv() });
let tyvGame: { t: number; dark: boolean } | null = null;
tyven.onScore = (_s, bonus) => tyvHud.caught(bonus);
function startTyv() {
  if (mode !== 'storsalen' || !revy.current) return;
  if (mimre.playing) mimre.stop();
  tyvHud.hideEnd();
  lysbord.setFollow(true);
  music.play(TYV_MUSIC);
  tyvGame = { t: 0, dark: false };
  tyven.stop();
  // alt spillet viser bygges på grafikkortet nå (mens inspisienten roper «stå by»), så det ikke hakker
  // første gang tyven, konfettien eller følgespoten vises
  for (const t of tyven.textures) renderer.initTexture(t);
  tyven.warm(true);
  lysbord.warm(true);
  renderer.compile(scene, camera);
  tyven.warm(false);
  lysbord.warm(false);
  tyvHud.set(0, 60);
  tyvHud.show(true);
  tyvHud.cue('Stå by lys …', 3200);
  deskUI.close(); // se salen (panelet åpnes igjen med E)
  syncDesk();
}
function stopTyv(finished = false) {
  if (!tyvGame) return;
  const score = tyven.score;
  tyvGame = null;
  tyven.stop();
  music.stop();
  lysbord.setPreset('normal');
  tyvHud.show(false);
  if (finished) tyvHud.finish(score);
  syncDesk();
}
// håndstyring av følgespoten med webkameraet (ui/handControl.ts)
const hand = createHandControl(() => setHand(false));
function setHand(on: boolean) {
  if (on) {
    lysbord.setFollow(true);
    void hand.start();
  } else {
    hand.stop();
    lysbord.setIris(0.5);
  }
  syncDesk();
}
/** Retningen til følgespoten da hånden tok tak (yaw/pitch i verden). */
const handBase = { yaw: 0, pitch: 0 };
const handDir = new THREE.Vector3();
const handPos = new THREE.Vector3();
const deskUI = createLightDeskUI({
  presets: PRESETS,
  onPreset: (id) => (lysbord.setPreset(id), syncDesk()),
  onMaster: (v) => (lysbord.setMaster(v), syncDesk()),
  onFollow: (on) => (lysbord.setFollow(on), !on && hand.active ? setHand(false) : syncDesk()),
  onHand: (on) => setHand(on),
  onGame: () => (tyvGame ? stopTyv() : startTyv()),
  onDisco: (on) => (lysbord.setDisco(on), syncDesk()),
  onBlinder: (down) => lysbord.blinder(down),
});
syncDesk();
const deskStand = new THREE.Vector3();
const deskAim = new THREE.Vector3();
const deskRay = new THREE.Vector3();
// gå rundt i salen (førsteperson, se walk.ts): kollisjon mot alt synlig i salen utenom teppet som animeres
const walk = createWalk({
  camera,
  dom: renderer.domElement,
  root: () => sal.group.getObjectByName('salen')!,
  skip: (o) => o.name === 'mimre-teppe' || o.name === 'lysbord' || o.name === 'tyven', // lysbordets lamper og discokula er ikke i veien
});

const exterior = buildExterior(building);
scene.add(exterior.group);
const slabs = buildSlabs(building, [salCenter.x, salCenter.z]);
slabs.visible = false;
scene.add(slabs);
// Dødens dal: eget sted (vises i stedet for Samfundet når det velges i lokalvelgeren)
const dal = buildDodensDal();
scene.add(dal.group);
// Omgivelser: kartet over byen rundt Samfundet og Dødens dal, allerede i prosjektets koordinater
// (docs/omgivelser.md). Lastes i bakgrunnen; UKA-skiltet i Dødens dal settes på kartets bakke.
let surroundings: THREE.Object3D | null = null;
// lasteskjermen (index.html): fremdriften følger kartfila, og skjermen tones ut når kartet er lagt inn
const loader = document.getElementById('laster');
// UKA-logoen fylles nedenfra med en bølgende rød flate; nivået går fra under bokstavene (581) til over (-40)
const loaderLevel = loader?.querySelector<SVGGElement>('.laster-niva');
// Nivået som vises styres av en egen løkke, ikke direkte av fremdriften: det kryper jevnt oppover av
// seg selv (så det ikke står stille mens kartet tolkes, eller hopper til fullt når fila kommer fra
// hurtigbufferen), har en fartsgrense og sakker av inn mot målet. Det går ikke helt opp før alt er
// klart, og skjermen tones først ut når logoen er helt full.
let loadReal = 0;
let loadDone = false;
let loadShown = 0.04;
let loadLast = performance.now();
const loadStart = loadLast;
const setLoading = (frac: number) => {
  loadReal = Math.max(loadReal, Math.min(1, frac));
};
const hideLoading = () => {
  if (!loader || loader.classList.contains('ferdig')) return;
  loader.classList.add('ferdig');
  setTimeout(() => loader.remove(), 700);
};
const finishLoading = () => {
  loadReal = 1;
  loadDone = true;
};
const tickLoading = (now: number) => {
  if (!loader || loader.classList.contains('ferdig')) return;
  // et hakk i hovedtråden (kartet tolkes, shaderne kompileres) gir bare et lite steg etterpå
  const dt = Math.min(0.25, Math.max(0, (now - loadLast) / 1000));
  loadLast = now;
  const t = (now - loadStart) / 1000;
  const creep = 0.88 * (1 - Math.exp(-t / 2.2)); // «falsk» fremdrift som alltid går litt
  const goal = loadDone ? 1 : Math.min(0.94, Math.max(creep, loadReal));
  const speed = loadDone ? 0.5 : 0.28; // høyst så mye av logoen per sekund
  const ease = (goal - loadShown) * (1 - Math.exp(-dt * (loadDone ? 3.2 : 2.2)));
  loadShown += Math.max(0, Math.min(speed * dt, ease));
  if (loadDone && 1 - loadShown < 0.003) loadShown = 1;
  const f = Math.max(0.04, loadShown);
  if (loaderLevel) loaderLevel.style.transform = `translateY(${(581 - 621 * f).toFixed(1)}px)`;
  loader.setAttribute('aria-valuenow', String(Math.round(100 * f)));
  if (loadShown >= 1) {
    setTimeout(hideLoading, 180); // et lite øyeblikk helt full før den tones ut
    return;
  }
  requestAnimationFrame(tickLoading);
};
requestAnimationFrame(tickLoading);
new GLTFLoader()
  .loadAsync('/kontekst/omgivelser.glb', (e) => {
    if (e.total) setLoading(0.9 * (e.loaded / e.total));
  })
  .then((gltf) => {
    setLoading(0.92);
    const ground: THREE.Mesh[] = [];
    gltf.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.receiveShadow = true;
      const isGround = m.name.startsWith('omgivelser_terreng') || m.parent?.name.startsWith('omgivelser_terreng');
      m.castShadow = !isGround;
      if (isGround) ground.push(m);
    });
    gltf.scene.name = 'kart-omgivelser';
    prepareMapRoads(gltf.scene); // kartets veier: fram i dybden, ingen skygge, borte der prosjektet har egne gater
    // prosjektets terreng rundt Samfundet får kartets tekstur (ellers en flat, grå plate)
    texturePlate(exterior.group.getObjectByName('terreng'), gltf.scene, gltf.asset.extras?.utsnitt);
    scene.add(gltf.scene);
    gltf.scene.updateMatrixWorld(true);
    surroundings = gltf.scene;
    const ray = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0);
    const mapHeight = (x: number, z: number) => {
      ray.set(new THREE.Vector3(x, 400, z), down);
      return ray.intersectObjects(ground, false)[0]?.point.y ?? null;
    };
    dal.placeOnGround(mapHeight);
    addSamfundetsBygg(gltf.scene, mapHeight); // Trafon i Høgskoleparken (trafon.ts)
    gltf.scene.add(buildParkTrees(mapHeight)); // trærne i Elgeseterparken og Høgskoleparken (parkTraer.ts)
    applyVisibility();
    // kompiler shaderne før skjermen forsvinner, så første bilde ikke hakker
    setLoading(0.97);
    return renderer.compileAsync(scene, camera).catch(() => {});
  })
  .catch(() => {
    /* uten kartet vises bare Samfundet og teltet */
  })
  .finally(() => {
    finishLoading(); // logoen fylles helt opp, og skjermen tones ut når den er full
  });
const plans = buildBuilding(building);
scene.add(plans.root);
// «Din logo her»-flatene vises ikke lenger (synlighetsflatene står i kortene og i etasjeplanene)
const signs = buildSigns(building);

// bakken er stor; beregn byggets egne grenser uten den
const bldBox = new THREE.Box3().setFromObject(exterior.building);
const bldCenter = bldBox.isEmpty() ? new THREE.Vector3() : bldBox.getCenter(new THREE.Vector3());
const bldSize = bldBox.isEmpty() ? 60 : bldBox.getSize(new THREE.Vector3()).length();
const outLights = outdoorLights(bldCenter, bldSize);
scene.add(outLights);

// --- Snitt: åpne bygget ovenfra -------------------------------------------
// Ett klippeplan: alt over y fjernes. Brukes av snittet gjennom hele bygget, og til å bygge opp et
// valgt lokale nedenfra i røntgenvisningen. Samme plan hele tiden, så shaderne aldri kompileres på nytt.
renderer.localClippingEnabled = true;
const CLIP = [new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e4)];
function setClipY(y: number) {
  CLIP[0].constant = y;
}
const CUT_TOP = bldBox.isEmpty() ? 25 : bldBox.max.y + 0.5;
const CUT_BOTTOM = Math.min(...building.floors.map((f) => Math.min(f.elevation, f.nbElevation ?? Infinity))) + 0.4;
let cutHeight: number | null = null; // null = lukket
/** Historien til UKA: nybygget skjult (før 2024), og huset som vokser opp (0–1, −1 = av). Se histScene. */
const hist = { noNybygg: false, rise: -1, blackout: false, noDal: false };
function clip(root: THREE.Object3D) {
  root.traverse((o) => {
    const cd = (o as THREE.Mesh).customDepthMaterial;
    if (cd) cd.clippingPlanes = CLIP;
    const mm = (o as THREE.Mesh).material;
    if (!mm) return;
    for (const m of Array.isArray(mm) ? mm : [mm]) {
      m.clippingPlanes = CLIP;
      m.clipShadows = true;
    }
  });
}
clip(exterior.building);
clip(slabs);
clip(sal.group);
clip(dal.interior); // bare innsiden: snittet gjennom Samfundet skal ikke fjerne teltet
clip(signs.group);
// to skybeams på det flate taket på gamlebygget (lyser opp himmelen om kvelden). Legges til etter at
// byggets grenser er målt, så de lange strålene ikke teller med.
const sky = buildSkybeams(
  [
    [-0.5, 22],
    [4.5, 22],
  ],
  building.massing?.find((m) => m.id === 'gammelt-bygg')?.ridge ?? 13.2,
);
exterior.group.add(sky.group);
clip(sky.group);
const salHemi = sal.group.getObjectsByProperty('type', 'HemisphereLight')[0];

// --- Interiører per lokale --------------------------------------------------
// Interiørene tegnes bare når de vises (Storsal-modus, snitt eller et valgt lokale), og lysene inne
// bare i Storsal-modus. Ute er lysoppsettet dermed det samme om bygget er lukket eller åpent.
const SAL_PARTS = ['salen', 'rundhallen-hall', 'bodegaen', 'trappene', 'gangen', 'origo-sal'];
const interiors = new Map<string, THREE.Object3D>();
for (const name of SAL_PARTS) {
  const o = sal.group.getObjectByName(name);
  if (o) interiors.set(name, o);
}
for (const name of ['nybygg-plan1', 'origo', 'edgar', 'bakrom', 'klubben', 'knaus', 'selskapssiden', 'knausgangen', 'bakrom2', 'lokale-skala', 'lokale-servering-d', 'lokale-sitatet', 'lokale-vuelie', 'lokale-lyche', 'lokale-strossa']) {
  const o = exterior.group.getObjectByName(name);
  if (o) interiors.set(name, o);
}
interiors.set('dodensdal-inne', dal.interior);
const interiorLights = new Set<THREE.Light>();
for (const root of [sal.group, ...interiors.values()])
  root.traverse((o) => {
    if ((o as THREE.Light).isLight && o !== salHemi) interiorLights.add(o as THREE.Light);
  });
// Lysene i Storsal-modus deles i salen og etasjen under (Rundhallen, Bodegaen, Ryttergangen). Hvert punktlys
// regnes ut for hver piksel uansett hvor det står, så bare lysene på nivået kameraet ser på er på
// (alle 19 samtidig ga ca. 30 ms GPU-tid per bilde på retinaskjerm; salen alene ca. 9 ms).
const salLevelLights = { sal: [] as THREE.Light[], under: [] as THREE.Light[] };
sal.group.getObjectByName('storsalen-lys')?.traverse((o) => {
  if ((o as THREE.Light).isLight) salLevelLights.sal.push(o as THREE.Light);
});
sal.group.getObjectByName('rundhallen')?.traverse((o) => {
  if ((o as THREE.Light).isLight) salLevelLights.under.push(o as THREE.Light);
});
let salUnder: boolean | null = null;
/** Ser kameraet ned i Rundhallen (blikkpunktet under salgulvet)? */
const lookingUnder = () => sal.group.worldToLocal(controls.target.clone()).y < -0.5;
function setSalLevel(under: boolean) {
  salUnder = under;
  for (const l of salLevelLights.sal) l.visible = !under;
  for (const l of salLevelLights.under) l.visible = under;
}
/** Kompilerer shaderne for det andre lysnivået i bakgrunnen, så første bytte ikke hakker. */
function precompileOtherSalLevel() {
  const now = salUnder ?? false;
  setSalLevel(!now);
  void renderer.compileAsync(scene, camera).catch(() => {});
  setSalLevel(now);
}

// --- Lokaler i røntgen --------------------------------------------------------
// Et valgt lokale vises i røntgen: bygget tegnes som vanlig og blekes med et halvgjennomsiktig lag over
// hele bildet; så tømmes dybden og lokalet tegnes oppå med eget interiør, et farget gulv, lysende kanter
// og byggets omriss som tynne linjer. Lokalet bygges opp nedenfra med et lysende skanneplan (klippeplanet)
// og synker ned igjen når det lukkes. Alt som hører til røntgenbildet ligger i lag 1, så det ikke
// tegnes i det vanlige bildet. Ingen materialer endres, så ingen shadere må kompileres på nytt.
const XRAY = 1;
interface Venue {
  def: VenueDef;
  polys: Point2[][];
  floor: number;
  height: number;
  center: THREE.Vector3;
  diag: number;
  hl: THREE.Group;
  hlFill: THREE.MeshBasicMaterial;
  fx: THREE.Group;
  scan: THREE.Group;
  scanMat: THREE.MeshBasicMaterial;
  spots: VisibilitySpot[];
}
const venues = new Map<string, Venue>();
const hlRoot = new THREE.Group();
hlRoot.name = 'lokal-utheving';
scene.add(hlRoot);
const xrayRoot = new THREE.Group();
xrayRoot.name = 'røntgen';
scene.add(xrayRoot);
const toLayer = (o: THREE.Object3D, layer: number) =>
  o.traverse((x) => {
    if (!(x as THREE.Light).isLight) x.layers.set(layer);
  });
for (const def of VENUES) {
  const f = def.footprint;
  let polys: Point2[][] = [];
  let floor = def.floor ?? 0;
  const roomIds: string[] = [];
  if ('circle' in f) {
    const [cx, cz, r] = f.circle;
    polys = [Array.from({ length: 72 }, (_, i) => [cx + r * Math.cos((i / 72) * Math.PI * 2), cz + r * Math.sin((i / 72) * Math.PI * 2)] as Point2)];
  } else if ('rect' in f) {
    const [x0, z0, x1, z1] = f.rect;
    polys = [[[x0, z0], [x1, z0], [x1, z1], [x0, z1]]];
  } else if ('poly' in f) polys = [f.poly];
  else if ('gang' in f) {
    const hw = GANG.width / 2 + 0.2;
    polys = [[gangToWorld(-hw, 11.3), gangToWorld(hw, 11.3), gangToWorld(hw, GANG.sEnd + 0.2), gangToWorld(-hw, GANG.sEnd + 0.2)]];
  } else
    for (const fl of building.floors)
      for (const room of fl.rooms)
        if (f.rooms.includes(room.id)) {
          polys.push(room.outline);
          if (def.floor === undefined) floor = roomElevation(fl, room);
          roomIds.push(room.id);
        }
  if (!polys.length) continue;
  const all = polys.flat();
  const xs = all.map((p) => p[0]);
  const zs = all.map((p) => p[1]);
  const center = new THREE.Vector3((Math.min(...xs) + Math.max(...xs)) / 2, floor, (Math.min(...zs) + Math.max(...zs)) / 2);
  const diag = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
  const height = def.height;
  const color = KIND_COLOR[def.kind];
  const modeled = def.show.length > 0;
  // hover i lista: lysende volum som synes gjennom bygget
  const hl = new THREE.Group();
  hl.visible = false;
  const hlFill = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.16, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
  const hlLine = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95, depthTest: false });
  // røntgen: farget gulv, kanter som bygges opp nedenfra, volum (når lokalet ikke er innredet) og skanneplan
  const fx = new THREE.Group();
  fx.visible = false;
  const plateMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: modeled ? 0.22 : 0.3, depthWrite: false, side: THREE.DoubleSide });
  const edgeMat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, clippingPlanes: CLIP });
  const volMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide, clippingPlanes: CLIP });
  const scanMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const scan = new THREE.Group();
  for (const poly of polys) {
    const shape = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, -z)));
    const vol = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, curveSegments: 1 });
    vol.rotateX(-Math.PI / 2);
    vol.translate(0, floor + 0.05, 0);
    const hv = new THREE.Mesh(vol, hlFill);
    hv.renderOrder = 20;
    const he = new THREE.LineSegments(new THREE.EdgesGeometry(vol, 30), hlLine);
    he.renderOrder = 21;
    hl.add(hv, he);
    const flat = new THREE.ShapeGeometry(shape);
    flat.rotateX(-Math.PI / 2);
    const plate = new THREE.Mesh(flat.clone().translate(0, floor + 0.04, 0), plateMat);
    fx.add(plate, new THREE.LineSegments(new THREE.EdgesGeometry(vol, 30), edgeMat));
    if (!modeled) fx.add(new THREE.Mesh(vol, volMat));
    scan.add(new THREE.Mesh(flat, scanMat));
  }
  fx.add(scan);
  toLayer(fx, XRAY);
  hlRoot.add(hl);
  xrayRoot.add(fx);
  const spots = building.spots.filter((sp) => (def.spotRooms ?? roomIds).includes(sp.roomId));
  venues.set(def.id, { def, polys, floor, height, center, diag, hl, hlFill, fx, scan, scanMat, spots });
}
// byggets omriss som tynne røntgenlinjer (volumene i building.json)
const xrayLines = new THREE.LineBasicMaterial({ color: 0x33404c, transparent: true, opacity: 0, depthWrite: false });
{
  const g = new THREE.Group();
  for (const m of building.massing ?? []) {
    const y0 = Math.max(m.base, -1.2);
    let geo: THREE.BufferGeometry;
    if (m.circle) {
      geo = new THREE.CylinderGeometry(m.circle.radius, m.circle.radius, m.eave - y0, 96, 1, true);
      geo.translate(m.circle.center[0], (m.eave + y0) / 2, m.circle.center[1]);
    } else if (m.outline) {
      geo = new THREE.ExtrudeGeometry(new THREE.Shape(m.outline.map(([x, z]) => new THREE.Vector2(x, -z))), { depth: m.eave - y0, bevelEnabled: false });
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, y0, 0);
    } else continue;
    g.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), xrayLines));
  }
  g.visible = false;
  toLayer(g, XRAY);
  g.name = 'røntgen-omriss';
  xrayRoot.add(g);
}
const xrayOutline = xrayRoot.getObjectByName('røntgen-omriss')!;
// laget som bleker bygget (tegnes over hele bildet mellom de to tegningene)
const overlayScene = new THREE.Scene();
const overlayCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const overlayMat = new THREE.MeshBasicMaterial({ color: 0xe6ebee, transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false });
overlayScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), overlayMat));

let focus: Venue | null = null;
let hoverVenue: Venue | null = null;
/** amount: hvor bleket bygget er (0–1); reveal: hvor langt lokalet er bygget opp (0–1); dir: +1 inn, −1 ut. */
const xr = { amount: 0, target: 0, reveal: 0, dir: 1 };
const shadowFlags = new Map<THREE.Mesh, boolean>();

/**
 * Næringsliv: et sted vises tettere enn i Backstage (lavere snitt under himlingen, bare selve rommet,
 * bygget rundt bleket mer og kameraet nærmere og mer ovenfra), så man ser rett inn i lokalet.
 */
let nlTight = false;
const venueShow = (v: Venue) => (nlTight && v.def.nl?.show) || v.def.show;
/** Snitthøyden over gulvet når lokalet er ferdig bygget opp. */
const venueCut = (v: Venue) => (nlTight && v.def.nl?.cut !== undefined ? v.def.nl.cut : v.height + 0.6);

/** Lokalets interiør og effekter over i røntgenlaget (og uten skygge fra bygget rundt). */
function engageVenue(v: Venue) {
  for (const name of venueShow(v)) {
    const g = interiors.get(name);
    if (!g) continue;
    g.visible = true;
    toLayer(g, XRAY);
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      shadowFlags.set(m, m.receiveShadow);
      m.receiveShadow = false;
    });
  }
  v.fx.visible = true;
  xrayOutline.visible = !v.def.site; // byggets omriss bare på Samfundet
}
function releaseVenue(v: Venue) {
  for (const name of new Set([...v.def.show, ...(v.def.nl?.show ?? [])])) {
    const g = interiors.get(name);
    if (g) toLayer(g, 0);
  }
  for (const [m, r] of shadowFlags) m.receiveShadow = r;
  shadowFlags.clear();
  v.fx.visible = false;
  xrayOutline.visible = false;
}

const NL_EL = 52;
const NL_DIST: [number, number] = [1.0, 14];
function venueView(v: Venue) {
  const target = v.center.clone().setY(v.floor + v.height * 0.4);
  const az = THREE.MathUtils.degToRad(v.def.view?.az ?? 215);
  const el = THREE.MathUtils.degToRad(nlTight ? Math.max(NL_EL, v.def.view?.el ?? 36) : v.def.view?.el ?? 36);
  const dir = new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
  const dist = nlTight ? Math.max(20, Math.min(70, v.diag * NL_DIST[0] + NL_DIST[1])) : Math.max(28, Math.min(95, v.diag * 1.15 + 18));
  if (nlTight) target.setY(v.floor + Math.min(v.height, venueCut(v)) * 0.3);
  return { pos: target.clone().add(dir.multiplyScalar(dist)), target };
}

// --- Steder: Samfundet og Dødens dal ------------------------------------------
type Place = 'samfundet' | 'dodensdal';
let place: Place = 'samfundet';
function setPlace(p: Place) {
  if (p === place) return;
  place = p;
  if (p !== 'dodensdal' && concertOn) {
    concertOn = false;
    setCinematic(false);
    stopMovie();
    dal.concert.setOn(false);
  }
  ui.setConcert(p === 'dodensdal', concertOn);
  ui.setPlace(p);
  ui.setDalView(null);
  ui.showSyn(null); // et åpent synlighetskort hører til stedet vi forlater
  setHoverVenue(null);
  applyVisibility();
  applyLook();
}

// --- Konsertmodus i Dødens dal ----------------------------------------------
let concertOn = false;
/** Kameravinkler i teltet (teltets koordinater): fra publikum, fra scenen og oversikt bakfra. */
const CONCERT_VIEWS: { name: string; v: [number, number, number, number, number, number] }[] = [
  { name: 'Utenfra', v: [-112, 30, -52, -10, 4, 6] },
  { name: 'Fra publikum', v: [-9, 2.8, 2.5, 36, 6.0, 0] },
  { name: 'Fra scenen', v: [37.0, 3.6, 6.5, -20, 1.2, -3] },
  { name: 'Bakerst i teltet', v: [-38, 9.5, 13, 30, 3.5, -2] },
];
// cinematic: kameraet klipper mellom vinkler på takten (se cinematic.ts); avbrytes når brukeren drar
// I Storsalen brukes egne vinkler (storsalCine.ts) i salens lokale koordinater.
const dalCine = createCinematic(dalToWorld);
const salCine = createCinematic((x, y, z, out) => sal.group.localToWorld(out.set(x, y, z)), SAL_CINE);
/** Cinematic-kameraet og takten for konserten som går (Storsalen eller Dødens dal). */
const cineFor = () => (salConcertOn ? { c: salCine, d: salKonsert.drive } : { c: dalCine, d: dal.concert.drive });
let cine = dalCine;
let cineOn = false;
// Opplev UKA, Dødens dal: når man har tatt over kameraet, kan man gi det tilbake til konsertkameraet
const cineBack = document.createElement('button');
cineBack.className = 'cine-back';
cineBack.innerHTML = '▶ Tilbake til showet';
cineBack.title = 'Konsertkameraet klipper mellom vinkler i takt med musikken';
cineBack.onclick = (e) => {
  e.stopPropagation();
  if (droneAvbrutt()) resumeTour(); // avbrutt på vei inn: tilbake til droneshotten
  else setCinematic(true);
};
document.body.appendChild(cineBack);
/** Sjekkes hver frame: ikke under introene (omvisningen, dronen i UKA 100 år, filmen), bare når man har tatt over selv. */
function visCineBack() {
  cineBack.classList.toggle('on', concertOn && !cineOn && !tourOn && !jubState.touring && !film.active && place === 'dodensdal');
}
function setCinematic(on: boolean) {
  on = on && (concertOn || salConcertOn);
  if (cineOn && !on) cine.stop(camera);
  cineOn = on;
  controls.enabled = !on;
  fly.active = false;
  if (on) {
    const f = cineFor();
    cine = f.c;
    cine.start(f.d?.beat ?? 0, camera);
  }
  ui.setCinematic(on);
}
renderer.domElement.addEventListener('pointerdown', () => {
  if (tourOn) stopTour(true);
  if (cineOn) setCinematic(false);
});
function concertView(i: number) {
  setCinematic(false);
  ui.setDalView(i);
  ui.showSyn(null);
  const [x, y, z, tx, ty, tz] = CONCERT_VIEWS[i].v;
  flyTo(dalToWorld(x, y, z), dalToWorld(tx, ty, tz));
}
// aftermovie på skjermene, med lys og publikum i takt med musikken (se aftermovie.ts)
const movie = new Aftermovie();
let movieOn = false;
/** Pyroen holdes inne av aftermovien akkurat nå. */
let moviePyro = false;
movie.video.addEventListener('ended', () => {
  movieOn = false;
  if (salConcertOn) {
    salKonsert.setScreen(null);
    salKonsert.end(); // showlyset slukkes og salslyset kommer på
  }
  dal.concert.setScreen(null);
  dal.concert.end(); // blinderne toner ned, UKA-logoen på skjermene og salslyset på
});
async function startMovie() {
  if (!movie.loaded) {
    // public/aftermovie.mp4 lastes av seg selv hvis den finnes (en videofil kan også dras inn i vinduet)
    const url = '/aftermovie.mp4';
    const ok = await fetch(url, { method: 'HEAD' })
      .then((r) => r.ok && (r.headers.get('content-type') ?? '').startsWith('video'))
      .catch(() => false);
    if (ok) movie.load(url);
  }
  setConcert(true);
  if (!concertOn || !movie.loaded) return; // uten video går konserten likevel
  movieOn = true;
  dal.concert.setScreen(movie.texture);
  movie.video.currentTime = 0;
  await movie.play().catch(() => {});
}
function stopMovie() {
  movie.pause();
  movie.stopCrowd();
  movieOn = false;
  videoTimer = false;
  dal.concert.setScreen(null);
}

// --- Konsertmodus i Storsalen ----------------------------------------------
// Fullt hus, lysriggen i drift og video på lerretene. Foreløpig med aftermovien fra Dødens dal som testvideo.
let salConcertOn = false;
async function startSalConcert() {
  if (mode !== 'storsalen' || salConcertOn) return;
  setMimre(false);
  stopWalk();
  stopTyv();
  lysbord.reset(); // konserten styrer lyset selv
  syncDesk();
  salConcertOn = true;
  revy.suspend(true); // konserten bruker den vanlige scenen
  salKonsert.setOn(true);
  ui.setSalConcert(true);
  goStation(sal.stations.findIndex((s) => s.name === 'Teknikken'));
  if (!movie.loaded) {
    const ok = await fetch('/aftermovie.mp4', { method: 'HEAD' })
      .then((r) => r.ok && (r.headers.get('content-type') ?? '').startsWith('video'))
      .catch(() => false);
    if (ok) movie.load('/aftermovie.mp4');
  }
  if (!salConcertOn || !movie.loaded) return; // uten video går konserten på demo-takten
  movieOn = true;
  salKonsert.setScreen(movie.texture);
  movie.video.currentTime = 0;
  await movie.play().catch(() => {});
}
function stopSalConcert() {
  if (!salConcertOn) return;
  setCinematic(false);
  salConcertOn = false;
  stopMovie();
  salKonsert.setOn(false);
  revy.suspend(false); // etter konserten: revyen tilbake (teppet opp igjen)
  applyLook();
  ui.setSalConcert(false);
}

// --- UKErevyen i Storsalen ------------------------------------------------
/** Bygg scenen som under en tidligere UKE (eller den vanlige salen med null). Stopper konserten. */
function setRevy(id: string | null) {
  stopSalConcert();
  revy.set(id);
  ui.setRevy(revy.current);
  if (mode !== 'storsalen') setMode('storsalen');
  if (revy.current) goStation(sal.stations.findIndex((s) => s.name === 'Gulvet'));
  if (mimre.active) setMimre(false);
  stopWalk(); // scenen er bygd om
  stopTyv();
  syncMimre();
}

// --- Mimrestund: sofa på gulvet og filmvisning av revyen ------------------------
const mimreView = (v: { pos: THREE.Vector3; target: THREE.Vector3 }) => {
  mimre.group.updateWorldMatrix(true, false);
  return { pos: mimre.group.localToWorld(v.pos.clone()), target: mimre.group.localToWorld(v.target.clone()) };
};
function syncMimre() {
  ui.setMimre({ available: !!(revy.current && MIMRE[revy.current]), on: mimre.active, playing: mimre.playing, sound: mimre.needSound, leaving: mimre.leaving, walking: walk.active });
}
/**
 * Vis stua (for revyen som står i salen) eller ta den bort. Med `now` forsvinner den med en gang; ellers
 * avsluttes en film som går først (lyset kommer gradvis på og lerretet heises opp, som når filmen er ferdig).
 */
function setMimre(on: boolean, now = true) {
  on = on && mode === 'storsalen' && !!revy.current && !!MIMRE[revy.current];
  if (!on && !now && mimre.active && !mimre.leaving) {
    mimre.leave();
    syncMimre();
    return;
  }
  if (on === mimre.active) return;
  if (on) {
    stopSalConcert();
    stopWalk(); // kameraet flyr til stua
    mimre.set(revy.current);
    station = null;
    ui.setStation(null);
    const v = mimreView(MIMRE_VIEWS.room);
    flyTo(v.pos, v.target);
  } else mimre.set(null); // ryddes i onChange
  syncMimre();
}
/**
 * Gå rundt i salen (når en revy står): fra plassen ved siden av sofaen med blikket mot lerretet, eller
 * fra gulvet midt i salen mot scenen når stua ikke står der.
 */
function startWalk() {
  if (mode !== 'storsalen' || !revy.current) return;
  fly.active = false;
  controls.enabled = false;
  if (mimre.active) {
    mimre.group.updateWorldMatrix(true, false);
    const at = mimre.group.localToWorld(new THREE.Vector3(1.0, 0.3, 2.3));
    walk.start(at, mimre.group.localToWorld(MIMRE_VIEWS.sofa.target.clone()));
  } else {
    const st = sal.stations.find((x) => x.name === 'Gulvet')!;
    walk.start(salToWorld(st.position.clone().setY(0.3)), salToWorld(st.target));
  }
  syncMimre();
}
function stopWalk() {
  if (!walk.active) return;
  walk.stop();
  walk.target(controls.target, 2.5);
  controls.enabled = !cineOn && !tourOn; // også under filmen: man står der man gikk og kan se seg rundt
  syncMimre();
}
/** Stua er borte: vidvinkelen, kontrollene og lyset i salen tilbake. */
function mimreGone() {
  stopWalk();
  if (mode === 'storsalen' && camera.fov !== 60) {
    camera.fov = 60;
    camera.updateProjectionMatrix();
  }
  controls.enabled = !cineOn && !tourOn;
  applyLook();
}
/** Snurr film (kameraet setter seg i sofaen), eller stopp den. */
function playMimre() {
  if (!mimre.active) setMimre(true);
  if (!mimre.active) return;
  if (mimre.playing) return mimre.stop();
  if (walk.active) stopWalk(); // tilbake i sofaen
  mimre.play();
  const v = mimreView(MIMRE_VIEWS.sofa);
  flyTo(v.pos, v.target);
}
let mimrePlaying = false;
let mimreWasActive = false;
mimre.onChange = () => {
  if (mimreWasActive && !mimre.active) mimreGone();
  mimreWasActive = mimre.active;
  // under filmen sitter kameraet i sofaen; etterpå kan man se seg rundt igjen
  if (mimre.playing !== mimrePlaying) {
    mimrePlaying = mimre.playing;
    controls.enabled = !mimrePlaying && !cineOn && !tourOn && !walk.active;
  }
  syncMimre();
};

// --- Omvisning: UKA-logo, FPV forbi Trafon og Samfundet, drone til Dødens dal og inn i teltet på droppet (se tour.ts) ---
const tour = createTour({ center: bldCenter.clone().setY(bldCenter.y * 0.5 + 6), radius: Math.max(70, bldSize * 0.75), dal: dalToWorld, trafo: new THREE.Vector3(TRAFON.x, 5.2, TRAFON.z) });
let tourOn = false;
/** Timeren nede i hjørnet (hvor langt aftermovien har spilt): fra omvisningen starter til videoen stoppes. */
let videoTimer = false;
/** Første kraftige dropp i aftermovien etter tittelen og flyturen (inngangen i teltet treffer det). */
const TOUR_DROP = 25.59;
async function startTour() {
  if (tourOn) return;
  setCinematic(false);
  dropFocus();
  if (cutHeight !== null) setCut(null);
  if (mode !== 'ute') setMode('ute');
  setPlace('dodensdal');
  setConcert(true, false);
  if (!concertOn) return;
  tourOn = true;
  videoTimer = true; // timeren for videoen vises fra omvisningen starter
  fly.active = false;
  controls.enabled = false;
  ui.setTour(true);
  ui.setTourFrame({ black: 1, logo: false, lower: null });
  // aftermovien fra start: dempet og langt unna nå, for fullt inne i teltet
  if (!movie.loaded) {
    const ok = await fetch('/aftermovie.mp4', { method: 'HEAD' })
      .then((r) => r.ok && (r.headers.get('content-type') ?? '').startsWith('video'))
      .catch(() => false);
    if (ok) movie.load('/aftermovie.mp4');
  }
  const drop = movie.cues?.drops.find((d) => d > 20) ?? TOUR_DROP;
  tour.start(drop, camera);
  if (!tourOn || !movie.loaded) return;
  movie.video.currentTime = 0;
  movieOn = true;
  dal.concert.setScreen(movie.texture);
  await movie.play().catch(() => {});
}
/** Brukeren tok over kameraet under omvisningen (klikk/Escape), og dronen var ennå ikke inne i teltet. */
let tourAvbrutt = false;
/** `byUser`: avbrutt ved å ta over kameraet; da kan «Tilbake til showet» gjenoppta dronen (resumeTour). */
function stopTour(byUser = false) {
  tourAvbrutt = byUser && tourOn;
  if (!tourOn) return;
  tourOn = false;
  tour.stop(camera);
  controls.enabled = !cineOn;
  ui.setTour(false);
}
/** Dronen kan gjenopptas: avbrutt av brukeren, og videoen (som turen følger) har ikke nådd inngangen i teltet. */
function droneAvbrutt() {
  if (!tourAvbrutt || !concertOn) return false;
  const t = movieOn && movie.loaded ? movie.video.currentTime : tour.time;
  return t < tour.entry - 1;
}
/** Tilbake til droneshotten: turens klokke hopper til videoens tid (tour.update), så dronen er der musikken er. */
function resumeTour() {
  tourAvbrutt = false;
  setCinematic(false);
  tourOn = true;
  fly.active = false;
  controls.enabled = false;
  ui.setTour(true);
}
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && tourOn) stopTour(true);
  if (e.key === 'Escape' && deskUI.open) return; // lukker lysbordet (lightDesk.ts)
  if (e.key === 'Escape' && walk.active) stopWalk();
  else if (e.key === 'Escape' && mimre.playing) mimre.stop();
});

function setConcert(on: boolean, view = true) {
  on = on && place === 'dodensdal' && mode === 'ute';
  if (on === concertOn) return;
  concertOn = on;
  if (!on) {
    stopTour();
    stopMovie();
    setCinematic(false);
  }
  dal.concert.setOn(on);
  if (on) {
    dropFocus();
    setLook(true);
    if (view) concertView(1);
  } else applyLook();
  ui.setConcert(place === 'dodensdal', concertOn);
}

/** Viser et lokale i røntgen (eller lukker det valgte med null). */
function focusVenue(id: string | null) {
  const v = id ? venues.get(id) ?? null : null;
  // lokaler på et annet sted: bytt sted bak en overgang, og vis lokalet derfra
  const target: Place = v?.def.site ?? 'samfundet';
  // lokaler på det andre stedet: bytt panel; kameraet flyr dit (begge stedene står på kartet)
  if (v && target !== place) {
    dropFocus();
    setPlace(target);
  }
  if (!v) {
    if (!focus) return;
    xr.target = 0;
    xr.dir = -1;
    ui.setVenue(null);
    ui.showVenue(null);
    return;
  }
  if (mode !== 'ute') setMode('ute');
  if (cutHeight !== null) {
    cutHeight = null;
    ui.setCut(0, 'Lukket');
  }
  if (focus && focus !== v) releaseVenue(focus);
  const was = focus;
  focus = v;
  setHoverVenue(null);
  applyVisibility();
  engageVenue(v);
  xr.target = 1;
  xr.dir = 1;
  if (was !== v) xr.reveal = 0;
  ui.setOutStation(null);
  ui.setVenue(v.def.id);
  ui.showVenue({
    name: v.def.name,
    kindLabel: KIND_SINGLE[v.def.kind],
    where: v.def.where,
    blurb: v.def.blurb,
    color: KIND_COLOR[v.def.kind],
    modeled: v.def.show.length > 0,
    canEnter: !!v.def.station,
    spots: v.spots,
    capacity: v.def.capacity,
    away: !!v.def.site,
    syn: SYNLIGHET.filter((d) => d.venue === v.def.id),
  });
  const view = venueView(v);
  flyTo(view.pos, view.target);
}

/**
 * Viser et synlighetssted: lokalet det ligger i (røntgen, som når lokalet velges i lista) eller kameravinkelen
 * i Dødens dal, og kortet med bilde og tekst. Steder som ikke er merket i modellen ennå, viser bare kortet.
 */
function focusSyn(id: string | null) {
  const d = id ? SYNLIGHET.find((x) => x.id === id) ?? null : null;
  if (!d) {
    if (focus) focusVenue(null);
    ui.showSyn(null);
    return;
  }
  if (tourOn) stopTour();
  if (d.dalView) {
    dropFocus();
    if (cutHeight !== null) setCut(null);
    if (mode !== 'ute') setMode('ute');
    setPlace('dodensdal');
    setCinematic(false);
    ui.setDalView(null);
    const [x, y, z, tx, ty, tz] = d.dalView;
    flyTo(dalToWorld(x, y, z), dalToWorld(tx, ty, tz));
    ui.showSyn(d, { placed: true });
    return;
  }
  const v = d.venue ? venues.get(d.venue) : undefined;
  if (v) {
    focusVenue(v.def.id);
    ui.showSyn(d, { venueName: v.def.name, placed: true });
    return;
  }
  dropFocus();
  ui.showSyn(d, { placed: false });
}

/** Bytter sted fra panelet: Dødens dal vises utenfra (uten røntgen), Samfundet fra oversikten. */
function goPlace(p: Place) {
  if (p === 'samfundet') {
    goOutStation(0);
    return;
  }
  if (place === 'dodensdal') {
    concertView(0);
    return;
  }
  dropFocus();
  if (cutHeight !== null) setCut(null);
  if (mode !== 'ute') setMode('ute');
  setPlace('dodensdal');
  concertView(0);
}

/** Lukker et valgt lokale med en gang (når snittet, en kamerastasjon eller en annen modus velges). */
function dropFocus() {
  if (!focus) return;
  releaseVenue(focus);
  focus = null;
  xr.amount = xr.target = xr.reveal = 0;
  ui.setVenue(null);
  ui.showVenue(null);
}

function setHoverVenue(id: string | null) {
  const v = id ? venues.get(id) ?? null : null;
  if (hoverVenue) hoverVenue.hl.visible = glowIds.includes(hoverVenue.def.id); // lyser fortsatt hvis kapitlet lyser
  hoverVenue = v && v !== focus && mode === 'ute' && (v.def.site ?? 'samfundet') === place ? v : null;
  if (hoverVenue) hoverVenue.hl.visible = true;
}

/** Oppdaterer røntgenanimasjonen (kalles hver ramme). */
function updateXray(dt: number) {
  if (!focus) return;
  xr.amount += (xr.target - xr.amount) * (1 - Math.exp(-dt * (xr.dir > 0 ? 5 : 8)));
  xr.reveal = THREE.MathUtils.clamp(xr.reveal + (xr.dir * dt) / (xr.dir > 0 ? 1.5 : 0.55), 0, 1);
  if (xr.dir < 0 && xr.reveal <= 0 && xr.amount < 0.02) {
    releaseVenue(focus);
    focus = null;
    xr.amount = 0;
    applyVisibility();
  }
}

/** Tegner bildet: vanlig, eller i røntgen når et lokale er valgt. */
function renderFrame() {
  const v = focus;
  if (!v || mode !== 'ute') {
    renderer.render(scene, camera);
    return;
  }
  setClipY(1e4);
  renderer.render(scene, camera);
  renderer.autoClear = false;
  overlayMat.color.set(night ? 0x101a2c : 0xe6ebee);
  overlayMat.opacity = (nlTight ? 0.8 : 0.64) * xr.amount;
  renderer.render(overlayScene, overlayCam);
  renderer.clearDepth();
  const bg = scene.background;
  scene.background = null;
  const autoShadow = renderer.shadowMap.autoUpdate;
  renderer.shadowMap.autoUpdate = false;
  // lokalet bygges opp nedenfra: klippeplanet og skanneplanet stiger fra gulvet til taket
  const e = xr.reveal < 0.5 ? 4 * xr.reveal ** 3 : 1 - (-2 * xr.reveal + 2) ** 3 / 2;
  const ry = v.floor - 0.05 + e * (venueCut(v) + 0.05);
  setClipY(ry); // ferdig bygget: klippes på romhøyden, så himlinger og tak ikke skjuler lokalet
  v.scan.position.y = ry;
  v.scan.visible = xr.reveal > 0.001 && xr.reveal < 0.999;
  v.scanMat.opacity = 0.4 * Math.sin(Math.PI * Math.min(1, xr.reveal * 1.05));
  xrayLines.color.set(night ? 0x9fb6d9 : 0x33404c);
  xrayLines.opacity = 0.5 * xr.amount;
  camera.layers.set(XRAY);
  renderer.render(scene, camera);
  camera.layers.set(0);
  setClipY(1e4);
  scene.background = bg;
  renderer.shadowMap.autoUpdate = autoShadow;
  renderer.autoClear = true;
}

function floorAt(h: number) {
  const sorted = [...building.floors].sort((a, b) => a.elevation - b.elevation);
  let f = sorted[0];
  for (const x of sorted) if (x.elevation - 0.05 <= h) f = x;
  return f;
}

function setCut(h: number | null) {
  dropFocus();
  place = 'samfundet'; // snittet gjelder Samfundet
  cutHeight = h === null || h >= CUT_TOP ? null : Math.max(CUT_BOTTOM, h);
  applyVisibility();
  const label = cutHeight === null ? 'Lukket' : `Snitt gjennom ${floorAt(cutHeight).name.toLowerCase()} (${cutHeight.toFixed(1).replace('.', ',')} m)`;
  ui.setCut(cutHeight === null ? 0 : (CUT_TOP - cutHeight) / (CUT_TOP - CUT_BOTTOM), label);
}

/** Hva som vises i hver modus (og om bygget er åpnet). */
function applyVisibility() {
  const inside = mode === 'storsalen';
  const ute = mode === 'ute';
  const full = ute && cutHeight !== null; // hele bygget snittet
  const atDal = place === 'dodensdal';
  // begge stedene står på kartet og vises samtidig; `place` sier bare hvilket panelet handler om
  exterior.group.visible = ute;
  dal.group.visible = ute && !hist.noDal; // historien: teltet i Dødens dal kom først i 2009
  if (surroundings) surroundings.visible = ute;
  slabs.visible = full;
  sal.group.visible = inside || (ute && (full || (!!focus && !atDal)));
  signs.group.visible = inside || full;
  for (const [name, g] of interiors)
    g.visible =
      name === 'dodensdal-inne'
        ? ute && !hist.noDal // teltet står åpent: innsiden synes gjennom portene hele tiden
        : inside
          ? SAL_PARTS.includes(name)
          : name === 'origo-sal'
            ? false // kopien av Origo bak buen i Ryttergangen: ute vises Origo fra fløyen
            : ute && focus
            ? focus.def.show.includes(name)
            : // Minglehallen synes gjennom glasset utenfra; de andre bare når bygget snittes
              (name === 'nybygg-plan1' && ute && !hist.noNybygg) || (full && !name.startsWith('bakrom'));
  for (const l of interiorLights) l.visible = inside;
  if (inside) setSalLevel(lookingUnder());
  else salUnder = null;
  if (salHemi) salHemi.visible = inside;
  setClipY(full ? cutHeight! : 1e4);
}

// --- Etasjeplaner (verktøyvisning) ----------------------------------------
const EXPLODE_GAP = 6;
let activeFloor: string | null = null;
let exploded = false;
const targetY = new Map<FloorObject, number>();
const targetOpacity = new Map<FloorObject, number>();
const currentOpacity = new Map<FloorObject, number>();

function updateFloorTargets() {
  const order = [...plans.floors].sort((a, b) => a.baseY - b.baseY);
  const activeIdx = order.findIndex((f) => f.floor.id === activeFloor);
  order.forEach((fo, i) => {
    let y = fo.baseY + (exploded ? i * EXPLODE_GAP : 0);
    let visible = 1;
    if (activeFloor !== null) {
      if (i > activeIdx) {
        visible = 0;
        y += 8;
      } else if (i < activeIdx) visible = 0.25;
    }
    targetY.set(fo, y);
    targetOpacity.set(fo, visible);
  });
}

function setOpacity(obj: THREE.Object3D, opacity: number) {
  obj.visible = opacity > 0.02;
  obj.traverse((o) => {
    const mesh = o as THREE.Mesh;
    const m = mesh.material as THREE.MeshStandardMaterial | undefined;
    if (!m || Array.isArray(m) || !('opacity' in m)) return;
    if (!m.userData.cloned) {
      mesh.material = m.clone();
      (mesh.material as THREE.Material).userData.cloned = true;
    }
    const mm = mesh.material as THREE.MeshStandardMaterial;
    mm.transparent = opacity < 1;
    mm.opacity = opacity;
    mm.depthWrite = opacity >= 1;
  });
}

// --- Kamera: myke overganger mellom mål ------------------------------------
const fly = {
  pos: new THREE.Vector3(),
  target: new THREE.Vector3(),
  active: false,
  /** Lang flytur i en bue (flyArc): fra-punktene, tiden (s), varigheten og hvor mye den zoomer ut på midten (log-avstand). */
  arc: null as null | { pos0: THREE.Vector3; target0: THREE.Vector3; t: number; dur: number; lift: number },
};
function flyTo(pos: THREE.Vector3, target: THREE.Vector3) {
  fly.pos.copy(pos);
  fly.target.copy(target);
  fly.arc = null;
  fly.active = true;
}
/**
 * Flytur mellom steder langt fra hverandre (historien): blikkpunktet glir over med myk start og stopp,
 * avstanden til det endres jevnt (logaritmisk, så nær- og fjernbildet tar like lang tid), og kameraet
 * trekker seg ut på midten, mer jo lenger turen er.
 */
function flyArc(pos: THREE.Vector3, target: THREE.Vector3) {
  const travel = controls.target.distanceTo(target);
  if (travel < 30) return flyTo(pos, target);
  flyTo(pos, target);
  const d0 = camera.position.distanceTo(controls.target);
  const d1 = pos.distanceTo(target);
  // på midten minst like langt ute som det fjerneste av de to bildene, og som 90 % av strekningen
  const peak = Math.max(d0, d1, 0.9 * travel);
  fly.arc = {
    pos0: camera.position.clone(),
    target0: controls.target.clone(),
    t: 0,
    dur: 3 + 2 * Math.min(1, travel / 1000),
    lift: Math.max(0, Math.log(peak) - (Math.log(d0) + Math.log(d1)) / 2),
  };
}
const arcTmp = { a: new THREE.Vector3(), b: new THREE.Vector3() };
function flyArcFrame(dt: number) {
  const a = fly.arc!;
  a.t = Math.min(a.dur, a.t + dt);
  const u = a.t / a.dur;
  const e = u * u * u * (u * (u * 6 - 15) + 10); // myk start og stopp
  controls.target.lerpVectors(a.target0, fly.target, e);
  const o0 = arcTmp.a.subVectors(a.pos0, a.target0);
  const o1 = arcTmp.b.subVectors(fly.pos, fly.target);
  const d0 = o0.length();
  const d1 = o1.length();
  const dist = Math.exp(Math.log(d0) + (Math.log(d1) - Math.log(d0)) * e + a.lift * Math.sin(Math.PI * e));
  o0.normalize().lerp(o1.normalize(), e).normalize();
  camera.position.copy(controls.target).addScaledVector(o0, dist);
  if (u >= 1) {
    fly.arc = null;
    fly.active = false;
  }
}
controls.addEventListener('start', () => (fly.active = false));

const salToWorld = (v: THREE.Vector3) => sal.group.localToWorld(v.clone());

function exteriorView() {
  // fra sørvest, med rundbygget (vest) mot kameraet
  const dir = new THREE.Vector3(-0.55, 0.62, -1).normalize();
  return { pos: bldCenter.clone().add(dir.multiplyScalar(bldSize * 0.95)), target: bldCenter.clone().setY(6) };
}

function planView() {
  const box = new THREE.Box3().setFromObject(plans.root);
  const c = box.getCenter(new THREE.Vector3());
  const s = Math.max(box.getSize(new THREE.Vector3()).length(), 20);
  return { pos: c.clone().add(new THREE.Vector3(1, 0.85, 1).normalize().multiplyScalar(s * 1.2)), target: c };
}

// --- Dag og kveld ---------------------------------------------------------
let night = false;
const nightLights = new THREE.Group();
nightLights.name = 'kveldslys';
// Ingen egne kveldslys ute for tiden (lyskastere og gatelykter er tatt bort; ytelsen går foran). Gruppa står
// klar, og slås av og på med kveldsvisningen (applyLook og oppvarmingen av shaderne).
nightLights.visible = false;
scene.add(nightLights);

function applyLook() {
  const inside = mode === 'storsalen';
  const sun = outLights.getObjectByName('sun') as THREE.DirectionalLight;
  const hemi = outLights.getObjectByName('hemi') as THREE.HemisphereLight;
  const fill = outLights.getObjectByName('fill') as THREE.DirectionalLight;
  sun.intensity = night ? 0.22 : 2.7;
  sun.color.set(night ? 0x9fb4ff : 0xfff0dc);
  hemi.intensity = night ? 0.4 : 0.65;
  hemi.color.set(night ? 0x5a6f9a : 0xeef4fa);
  hemi.groundColor.set(night ? 0x1a140f : 0x6d6150);
  fill.intensity = night ? 0.08 : 0.45;
  nightLights.visible = night && mode === 'ute' && !hist.blackout;
  sky.setOn(night && mode === 'ute' && !hist.blackout);
  // kveldslysene står ved Samfundet: slått av i Dødens dal (samme antall lys, ingen nye shadere)
  nightLights.traverse((o) => {
    const l = o as THREE.Light;
    if (!l.isLight) return;
    if (l.userData.base === undefined) l.userData.base = l.intensity;
    l.intensity = l.userData.base;
  });
  const bg = inside ? 0x07080c : mode === 'planer' ? 0xeeeae3 : night ? 0x18263f : 0xdfe6ea;
  scene.background = new THREE.Color(bg);
  scene.environment = inside ? envs.room : night ? envs.dusk : envs.sky;
  scene.environmentIntensity = inside ? 0.22 : night ? 0.5 : 0.75;
  // tåka skjuler kanten av kartet over omgivelsene (ca. 600–900 m ut fra Samfundet)
  scene.fog = mode === 'ute' ? new THREE.Fog(bg, 450, 1150) : null;
  renderer.toneMappingExposure = inside ? 1.05 : night ? 1.35 : 1.0;
  scene.traverse((o) => {
    // lys med dag/kveld-styrke (f.eks. lampene inne i glasstårnet)
    const lg = o.userData?.glow as { day: number; night: number } | undefined;
    if (lg && (o as THREE.Light).isLight) (o as THREE.Light).intensity = night && !inside ? lg.night : lg.day;
    const mm = (o as THREE.Mesh).material;
    if (!mm) return;
    for (const m of Array.isArray(mm) ? mm : [mm]) {
      const g = m.userData?.glow as { day: number; night: number } | undefined;
      if (g) (m as THREE.MeshStandardMaterial).emissiveIntensity = night && !inside ? g.night : g.day;
    }
  });
  // historien, krigsårene: mørklagt hus, alle vinduer og lamper i bygget slukket
  if (hist.blackout)
    exterior.building.traverse((o) => {
      if (o.userData?.glow && (o as THREE.Light).isLight) (o as THREE.Light).intensity = 0;
      const mm = (o as THREE.Mesh).material;
      if (!mm) return;
      for (const m of Array.isArray(mm) ? mm : [mm]) if (m.userData?.glow) (m as THREE.MeshStandardMaterial).emissiveIntensity = 0;
    });
}

function setLook(n: boolean) {
  night = n;
  ui.setLook(n);
  applyLook();
}

// --- Kamerastasjoner ute (som bildene) ------------------------------------
const OUT_STATIONS: { name: string; view: () => { pos: THREE.Vector3; target: THREE.Vector3 } }[] = [
  { name: 'Oversikt', view: () => exteriorView() },
  { name: 'Elgeseter gate', view: () => ({ pos: new THREE.Vector3(-44, terrainHeight(-44, -36) + 1.7, -36), target: new THREE.Vector3(-6, 7.8, 9) }) },
  { name: 'Inngangen', view: () => ({ pos: new THREE.Vector3(2, terrainHeight(2, -52) + 1.7, -52), target: new THREE.Vector3(0, 8, 0) }) },
  { name: 'Fra luften', view: () => ({ pos: new THREE.Vector3(-74, 50, 36), target: new THREE.Vector3(4, 2, 30) }) },
  // Samfundet og Dødens dal på kartet samtidig, fra sørvest
  { name: 'Begge steder', view: () => ({ pos: new THREE.Vector3(-435, 753, -393), target: new THREE.Vector3(-26, 17, 315) }) },
];
function goOutStation(i: number) {
  if (place !== 'samfundet') setPlace('samfundet');
  dropFocus();
  if (mode !== 'ute') setMode('ute');
  applyVisibility();
  ui.setOutStation(i);
  const v = OUT_STATIONS[i].view();
  flyTo(v.pos, v.target);
}

// --- Moduser --------------------------------------------------------------
let mode: Mode = 'ute';
let station: number | null = null;

function goStation(i: number) {
  station = i;
  ui.setStation(i);
  const s = sal.stations[i];
  flyTo(salToWorld(s.position), salToWorld(s.target));
}

function setMode(m: Mode) {
  if (m !== 'storsalen') stopSalConcert();
  if (m !== 'storsalen') setMimre(false);
  if (m !== 'storsalen') stopWalk();
  if (m !== 'storsalen') stopTyv();
  if (m !== 'ute') place = 'samfundet';
  if (m !== 'ute') dropFocus();
  setHoverVenue(null);
  mode = m;
  ui.setMode(m);
  ui.showInfo(null);
  const inside = m === 'storsalen';
  applyVisibility();
  outLights.visible = !inside;
  plans.root.visible = m === 'planer';
  // nærplanet: lite inne i salen, større ute (gir mye bedre dybdepresisjon, så tette flater ikke flimrer)
  camera.near = inside ? 0.1 : 0.5;
  // vidvinkel inne i salen, så man ser mer av rommet fra hver kameravinkel
  camera.fov = inside ? 60 : 38;
  camera.updateProjectionMatrix();
  applyLook();

  if (inside) {
    controls.minDistance = 0.2;
    controls.maxDistance = 26;
    controls.minPolarAngle = 0.05;
    controls.maxPolarAngle = Math.PI * 0.94;
    goStation(station ?? 0);
    setTimeout(precompileOtherSalLevel, 500);
  } else {
    station = null;
    ui.setStation(null);
    controls.minPolarAngle = 0;
    controls.maxPolarAngle = Math.PI * 0.48;
    if (m === 'ute') {
      controls.minDistance = 15;
      controls.maxDistance = 1300; // langt nok ut til å se både Samfundet og Dødens dal
      const v = exteriorView();
      flyTo(v.pos, v.target);
    } else {
      controls.minDistance = 10;
      controls.maxDistance = 200;
      updateFloorTargets();
      const v = planView();
      flyTo(v.pos, v.target);
    }
  }
}

const ui = createUI({
  // Dødens dal er et eget sted (kortet øverst i panelet), ikke et lokale i lista
  venues: VENUES.filter((d) => venues.has(d.id) && !d.site).map((d) => ({ id: d.id, name: d.name, group: KIND_LABEL[d.kind], color: KIND_COLOR[d.kind] })),
  onPlace: (p) => goPlace(p),
  dalViews: CONCERT_VIEWS.map((v) => v.name),
  onVenueBack: () => goOutStation(0),
  // «Start konsert» starter aftermovien fra begynnelsen (konserten går uten video hvis fila mangler)
  onConcert: (on) => (on ? void startMovie() : setConcert(false)),
  onConcertView: (i) => concertView(i),
  onSalConcert: (on) => (on ? void startSalConcert() : stopSalConcert()),
  revyer: REVYER,
  onRevy: (id) => setRevy(id),
  // «Reis deg fra sofaen»: filmen avsluttes pent; trykker man igjen, forsvinner stua med en gang
  onMimre: (on) => setMimre(on, on || mimre.leaving),
  onMimrePlay: () => playMimre(),
  onMimreSound: () => mimre.unmute(),
  onMimreWalk: () => (walk.active ? stopWalk() : startWalk()),
  onMovieFile: (f) => {
    if (place !== 'dodensdal') return;
    movie.load(f);
    void startMovie();
  },
  onPyro: (down, mode) => dal.concert.pyroHold(down, mode),
  onCinematic: () => setCinematic(!cineOn),
  onTour: () => (tourOn ? stopTour() : void startTour()),
  onCineStep: (dir) => {
    if (!cineOn) setCinematic(true);
    cine.step(dir, cineFor().d?.beat ?? 0);
  },
  onVenue: focusVenue,
  onSyn: focusSyn,
  onNaringsliv: () => visning.set('naringsliv'),
  onVenueHover: setHoverVenue,
  onVenueEnter() {
    const st = focus?.def.station;
    if (!st) return;
    const i = sal.stations.findIndex((x) => x.name === st);
    setMode('storsalen');
    if (i >= 0) goStation(i);
  },
  stations: sal.stations.map((s) => s.name),
  onMode: setMode,
  onStation: goStation,
  outStations: OUT_STATIONS.map((s) => s.name),
  onOutStation: goOutStation,
  onLook: setLook,
  cutFloors: [...building.floors].sort((a, b) => b.elevation - a.elevation).map((f) => ({ id: f.id, name: f.name })),
  onCut(frac) {
    setCut(frac <= 0.001 ? null : CUT_TOP - frac * (CUT_TOP - CUT_BOTTOM));
  },
  onCutFloor(id) {
    if (id === null) return setCut(null);
    const f = building.floors.find((x) => x.id === id)!;
    setCut(f.elevation + 1.7);
  },
});

/** Hold kameraet inne i salen (eller scenerommet), eller i Rundhallen under, i Storsal-modus. */
function clampInside() {
  if (fly.active) return; // flyturen mellom stasjonene går rett gjennom salgulvet
  const p = sal.group.worldToLocal(camera.position.clone());
  // Rundhallen når blikkpunktet ligger under salgulvet
  const under = lookingUnder();
  const inStage = !under && p.x > SAL.stageX[0] + 0.3 && p.x < SAL.stageX[1] - 0.3 && p.z > 8 && p.z < SAL.stageBack - 0.4;
  const r = Math.hypot(p.x, p.z);
  // gangen opp til Origo går ut av Rundhallen mot øst
  const g = localToGang(p.x, p.z);
  const inGang = under && g.s > 9 && Math.abs(g.u) < GANG.width / 2 + 0.3 && r > RUNDHALL.wall - 0.6;
  if (inGang) {
    const q = gangToLocal(THREE.MathUtils.clamp(g.u, -GANG.width / 2 + 0.35, GANG.width / 2 - 0.35), Math.min(g.s, GANG.sEnd - 0.4));
    p.x = q.x;
    p.z = q.z;
    const f = gangFloorLocal(p.x, p.z);
    p.y = THREE.MathUtils.clamp(p.y, f + 0.4, f + 2.8);
    camera.position.copy(sal.group.localToWorld(p));
    return;
  }
  const maxR = (under ? RUNDHALL.wall : SAL.R) - 0.45;
  if (!inStage && r > maxR) {
    p.x *= maxR / r;
    p.z *= maxR / r;
  }
  p.y = under ? THREE.MathUtils.clamp(p.y, RUNDHALL.floor + 0.4, RUNDHALL.ceiling - 0.2) : THREE.MathUtils.clamp(p.y, 0.5, 10);
  camera.position.copy(sal.group.localToWorld(p));
}

// --- Plukking -------------------------------------------------------------
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let hovered: THREE.Object3D | null = null;

function pickables(): THREE.Object3D[] {
  if (mode === 'ute') return exterior.enterables;
  if (mode === 'storsalen') return [];
  const list: THREE.Object3D[] = [];
  for (const s of plans.spots) if (s.mesh.parent?.visible) list.push(s.mesh);
  for (const r of plans.rooms) if (r.mesh.parent?.parent?.visible) list.push(r.mesh);
  return list;
}

function pick(ev: PointerEvent) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  return raycaster.intersectObjects(pickables(), false)[0]?.object ?? null;
}

function setHover(obj: THREE.Object3D | null) {
  if (obj === hovered) return;
  const glow = (o: THREE.Object3D | null, on: boolean) => {
    const m = (o as THREE.Mesh | null)?.material as THREE.MeshStandardMaterial | undefined;
    if (!m || Array.isArray(m) || !('emissive' in m)) return;
    if (o!.userData.spotId) m.emissiveIntensity = on ? 1.2 : (o!.userData.baseEmissive ?? 0);
  };
  glow(hovered, false);
  hovered = obj;
  glow(hovered, true);
  renderer.domElement.style.cursor = hovered ? 'pointer' : '';
}

renderer.domElement.addEventListener('pointermove', (ev) => setHover(pick(ev)));
let downAt = { x: 0, y: 0 };
renderer.domElement.addEventListener('pointerdown', (ev) => (downAt = { x: ev.clientX, y: ev.clientY }));
renderer.domElement.addEventListener('pointerup', (ev) => {
  if (Math.hypot(ev.clientX - downAt.x, ev.clientY - downAt.y) > 4) return;
  const hit = pick(ev);
  if (mode === 'ute' && !hit?.userData.spotId) {
    if (hit?.userData.enter === 'storsalen') setMode('storsalen');
    return;
  }
  if (!hit) return ui.showInfo(null);
  if (hit.userData.spotId) {
    const s = building.spots.find((x) => x.id === hit.userData.spotId)!;
    const room = building.floors.flatMap((f) => f.rooms).find((r) => r.id === s.roomId);
    ui.showInfo({ kind: 'spot', spot: s, roomName: room?.name });
  } else if (hit.userData.roomId) {
    const r = plans.rooms.find((x) => x.room.id === hit.userData.roomId)!;
    ui.showInfo({ kind: 'room', room: r.room, floorName: r.floor.name, spots: building.spots.filter((s) => s.roomId === r.room.id) });
  }
});

// --- Næringsliv (ui/visning.ts, ui/naringsliv.ts) -----------
// Dagens meny er Backstage. I Næringsliv står prospektet i fokus, og modellen illustrerer siden som er åpen:
// forsiden og innholdet viser huset som snurrer sakte, et kapittel lyser opp alle stedene sine gjennom bygget
// (Dødens dal vises utenfra), og et valgt sted vises i røntgen eller fra kameravinkelen i Dødens dal.
function nlView(v: NlView) {
  if (tourOn) stopTour();
  nlTight = v.kind === 'produkt';
  ui.showSyn(null);
  if (v.kind === 'produkt') {
    setVenueGlow([]);
    controls.autoRotate = false;
    if (v.syn.dalView || (v.syn.venue && venues.has(v.syn.venue))) focusSyn(v.syn.id);
    else if (v.chapter.id === 'dal') goPlace('dodensdal');
    else goOutStation(0);
  } else if (v.kind === 'kapittel' && v.chapter.id === 'dal') {
    setVenueGlow([]);
    controls.autoRotate = false;
    goPlace('dodensdal');
  } else {
    goOutStation(0);
    // prospektet dekker venstre halvdel, så huset vises litt lenger unna enn i oversikten (hele huset i bildet)
    const ev = exteriorView();
    flyTo(ev.target.clone().add(ev.pos.clone().sub(ev.target).multiplyScalar(1.35)), ev.target);
    const ids = v.kind === 'kapittel' ? [...new Set(v.chapter.items.map((d) => d.venue).filter((id): id is string => !!id && venues.has(id)))] : [];
    setVenueGlow(ids);
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.3;
  }
  ui.showSyn(null); // kortet i dagens meny hører ikke hjemme her (prospektet viser teksten selv)
  requestAnimationFrame(resize); // siden kan ha endret bredde (et sted vises som et smalere kort)
  nlShow();
}
/** Prospektet om kvelden i Dødens dal: lysshowet går i teltet for stemningens skyld (uten video og lyd). */
let nlShowOn = false;
function nlShow() {
  const on = visning.current === 'naringsliv' && night && place === 'dodensdal' && mode === 'ute';
  if (on && !concertOn) {
    concertOn = nlShowOn = true;
    dal.concert.setOn(true);
    ui.setConcert(true, true);
  } else if (!on && nlShowOn) {
    nlShowOn = false;
    if (concertOn && place === 'dodensdal') setConcert(false);
  }
}
/** Musa over et sted i prospektet: lokalet pulserer i modellen. */
function nlHover(d: SynDef | null) {
  setHoverVenue(d?.venue && !d.dalView ? d.venue : null);
}
// Opplev UKA: filmen «Hva er UKA?» (scene/hvaErUka.ts). Stedene byttes mens bildet er svart; kameraet styres
// av filmen hver frame (se frame()), og når den er ferdig tar cinematic over konserten bak sluttkortet.
const film = createHvaErUka({
  toWorld: (f, p, out) => (f === 'world' ? out.set(p[0], p[1], p[2]) : f === 'sal' ? sal.group.localToWorld(out.set(p[0], p[1], p[2])) : dalToWorld(p[0], p[1], p[2], out)),
  enter(id) {
    if (id === 'samfundet') {
      dropFocus(); // resten er stoppet før filmen starter (stopScenes ville stoppet filmen også)
      if (mode !== 'ute') setMode('ute');
      setPlace('samfundet');
      setLook(true);
    } else if (id === 'storsalen') {
      if (mode !== 'storsalen') setMode('storsalen');
      void startSalConcert();
    } else if (id === 'rundhallen') {
      stopSalConcert();
      if (mode !== 'storsalen') setMode('storsalen');
      setSalLevel(true);
    } else if (id === 'dodensdal') {
      if (mode !== 'ute') setMode('ute');
      setPlace('dodensdal');
      void startMovie(); // konserten med aftermovien (og lyden) i teltet
    }
    fly.active = false;
  },
});
/** Stopper alt som går: filmen, omvisningen, cinematic, konsertene og lokalet som vises. */
function stopScenes() {
  film.stop();
  stopTour();
  setCinematic(false);
  stopSalConcert();
  setConcert(false);
  stopMovie();
  dropFocus();
  ui.showSyn(null);
}
/** Opplev UKA-menyen: Samfundet om kvelden, og kameraet sirkler sakte rundt. */
function opplevHome() {
  stopScenes();
  histReset();
  if (mode !== 'ute') setMode('ute');
  setPlace('samfundet');
  setLook(true);
  controls.enabled = true;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.45;
  const v = exteriorView();
  flyTo(v.pos, v.target);
  resize();
}
// --- Historien til UKA (ui/historie.ts, data/historie.ts) ------------------------
// Hvert stopp viser noe i modellen: byen fra luften, huset som vokser opp nedenfra (1929), krigsmørke,
// Storsalen, gata, Dødens dal, byggeprosjektene som lyser gjennom bygget, og nybygget som først kommer i 2024.
const LED_SKJERM = exterior.group.getObjectByName('led-skjerm');
// Sørsiden gjennom tidene: den opprinnelige fasaden med buevinduer, og fra 2012 utbyggingen med Lyche-buene,
// glassinngangen «Søndre side» (glasstårnet) og Luka, for universell utforming.
const FLOY = exterior.building.getObjectByName('floy');
const FLOY_FOR_2012 = exterior.building.getObjectByName('floy-for-2012');
const LYCHE_ARKADE = exterior.building.getObjectByName('lyche-arkade');
const SONDRE_SIDE = ['glasstarn', 'luka'].map((n) => exterior.building.getObjectByName(n)).filter((o): o is THREE.Object3D => !!o);
function setEra(aar: number) {
  if (!FLOY || !FLOY_FOR_2012) return;
  FLOY.visible = aar >= 2012;
  FLOY_FOR_2012.visible = aar < 2012;
  for (const o of SONDRE_SIDE) o.visible = aar >= 2012;
}
// mai 1945: flagget heises midt på toppen av rundbygget (rotunda.ts: flaggstang), og vaier i vinden
const FLAGGSTANG = exterior.building.getObjectByName('flaggstang');
const FLAGG = exterior.building.getObjectByName('flagg') as THREE.Mesh | undefined;
const heis = { start: -1 }; // tidspunktet heisingen startet (performance.now), −1 = står stille
function flagFrame(now: number) {
  if (!FLAGGSTANG?.visible || !FLAGG) return;
  const u = FLAGG.userData as { top: number; bottom: number; base: Float32Array };
  if (heis.start >= 0) {
    // venter litt, og heiser på ca. 7 s (etter klokka, så det går like fort om bildefrekvensen faller)
    const k = Math.min(1, Math.max(0, ((now - heis.start) / 1000 - 1.5) / 7));
    FLAGG.position.y = u.bottom + (u.top - u.bottom) * k * k * (3 - 2 * k);
    if (k >= 1) heis.start = -1;
  }
  const pos = FLAGG.geometry.attributes.position as THREE.BufferAttribute;
  const t = now / 1000;
  for (let i = 0; i < pos.count; i++) {
    const x = u.base[i * 3];
    pos.setZ(i, Math.sin(x * 2.4 - t * 5) * 0.12 * (x / 2.2));
  }
  pos.needsUpdate = true;
}
function hoistFlag(on: boolean) {
  if (!FLAGGSTANG || !FLAGG) return;
  FLAGGSTANG.visible = on;
  heis.start = on ? performance.now() : -1;
  FLAGG.position.y = (FLAGG.userData as { bottom: number }).bottom;
}
// --- UKA 100 år (historien): «Speed» med lysshow i Dødens dal og fyrverkeri over Samfundet og teltet --------
// Låta spilles gjennom en egen Aftermovie (lyden skannes for slag og dropp, og driver lysshowet som en video
// ville gjort). Først Samfundet om kvelden med fyrverkeri, så teltet utenfra mot droppet, og inn i teltet
// med cinematic-kamera når droppet kommer. Rakettene går på de sterke slagene og i salver på droppene.
const fw = new Fireworks();
scene.add(fw.group);
const jub = new Aftermovie();
const JUB_URL = `${import.meta.env.BASE_URL}historie/musikk/uka100.m4a`;
const fyrLyd = createFyrverkeriLyd(); // smellene i bakgrunnen mens rakettene går, ut når kameraet går inn i teltet
const jubState = { on: false, touring: false, toured: false, beat: 0, drops: new Set<number>(), last: 0, t0: 0 };
const samfTop = exterior.rotundaTop?.clone() ?? new THREE.Vector3(0, 20, 20);
/** Utskytingssteder: rundt Samfundet og på sletta rundt teltet i Dødens dal. */
const fwSites = {
  // rundt huset (der dronen flyr forbi: sørsiden, inngangen og gata), så rakettene sprekker i bildet
  samf: [
    [-70, 30], [-65, -10], [-45, -55], [-10, -75], [30, -60], [-30, 70], [20, 60],
  ].map(([dx, dz]) => new THREE.Vector3(samfTop.x + dx, 2, samfTop.z + dz)),
  dal: [-70, -30, 10, 50, 90].flatMap((x) => [dalToWorld(x, 0, -45), dalToWorld(x, 0, 45)]),
};
function fwSalvo(where: 'samf' | 'dal' | 'begge', n: number, height = 60) {
  const sites = where === 'begge' ? [...fwSites.samf, ...fwSites.dal] : fwSites[where];
  for (let k = 0; k < n; k++) {
    const site = sites[Math.floor(Math.random() * sites.length)];
    // lavere over Samfundet, så smellene synes fra dronen som flyr rundt huset
    fw.launch(site, fwSites.samf.includes(site) ? height * 0.65 : height);
  }
}
jub.video.addEventListener('ended', () => {
  if (!jubState.on) return;
  jubState.on = false;
  fwSalvo('begge', 40, 90); // finalen
  dal.concert.end();
});
/** Sekunder med låt før droppet (= turens inngang i teltet, tour.ts: ENTRY_MIN), og inntoningen. */
const JUB_LEAD = 32;
const JUB_FADE = 3;
const jubPath = { start: 0, drop: 30 };
function startJub() {
  if (!jub.loaded) jub.load(JUB_URL);
  jubState.on = true;
  jubState.touring = false;
  jubState.toured = false;
  jubState.beat = 0;
  jubState.drops.clear();
  jubState.last = 0;
  jubState.t0 = performance.now();
  jub.fadeIn = 0;
  jub.video.currentTime = 0;
  fyrLyd.forbered();
  // spilles med en gang (mens vi fortsatt er i tastetrykket/klikket); flyturen starter når skanningen er klar
  void jub.play().catch(() => {});
}
/**
 * Droneturen (tour.ts, kortversjonen): over hustakene og rett over Trafon, raskt rundt Samfundet mens
 * fyrverkeriet går, opp over taket og over byen til Dødens dal, og inn gjennom porten akkurat på droppet.
 * Der tar cinematic over. Låta starter (tonet inn) JUB_LEAD sekunder før droppet.
 */
function beginJubTour() {
  const drop = jub.cues?.drops.find((d) => d > JUB_LEAD) ?? 30;
  const start = Math.max(0, drop - JUB_LEAD);
  jubPath.start = start;
  jubPath.drop = drop;
  jubState.touring = true;
  jubState.toured = true;
  // fyrverkeriet regnes fra der låta starter (slagene før hoppes over)
  const beats = jub.cues?.beats ?? [];
  jubState.beat = Math.max(0, beats.findIndex((b) => b >= start));
  jubState.drops.clear();
  setCinematic(false);
  fly.active = false;
  controls.enabled = false;
  tour.start(drop - start, camera, true);
  jub.video.currentTime = start;
  if (jub.video.paused) void jub.play().catch(() => {});
  fyrLyd.start(JUB_FADE); // fyrverkeriet starter med låta
}
function stopJub() {
  dal.concert.setTitle(null);
  if (jubState.touring) tour.stop(camera);
  jubState.touring = false;
  controls.enabled = !cineOn;
  fyrLyd.stopp();
  if (!jubState.on && jub.video.paused) return;
  jubState.on = false;
  jub.pause();
  jub.stopCrowd();
  jub.fadeIn = 1;
  fw.clear();
}
function jubFrame(_dt: number) {
  if (!jubState.on) return;
  jub.setListener(true, 0); // låta høres fullt uansett hvor kameraet er
  const c = jub.cues;
  if (!jubState.toured && (c || performance.now() - jubState.t0 > 3000)) beginJubTour();
  const t = jub.video.currentTime;
  jub.fadeIn = jubState.toured ? Math.min(1, Math.max(0, (t - jubPath.start) / JUB_FADE)) : 0;
  if (jubState.touring) {
    const f = tour.update(_dt, jub.playing ? t - jubPath.start : null, camera, controls.target);
    if (f.drop || f.done) {
      // inn gjennom porten på droppet: pyro og CO2, og cinematic tar over inne i teltet
      tour.stop(camera);
      jubState.touring = false;
      fyrLyd.tonUt(2.5); // inne i teltet: bare låta og publikum
      dal.concert.fire('pyro');
      dal.concert.fire('co2');
      setCinematic(true);
    }
  }
  // fyrverkeriet følger dronen: over Samfundet til den tar av, så over Dødens dal
  const where = jubState.touring && tour.time < tour.entry - 12 ? 'samf' : 'dal';
  if (c && jubState.toured) {
    // salver på droppene (og en mindre over Samfundet også, så det smeller begge steder)
    for (const d of c.drops)
      if (t >= d && t - d < 0.5 && !jubState.drops.has(d)) {
        jubState.drops.add(d);
        fwSalvo('dal', 18, 70);
        fwSalvo('samf', 10, 60);
      }
    // en rakett på annethvert slag hele tiden, og tre om gangen i de kraftige partiene
    while (jubState.beat < c.beats.length && c.beats[jubState.beat] <= t) {
      const b = jubState.beat++;
      if (t - c.beats[b] > 1.5) continue; // hoppet fram i låta (litt slakk når bildefrekvensen er lav)
      const hype = c.hype.some(([a, e]) => c.beats[b] >= a && c.beats[b] <= e);
      if (c.count[b] % 2 === 0) fwSalvo(where, hype ? 3 : 1);
      else if (c.strength[b] > 0.75) fwSalvo(where, 1);
    }
  }
}
/** Historien: et tilbygg vokser opp fra bakken (skalering i høyden), se frame(). */
const vokser: { objs: THREE.Object3D[]; t: number } = { objs: [], t: -1 };
function growIn(objs: THREE.Object3D[], delay: number) {
  vokser.objs = objs;
  vokser.t = -delay;
  for (const o of objs) o.scale.y = 0.001;
}
function stopGrow() {
  for (const o of vokser.objs) o.scale.y = 1;
  vokser.objs = [];
  vokser.t = -1;
}
const NB_PARTS = ['nybygget', 'glassforbindelse'].map((n) => exterior.group.getObjectByName(n)).filter((o): o is THREE.Object3D => !!o);
function setNybygg(on: boolean) {
  hist.noNybygg = !on;
  for (const o of NB_PARTS) o.visible = on;
  applyVisibility();
}
/**
 * Bakken der huset står (historien, før og mens huset bygges i 1929): ellers er terrenget senket inne i
 * bygget (exterior.ts: surroundings), og uten huset ble det et hull i bakken. Bytter høydene i terrenget.
 */
const GROUND = exterior.group.getObjectByName('terreng') as THREE.Mesh | undefined;
const groundCache = new Map<string, Float32Array>();
let groundKey = '';
/** `absent`: delene (massing-id) som ikke står der; `null` = hele huset borte (jevn bakke overalt). */
function setGroundWithout(absent: string[] | null) {
  const key = absent ? absent.join(',') : '*';
  const fn = GROUND?.userData.heightsWithout as ((a: string[] | null) => Float32Array) | undefined;
  if (!GROUND || !fn || key === groundKey) return;
  groundKey = key;
  let y = groundCache.get(key);
  if (!y) groundCache.set(key, (y = fn(absent)));
  const pos = GROUND.geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setY(i, y[i]);
  pos.needsUpdate = true;
  GROUND.geometry.computeVertexNormals();
  GROUND.geometry.computeBoundingSphere();
}
/**
 * Trafon (historien): Samfundets egen modell fra 1995, da Samfundet kjøpte bygget. Før det står kartets hvite
 * kloss der (samfundetsBygg.ts tar vare på den som «trafon-kart»). Kartet lastes etter modellen, så de slås opp her.
 */
const trafonBytte = { timer: 0 };
function setTrafonEgen(on: boolean) {
  clearTimeout(trafonBytte.timer);
  const t = surroundings?.getObjectByName('trafon');
  const k = surroundings?.getObjectByName('trafon-kart');
  if (!t || !k) return;
  t.visible = on;
  k.visible = !on;
}
/** Hovedbygningen på Gløshaugen (63,4194° N, 10,4022° Ø), midt i bildet på første stopp i historien. */
const GLOSHAUGEN = new THREE.Vector3(-194, 30, 457);
/** Cirkus i Prinsens gate (cirkus.ts): Samfundets første hus, står i historien til det ble revet i 1951. */
function setCirkus(on: boolean) {
  const c = surroundings?.getObjectByName('cirkus');
  if (c) c.visible = on;
  // gangveien over plassen der Cirkus sto (kartet er fra i dag) vises bare når bygget ikke står der
  surroundings?.traverse((o) => {
    if (o.name === 'cirkus-veier') o.visible = !on;
  });
}
/** Kameraet mot Cirkus: posisjon og blikkpunkt i byggets lokale koordinater (inngangen mot −z). */
function flyToCirkus(pos: [number, number, number], target: [number, number, number]) {
  const c = surroundings?.getObjectByName('cirkus');
  if (!c) return false;
  c.updateMatrixWorld(true);
  flyArc(c.localToWorld(new THREE.Vector3(...pos)), c.localToWorld(new THREE.Vector3(...target)));
  return true;
}
/** Lokalene som lyser gjennom bygget samtidig (historien og kapitlene i Næringsliv). */
let glowIds: string[] = [];
function setVenueGlow(ids: string[]) {
  glowIds = ids;
  for (const v of venues.values()) v.hl.visible = ids.includes(v.def.id) || v === hoverVenue;
}
/**
 * Huset i gult (historien: «Da huset var gult», før 1963). Fasadene er malt i teksturer (canvas), så de røde
 * pikslene byttes mot gult med samme lysstyrke (pussen og skyggene beholdes); røde flatfarger byttes også.
 * Originalene tas vare på og settes tilbake etterpå.
 */
const redMats = new Map<THREE.MeshStandardMaterial, THREE.Color>();
const yellowMaps = new Map<THREE.MeshStandardMaterial, { orig: THREE.Texture; yellow: THREE.Texture }>();
function yellowTexture(t: THREE.Texture): THREE.Texture | null {
  const img = t.image as CanvasImageSource & { width: number; height: number };
  if (!img?.width) return null;
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height);
  const px = d.data;
  let red = 0;
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i], gg = px[i + 1], b = px[i + 2];
    if (r > 60 && r > gg * 1.5 && r > b * 1.5) {
      red++;
      const k = Math.min(1.25, r / 175); // lysstyrken i pussen i forhold til grunnfargen
      px[i] = Math.min(255, 232 * k);
      px[i + 1] = Math.min(255, 196 * k);
      px[i + 2] = Math.min(255, 118 * k);
    }
  }
  if (red < (px.length / 4) * 0.1) return null; // ikke en rød fasade
  g.putImageData(d, 0, 0);
  const y = new THREE.CanvasTexture(c);
  for (const k of ['wrapS', 'wrapT', 'flipY', 'anisotropy', 'colorSpace', 'rotation', 'magFilter', 'minFilter', 'generateMipmaps'] as const) (y as any)[k] = (t as any)[k];
  y.repeat.copy(t.repeat);
  y.offset.copy(t.offset);
  y.center.copy(t.center);
  return y;
}
let yellowScanned = false;
function setHouseYellow(on: boolean) {
  if (on && !yellowScanned) {
    yellowScanned = true;
    const hsl = { h: 0, s: 0, l: 0 };
    const seen = new Set<THREE.Material>();
    exterior.building.traverse((o) => {
      const mm = (o as THREE.Mesh).material;
      if (!mm) return;
      for (const m of (Array.isArray(mm) ? mm : [mm]) as THREE.MeshStandardMaterial[]) {
        if (!m.color || seen.has(m)) continue;
        seen.add(m);
        if (m.map) {
          const y = yellowTexture(m.map);
          if (y) yellowMaps.set(m, { orig: m.map, yellow: y });
          continue;
        }
        m.color.getHSL(hsl);
        if ((hsl.h < 0.05 || hsl.h > 0.95) && hsl.s > 0.35 && hsl.l > 0.08 && hsl.l < 0.6) redMats.set(m, m.color.clone());
      }
    });
  }
  for (const [m, c] of redMats) {
    if (on) m.color.setRGB(0.8, 0.6, 0.22).multiplyScalar(Math.min(1.2, c.r / 0.45));
    else m.color.copy(c);
  }
  for (const [m, t] of yellowMaps) m.map = on ? t.yellow : t.orig;
}
/** Sesam-skiltene (det runde skiltet og «stedet for god mat») på begge sider av inngangen: Sesam kom i 1991. */
let sesamFronts: THREE.Object3D[] | null = null;
function setSesamSigns(on: boolean) {
  if (!sesamFronts) {
    sesamFronts = [];
    exterior.building.traverse((o) => {
      if (o.name === 'sesam' && o.userData.setSigns) sesamFronts!.push(o);
    });
  }
  for (const f of sesamFronts) (f.userData.setSigns as (on: boolean) => void)(on);
}
/** Tilbake til vanlig modell etter historien. */
function histReset() {
  hist.rise = -1;
  setGroundWithout([]);
  setTrafonEgen(true);
  setCirkus(false);
  setSesamSigns(true);
  sky.group.visible = true;
  sal.rig.teknikk.visible = true;
  if (hist.noDal) {
    hist.noDal = false;
    applyVisibility();
  }
  if (LED_SKJERM) LED_SKJERM.visible = true;
  stopGrow();
  setEra(9999);
  hoistFlag(false);
  stopJub();
  if (hist.blackout) {
    hist.blackout = false;
    applyLook();
    if (lysbord.preset === 'krig') lysbord.reset(); // salslyset tilbake etter krigsårene
  }
  setHouseYellow(false);
  setVenueGlow([]);
  if (revy.current) {
    revy.set(null);
    ui.setRevy(null);
  }
  if (hist.noNybygg) setNybygg(true);
  exterior.building.visible = true;
  applyVisibility(); // klippeplanet tilbake
}
const outStation = (name: string) => OUT_STATIONS.findIndex((s) => s.name === name);
function histScene(s: HistStop) {
  stopScenes();
  histReset();
  controls.autoRotate = false;
  controls.enabled = true;
  if (!s.nybygg) setNybygg(false);
  if (s.noHouse) exterior.building.visible = false; // før 1929 sto det ikke noe hus i Elgeseter gate
  // ingen grop i bakken der huset (eller nybygget, glassgården og glasstårnet) ikke står ennå
  const aarG = Number(s.year.match(/\d{4}/)?.[0] ?? 9999);
  setGroundWithout(
    s.noHouse || s.scene === 'bygg'
      ? null
      : [...(s.nybygg ? [] : ['nybygg', 'glassgarden']), ...(aarG < 2012 ? ['glasstarn'] : [])],
  );
  // LED-skjermen over inngangen kom i 2018: skjult på stoppene med årstall før det
  const aar = Number(s.year.match(/\d{4}/)?.[0] ?? 9999);
  if (LED_SKJERM) LED_SKJERM.visible = aar >= 2018;
  setEra(aar);
  setSesamSigns(aar >= 1991); // Sesam-skiltene kom med Sesam i 1991
  setTrafonEgen(aar >= 1995); // Samfundet kjøpte Trafon i 1995, før det står kartets hvite kloss der
  setCirkus(aar < 1951); // Cirkus i Prinsens gate ble revet i januar 1951
  sal.rig.teknikk.visible = aar >= 1977; // Storsalen: ingen høyttalere, trosser, åttekant eller infoskjermer før 1977
  sky.group.visible = aar >= 1991; // lyskasterne på taket: ikke på de eldste stoppene (de svevde i lufta før huset sto)
  hist.noDal = aar < 2009; // festivalteltet i Dødens dal kom i 2009
  applyVisibility();
  hist.blackout = s.scene === 'krig' || s.scene === 'krig-sal'; // mørklagt under krigen (setLook nederst)
  if (hist.blackout) lysbord.setPreset('krig'); // Storsalen står mørk og trist under krigen
  const ute = () => {
    if (mode !== 'ute') setMode('ute');
    setPlace('samfundet');
  };
  const night = s.scene === 'krig' || s.scene === 'krig-sal' || s.scene === 'kveld' || s.scene === 'dal' || s.scene === 'jubileum';
  switch (s.scene) {
    case 'byen':
      // 1910: høyt over byen, med Gløshaugen (hovedbygningen til NTH) midt i bildet
      ute();
      flyArc(new THREE.Vector3(GLOSHAUGEN.x + 330, 520, GLOSHAUGEN.z - 230), GLOSHAUGEN);
      break;
    case 'cirkus':
      // 1912: Cirkus i Prinsens gate, fra lufta over krysset foran inngangen
      ute();
      if (!flyToCirkus([-22, 42, -72], [0, 3, 0])) flyTo(new THREE.Vector3(-170, 150, -170), new THREE.Vector3(260, 0, 40));
      break;
    case 'sentrum':
      // Cirkus i Prinsens gate høyere oppe, med byen rundt
      ute();
      if (!flyToCirkus([-50, 85, -135], [0, 3, 0])) flyTo(new THREE.Vector3(-170, 150, -170), new THREE.Vector3(260, 0, 40));
      break;
    case 'bygg':
      ute();
      flyTo(new THREE.Vector3(-95, 34, -96), new THREE.Vector3(0, 7, 4));
      hist.rise = 0; // huset vokser opp nedenfra (frame())
      break;
    case 'krig':
    case 'kveld':
      ute();
      {
        const v = exteriorView();
        flyTo(v.pos, v.target);
      }
      break;
    case 'gate':
      goOutStation(outStation('Elgeseter gate'));
      break;
    case 'trafon':
      // 1995: kartets hvite kloss en liten stund, så vokser Samfundets Trafon opp fra bakken
      ute();
      flyTo(new THREE.Vector3(TRAFON.x - 22, 19, TRAFON.z - 52), new THREE.Vector3(TRAFON.x, 4, TRAFON.z));
      {
        const t = surroundings?.getObjectByName('trafon');
        const k = surroundings?.getObjectByName('trafon-kart');
        if (t && k) {
          t.visible = true;
          k.visible = true;
          growIn([t], 2.2);
          trafonBytte.timer = window.setTimeout(() => (k.visible = false), 2200);
        }
      }
      break;
    case 'frigjoring':
      ute();
      // fra gata foran inngangen, med blikket opp mot toppen der flagget heises
      flyTo(new THREE.Vector3(4, terrainHeight(4, -66) + 3, -66), new THREE.Vector3(1, 17, 8));
      hoistFlag(true); // 17. mai 1945: flagget til topps
      controls.autoRotate = true; // kameraet panorerer rolig rundt huset
      controls.autoRotateSpeed = 0.3;
      break;
    case 'gul':
      goOutStation(outStation('Elgeseter gate')); // samme vinkel som postkortet
      setHouseYellow(true);
      break;
    case 'nybygg':
      goOutStation(outStation('Fra luften'));
      break;
    case 'sondre-side':
      // 2012: den gamle sørfasaden en liten stund, så vokser Lyche-buene, glasstårnet og Luka opp
      ute();
      flyTo(new THREE.Vector3(-66, 16, -12), new THREE.Vector3(-15, 5, 14));
      if (FLOY && FLOY_FOR_2012 && LYCHE_ARKADE) {
        FLOY.visible = false;
        FLOY_FOR_2012.visible = true;
        for (const o of SONDRE_SIDE) o.visible = true;
        growIn([LYCHE_ARKADE, ...SONDRE_SIDE], 2.2);
      }
      break;
    case 'byggeprosjekter':
      ute();
      {
        const v = exteriorView();
        flyTo(v.pos, v.target);
      }
      setVenueGlow(['selskapssiden', 'strossa', 'rundhallen', 'klubben', 'bodegaen']);
      break;
    case 'sal':
      setMode('storsalen');
      goStation(sal.stations.findIndex((x) => x.name === 'Gulvet'));
      break;
    case 'krig-sal':
      // krigsårene inne: Storsalen mørklagt (lysbord-preset 'krig')
      setMode('storsalen');
      goStation(sal.stations.findIndex((x) => x.name === 'Galleriet'));
      break;
    case 'sal-galleri':
      setMode('storsalen');
      goStation(sal.stations.findIndex((x) => x.name === 'Galleriet'));
      break;
    case 'revy':
      setRevy('chaerrity');
      break;
    case 'dal':
      if (mode !== 'ute') setMode('ute');
      setPlace('dodensdal');
      concertView(0);
      break;
    case 'jubileum':
      // UKA 100 år: konserten i Dødens dal går med låta, kameraet starter ved Samfundet (jubFrame)
      if (mode !== 'ute') setMode('ute');
      setPlace('dodensdal');
      setConcert(true, false);
      flyTo(new THREE.Vector3(samfTop.x - 120, 38, samfTop.z - 150), new THREE.Vector3(samfTop.x, 42, samfTop.z));
      startJub();
      break;
  }
  setLook(night);
  if (s.scene === 'krig' || s.scene === 'krig-sal') sky.setOn(false, true); // mørkt hus, ingen skybeams (snu dem av med en gang)
  resize(); // kameraet sentreres ved siden av kortet
}

const visning = createVisning({
  onNlView: nlView,
  isNight: () => night,
  setNight: (n) => {
    setLook(n);
    nlShow();
  },
  onNlHover: nlHover,
  hasVenue: (id) => venues.has(id),
  onPresentEnd() {
    nlTight = false;
    ui.showSyn(null);
    setVenueGlow([]);
    setHoverVenue(null);
    controls.autoRotate = false;
    goOutStation(0); // tilbake til oversikten over Samfundet (lukker lokalet som vises)
  },
  onOpplevHome: opplevHome,
  onHistStop: histScene,
  histSceneMusicTime: () => (jubState.on && !jub.video.paused ? jub.video.currentTime : null),
  onOpplev(what) {
    controls.autoRotate = false;
    if (what === 'dal') {
      void startTour();
      return;
    }
    stopScenes();
    controls.enabled = false;
    film.start();
  },
  onOpplevLeave() {
    stopScenes();
    histReset();
    controls.autoRotate = false;
    controls.enabled = true;
    setLook(false);
    goOutStation(0);
    ui.collapse(false);
  },
});
visning.onChange(() => {
  resize();
  nlShow();
});

// --- Størrelse ------------------------------------------------------------
function resize() {
  const { clientWidth: w, clientHeight: h } = app;
  renderer.setSize(w, h, false);
  mimre.setSize(w, h);
  camera.aspect = w / h;
  const side = document.querySelector<HTMLElement>('.side');
  let offset = w > 700 && side ? (side.offsetLeft + side.offsetWidth) / 2 : 0;
  // mobil: panelet er et bunnark, så kameraet sentreres i den synlige delen over det
  const sheetOpen = w <= 700 && side && !side.classList.contains('collapsed') && !document.body.classList.contains('touring');
  let offsetY = sheetOpen ? side.offsetHeight / 2 : 0;
  // Næringsliv: prospektet står til venstre (bunnark på mobil), så kameraet sentreres i resten av bildet
  const nlPage = document.querySelector<HTMLElement>('.nl:not(.hidden) .nl-page');
  if (nlPage && w > 700) offset = (nlPage.offsetLeft + nlPage.offsetWidth) / 2;
  else if (nlPage) offsetY = (h - nlPage.offsetTop) / 2;
  // kortet i Historien til UKA står til høyre (bunnark på mobil)
  const pcard = document.querySelector<HTMLElement>('.hist:not(.hidden) .hist-card');
  if (pcard && w > 700) [offset, offsetY] = [-(w - pcard.offsetLeft) / 2, 0];
  else if (pcard) [offset, offsetY] = [0, (h - pcard.offsetTop) / 2];
  camera.setViewOffset(w, h, -offset, offsetY, w, h);
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// start i bygg-visningen
{
  const v = exteriorView();
  camera.position.copy(v.pos);
  controls.target.copy(v.target);
}
setMode('ute');

// Varm opp shaderne mens siden laster, så første snitt, lokale, kveldsvisning eller tur inn i salen
// ikke fryser: hver tilstand (åpent bygg dag og kveld, Storsal-modus) tegnes én gang med et kamera som
// ser hele tomta. (compileAsync holder ikke: den kjenner ikke klippeplanene før det tegnes, og
// skyggekartenes dybdeprogrammer lages bare ved en ekte tegning.) Etter hver tilstand tegnes den
// vanlige visningen i samme oppgave, så bare den vises.
{
  // alle lys virker i begge lagene, så røntgenbildet har samme lysoppsett (og samme shadere)
  scene.traverse((o) => {
    if ((o as THREE.Light).isLight) o.layers.enable(XRAY);
  });
  const warmCam = new THREE.PerspectiveCamera(110, 1, 1, 6000);
  warmCam.position.set(bldCenter.x, bldCenter.y + 700, bldCenter.z);
  warmCam.lookAt(bldCenter);
  warmCam.layers.enableAll();
  const fog = scene.fog;
  const env = scene.environment;
  const openAll = (n: boolean) => {
    slabs.visible = sal.group.visible = signs.group.visible = true;
    for (const g of interiors.values()) g.visible = true;
    for (const c of hlRoot.children) c.visible = true;
    for (const v of venues.values()) v.fx.visible = true;
    xrayOutline.visible = true;
    nightLights.visible = n;
    sky.setOn(n, true);
    scene.environment = n ? envs.dusk : envs.sky;
  };
  const insideState = () => {
    mode = 'storsalen';
    applyVisibility();
    exterior.group.visible = false;
    outLights.visible = false;
    nightLights.visible = false;
    scene.fog = null;
    scene.environment = envs.room;
    // konserten i Storsalen i drift, så publikum, strålene og lampene er kompilert
    salKonsert.setOn(true);
    salKonsert.update(46.5);
    revy.warm(true);
    mimre.warm(true);
    lysbord.warm(true);
    tyven.warm(true);
  };
  const restore = () => {
    mode = 'ute';
    place = 'samfundet';
    if (!concertOn) dal.concert.setOn(false);
    if (!salConcertOn) salKonsert.setOn(false);
    revy.warm(false);
    mimre.warm(false);
    lysbord.warm(false);
    tyven.warm(false);
    scene.fog = fog;
    scene.environment = env;
    outLights.visible = true;
    nightLights.visible = night;
    sky.setOn(night, true);
    for (const c of hlRoot.children) c.visible = false;
    for (const v of venues.values()) v.fx.visible = false;
    xrayOutline.visible = false;
    applyVisibility();
    if (hoverVenue) hoverVenue.hl.visible = true;
  };
  const siteState = (n: boolean) => {
    place = 'dodensdal';
    applyVisibility();
    dal.interior.visible = true;
    // konserten i full drift (lasere, blindere, strober), så alt er kompilert
    dal.concert.setOn(true);
    dal.concert.update(46.5); // et laserparti i demo-takten
    dal.concert.group.traverse((o) => {
      o.visible = true;
    });
    for (const c of hlRoot.children) c.visible = true;
    nightLights.visible = n;
    scene.environment = n ? envs.dusk : envs.sky;
  };
  const steps = [() => openAll(false), () => openAll(true), insideState, () => siteState(false), () => siteState(true)];
  let i = 0;
  const next = () => {
    if (mode !== 'ute' || focus || cutHeight !== null || night) return; // brukeren har allerede begynt
    steps[i]();
    renderer.render(scene, warmCam);
    if (i === 0) {
      renderer.autoClear = false;
      renderer.render(overlayScene, overlayCam);
      renderer.autoClear = true;
    }
    restore();
    renderer.render(scene, camera);
    if (++i < steps.length) setTimeout(next, 50);
  };
  setTimeout(next, 300);
}

// --- Render-løkke ---------------------------------------------------------
const clock = new THREE.Clock();
// three.js starter ikke neste frame hvis en frame kaster en feil (da fryser bildet for godt), så hver
// frame kjøres i try/catch: feilen logges (én gang per melding) og neste frame kommer likevel
const frameErrors = new Set<string>();
renderer.setAnimationLoop(() => {
  try {
    frame();
  } catch (e) {
    const msg = String((e as Error)?.stack ?? e);
    if (!frameErrors.has(msg)) {
      frameErrors.add(msg);
      console.error('Feil i en frame (løkka fortsetter):', e);
    }
  }
});
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const k = 1 - Math.exp(-dt * 4);

  if (fly.active && fly.arc) flyArcFrame(dt);
  else if (fly.active) {
    camera.position.lerp(fly.pos, k);
    controls.target.lerp(fly.target, k);
    if (camera.position.distanceTo(fly.pos) < 0.02 && controls.target.distanceTo(fly.target) < 0.02) fly.active = false;
  }

  if (mode === 'planer') {
    const kf = 1 - Math.exp(-dt * 8);
    for (const fo of plans.floors) {
      fo.group.position.y += ((targetY.get(fo) ?? fo.baseY) - fo.group.position.y) * kf;
      const cur = currentOpacity.get(fo) ?? 1;
      const next = cur + ((targetOpacity.get(fo) ?? 1) - cur) * kf;
      if (Math.abs(next - cur) > 1e-3 || !currentOpacity.has(fo)) setOpacity(fo.group, next);
      currentOpacity.set(fo, next);
    }
    const t = clock.elapsedTime;
    for (const s of plans.spots) {
      s.mesh.rotation.y = t * 1.2;
      s.mesh.position.y = (s.spot.height ?? 1.5) + 0.7 + Math.sin(t * 2 + s.mesh.id) * 0.15;
    }
  }

  updateXray(dt);
  sky.update(dt, clock.elapsedTime);
  if (concertOn) dal.concert.update(clock.elapsedTime, movieOn ? movie.update(dt) : jubState.on ? jub.update(dt) : undefined);
  jubFrame(dt);
  fw.update(dt);
  mimre.update(dt);
  // miljølyset (refleksjonene) i salen dimmes med salslyset under filmen
  if (!salConcertOn) {
    // lysbordet: presets, følgespoten mot det man ser på (når man går rundt), og Mimrestund som demper salen
    let aim: THREE.Vector3 | null = null;
    if (hand.active) {
      // håndstyring: spotten flytter seg like mye som hånden fra der den tok tak (ca. 80° over hele bildet)
      const h = hand.update();
      if (h.gripStart) {
        lysbord.followDir(handDir);
        handBase.yaw = Math.atan2(handDir.x, handDir.z);
        handBase.pitch = Math.asin(THREE.MathUtils.clamp(handDir.y, -1, 1));
      }
      if (h.grip) {
        const GAIN = 1.4;
        const yaw = handBase.yaw - h.dx * GAIN;
        const pitch = THREE.MathUtils.clamp(handBase.pitch - h.dy * GAIN, -1.2, 0.6);
        handDir.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
        lysbord.followPos(handPos);
        aim = walk.pick(handPos, handDir, deskAim) ?? deskAim.copy(handPos).addScaledVector(handDir, 25);
        lysbord.setIris(h.near);
      }
    } else if (walk.active) aim = walk.pick(camera.position, camera.getWorldDirection(deskRay), deskAim);
    lysbord.update(dt, { house: mimre.house, spots: mimre.spots, aim });
    // minispillet: blackout når lyden i låta kommer (eller etter litt tid hvis spilleren ikke svarer)
    if (tyvGame) {
      tyvGame.t += dt;
      const mt = music.time;
      if (!tyvGame.dark && ((mt >= 0 && mt >= TYV_BLACKOUT_AT) || tyvGame.t > 9)) {
        tyvGame.dark = true;
        lysbord.setPreset('blackout');
        lysbord.setFollow(true);
        tyven.start(60);
        tyvHud.cue('Lys av! Finn tyven!', 1800, true);
        syncDesk();
      }
    }
    const roundOver = tyven.update(dt, camera, tyvGame?.dark ? lysbord.cone() : null);
    if (tyvGame?.dark) tyvHud.set(tyven.score, tyven.timeLeft);
    if (roundOver) stopTyv(true);
    if (mode === 'storsalen') scene.environmentIntensity = 0.22 * lysbord.env;
    // «trykk E» når man står ved pulten
    sal.group.localToWorld(deskStand.copy(lysbord.standAt));
    const nearDesk = walk.active && mode === 'storsalen' && Math.hypot(camera.position.x - deskStand.x, camera.position.z - deskStand.z) < 2.0 && Math.abs(camera.position.y - deskStand.y - 1.65) < 0.9;
    if (!nearDesk && hand.active) setHand(false); // kameraet slås av når man går fra pulten
    deskUI.setNear(nearDesk);
  } else deskUI.setNear(false);
  if (mimre.active && !salConcertOn && mode === 'storsalen') {
    // kameraet zoomer inn på lerretet når filmen begynner (vidvinkelen inne i salen er 60°)
    const fov = walk.active ? 62 : 60 - 26 * mimre.zoom;
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }
  if (salConcertOn) {
    salKonsert.update(clock.elapsedTime, movieOn ? movie.update(dt) : undefined);
    // miljølyset (refleksjonene) i salen dimmes med salslyset
    scene.environmentIntensity = 0.22 * (0.12 + 0.88 * salKonsert.house);
    if (movieOn || movie.crowdOn) movie.setListener(true, 0);
  }
  // pyro holdt inne på utvalgte dropp i aftermovien (data/aftermovie.json)
  const hold = concertOn && movieOn && movie.pyroHold;
  if (hold !== moviePyro) {
    dal.concert.pyroHold((moviePyro = hold));
  }
  if (concertOn && movieOn && movie.pyroShot) dal.concert.fire('pyro'); // alle fyrer på tidene i «pyro_alle»
  const cd = cineFor().d;
  if (tourOn) {
    const f = tour.update(dt, movieOn && movie.playing ? movie.video.currentTime : null, camera, controls.target);
    ui.setTourFrame(f);
    if (f.drop) {
      // inn i teltet på droppet: pyro, CO2 og blindere
      dal.concert.fire('pyro');
      dal.concert.fire('co2');
    }
    if (f.done) {
      // cinematic tar over, i fullskjerm (panelet ligger bak «Meny»-knappen)
      stopTour();
      ui.collapse(true);
      setCinematic(true);
    }
  }
  flagFrame(performance.now());
  if (vokser.objs.length) {
    vokser.t += dt;
    if (vokser.t >= 0) {
      if (FLOY_FOR_2012?.visible && vokser.objs.includes(LYCHE_ARKADE!)) {
        FLOY_FOR_2012.visible = false; // buevinduene byttes mot arkaden i det den begynner å vokse
        FLOY!.visible = true;
      }
      const k = Math.min(1, vokser.t / 2.5);
      const e = k * k * (3 - 2 * k);
      for (const o of vokser.objs) o.scale.y = Math.max(0.001, e);
      if (k >= 1) vokser.objs = [];
    }
  }
  if (hist.rise >= 0) {
    // 1929: huset vokser opp nedenfra (klippeplanet stiger fra bakken til over taket på ca. 5 s)
    hist.rise = Math.min(1, hist.rise + dt / 5);
    const e = hist.rise * hist.rise * (3 - 2 * hist.rise);
    setClipY(hist.rise >= 1 ? 1e4 : -1.5 + e * (CUT_TOP + 1.5));
    if (hist.rise >= 1) {
      hist.rise = -1;
      setGroundWithout(['nybygg', 'glassgarden', 'glasstarn']); // huset står: gropa inne i bygget tilbake (bakken stikker ellers opp gjennom gulvene)
    }
  }
  if (film.active) {
    fly.active = false;
    const f = film.update(dt, camera, controls.target);
    visning.filmOverlay(f);
    if (f.pyro) {
      dal.concert.fire('pyro');
      dal.concert.fire('co2');
    }
    if (f.done) {
      visning.filmEnd();
      setCinematic(true); // konserten fortsetter bak sluttkortet
    }
  }
  if (cineOn && cd) cine.update(cd, clock.elapsedTime, camera, controls.target);
  visCineBack();
  ui.setCineFrame(cineOn || tourOn || film.active, cineOn && cine.heli, clock.elapsedTime + 21 * 3600);
  ui.setShot(cineOn && visning.current !== 'opplev' ? `${cine.number} · ${cine.name}` : null); // kameranummeret er for oss, ikke i Opplev UKA
  ui.setVideoTime(videoTimer && movieOn && visning.current !== 'opplev' ? movie.video.currentTime : null);
  // credit for videoen: i starten (etter droppet inne i teltet under omvisningen) og mot slutten
  {
    const t = movie.video.currentTime;
    const t0 = tourOn ? 27 : 1.5;
    const d = movie.video.duration || 0;
    ui.setCredit(movieOn && movie.playing && ((t > t0 && t < t0 + 8) || (d > 20 && t > d - 9 && t < d - 0.5)));
  }
  // lyden fra aftermovien: klar inne i teltet, dempet og svakere utenfor
  if ((movieOn || movie.crowdOn) && !salConcertOn) {
    const lp = worldToDal(camera.position, tmpLocal);
    const t = SITE.tent;
    const inside = lp.x > t.x0 && lp.x < t.x1 && lp.z > t.z0 && lp.z < t.z1 && lp.y < t.ridge;
    const dx = Math.max(t.x0 - lp.x, 0, lp.x - t.x1);
    const dz = Math.max(t.z0 - lp.z, 0, lp.z - t.z1);
    movie.setListener(inside, Math.hypot(dx, dz, Math.max(0, lp.y - t.eave)));
  }
  if (hoverVenue) {
    const pulse = 0.5 + 0.5 * Math.sin(clock.elapsedTime * 4);
    hoverVenue.hlFill.opacity = 0.1 + 0.12 * pulse;
  }

  if (walk.active) {
    walk.update(dt);
    walk.target(controls.target); // blikkpunktet følger med (salen eller Rundhallen, se lookingUnder)
  } else if (!cineOn && !tourOn && !jubState.touring && !film.active) controls.update();
  // (dronen i UKA 100 år styrer kameraet selv: OrbitControls ville løftet det over blikkpunktet, ut av
  // porten og opp gjennom gavlduken)
  // tåka følger hvor langt ut kameraet er, så kanten av kartet alltid forsvinner, men nærbildet er klart
  if (scene.fog instanceof THREE.Fog && mode === 'ute') {
    const dist = camera.position.distanceTo(controls.target);
    scene.fog.near = Math.max(450, dist * 0.8 + 200);
    scene.fog.far = scene.fog.near + 1000;
  }
  if (mode === 'storsalen') {
    if (!cineOn && !walk.active) clampInside(); // cinematic går også ut på galleriet og bak portalen
    const under = lookingUnder();
    if (under !== salUnder) setSalLevel(under);
  }

  renderFrame();
  if (mode === 'storsalen') mimre.renderCss(camera);
}

// Feilsøking i dev: window.__samf
if (import.meta.env.DEV) Object.assign(window, { __samf: { THREE, renderer, camera, controls, sal, scene, setMode, goStation, fly, setCut, setLook, goOutStation, focusVenue, xr, renderFrame, setConcert, concertView, movie, startMovie, dal, salKonsert, startSalConcert, stopSalConcert, revy, setRevy, mimre, setMimre, playMimre, walk, startWalk, stopWalk, lysbord, hand, setHand, tyven, startTyv, stopTyv, setCinematic, dalCine, salCine, tour, startTour, stopTour, fw, jub, jubState } });

// visningen fra adressen: Opplev UKA uten parameter, ellers ?visning=backstage (utviklermenyen), start eller naringsliv
{
  const v = visning.fromUrl();
  if (v !== 'backstage') visning.set(v);
}

// --- Tilbakemeldinger: knappen nede i hjørnet, med skjermbilde og «hopp hit»-lenke (ui/feedback.ts) ---
const r3 = (v: THREE.Vector3) => [v.x, v.y, v.z].map((x) => +x.toFixed(2));
createFeedback({
  grabScene() {
    renderFrame(); // tegnes på nytt og kopieres med en gang, før nettleseren tømmer lerretet
    const src = renderer.domElement;
    const c = document.createElement('canvas');
    c.width = src.width;
    c.height = src.height;
    c.getContext('2d')!.drawImage(src, 0, 0);
    return c;
  },
  state: () => ({
    visning: visning.current,
    modus: mode,
    sted: place,
    kveld: night,
    lokale: focus?.def.id ?? null,
    snitt: cutHeight,
    kamera: r3(camera.position),
    blikk: r3(controls.target),
    gaar: walk.active,
    konsert: concertOn,
    salkonsert: salConcertOn,
    mimre: mimre.active,
    cinematic: cineOn,
    omvisning: tourOn,
  }),
  link() {
    const url = new URL(location.href);
    url.searchParams.set('til', [mode, place, night ? 'kveld' : 'dag', focus?.def.id ?? ''].join('~'));
    url.searchParams.set('kam', [...r3(camera.position), ...r3(controls.target)].join(','));
    return url.toString();
  },
});

// «hopp hit» fra en tilbakemelding: ?til=modus~sted~dag|kveld~lokale&kam=x,y,z,tx,ty,tz
{
  const q = new URLSearchParams(location.search);
  const til = q.get('til');
  if (til) {
    const [m, p, n, v] = til.split('~');
    if (n === 'kveld') setLook(true);
    if (m === 'storsalen' || m === 'planer') setMode(m);
    else if (v && venues.has(v)) focusVenue(v);
    else if (p === 'dodensdal') {
      setPlace('dodensdal');
      ui.setOutStation(null);
    }
    const k = (q.get('kam') ?? '').split(',').map(Number);
    if (k.length === 6 && k.every(Number.isFinite)) {
      fly.active = false;
      camera.position.set(k[0], k[1], k[2]);
      controls.target.set(k[3], k[4], k[5]);
      controls.update();
    }
    const url = new URL(location.href);
    url.searchParams.delete('til');
    url.searchParams.delete('kam');
    history.replaceState(null, '', url);
  }
}
