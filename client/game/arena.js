// Builds the battle arena and returns the obstacle list used for
// movement and projectile collision (axis-aligned boxes).

import * as THREE from 'three';
import { ARENA_HALF_SIZE } from '/shared/constants.js';

export function createArena(scene) {
  scene.background = new THREE.Color('#0a0f1c');
  scene.fog = new THREE.Fog('#0a0f1c', 90, 220);

  addLights(scene);
  addFloor(scene);
  addBoundaryWalls(scene);
  addBackdrop(scene);
  return addObstacles(scene);
}

function addLights(scene) {
  scene.add(new THREE.HemisphereLight('#8fb0e8', '#2a2018', 1.5));
  const sun = new THREE.DirectionalLight('#ffe2b8', 2.2);
  sun.position.set(40, 70, 25);
  sun.castShadow = true;
  sun.shadow.camera.left = -70;
  sun.shadow.camera.right = 70;
  sun.shadow.camera.top = 70;
  sun.shadow.camera.bottom = -70;
  sun.shadow.mapSize.set(2048, 2048);
  scene.add(sun);
  const rim = new THREE.DirectionalLight('#4dd8ff', 0.5);
  rim.position.set(-30, 40, -50);
  scene.add(rim);
}

function addFloor(scene) {
  const size = ARENA_HALF_SIZE * 2;
  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(size, 2, size),
    new THREE.MeshStandardMaterial({ color: '#3d4660', roughness: 0.9 }),
  );
  floor.position.y = -1;
  floor.receiveShadow = true;
  scene.add(floor);

  const grid = new THREE.GridHelper(size, 22, '#3d4f73', '#222c42');
  grid.position.y = 0.02;
  scene.add(grid);

  const edge = new THREE.Mesh(
    new THREE.BoxGeometry(size + 2, 0.6, size + 2),
    new THREE.MeshStandardMaterial({ color: '#10131c', emissive: '#1c4d66', emissiveIntensity: 0.6 }),
  );
  edge.position.y = -0.4;
  scene.add(edge);
}

function addBoundaryWalls(scene) {
  const wallMaterial = new THREE.MeshBasicMaterial({
    color: '#4dd8ff', transparent: true, opacity: 0.05, side: THREE.DoubleSide,
  });
  const size = ARENA_HALF_SIZE * 2;
  for (const [rotY, x, z] of [
    [0, 0, -ARENA_HALF_SIZE], [0, 0, ARENA_HALF_SIZE],
    [Math.PI / 2, -ARENA_HALF_SIZE, 0], [Math.PI / 2, ARENA_HALF_SIZE, 0],
  ]) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(size, 30), wallMaterial);
    wall.position.set(x, 15, z);
    wall.rotation.y = rotY;
    scene.add(wall);
  }
}

function addBackdrop(scene) {
  const buildingMaterial = new THREE.MeshStandardMaterial({ color: '#141a28', roughness: 1 });
  for (let i = 0; i < 26; i++) {
    const angle = (i / 26) * Math.PI * 2;
    const radius = 110 + (i % 5) * 18;
    const height = 25 + ((i * 13) % 45);
    const building = new THREE.Mesh(new THREE.BoxGeometry(14, height, 14), buildingMaterial);
    building.position.set(Math.cos(angle) * radius, height / 2 - 2, Math.sin(angle) * radius);
    scene.add(building);
  }
}

const OBSTACLE_LAYOUT = [
  { x: 0, z: 0, w: 10, d: 10, h: 9 },
  { x: -22, z: 20, w: 8, d: 8, h: 6 },
  { x: 22, z: -20, w: 8, d: 8, h: 6 },
  { x: 24, z: 22, w: 6, d: 6, h: 12 },
  { x: -24, z: -22, w: 6, d: 6, h: 12 },
];

function addObstacles(scene) {
  const material = new THREE.MeshStandardMaterial({ color: '#39435a', roughness: 0.8 });
  const trim = new THREE.MeshStandardMaterial({
    color: '#10131c', emissive: '#cc5522', emissiveIntensity: 0.5,
  });
  return OBSTACLE_LAYOUT.map(({ x, z, w, d, h }) => {
    const block = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    block.position.set(x, h / 2, z);
    block.castShadow = true;
    block.receiveShadow = true;
    scene.add(block);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.4, d + 0.4), trim);
    cap.position.set(x, h + 0.2, z);
    scene.add(cap);
    return {
      minX: x - w / 2, maxX: x + w / 2,
      minZ: z - d / 2, maxZ: z + d / 2,
      height: h,
    };
  });
}
