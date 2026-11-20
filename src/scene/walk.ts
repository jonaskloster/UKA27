import * as THREE from 'three';
import { acceleratedRaycast, MeshBVH } from 'three-mesh-bvh';

/*
 * Gå rundt i salen (førsteperson): WASD/piltaster for å gå, Shift for å gå fort, dra med musa eller
 * fingeren for å se deg rundt, og en styrespak nede til venstre på berøringsskjermer.
 *
 * Kollisjonen leses rett av geometrien i salen (stråler mot synlige, faste flater, med BVH så det går
 * fort): gulvet under føttene, trinn opp til 0,4 m (trappene i midtgangene, trinnene ved inngangen), og
 * vegger, brystninger og rekkverk foran deg i kne-, hofte- og brysthøyde. Radene i amfiet (0,66 m) og
 * scenekanten er for høye å gå opp, så galleriet nås via midtgangstrappene. Det går an å gå ned
 * kanter; da faller man ned på gulvet under.
 */

const EYE = 1.65;
const STEP = 0.4;
const RADIUS = 0.28;
const SPEED = 1.7;
const RUN = 3.4;
const PROBES = [0.55, 0.95, 1.45];

export interface WalkOptions {
  camera: THREE.PerspectiveCamera;
  dom: HTMLElement;
  /** Det som kan gås på og kollideres med (bare synlige deler brukes). */
  root: () => THREE.Object3D;
  /** Delene som ikke skal kollideres med (f.eks. et teppe som animeres). */
  skip?: (o: THREE.Object3D) => boolean;
}

