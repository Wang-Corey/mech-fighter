// Projectile simulation: glowing bolts with optional homing, colliding
// with the arena, obstacles, and mech targets.

import * as THREE from 'three';
import { ARENA_HALF_SIZE, MECH_HIT_RADIUS, MECH_HEIGHT } from '/shared/constants.js';

const PROJECTILE_TTL = 3.5;
const HOMING_STOP_DISTANCE = 6;

export function createProjectileSystem(scene, effects, obstacles) {
  const projectiles = [];
  const scratch = new THREE.Vector3();

  function fire({ origin, direction, weapon, ownerId, getTargetPosition }) {
    const pellets = weapon.pellets ?? 1;
    for (let i = 0; i < pellets; i++) {
      const dir = direction.clone();
      if (pellets > 1) {
        dir.x += (Math.random() - 0.5) * weapon.spread * 2;
        dir.y += (Math.random() - 0.5) * weapon.spread;
        dir.z += (Math.random() - 0.5) * weapon.spread * 2;
        dir.normalize();
      }
      const mesh = buildBoltMesh(weapon.color);
      mesh.position.copy(origin);
      scene.add(mesh);
      projectiles.push({
        mesh,
        velocity: dir.multiplyScalar(weapon.projectileSpeed),
        speed: weapon.projectileSpeed,
        homing: weapon.homing ?? 0,
        ownerId,
        getTargetPosition,
        ttl: PROJECTILE_TTL,
        color: weapon.color,
      });
    }
  }

  function buildBoltMesh(color) {
    const bolt = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.14, 1.4, 3, 6),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(0.4, 6, 6),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    bolt.add(halo);
    return bolt;
  }

  // targets: [{ id, getPosition }] — collision reported via onHit(ownerId, targetId, position)
  function update(dt, targets, onHit) {
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const projectile = projectiles[i];
      projectile.ttl -= dt;
      if (projectile.ttl <= 0) {
        remove(i);
        continue;
      }
      steerTowardTarget(projectile, dt);
      projectile.mesh.position.addScaledVector(projectile.velocity, dt);
      orientAlongVelocity(projectile);

      if (collidesWithWorld(projectile.mesh.position)) {
        effects.hitSpark(projectile.mesh.position, projectile.color);
        remove(i);
        continue;
      }
      const hitTarget = findHitTarget(projectile, targets);
      if (hitTarget) {
        effects.hitSpark(projectile.mesh.position, projectile.color);
        remove(i);
        onHit(projectile.ownerId, hitTarget.id, projectile.mesh.position.clone());
      }
    }
  }

  function steerTowardTarget(projectile, dt) {
    if (!projectile.homing || !projectile.getTargetPosition) return;
    const targetPosition = projectile.getTargetPosition(scratch);
    if (!targetPosition) return;
    scratch.y += MECH_HEIGHT / 2;
    const toTarget = scratch.sub(projectile.mesh.position);
    if (toTarget.length() < HOMING_STOP_DISTANCE) return;
    const desired = toTarget.normalize().multiplyScalar(projectile.speed);
    projectile.velocity.lerp(desired, Math.min(1, projectile.homing * dt * 60));
    projectile.velocity.setLength(projectile.speed);
  }

  function orientAlongVelocity(projectile) {
    scratch.copy(projectile.velocity).normalize();
    projectile.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), scratch);
  }

  function collidesWithWorld(position) {
    if (position.y < 0.1) return true;
    if (Math.abs(position.x) > ARENA_HALF_SIZE || Math.abs(position.z) > ARENA_HALF_SIZE) return true;
    return obstacles.some((box) => (
      position.x > box.minX && position.x < box.maxX
      && position.z > box.minZ && position.z < box.maxZ
      && position.y < box.height
    ));
  }

  function findHitTarget(projectile, targets) {
    for (const target of targets) {
      if (target.id === projectile.ownerId) continue;
      const center = target.getPosition(scratch);
      if (!center) continue;
      scratch.y += MECH_HEIGHT / 2;
      if (projectile.mesh.position.distanceTo(scratch) < MECH_HIT_RADIUS) return target;
    }
    return null;
  }

  function remove(index) {
    scene.remove(projectiles[index].mesh);
    projectiles.splice(index, 1);
  }

  function clear() {
    for (const projectile of projectiles) scene.remove(projectile.mesh);
    projectiles.length = 0;
  }

  return { fire, update, clear };
}
