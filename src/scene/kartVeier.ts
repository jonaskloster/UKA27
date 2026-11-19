import * as THREE from 'three';

/*
 * Veinettet i kartet over omgivelsene (meshen `omgivelser_veier` i public/kontekst/omgivelser.glb, se
 * docs/omgivelser.md): gater og gang-/sykkelveier fra OpenStreetMap som en tynn mesh 9–14 cm over bakken,
 * også foran Samfundet (på prosjektets eget terreng) og over bruene, med kryss og fotgjengeroverganger
 * (tools/veier.py). Prosjektet tegner ingen gater selv lenger, bare gatelysene (streets.ts).
 */

const isPart = (o: THREE.Object3D, name: string) => o.name.startsWith(name) || !!o.parent?.name.startsWith(name);

/**
 * Gjør kartets veier og vann klare: veiene skyves litt fram i dybden (flimrer aldri mot bakken), kaster
 * ingen skygge. Kalles når kartet er lastet.
 */
export function prepareMapRoads(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    if (isPart(m, 'omgivelser_vann')) m.castShadow = false;
    if (!isPart(m, 'omgivelser_veier')) return;
    m.castShadow = false;
    const mat = m.material as THREE.MeshStandardMaterial;
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = -2;
    mat.polygonOffsetUnits = -2;
  });
}

/**
 * Gir prosjektets eget terreng i hullet rundt Samfundet (exterior.ts, meshen «terreng») kartets
 * terrengtekstur, så det ikke står som en flat, grå plate midt i kartet. Teksturen dekker hele utsnittet
 * (gltf.asset.extras.utsnitt), med samme UV som kartets terreng: u = (z − z0)/(z1 − z0), v = (x1 − x)/(x1 − x0).
 */
export function texturePlate(plate: THREE.Object3D | undefined, mapRoot: THREE.Object3D, extent: { x: number[]; z: number[] } | undefined) {
  const mesh = plate as THREE.Mesh | undefined;
  if (!mesh?.isMesh || !extent) return;
  let map: THREE.Texture | null = null;
  mapRoot.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!map && m.isMesh && isPart(m, 'omgivelser_terreng')) map = (m.material as THREE.MeshStandardMaterial).map;
  });
  if (!map) return;
  const [x0, x1] = extent.x;
  const [z0, z1] = extent.z;
  mesh.updateMatrixWorld(true);
  const pos = mesh.geometry.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    uv[2 * i] = (v.z - z0) / (z1 - z0);
    uv[2 * i + 1] = (x1 - v.x) / (x1 - x0);
  }
  mesh.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  mesh.material = new THREE.MeshStandardMaterial({ map, roughness: 1 });
}