export function createWalk(opts: WalkOptions) {
  const { camera, dom } = opts;
  const ray = new THREE.Raycaster();
  ray.firstHitOnly = true;
  let colliders: THREE.Mesh[] = [];
  let active = false;
  const feet = new THREE.Vector3();
  let eyeY = 0;
  let vy = 0;
  let yaw = 0;
  let pitch = 0;
  const keys = new Set<string>();
  const stick = new THREE.Vector2();

  const isSolid = (m: THREE.Material) => {
    const sm = m as THREE.ShaderMaterial;
    return !m.transparent && !sm.isShaderMaterial && m.blending !== THREE.AdditiveBlending;
  };
  function collect() {
    colliders = [];
    const visit = (o: THREE.Object3D) => {
      if (!o.visible || opts.skip?.(o)) return;
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && !(mesh as THREE.InstancedMesh).isInstancedMesh && !(mesh as THREE.SkinnedMesh).isSkinnedMesh) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        if (mats.every(isSolid)) {
          const g = mesh.geometry;
          if (!g.boundsTree) g.boundsTree = new MeshBVH(g);
          mesh.raycast = acceleratedRaycast;
          colliders.push(mesh);
        }
      }
      for (const c of o.children) visit(c);
    };
    visit(opts.root());
  }

  const tmpO = new THREE.Vector3();
  const tmpD = new THREE.Vector3();
  const DOWN = new THREE.Vector3(0, -1, 0);
  /** Høyden på det man står på under (x, z), lett fra `fromY` og nedover, eller null. */
  function groundAt(x: number, z: number, fromY: number) {
    ray.set(tmpO.set(x, fromY, z), DOWN);
    ray.far = 40;
    const hit = ray.intersectObjects(colliders, false)[0];
    return hit ? hit.point.y : null;
  }
  /** Går det an å flytte seg `d` fra føttene? */
  function canMove(d: THREE.Vector3) {
    const len = d.length();
    if (len < 1e-6) return false;
    tmpD.copy(d).divideScalar(len);
    for (const h of PROBES) {
      ray.set(tmpO.set(feet.x, feet.y + h, feet.z), tmpD);
      ray.far = len + RADIUS;
      if (ray.intersectObjects(colliders, false).length) return false;
    }
    const g = groundAt(feet.x + d.x, feet.z + d.z, feet.y + STEP + 0.05);
    return g !== null && g <= feet.y + STEP;
  }

  // ---------- tastatur, mus og styrespak ----------
  const onKey = (e: KeyboardEvent, down: boolean) => {
    if (!active) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (['w', 'a', 's', 'd', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Shift'].includes(k)) {
      if (down) keys.add(k);
      else keys.delete(k);
      if (k.startsWith('Arrow')) e.preventDefault();
    }
  };
  window.addEventListener('keydown', (e) => onKey(e, true));
  window.addEventListener('keyup', (e) => onKey(e, false));
  window.addEventListener('blur', () => keys.clear());

  let drag: { id: number; x: number; y: number } | null = null;
  dom.addEventListener('pointerdown', (e) => {
    if (!active || drag) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  window.addEventListener('pointermove', (e) => {
    if (!active || !drag || e.pointerId !== drag.id) return;
    const k = e.pointerType === 'touch' ? 0.006 : 0.004;
    yaw -= (e.clientX - drag.x) * k;
    pitch = THREE.MathUtils.clamp(pitch - (e.clientY - drag.y) * k, -1.3, 1.3);
    drag.x = e.clientX;
    drag.y = e.clientY;
  });
  const endDrag = (e: PointerEvent) => {
    if (drag && e.pointerId === drag.id) drag = null;
  };
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);

  const pad = document.createElement('div');
  pad.className = 'walk-stick';
  pad.innerHTML = '<div class="walk-knob"></div>';
  document.body.appendChild(pad);
  const knob = pad.firstElementChild as HTMLElement;
  let padId = -1;
  const padMove = (e: PointerEvent) => {
    const r = pad.getBoundingClientRect();
    const R = r.width / 2;
    let x = (e.clientX - r.left - R) / R;
    let y = (e.clientY - r.top - R) / R;
    const l = Math.hypot(x, y);
    if (l > 1) {
      x /= l;
      y /= l;
    }
    stick.set(x, -y);
    knob.style.transform = `translate(${x * R * 0.55}px, ${y * R * 0.55}px)`;
  };
  pad.addEventListener('pointerdown', (e) => {
    padId = e.pointerId;
    pad.setPointerCapture(e.pointerId);
    padMove(e);
    e.stopPropagation();
  });
  pad.addEventListener('pointermove', (e) => {
    if (e.pointerId === padId) padMove(e);
  });
  const padEnd = (e: PointerEvent) => {
    if (e.pointerId !== padId) return;
    padId = -1;
    stick.set(0, 0);
    knob.style.transform = '';
  };
  pad.addEventListener('pointerup', padEnd);
  pad.addEventListener('pointercancel', padEnd);

  const fwd = new THREE.Vector3();
  const right = new THREE.Vector3();
  const move = new THREE.Vector3();
  const look = new THREE.Vector3();
  const part = new THREE.Vector3();

  return {
    get active() {
      return active;
    },
    /** Begynn å gå: føttene settes på gulvet under `at` (verden), og blikket følger kameraet. */
    start(at: THREE.Vector3, lookAt?: THREE.Vector3) {
      collect();
      const g = groundAt(at.x, at.z, at.y + 0.6);
      feet.set(at.x, g ?? at.y, at.z);
      eyeY = feet.y + EYE;
      vy = 0;
      const dir = lookAt ? lookAt.clone().sub(feet.clone().setY(eyeY)) : camera.getWorldDirection(new THREE.Vector3());
      dir.normalize();
      yaw = Math.atan2(dir.x, dir.z);
      pitch = THREE.MathUtils.clamp(Math.asin(dir.y), -1.3, 1.3);
      keys.clear();
      stick.set(0, 0);
      active = true;
      document.body.classList.add('walking');
    },
    stop() {
      active = false;
      keys.clear();
      drag = null;
      document.body.classList.remove('walking');
    },
    /** Kollisjonsflatene på nytt (når noe er vist eller skjult). */
    refresh() {
      if (active) collect();
    },
    /** Det første man treffer langs en stråle (f.eks. midt i blikket), eller null. */
    pick(origin: THREE.Vector3, dir: THREE.Vector3, out: THREE.Vector3) {
      ray.set(origin, dir);
      ray.far = 60;
      const hit = ray.intersectObjects(colliders, false)[0];
      return hit ? out.copy(hit.point) : null;
    },
    /** Et punkt litt foran øynene (for orbitkontrollene når man slutter å gå). */
    target(out: THREE.Vector3, dist = 1.5) {
      return out.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(dist).add(camera.position);
    },
    update(dt: number) {
      if (!active) return;
      fwd.set(Math.sin(yaw), 0, Math.cos(yaw));
      right.set(-fwd.z, 0, fwd.x);
      let f = stick.y;
      let s = stick.x;
      if (keys.has('w') || keys.has('ArrowUp')) f += 1;
      if (keys.has('s') || keys.has('ArrowDown')) f -= 1;
      if (keys.has('d') || keys.has('ArrowRight')) s += 1;
      if (keys.has('a') || keys.has('ArrowLeft')) s -= 1;
      move.copy(fwd).multiplyScalar(f).addScaledVector(right, s);
      const l = move.length();
      if (l > 1) move.divideScalar(l);
      const speed = keys.has('Shift') || Math.hypot(stick.x, stick.y) > 0.95 ? RUN : SPEED;
      move.multiplyScalar(speed * dt);
      if (move.lengthSq() > 1e-10) {
        // rett fram, eller glid langs veggen
        if (canMove(move)) feet.add(move);
        else if (canMove(part.set(move.x, 0, 0))) feet.add(part);
        else if (canMove(part.set(0, 0, move.z))) feet.add(part);
      }
      // gulvet: trinn opp med en gang, ned med tyngdekraft
      const g = groundAt(feet.x, feet.z, feet.y + STEP + 0.05);
      if (g !== null && g >= feet.y - 0.02) {
        feet.y = g;
        vy = 0;
      } else if (g !== null) {
        vy -= 9.8 * dt;
        feet.y = Math.max(g, feet.y + vy * dt);
        if (feet.y === g) vy = 0;
      }
      // øynene glir litt etter i trappene
      eyeY += (feet.y + EYE - eyeY) * (1 - Math.exp(-dt * 12));
      camera.position.set(feet.x, eyeY, feet.z);
      look.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).add(camera.position);
      camera.lookAt(look);
    },
  };
}
