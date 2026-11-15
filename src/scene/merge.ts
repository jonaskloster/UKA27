import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/*
 * Slår sammen statiske mesher med samme materiale til én mesh per materiale. Interiørene består av
 * hundrevis av små deler (trinn, poster, lamper, stoler), og hver del er ellers et eget tegnekall.
 */

const KEEP_ATTR = ['position', 'normal', 'uv'];

/** Geometri (uten indeks, bare posisjon/normal/uv) per materiale, eller null om meshen ikke passer. */
function split(mesh: THREE.Mesh): [THREE.Material, THREE.BufferGeometry][] | null {
  const src = mesh.geometry;
  for (const k of Object.keys(src.attributes)) if ((src.attributes[k] as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) return null;
  if (src.morphAttributes.position) return null;
  const g = src.index ? src.toNonIndexed() : src.clone();
  for (const k of Object.keys(g.attributes)) if (!KEEP_ATTR.includes(k)) g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  const mats = mesh.material;
  if (!Array.isArray(mats)) {
    g.clearGroups();
    return [[mats, g]];
  }
  if (!g.groups.length) return null;
  const n = g.attributes.position.count;
  const out: [THREE.Material, THREE.BufferGeometry][] = [];
  for (const grp of g.groups) {
    const mat = mats[grp.materialIndex ?? 0];
    if (!mat) continue;
    const start = grp.start;
    const end = Math.min(n, grp.start + (Number.isFinite(grp.count) ? grp.count : n));
    if (end <= start) continue;
    const sub = new THREE.BufferGeometry();
    for (const k of KEEP_ATTR) {
      const a = g.getAttribute(k) as THREE.BufferAttribute;
      sub.setAttribute(k, new THREE.BufferAttribute(a.array.slice(start * a.itemSize, end * a.itemSize), a.itemSize));
    }
    out.push([mat, sub]);
  }
  return out;
}

/**
 * Slår sammen statiske mesher under `root` (men ikke under gruppene i `keep`). Hopper over
 * instansierte mesher, mesher med userData (klikkbare o.l.) eller barn, speilvendte transformasjoner
 * og materialer med fargede hjørner. Returnerer antall mesher før og etter.
 */
export function mergeStatic(root: THREE.Object3D, keep: THREE.Object3D[] = []) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const buckets = new Map<string, { mat: THREE.Material; cast: boolean; recv: boolean; geos: THREE.BufferGeometry[] }>();
  const done: THREE.Mesh[] = [];
  const skip = new Set(keep);
  const m4 = new THREE.Matrix4();
  const visit = (o: THREE.Object3D) => {
    if (skip.has(o) || !o.visible) return;
    const mesh = o as THREE.Mesh;
    const ok =
      mesh.isMesh &&
      !(mesh as THREE.InstancedMesh).isInstancedMesh &&
      mesh.children.length === 0 &&
      Object.keys(mesh.userData).length === 0 &&
      mesh.renderOrder === 0 &&
      mesh.frustumCulled &&
      !(Array.isArray(mesh.material) ? mesh.material : [mesh.material]).some((m) => (m as THREE.MeshStandardMaterial).vertexColors);
    if (ok) {
      m4.multiplyMatrices(inv, mesh.matrixWorld);
      const parts = m4.determinant() > 0 ? split(mesh) : null;
      if (parts) {
        for (const [mat, g] of parts) {
          g.applyMatrix4(m4);
          const key = `${mat.uuid}|${mesh.castShadow}|${mesh.receiveShadow}`;
          let b = buckets.get(key);
          if (!b) buckets.set(key, (b = { mat, cast: mesh.castShadow, recv: mesh.receiveShadow, geos: [] }));
          b.geos.push(g);
        }
        done.push(mesh);
        return;
      }
    }
    for (const c of [...o.children]) visit(c);
  };
  for (const c of [...root.children]) visit(c);
  for (const mesh of done) mesh.removeFromParent();
  let after = 0;
  for (const b of buckets.values()) {
    const geo = b.geos.length === 1 ? b.geos[0] : mergeGeometries(b.geos, false);
    if (!geo) continue;
    const m = new THREE.Mesh(geo, b.mat);
    m.name = 'sammenslått';
    m.castShadow = b.cast;
    m.receiveShadow = b.recv;
    root.add(m);
    after++;
  }
  return { before: done.length, after };
}
