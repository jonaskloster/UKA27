import * as THREE from 'three';
import type { Building, Floor, Point2, Room, VisibilitySpot } from '../data/types';
import { roomElevation } from '../data/types';

import { COLORS } from '../data/palette';
export { COLORS };

const SLAB = 0.3; // gulvtykkelse
const WALL_T = 0.25; // veggtykkelse
const WALL_H = 1.4; // "cutaway"-vegger: lave så man ser inn i rommene

function toShape(outline: Point2[], holes: Point2[][] = []): THREE.Shape {
  // Shape tegnes i XY; vi roterer -90° om X etterpå, så y = -z.
  const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)));
  for (const h of holes) shape.holes.push(new THREE.Path(h.map(([x, z]) => new THREE.Vector2(x, -z))));
  return shape;
}

function extrudeFlat(outline: Point2[], holes: Point2[][] | undefined, depth: number): THREE.BufferGeometry {
  const geo = new THREE.ExtrudeGeometry(toShape(outline, holes), { depth, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/** Vegger langs en polygonkontur, som tynne bokser per kant. */
function wallsAlong(loop: Point2[], height: number, material: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < loop.length; i++) {
    const [x0, z0] = loop[i];
    const [x1, z1] = loop[(i + 1) % loop.length];
    const len = Math.hypot(x1 - x0, z1 - z0);
    if (len < 1e-3) continue;
    const box = new THREE.Mesh(new THREE.BoxGeometry(len + WALL_T, height, WALL_T), material);
    box.position.set((x0 + x1) / 2, height / 2, (z0 + z1) / 2);
    box.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
    box.castShadow = box.receiveShadow = true;
    g.add(box);
  }
  return g;
}

export interface RoomObject {
  room: Room;
  floor: Floor;
  mesh: THREE.Mesh; // gulvet – brukes til hover/klikk
}

export interface FloorObject {
  floor: Floor;
  group: THREE.Group;
  baseY: number;
}

export interface SpotObject {
  spot: VisibilitySpot;
  mesh: THREE.Mesh;
}

export interface BuiltBuilding {
  root: THREE.Group;
  floors: FloorObject[];
  rooms: RoomObject[];
  spots: SpotObject[];
}

function buildRoom(room: Room, floor: Floor, wallMat: THREE.Material): { group: THREE.Group; floorMesh: THREE.Mesh } {
  const group = new THREE.Group();
  group.name = room.id;

  const floorMat = new THREE.MeshStandardMaterial({ color: COLORS.category[room.category], roughness: 0.85 });
  const raised = room.raised ?? 0;
  const floorMesh = new THREE.Mesh(extrudeFlat(room.outline, room.holes, SLAB + raised), floorMat);
  floorMesh.position.y = -SLAB;
  floorMesh.castShadow = raised > 0;
  floorMesh.receiveShadow = true;
  floorMesh.userData.roomId = room.id;
  group.add(floorMesh);

  // Et hevet gulv (podium) er en blokk inne i et annet rom – rommet rundt står for veggene.
  if (raised === 0) {
    const h = Math.min(room.ceilingHeight ?? floor.height, WALL_H);
    group.add(wallsAlong(room.outline, h, wallMat));
    for (const hole of room.holes ?? []) group.add(wallsAlong(hole, h * 0.6, wallMat));
  }

  return { group, floorMesh };
}

function buildSpot(spot: VisibilitySpot): THREE.Mesh {
  const mat = new THREE.MeshStandardMaterial({
    color: COLORS.spot[spot.type],
    emissive: COLORS.spot[spot.type],
    emissiveIntensity: 0.6,
  });
  const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.7), mat);
  mesh.position.set(spot.position[0], (spot.height ?? 1.5) + 0.7, spot.position[1]);
  mesh.castShadow = true;
  mesh.userData.spotId = spot.id;
  return mesh;
}

export function buildBuilding(data: Building): BuiltBuilding {
  const root = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: COLORS.wall, roughness: 0.9 });
  const floors: FloorObject[] = [];
  const rooms: RoomObject[] = [];
  const spots: SpotObject[] = [];

  const roomFloor = new Map<string, FloorObject>();

  for (const floor of data.floors) {
    const group = new THREE.Group();
    group.name = `floor-${floor.id}`;
    group.position.y = floor.elevation;
    root.add(group);
    const fo: FloorObject = { floor, group, baseY: floor.elevation };
    floors.push(fo);

    for (const room of floor.rooms) {
      const { group: rg, floorMesh } = buildRoom(room, floor, wallMat);
      rg.position.y += roomElevation(floor, room) - floor.elevation; // nybygget ligger forskutt
      group.add(rg);
      rooms.push({ room, floor, mesh: floorMesh });
      roomFloor.set(room.id, fo);
    }
  }

  // Synlighetsflater festes til etasjen rommet ligger i, så de følger med i eksplodert visning.
  for (const spot of data.spots) {
    const fo = roomFloor.get(spot.roomId);
    if (!fo) {
      console.warn(`Spot ${spot.id} peker på ukjent rom ${spot.roomId}`);
      continue;
    }
    const mesh = buildSpot(spot);
    const room = fo.floor.rooms.find((r) => r.id === spot.roomId);
    if (room) mesh.position.y += roomElevation(fo.floor, room) - fo.floor.elevation;
    fo.group.add(mesh);
    spots.push({ spot, mesh });
  }

  // Røde yttervegger rundt hele bygget (fra laveste til høyeste etasje).
  if (data.footprint) {
    const bottom = Math.min(...data.floors.map((f) => f.elevation));
    const facade = wallsAlong(
      data.footprint,
      1,
      new THREE.MeshStandardMaterial({ color: COLORS.samfundetRed, roughness: 0.7, transparent: true, opacity: 0.18 }),
    );
    facade.name = 'facade';
    const top = Math.max(...data.floors.map((f) => f.elevation + f.height));
    facade.scale.y = top - bottom;
    facade.position.y = bottom;
    root.add(facade);
  }

  return { root, floors, rooms, spots };
}
