import * as THREE from 'three';
import { beamGeometry, beamMaterial, instancedBeamMaterial } from './beams';
import { SAL, type SalRig } from './storsalen';

/*
 * Lysbordet på teknikkplassen øverst over inngangen: presets for salslyset (med krysstoning), en
 * masterfader, blinder (hold inne), en følgespot som følger blikket, og en discokule som senkes ned fra
 * kransen med stråler ut i salen.
 *
 * Lysbordet eier salslyset (storsalen-lys) og de selvlysende delene på scenen (de blå veggpanelene,
 * blinderne, parkannene og kulissene i revyene). Mimrestund demper salen gjennom `house` og slår av de
 * blå spottene gjennom `spots`; konsertmodusen styrer lyset selv, og da står lysbordet stille.
 *
 * Alle lysene lysbordet legger til (følgespoten og pinspoten på discokula) står alltid i salen med
 * styrke 0 når de er av, så skyggeleggerne ikke bygges om når de slås på.
 */

export interface DeskPreset {
  id: string;
  name: string;
  /** Fargen på lampa i tasten. */
  led: string;
  /** Krysstoning (s). */
  fade: number;
}

export const PRESETS: DeskPreset[] = [
  { id: 'normal', name: 'Salslys', led: '#ffe2b0', fade: 1.6 },
  { id: 'kino', name: 'Kino', led: '#8fa6ff', fade: 2.2 },
  { id: 'revy', name: 'Revy', led: '#ff6fae', fade: 1.4 },
  { id: 'solnedgang', name: 'Gyllen', led: '#ff9a4a', fade: 2.4 },
  { id: 'uka', name: 'UKA-rød', led: '#ff2a3c', fade: 1.2 },
  { id: 'disco', name: 'Disco', led: '#b46bff', fade: 0.5 },
  { id: 'blackout', name: 'Blackout', led: '#3a3a3a', fade: 0.25 },
];

/** Hvordan salen lyser: styrker (1 = vanlig) og farger per lysgruppe. */
interface Look {
  hemi: number;
  hemiC: THREE.Color;
  room: number[];
  roomC: THREE.Color[];
  stage: number;
  stageC: THREE.Color;
  house: number;
  houseC: THREE.Color;
  gallery: number;
  galleryC: THREE.Color;
  /** De selvlysende delene på scenen (kulissene i revyen, blindere og parkanner). */
  stageEm: number;
  /** De blå veggpanelene på hver side av scenen, og fargen deres. */
  panels: number;
  panelsC: THREE.Color;
  /** Strålene i revykulissene (de blå spottene), og fargen deres. */
  beams: number;
  beamsC: THREE.Color;
  /** Miljølyset (refleksjonene). */
  env: number;
}

const C = (c: THREE.ColorRepresentation) => new THREE.Color(c);
const hsl = (h: number, s: number, l: number) => new THREE.Color().setHSL(((h % 1) + 1) % 1, s, l);
const BPM = 124;

/** Konserten i Storsalen kjenner igjen lysene på samme måte (storsalKonsert.ts). */
type Role = 'hemi' | 'stage' | 'house' | 'room' | 'gallery';

