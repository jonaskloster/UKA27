import * as THREE from 'three';
import { glow } from './glow';
import { mergeStatic } from './merge';
import { muralGlass, stairTiles } from './rundhallenTex';

/*
 * Gangen fra Rundhallen opp til Origo (Daglighallen på tegningene), i Storsalens lokale koordinater
 * (bygges inn i Rundhallen-gruppa, så den også vises inne i Storsal-modus).
 *
 * Kilder:
 *  - NB plan U1 og plan 1 (fløyen, «Eksist.bygg»): veggene langs gangen er målt opp og tilpasset to
 *    parallelle linjer (avvik ca. 7 cm). Gangen er ca. 2,85 m bred innvendig og går ca. 4,6° mot venstre
 *    (nord) sett fra Rundhallen. Forlenget bakover går aksen bare ca. 9 cm fra Rundhallens sentrum: gangen
 *    er forlengelsen av inngangsaksen, mellom søylene, gjennom ringen og rotundaveggen og opp i fløyen.
 *  - Det gamle langsnittet: gulvet går flatt ut av Rundhallen, og ved rotundaveggen starter en lang,
 *    slak trapp med dype trinn (ca. 0,8 m) og lave opptrinn opp til fløyens plan 1 (ca. +1,9–2,0),
 *    med skrått tak over som følger trappa.
 *  - Bilde: glassvegger med sandblåste, bakbelyste figurer på begge sider, trinn med grå og beige
 *    ruter og mørke trinnkanter, mørkt tak med downlights, og en grønn dør øverst.
 *
 * Geometrien bygges i gangens egen ramme (u på tvers, positiv mot nord/venstre; s langs aksen fra
 * Rundhallens sentrum; y = 0 på Rundhallens gulv) og roteres på plass.
 */

// Storsalens sentrum (gjennomsnittet av salens omriss i building.json) og salgulvets høyde
const SAL_CX = -0.056;
const SAL_CZ = 0.137;
const SAL_Y = 5.5;

export const GANG = {
  width: 2.85, // innvendig, mellom glassveggene
  angle: 85.35, // aksens retning, polar vinkel i salens lokale koordinater (90° = rett øst)
  offset: -0.09, // aksens avstand fra salens sentrum (positiv mot nord)
  sStart: 14.4, // første opptrinn, ved rotundaens yttervegg
  steps: 13,
  tread: 0.8,
  top: 2.0, // Origo og fløyens plan 1 (samme som nybyggets plan 1)
  sEnd: 25.9, // endeveggen med den grønne døra
  headroom: 3.0,
};

const PHI = (GANG.angle * Math.PI) / 180;
const D = { x: Math.cos(PHI), z: Math.sin(PHI) }; // langs aksen
const N = { x: Math.sin(PHI), z: -Math.cos(PHI) }; // på tvers, mot nord (venstre sett fra Rundhallen)
const O = { x: GANG.offset * N.x, z: GANG.offset * N.z };

/** Gangens ramme (u, s) → salens lokale koordinater (x, z). */
export function gangToLocal(u: number, s: number) {
  return { x: O.x + s * D.x + u * N.x, z: O.z + s * D.z + u * N.z };
}

/** Gangens ramme (u, s) → verdenskoordinater (x, z). */
export function gangToWorld(u: number, s: number): [number, number] {
  const p = gangToLocal(u, s);
  return [p.x + SAL_CX, p.z + SAL_CZ];
}

/** Salens lokale koordinater (x, z) → gangens ramme (u, s). */
export function localToGang(x: number, z: number) {
  const rx = x - O.x;
  const rz = z - O.z;
  return { u: rx * N.x + rz * N.z, s: rx * D.x + rz * D.z };
}

/** Der linjen u = konst. (langs gangen) treffer sirkelen med radius r rundt salens sentrum. */
export function gangWallAt(u: number, r: number) {
  const uC = -GANG.offset; // salens sentrum i gangens ramme
  const s = Math.sqrt(r * r - (u - uC) ** 2);
  const p = gangToLocal(u, s);
  return { s, x: p.x, z: p.z, deg: (Math.atan2(p.z, p.x) * 180) / Math.PI };
}

/** Gulvhøyden i gangen (lokal y) ved et lokalt punkt, langs trappas stigningslinje. */
export function gangFloorLocal(x: number, z: number) {
  const { s } = localToGang(x, z);
  const t = THREE.MathUtils.clamp((s - GANG.sStart) / (GANG.steps * GANG.tread), 0, 1);
  return GANG.top * t - SAL_Y;
}

/** Vinklene (lokalt, grader) der gangens vegger treffer en sirkel med radius r rundt salens sentrum. */
export function gangOpening(r: number): [number, number] {
  return [gangWallAt(GANG.width / 2, r).deg, gangWallAt(-GANG.width / 2, r).deg];
}

