import * as THREE from 'three';
import { roomElevation, type Building } from '../data/types';
import { SPOT_LABEL } from '../data/palette';
import { logoPlaceholder } from './textures';

/** Synlighetsflater med `mount` blir fysiske flater med «Din logo her». */
export function buildSigns(data: Building): { group: THREE.Group; meshes: THREE.Mesh[] } {
  const group = new THREE.Group();
  group.name = 'logo-flater';
  const meshes: THREE.Mesh[] = [];
  const elev = new Map<string, number>();
  for (const f of data.floors) for (const r of f.rooms) elev.set(r.id, roomElevation(f, r));

  for (const s of data.spots) {
    if (!s.mount) continue;
    const base = elev.get(s.roomId);
    if (base === undefined) continue;
    const tex = logoPlaceholder(s.name.replace(/^Eksempel:\s*/i, ''), SPOT_LABEL[s.type]);
    const isScreen = s.type === 'skjerm';
    const matl = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: isScreen ? 0.3 : 0.8,
      emissive: isScreen ? 0xffffff : 0x000000,
      emissiveMap: isScreen ? tex : null,
      emissiveIntensity: isScreen ? 0.85 : 0,
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(s.mount.width, s.mount.height), matl);
    m.position.set(s.position[0], base + (s.height ?? 1.5), s.position[1]);
    m.rotation.y = (s.mount.yaw * Math.PI) / 180;
    m.userData.spotId = s.id;
    m.userData.baseEmissive = matl.emissiveIntensity;
    group.add(m);
    meshes.push(m);
  }
  return { group, meshes };
}
