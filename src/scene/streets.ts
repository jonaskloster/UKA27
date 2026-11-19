import * as THREE from 'three';
import { STREETS } from '../data/streets';
import { glow } from './glow';

/*
 * Gatelysene langs Elgeseter gate foran Samfundet (src/data/streets.ts, fra OpenStreetMap). Selve gatene og
 * fortauene kommer fra veinettet i kartet over omgivelsene (src/scene/kartVeier.ts), så de henger sammen med
 * resten av byen. Bakkehøyden kommer fra `heightAt` (prosjektets eget terreng i hullet, kartet utenfor).
 */

type HeightAt = (x: number, z: number) => number;

/** `blocked(x, z)`: sant der et gatelys ikke kan stå (f.eks. helt inntil rundbygget foran Sesam). */
export function buildStreets(heightAt: HeightAt, blocked: (x: number, z: number) => boolean = () => false) {
  const G = new THREE.Group();
  G.name = 'gater';
  // Selve gatene og fortauene tegnes av veinettet i kartet over omgivelsene (kartVeier.ts), så de henger
  // sammen med resten av byen; her settes bare gatelysene. STREETS brukes fortsatt til å holde trær og
  // gatelys ute av gatene.

  // gatelys langs fortauet foran Samfundet, på siden mot gata
  const poleMat = new THREE.MeshStandardMaterial({ color: '#3a3d42', roughness: 0.5, metalness: 0.5 });
  const lampMat = glow(new THREE.MeshStandardMaterial({ color: '#fff4dc', emissive: '#ffd89a' }), 0.5, 2.4);
  const walkway = STREETS.find((s) => s.kind === 'fortau')!;
  const line = new THREE.CurvePath<THREE.Vector2>();
  for (let i = 0; i < walkway.pts.length - 1; i++) line.add(new THREE.LineCurve(new THREE.Vector2(...walkway.pts[i]), new THREE.Vector2(...walkway.pts[i + 1])));
  const len = line.getLength();
  for (let d = 6; d < len - 3; d += 22) {
    const p = line.getPointAt(d / len);
    const t = line.getTangentAt(d / len);
    // mot gata: venstre side av fortauet sett i tegneretningen (vestover)
    const nx = -t.y;
    const nz = t.x;
    const x = p.x + nx * (walkway.width / 2 - 0.4);
    const z = p.y + nz * (walkway.width / 2 - 0.4);
    if (blocked(x, z)) continue;
    const g = heightAt(x, z);
    const ry = Math.atan2(nx, nz); // armen peker ut over gata
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 6.5, 8), poleMat);
    pole.position.set(x, g + 3.25, z);
    pole.castShadow = true;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1.2), poleMat);
    arm.position.set(x + Math.sin(ry) * 0.55, g + 6.35, z + Math.cos(ry) * 0.55);
    arm.rotation.y = ry;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.5), lampMat);
    head.position.set(x + Math.sin(ry) * 1.1, g + 6.28, z + Math.cos(ry) * 1.1);
    head.rotation.y = ry;
    G.add(pole, arm, head);
  }
  return G;
}
