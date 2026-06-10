// Practice bot: keeps mid range, strafes, dashes to evade, and mixes
// beam fire with melee rushes. Produces the same input shape a player does.

import * as THREE from 'three';

const PREFERRED_RANGE_MIN = 16;
const PREFERRED_RANGE_MAX = 34;
const MELEE_RUSH_RANGE = 15;

export function createBot() {
  const move = new THREE.Vector3();
  const toPlayer = new THREE.Vector3();
  const side = new THREE.Vector3();
  let strafeSign = 1;
  let strafeTimer = 0;
  let evadeRequested = false;
  let fireTimer = 0.8;
  let hopTimer = 2;

  return {
    notifyDamaged() {
      if (Math.random() < 0.45) evadeRequested = true;
    },

    update(dt, botMech, playerPosition) {
      strafeTimer -= dt;
      fireTimer -= dt;
      hopTimer -= dt;
      if (strafeTimer <= 0) {
        strafeTimer = 1.2 + Math.random() * 1.8;
        strafeSign = Math.random() < 0.5 ? -1 : 1;
      }

      toPlayer.copy(playerPosition).sub(botMech.position);
      toPlayer.y = 0;
      const distance = toPlayer.length();
      toPlayer.normalize();
      side.set(-toPlayer.z, 0, toPlayer.x).multiplyScalar(strafeSign);

      move.copy(side);
      if (distance > PREFERRED_RANGE_MAX) move.addScaledVector(toPlayer, 1.2);
      else if (distance < PREFERRED_RANGE_MIN) move.addScaledVector(toPlayer, -1);
      if (move.lengthSq() > 1) move.normalize();

      const wantMelee = distance < MELEE_RUSH_RANGE
        && botMech.meleeCooldown <= 0
        && Math.random() < dt * 0.9;

      const wantFire = fireTimer <= 0 && botMech.canFire();
      if (wantFire) fireTimer = 0.15 + Math.random() * 0.7;

      const wantDash = evadeRequested && botMech.boost > 40;
      if (wantDash) evadeRequested = false;

      const wantAscend = (hopTimer <= 0 && botMech.boost > 30)
        || (playerPosition.y > botMech.position.y + 6 && botMech.boost > 20);
      if (hopTimer <= 0) hopTimer = 2.5 + Math.random() * 3;

      return {
        move,
        ascend: wantAscend && botMech.position.y < 10,
        dash: wantDash,
        fire: wantFire,
        melee: wantMelee,
      };
    },
  };
}