export function buildGangen(rWall: number): THREE.Group {
  const G = new THREE.Group();
  G.name = 'gangen';
  // ramme: x = u (på tvers), z = s (langs aksen)
  G.rotation.y = Math.PI / 2 - PHI;
  G.position.set(O.x, 0, O.z);
  const { width: W, sStart: zStart, steps, tread, top, sEnd: zEnd, headroom } = GANG;
  const xS = -W / 2;
  const xN = W / 2;
  const xm = 0;
  const rise = top / steps;
  const zTop = zStart + steps * tread;
  const pitch = (z: number) => top * THREE.MathUtils.clamp((z - zStart) / (zTop - zStart), 0, 1);
  const ceilY = (z: number) => headroom + pitch(z);
  // der sideveggene møter Rundhallens ringvegg
  const zIn = (x: number) => gangWallAt(x, rWall).s;
  const zA = Math.min(zIn(xS), zIn(xN)) - 0.05;
  const L = (x: number, y: number, z: number) => new THREE.Vector3(x, y - SAL_Y, z);
  const put = (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(L(x, y, z));
    m.castShadow = m.receiveShadow = true;
    G.add(m);
    return m;
  };

  // ---------- gulv og trinn ----------
  const side = new THREE.MeshStandardMaterial({ color: '#6b6d70', roughness: 0.8 });
  const riser = new THREE.MeshStandardMaterial({ color: '#4b4d50', roughness: 0.7 });
  const tiles = [0, 1].map((s) => new THREE.MeshStandardMaterial({ map: stairTiles(s), roughness: 0.45 }));
  // flatt stykke fra Rundhallen ut til første trinn
  {
    const len = zStart - zA;
    const t = stairTiles(1);
    t.repeat.set(1, len / tread);
    const fl = new THREE.MeshStandardMaterial({ map: t, roughness: 0.45 });
    put(new THREE.BoxGeometry(W, 0.3, len), [side, side, fl, side, side, side], xm, 0.015 - 0.15, zA + len / 2);
  }
  const nosing = new THREE.MeshStandardMaterial({ color: '#36373a', roughness: 0.5, metalness: 0.2 });
  for (let k = 1; k <= steps; k++) {
    const z0 = zStart + (k - 1) * tread;
    const yTop = k * rise;
    put(new THREE.BoxGeometry(W, yTop + 0.3, tread), [side, side, tiles[k % 2], side, side, riser], xm, (yTop - 0.3) / 2, z0 + tread / 2);
    put(new THREE.BoxGeometry(W, 0.012, 0.06), nosing, xm, yTop + 0.006, z0 + 0.03);
  }
  // repos øverst foran døra
  {
    const len = zEnd - zTop;
    const t = stairTiles(0);
    t.repeat.set(1, len / tread);
    const fl = new THREE.MeshStandardMaterial({ map: t, roughness: 0.45 });
    put(new THREE.BoxGeometry(W, top + 0.3, len), [side, side, fl, side, side, side], xm, (top - 0.3) / 2, zTop + len / 2);
  }

  // ---------- strimler som følger trappa (vegger, glass, tak) ----------
  const zsBetween = (a: number, b: number) => {
    const s = new Set<number>([a, b]);
    for (let z = Math.ceil(a / 0.5) * 0.5; z < b; z += 0.5) s.add(+z.toFixed(3));
    for (const z of [zStart, zTop]) if (z > a && z < b) s.add(z);
    return [...s].sort((p, q) => p - q);
  };
  /** Vegg langs x = konst., fra lo(z) til hi(z). `inward` = retningen inn i gangen (+1 eller −1). */
  const wallStrip = (x: number, za: number, zb: number, lo: (z: number) => number, hi: (z: number) => number, mat: THREE.Material, inward: 1 | -1, uLen = 1) => {
    const zs = zsBetween(za, zb);
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    zs.forEach((z, i) => {
      const a = L(x, lo(z), z);
      const b = L(x, hi(z), z);
      pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
      const u = (z - za) / uLen;
      uv.push(u, 0, u, 1);
      if (i > 0) {
        const p0 = (i - 1) * 2;
        const p1 = p0 + 1;
        const p2 = p0 + 2;
        const p3 = p0 + 3;
        if (inward > 0) idx.push(p0, p1, p2, p1, p3, p2);
        else idx.push(p0, p2, p1, p1, p2, p3);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    G.add(m);
    return m;
  };
  const wallMat = new THREE.MeshStandardMaterial({ color: '#46474a', roughness: 0.8 });
  const glassTop = (z: number) => pitch(z) + 2.55;
  for (const [x, dir] of [
    [xS, 1],
    [xN, -1],
  ] as const) {
    const z0 = zIn(x) - 0.05;
    const xo = x - dir * 0.03;
    // bakvegg hele høyden, og glass med figurer foran fra rotundaveggen og opp til repoet
    wallStrip(xo - dir * 0.02, z0, zEnd, (z) => pitch(z) - 0.2, ceilY, wallMat, dir);
    const g0 = zStart - 0.5;
    const g1 = zEnd - 0.35;
    const map = muralGlass(g1 - g0, 2.5, dir > 0 ? 31 : 57);
    const glass = new THREE.MeshStandardMaterial({ map, roughness: 0.25, metalness: 0.05, emissive: '#ffffff', emissiveMap: map });
    glow(glass, 0.3, 0.3);
    wallStrip(xo, g0, g1, (z) => pitch(z) + 0.02, glassTop, glass, dir, g1 - g0);
    // karmer: underkant, overkant og loddrette poster
    const frame = new THREE.MeshStandardMaterial({ color: '#2b2c2f', roughness: 0.5, metalness: 0.4 });
    wallStrip(xo + dir * 0.012, g0, g1, (z) => pitch(z) - 0.05, (z) => pitch(z) + 0.08, frame, dir);
    wallStrip(xo + dir * 0.012, g0, g1, (z) => glassTop(z) - 0.05, (z) => glassTop(z) + 0.04, frame, dir);
    for (let z = g0; z <= g1 + 0.01; z += (g1 - g0) / 8) {
      const yb = pitch(z);
      put(new THREE.BoxGeometry(0.05, 2.6, 0.06), frame, xo + dir * 0.025, yb + 1.28, z);
    }
  }
  // tak: mørkt, følger trappa, vender ned
  {
    const zs = zsBetween(zA, zEnd);
    const pos: number[] = [];
    const idx: number[] = [];
    zs.forEach((z, i) => {
      const a = L(xS - 0.06, ceilY(z), z);
      const b = L(xN + 0.06, ceilY(z), z);
      pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
      if (i > 0) {
        const p0 = (i - 1) * 2;
        idx.push(p0, p0 + 1, p0 + 2, p0 + 1, p0 + 3, p0 + 2);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    G.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#3a3b3f', roughness: 0.85 })));
    // downlights i to rader langs veggene og en i midten
    const dl = glow(new THREE.MeshStandardMaterial({ color: '#fff8ea', emissive: '#ffefd2' }), 1.6, 1.6);
    const dg = new THREE.CircleGeometry(0.06, 14);
    dg.rotateX(Math.PI / 2);
    for (let z = zA + 0.6; z < zEnd - 0.2; z += 1.1)
      for (const x of [xS + 0.35, xm, xN - 0.35]) {
        if (x === xm && Math.round((z - zA) / 1.1) % 2) continue;
        const d = new THREE.Mesh(dg, dl);
        d.position.copy(L(x, ceilY(z) - 0.012, z));
        G.add(d);
      }
  }

  // ---------- endeveggen med den grønne døra ----------
  {
    const wall = new THREE.MeshStandardMaterial({ color: '#cfcac2', roughness: 0.85 });
    const yC = ceilY(zEnd);
    const dw = 1.9;
    const dh = 2.25;
    const t = 0.2;
    const zw = zEnd + t / 2;
    put(new THREE.BoxGeometry((W - dw) / 2 + 0.1, yC - top, t), wall, xS - 0.05 + ((W - dw) / 2 + 0.1) / 2, (top + yC) / 2, zw);
    put(new THREE.BoxGeometry((W - dw) / 2 + 0.1, yC - top, t), wall, xN + 0.05 - ((W - dw) / 2 + 0.1) / 2, (top + yC) / 2, zw);
    put(new THREE.BoxGeometry(dw, yC - top - dh, t), wall, xm, top + dh + (yC - top - dh) / 2, zw);
    const green = new THREE.MeshStandardMaterial({ color: '#2f5847', roughness: 0.45, metalness: 0.15 });
    const steel = new THREE.MeshStandardMaterial({ color: '#8d9196', roughness: 0.35, metalness: 0.7 });
    const pane = new THREE.MeshStandardMaterial({ color: '#1d2a2f', roughness: 0.1, metalness: 0.4 });
    put(new THREE.BoxGeometry(dw, dh, 0.06), steel, xm, top + dh / 2, zEnd + 0.04);
    for (const s of [-1, 1]) {
      const cx = xm + (s * dw) / 4;
      put(new THREE.BoxGeometry(dw / 2 - 0.08, dh - 0.06, 0.05), green, cx, top + (dh - 0.06) / 2, zEnd);
      put(new THREE.BoxGeometry(0.18, 1.1, 0.01), pane, cx + s * 0.18, top + 1.45, zEnd - 0.03);
      put(new THREE.BoxGeometry(0.03, 0.4, 0.03), steel, xm + s * 0.12, top + 1.05, zEnd - 0.06); // håndtak
    }
  }

  // ---------- lys ----------
  for (const z of [zStart + 0.5, (zStart + zTop) / 2, zTop + 0.3]) {
    const pl = new THREE.PointLight(0xffe2b8, 9, 9, 2);
    pl.position.copy(L(xm, ceilY(z) - 0.5, z));
    G.add(pl);
  }
  mergeStatic(G);
  return G;
}
