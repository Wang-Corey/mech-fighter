// Lightweight particle effects: explosions, hit sparks, muzzle flashes.

import * as THREE from 'three';

const PARTICLE_GRAVITY = 14;

export function createEffects(scene) {
  const particles = [];

  function spawnBurst(position, color, { count = 14, speed = 14, size = 0.28, life = 0.7 } = {}) {
    const material = new THREE.MeshBasicMaterial({
      color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(new THREE.TetrahedronGeometry(size * (0.5 + Math.random())), material);
      mesh.position.copy(position);
      const velocity = new THREE.Vector3(
        Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5,
      ).normalize().multiplyScalar(speed * (0.4 + Math.random() * 0.8));
      particles.push({ mesh, velocity, life, maxLife: life, material });
      scene.add(mesh);
    }
  }

  return {
    hitSpark(position, color = '#ffd24d') {
      spawnBurst(position, color, { count: 10, speed: 10, size: 0.2, life: 0.4 });
    },
    explosion(position, color = '#ff8844') {
      spawnBurst(position, color, { count: 30, speed: 20, size: 0.5, life: 1.1 });
      spawnBurst(position, '#ffdd66', { count: 16, speed: 9, size: 0.35, life: 0.8 });
    },
    update(dt) {
      for (let i = particles.length - 1; i >= 0; i--) {
        const particle = particles[i];
        particle.life -= dt;
        if (particle.life <= 0) {
          scene.remove(particle.mesh);
          particles.splice(i, 1);
          continue;
        }
        particle.velocity.y -= PARTICLE_GRAVITY * dt;
        particle.mesh.position.addScaledVector(particle.velocity, dt);
        particle.mesh.rotation.x += dt * 6;
        particle.mesh.rotation.y += dt * 8;
        particle.material.opacity = particle.life / particle.maxLife;
      }
    },
    clear() {
      for (const particle of particles) scene.remove(particle.mesh);
      particles.length = 0;
    },
  };
}
