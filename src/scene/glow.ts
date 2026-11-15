import type * as THREE from 'three';

/** Glødende materialer registreres slik at kveldsmodus kan skru dem opp. */
export function glow(mat: THREE.MeshStandardMaterial, day: number, night: number) {
  mat.userData.glow = { day, night };
  mat.emissiveIntensity = day;
  return mat;
}