export function buildLysbord(rig: SalRig, roomLights: THREE.Object3D | null) {
  const group = new THREE.Group();
  group.name = 'lysbord';

  // ---------- salslyset ----------
  const lights: { l: THREE.Light; role: Role; i0: number; c0: THREE.Color; gc0?: THREE.Color }[] = [];
  roomLights?.traverse((o) => {
    const l = o as THREE.Light;
    if (!l.isLight) return;
    const spot = (l as THREE.SpotLight).isSpotLight;
    const hex = l.color.getHex();
    const role: Role = (l as THREE.HemisphereLight).isHemisphereLight ? 'hemi' : spot ? (l.castShadow ? 'stage' : 'house') : hex === 0xffc98a ? 'gallery' : 'room';
    lights.push({ l, role, i0: l.intensity, c0: l.color.clone(), gc0: (l as THREE.HemisphereLight).groundColor?.clone() });
  });
  const roomCount = lights.filter((x) => x.role === 'room').length;
  const base = (role: Role) => lights.find((x) => x.role === role)?.c0.clone() ?? C('#ffffff');

  // ---------- det selvlysende på scenen ----------
  const panelsE0 = rig.bluePanels.emissiveIntensity;
  const panelsC0 = rig.bluePanels.emissive.clone();
  const stageMats: { m: THREE.MeshStandardMaterial; e0: number }[] = [];
  const stageBeams: { m: THREE.ShaderMaterial; i0: number; c0: THREE.Color | null }[] = [];
  for (const m of [rig.parLens]) if (m && m.emissiveIntensity > 0) stageMats.push({ m, e0: m.emissiveIntensity });
  const blinderE0 = rig.blinderMat.emissiveIntensity;

  // ---------- presets ----------
  const normal = (): Look => ({
    hemi: 1,
    hemiC: base('hemi'),
    room: Array(roomCount).fill(1),
    roomC: Array.from({ length: roomCount }, () => base('room')),
    stage: 1,
    stageC: base('stage'),
    house: 1,
    houseC: base('house'),
    gallery: 1,
    galleryC: base('gallery'),
    stageEm: 1,
    panels: 1,
    panelsC: panelsC0.clone(),
    beams: 1,
    beamsC: C('#5a86ff'),
    env: 1,
  });
  const looks: Record<string, (t: number) => Look> = {
    normal,
    // historien, krigsårene (ikke på pulten): salen står mørk og stille, bare et kaldt, grått gjenskinn
    krig: () => ({
      ...normal(),
      hemi: 0.14,
      hemiC: C('#56627a'),
      room: Array(roomCount).fill(0.05),
      roomC: Array.from({ length: roomCount }, () => C('#8c96aa')),
      stage: 0.04,
      stageC: C('#9aa3b6'),
      house: 0,
      gallery: 0.12,
      galleryC: C('#6c778c'),
      stageEm: 0,
      panels: 0,
      beams: 0,
      env: 0.12,
    }),
    kino: () => ({
      ...normal(),
      hemi: 0.1,
      room: Array(roomCount).fill(0.05),
      stage: 0.12,
      house: 0.04,
      gallery: 0.3,
      stageEm: 0.35,
      panels: 0.3,
      beams: 0.25,
      env: 0.25,
    }),
    revy: (t) => ({
      ...normal(),
      hemi: 0.08,
      hemiC: C('#c9a6ff'),
      room: Array.from({ length: roomCount }, (_, i) => 0.18 + 0.06 * Math.sin(t * 0.8 + i * 1.7)),
      roomC: Array.from({ length: roomCount }, (_, i) => C(i % 2 ? '#ff3fa8' : '#3d5bff')),
      stage: 1.6,
      stageC: C('#ffd9f0'),
      house: 0,
      gallery: 0.12,
      stageEm: 1.3,
      panels: 1.3,
      beams: 1.7,
      env: 0.3,
    }),
    solnedgang: (t) => ({
      ...normal(),
      hemi: 0.45,
      hemiC: C('#ff9a5a'),
      room: Array.from({ length: roomCount }, (_, i) => 0.95 + 0.1 * Math.sin(t * 0.4 + i)),
      roomC: Array.from({ length: roomCount }, (_, i) => C(i % 2 ? '#ff4f8b' : '#ff7a2a')),
      stage: 0.8,
      stageC: C('#ffb070'),
      house: 0.55,
      houseC: C('#ffa060'),
      gallery: 1,
      galleryC: C('#ff8a3a'),
      stageEm: 0.7,
      panels: 0.6,
      panelsC: C('#ff5a2a'),
      beams: 0.7,
      beamsC: C('#ff8a5a'),
      env: 0.55,
    }),
    uka: (t) => {
      const k = 0.72 + 0.28 * Math.sin(t * 1.25);
      return {
        ...normal(),
        hemi: 0.16,
        hemiC: C('#ff3344'),
        room: Array(roomCount).fill(1.25 * k),
        roomC: Array.from({ length: roomCount }, () => C('#ff1a2e')),
        stage: 0.9,
        stageC: C('#ff2a40'),
        house: 0.25 * k,
        houseC: C('#ff3040'),
        gallery: 0.5,
        galleryC: C('#ff2030'),
        stageEm: 0.8,
        panels: 1.1,
        panelsC: C('#ff1830'),
        beams: 1.3,
        beamsC: C('#ff2040'),
        env: 0.35,
      };
    },
    disco: (t) => {
      const beat = (t * BPM) / 60;
      const kick = Math.exp(-(beat % 1) * 5);
      const bar = Math.floor(beat / 4);
      const hue = t * 0.11 + bar * 0.17;
      return {
        ...normal(),
        hemi: 0.05,
        hemiC: hsl(hue, 0.6, 0.6),
        room: Array.from({ length: roomCount }, (_, i) => 1.9 * (0.35 + 0.65 * (Math.floor(beat) % roomCount === i ? 1 : kick * 0.5))),
        roomC: Array.from({ length: roomCount }, (_, i) => hsl(hue + i / roomCount, 1, 0.55)),
        stage: 0.6 + 1.2 * kick,
        stageC: hsl(hue + 0.5, 1, 0.6),
        house: 0,
        gallery: 0.2,
        galleryC: hsl(hue + 0.25, 1, 0.55),
        stageEm: 0.4 + 0.9 * kick,
        panels: 0.6 + 0.8 * kick,
        panelsC: hsl(hue + 0.6, 1, 0.5),
        beams: 1.6,
        beamsC: hsl(hue + 0.33, 1, 0.6),
        env: 0.22,
      };
    },
    blackout: () => ({
      ...normal(),
      hemi: 0.015,
      room: Array(roomCount).fill(0),
      stage: 0,
      house: 0,
      gallery: 0,
      stageEm: 0.04,
      panels: 0.04,
      beams: 0,
      env: 0.05,
    }),
  };
  const mix = (a: Look, b: Look, k: number): Look => {
    const n = (x: number, y: number) => x + (y - x) * k;
    const c = (x: THREE.Color, y: THREE.Color) => x.clone().lerp(y, k);
    return {
      hemi: n(a.hemi, b.hemi),
      hemiC: c(a.hemiC, b.hemiC),
      room: a.room.map((x, i) => n(x, b.room[i])),
      roomC: a.roomC.map((x, i) => c(x, b.roomC[i])),
      stage: n(a.stage, b.stage),
      stageC: c(a.stageC, b.stageC),
      house: n(a.house, b.house),
      houseC: c(a.houseC, b.houseC),
      gallery: n(a.gallery, b.gallery),
      galleryC: c(a.galleryC, b.galleryC),
      stageEm: n(a.stageEm, b.stageEm),
      panels: n(a.panels, b.panels),
      panelsC: c(a.panelsC, b.panelsC),
      beams: n(a.beams, b.beams),
      beamsC: c(a.beamsC, b.beamsC),
      env: n(a.env, b.env),
    };
  };

  // ---------- følgespoten (fra teknikkplassen, følger blikket) ----------
  const polar = (r: number, deg: number, y: number) => new THREE.Vector3(r * Math.cos((deg * Math.PI) / 180), y, r * Math.sin((deg * Math.PI) / 180));
  const FOLLOW_AT = polar(10.75, 268.5, SAL.gallery + 2.35);
  const follow = new THREE.SpotLight(0xfff4e6, 0, 0, 0.075, 0.35, 2);
  follow.position.copy(FOLLOW_AT);
  follow.target.position.set(0, 1, 8);
  group.add(follow, follow.target);
  const followMat = beamMaterial('#fff4e6', 2.0, 0.35);
  const followBeam = new THREE.Mesh(beamGeometry(1, 0.006, Math.tan(0.075), 24), followMat);
  followBeam.position.copy(FOLLOW_AT);
  followBeam.visible = false;
  followBeam.renderOrder = 3;
  group.add(followBeam);
  {
    // selve lampa: en lang, svart sylinder på stativ ved siden av pulten
    const black = new THREE.MeshStandardMaterial({ color: '#18191c', roughness: 0.5, metalness: 0.5 });
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.75, 20), black);
    lamp.name = 'følgespot';
    lamp.position.copy(FOLLOW_AT);
    group.add(lamp);
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, FOLLOW_AT.y - SAL.gallery - 0.1, 8), black);
    stand.position.set(FOLLOW_AT.x, (FOLLOW_AT.y + SAL.gallery) / 2 - 0.05, FOLLOW_AT.z);
    group.add(stand);
    const feet = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.03, 3), black);
    feet.position.set(FOLLOW_AT.x, SAL.gallery + 0.015, FOLLOW_AT.z);
    group.add(feet);
  }
  const followLamp = group.getObjectByName('følgespot') as THREE.Mesh;
  const followAim = new THREE.Vector3(0, 1.5, 9);
  /** Strålens åpning (irisen), radianer. */
  const FOLLOW_ANGLE = 0.075;
  let followAngle = FOLLOW_ANGLE;
  const followWant = followAim.clone();

  // ---------- discokula ----------
  const BALL_UP = SAL.apex - 0.55;
  const BALL_DOWN = 7.4;
  const ballGroup = new THREE.Group();
  ballGroup.position.set(0, BALL_UP, 0);
  group.add(ballGroup);
  const sparkle = (() => {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 64;
    const g = c.getContext('2d')!;
    g.fillStyle = '#000';
    g.fillRect(0, 0, 128, 64);
    for (let i = 0; i < 160; i++) {
      g.fillStyle = `rgba(255,255,255,${0.3 + Math.random() * 0.7})`;
      g.fillRect(Math.floor(Math.random() * 32) * 4, Math.floor(Math.random() * 16) * 4, 4, 4);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const ballMat = new THREE.MeshStandardMaterial({ color: '#d9dce2', metalness: 1, roughness: 0.08, flatShading: true, emissive: '#ffffff', emissiveMap: sparkle, emissiveIntensity: 0 });
  const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 3), ballMat);
  ballGroup.add(ball);
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1, 4), new THREE.MeshStandardMaterial({ color: '#888', metalness: 0.8, roughness: 0.4 }));
  group.add(cable);
  // stråler fra kula ut i salen (følger rotasjonen)
  const RAYS = 44;
  const rays = new THREE.InstancedMesh(beamGeometry(1, 0.02, 0.16, 8), instancedBeamMaterial(2.0, 0.6), RAYS);
  rays.frustumCulled = false;
  {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const d = new THREE.Vector3();
    const s = new THREE.Vector3();
    for (let i = 0; i < RAYS; i++) {
      const a = Math.random() * Math.PI * 2;
      const y = -0.85 + Math.random() * 1.0;
      const r = Math.sqrt(1 - y * y);
      d.set(Math.cos(a) * r, y, Math.sin(a) * r);
      q.setFromUnitVectors(up, d);
      m.compose(d.clone().multiplyScalar(0.3), q, s.set(1, 9 + Math.random() * 4, 1));
      rays.setMatrixAt(i, m);
      rays.setColorAt(i, i % 5 === 0 ? hsl(i / RAYS, 0.8, 0.6) : C('#ffffff'));
    }
  }
  ballGroup.add(rays);
  const rayMat = rays.material as THREE.ShaderMaterial;
  // pinspoten som lyser på kula, fra kransen
  const pin = new THREE.SpotLight(0xffffff, 0, 0, 0.06, 0.3, 2);
  pin.position.set(SAL.ringR * 0.9, SAL.ringY - 0.2, 0);
  group.add(pin, pin.target);
  ballGroup.visible = false;
  cable.visible = false;

  // ---------- tilstanden ----------
  let preset = 'normal';
  let from: Look = normal();
  let fadeT = 1;
  let fadeD = 1;
  let master = 1;
  let followOn = false;
  let followAmt = 0;
  let discoOn = false;
  let disco = 0;
  let blinderDown = false;
  let blind = 0;
  let t = 0;
  let wrote = false;
  let last: Look = normal();
  let env = 1;
  let warm = false;
  const tmp = new THREE.Color();

  const restore = () => {
    for (const x of lights) {
      x.l.intensity = x.i0;
      x.l.color.copy(x.c0);
    }
    rig.bluePanels.emissiveIntensity = panelsE0;
    rig.bluePanels.emissive.copy(panelsC0);
    rig.blinderMat.emissiveIntensity = blinderE0;
    for (const m of stageMats) m.m.emissiveIntensity = m.e0;
    for (const b of stageBeams) {
      b.m.uniforms.intensity.value = b.i0;
      if (b.c0) b.m.uniforms.color.value.copy(b.c0);
    }
  };

  return {
    group,
    get preset() {
      return preset;
    },
    get master() {
      return master;
    },
    get follow() {
      return followOn;
    },
    get disco() {
      return discoOn;
    },
    /** Miljølyset i salen (faktor på 0,22). */
    get env() {
      return env;
    },
    /** Der man står ved pulten (salens koordinater), for «trykk E». */
    standAt: polar(10.95, 266, SAL.gallery),
    /** Kulissene (revyene) som lyser selv. */
    setStage(stage: THREE.Object3D) {
      const seen = new Set<THREE.Material>();
      stage.traverse((o) => {
        const mm = (o as THREE.Mesh).material;
        if (!mm) return;
        for (const m of Array.isArray(mm) ? mm : [mm]) {
          if (seen.has(m)) continue;
          seen.add(m);
          const sm = m as THREE.ShaderMaterial;
          if (sm.isShaderMaterial && sm.uniforms?.intensity) stageBeams.push({ m: sm, i0: sm.uniforms.intensity.value, c0: sm.uniforms.color?.value?.clone() ?? null });
          else if ((m as THREE.MeshStandardMaterial).isMeshStandardMaterial && (m as THREE.MeshStandardMaterial).emissiveIntensity > 0)
            stageMats.push({ m: m as THREE.MeshStandardMaterial, e0: (m as THREE.MeshStandardMaterial).emissiveIntensity });
        }
      });
    },
    setPreset(id: string) {
      // `krig` er ikke på pulten: historien setter det, og salen er mørk med en gang man kommer inn
      const fade = id === 'krig' ? 0.01 : PRESETS.find((x) => x.id === id)?.fade;
      if (fade === undefined) return;
      from = last;
      preset = id;
      fadeT = 0;
      fadeD = fade;
      if (id === 'disco' && !discoOn) discoOn = true; // kula kommer ned av seg selv
    },
    setMaster(v: number) {
      master = THREE.MathUtils.clamp(v, 0, 1);
    },
    setFollow(on: boolean) {
      followOn = on;
    },
    /** Irisen på følgespoten (0 = vid, 1 = smal). */
    setIris(v: number) {
      followAngle = THREE.MathUtils.lerp(0.12, 0.035, THREE.MathUtils.clamp(v, 0, 1));
    },
    /** Følgespoten i verden (posisjon, retning, åpning), eller null når den er av. */
    cone() {
      if (followAmt < 0.5) return null;
      const pos = group.localToWorld(FOLLOW_AT.clone());
      const dir = group.localToWorld(followAim.clone()).sub(pos).normalize();
      return { pos, dir, angle: follow.angle };
    },
    /** Følgespoten i verden: hvor lampa står, og retningen den peker. */
    followPos(out: THREE.Vector3) {
      return group.localToWorld(out.copy(FOLLOW_AT));
    },
    followDir(out: THREE.Vector3) {
      const a = group.localToWorld(followAim.clone());
      return out.copy(a).sub(group.localToWorld(FOLLOW_AT.clone())).normalize();
    },
    setDisco(on: boolean) {
      discoOn = on;
    },
    blinder(down: boolean) {
      blinderDown = down;
    },
    /** Tilbake til vanlig salslys (konserten tar over, eller noe annet nullstiller). */
    reset() {
      preset = 'normal';
      from = last = normal();
      fadeT = fadeD = 1;
      master = 1;
      followOn = discoOn = blinderDown = false;
      followAmt = disco = blind = 0;
      follow.intensity = pin.intensity = 0;
      followBeam.visible = ballGroup.visible = cable.visible = false;
      ballGroup.position.y = BALL_UP;
      env = 1;
      if (wrote) restore();
      wrote = false;
    },
    /** Vis alt (for å kompilere skyggeleggerne mens siden laster), eller gå tilbake. */
    warm(on: boolean) {
      warm = on;
      followBeam.visible = on || followAmt > 0.001;
      ballGroup.visible = cable.visible = on || disco > 0.001;
    },
    /**
     * `house` og `spots` kommer fra Mimrestund (1 = vanlig). `aim` er punktet (i verden) følgespoten skal
     * mot, eller null for å bli stående.
     */
    update(dt: number, o: { house: number; spots: number; aim: THREE.Vector3 | null }) {
      t += dt;
      if (warm) return;
      // ---- krysstoning mellom presets ----
      fadeT = Math.min(1, fadeT + dt / fadeD);
      const k = fadeT * fadeT * (3 - 2 * fadeT);
      const target = looks[preset](t);
      const L = fadeT >= 1 ? target : mix(from, target, k);
      last = L;
      // ---- blinder: rett på når den holdes inne, toner ut etterpå ----
      blind = blinderDown ? Math.min(1, blind + dt * 25) : Math.max(0, blind - dt * 1.8);
      // ---- følgespot og discokule ----
      followAmt = THREE.MathUtils.clamp(followAmt + (followOn ? dt * 3 : -dt * 3), 0, 1);
      disco = THREE.MathUtils.clamp(disco + (discoOn ? dt * 0.35 : -dt * 0.45), 0, 1);

      const h = o.house;
      const engaged = preset !== 'normal' || fadeT < 1 || master < 0.999 || h < 0.999 || o.spots < 0.999 || blind > 0.001;
      if (engaged) {
        wrote = true;
        const dim = master * (0.012 + 0.988 * h);
        const emDim = master * (0.1 + 0.9 * h);
        let ri = 0;
        for (const x of lights) {
          const l = x.l;
          let f = 1;
          let c = x.c0;
          if (x.role === 'hemi') {
            f = L.hemi;
            c = L.hemiC;
          } else if (x.role === 'room') {
            f = L.room[ri] ?? 1;
            c = L.roomC[ri] ?? x.c0;
            ri++;
          } else if (x.role === 'stage') {
            f = L.stage;
            c = L.stageC;
          } else if (x.role === 'house') {
            f = L.house;
            c = L.houseC;
          } else if (x.role === 'gallery') {
            f = L.gallery;
            c = L.galleryC;
          }
          l.intensity = x.i0 * f * dim;
          l.color.copy(c);
          // blinderne treffer publikum: hvitt lys over hele salen
          if (blind > 0 && (x.role === 'hemi' || x.role === 'house' || x.role === 'stage')) {
            l.intensity += x.i0 * blind * (x.role === 'hemi' ? 2.5 : 1.6);
            l.color.lerp(tmp.set(0xfff6e8), blind);
          }
        }
        rig.bluePanels.emissiveIntensity = panelsE0 * L.panels * emDim;
        rig.bluePanels.emissive.copy(L.panelsC);
        for (const m of stageMats) m.m.emissiveIntensity = m.e0 * L.stageEm * emDim;
        for (const b of stageBeams) {
          b.m.uniforms.intensity.value = b.i0 * L.beams * master * o.spots;
          if (b.c0) b.m.uniforms.color.value.copy(b.c0).lerp(L.beamsC, preset === 'normal' && fadeT >= 1 ? 0 : 1);
        }
        env = L.env * master * (0.1 + 0.9 * h) + blind * 2;
      } else if (wrote) {
        restore();
        wrote = false;
        env = 1;
      }
      rig.blinderMat.emissiveIntensity = blinderE0 * (engaged ? master : 1) + 14 * blind;

      // ---- følgespoten ----
      if (o.aim) group.worldToLocal(followWant.copy(o.aim)); // `aim` er i verden, følgespoten i salen
      followAim.lerp(followWant, 1 - Math.exp(-dt * 6)); // litt treghet, som en ekte følgespot
      follow.target.position.copy(followAim);
      follow.angle += (followAngle - follow.angle) * (1 - Math.exp(-dt * 8));
      // samme lysmengde samlet på en mindre flekk: sterkere når irisen er smal
      follow.intensity = 2600 * followAmt * (FOLLOW_ANGLE / follow.angle) ** 1.2;
      followBeam.visible = followAmt > 0.001;
      if (followBeam.visible) {
        const d = followAim.clone().sub(FOLLOW_AT);
        const len = d.length();
        const w = Math.tan(follow.angle) / Math.tan(FOLLOW_ANGLE);
        followBeam.scale.set(len * w, len, len * w);
        followBeam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(len));
        followMat.uniforms.intensity.value = 0.32 * followAmt;
        followLamp.quaternion.copy(followBeam.quaternion);
      }

      // ---- discokula: senkes ned fra kransen og roterer ----
      const e = disco * disco * (3 - 2 * disco);
      ballGroup.visible = cable.visible = disco > 0.001;
      if (ballGroup.visible) {
        ballGroup.position.y = BALL_UP + (BALL_DOWN - BALL_UP) * e;
        ballGroup.rotation.y += dt * 0.45;
        const top = SAL.apex - 0.05;
        cable.scale.y = top - ballGroup.position.y - 0.3;
        cable.position.set(0, (top + ballGroup.position.y + 0.3) / 2, 0);
        const lit = Math.max(0, (e - 0.6) / 0.4); // strålene kommer når kula er nesten nede
        rayMat.uniforms.intensity.value = 0.42 * lit * master;
        ballMat.emissiveIntensity = (0.6 + 0.6 * Math.sin(t * 9) * Math.sin(t * 3.7)) * lit;
        pin.target.position.copy(ballGroup.position);
        pin.intensity = 140 * lit;
      } else pin.intensity = 0;
    },
  };
}
