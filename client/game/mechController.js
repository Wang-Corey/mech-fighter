// Mech simulation and animation.
//  - MechActor: visual mech + procedural animation
//  - LocalMech: physics-driven mech (player and practice bot)
//  - RemoteMech: interpolated ghost of the networked opponent

import * as THREE from 'three';
import { buildMech } from './mechBuilder.js';
import {
  ARENA_HALF_SIZE, GRAVITY, ASCEND_SPEED, DASH_SPEED, DASH_DURATION,
  DASH_BOOST_COST, ASCEND_BOOST_DRAIN, MELEE_LUNGE_SPEED, MELEE_LUNGE_MAX_TIME,
  MELEE_TRIGGER_RANGE, MELEE_KNOCKBACK, MECH_HIT_RADIUS,
} from '/shared/constants.js';
import { rangedWeapon, meleeWeapon } from '/shared/parts.js';

const HIP_HEIGHT = 1.95;
const WALK_ACCELERATION = 9;
const AIR_BOOST_REGEN_FACTOR = 0.35;
const MELEE_SWING_TIME = 0.35;
const NET_RENDER_DELAY_MS = 120;
const BOUNDS = ARENA_HALF_SIZE - 1.2;

export class MechActor {
  constructor(scene, loadout, colors) {
    const built = buildMech(loadout, colors);
    this.group = built.group;
    this.refs = built.refs;
    this.walkPhase = 0;
    this.recoil = 0;
    this.swingTimer = 0;
    scene.add(this.group);
  }

  setDestroyed(destroyed) {
    this.group.visible = !destroyed;
  }

  triggerRecoil() { this.recoil = 1; }
  triggerSwing() { this.swingTimer = MELEE_SWING_TIME; }

  animate(dt, { speed, grounded, dashing, ascending }) {
    const { refs } = this;
    const moving = grounded && speed > 1.5;

    this.walkPhase += dt * (moving ? speed * 0.55 : 2);
    const legSwing = moving ? Math.sin(this.walkPhase) * 0.5 : 0;
    refs.leftLeg.rotation.x = grounded ? legSwing : 0.3;
    refs.rightLeg.rotation.x = grounded ? -legSwing : -0.15;

    const targetLean = dashing ? 0.32 : ascending ? -0.12 : 0;
    refs.upper.rotation.x += (targetLean - refs.upper.rotation.x) * Math.min(1, dt * 10);
    refs.upper.position.y = HIP_HEIGHT + (moving ? Math.abs(Math.sin(this.walkPhase)) * 0.08 : 0);

    this.recoil = Math.max(0, this.recoil - dt * 6);
    refs.rightArm.rotation.x = -1.25 + this.recoil * 0.35;

    this.swingTimer = Math.max(0, this.swingTimer - dt);
    const swinging = this.swingTimer > 0;
    refs.meleeBlade.visible = swinging;
    refs.leftArm.rotation.x = swinging
      ? -2.6 + (1 - this.swingTimer / MELEE_SWING_TIME) * 2.1
      : 0;

    const thrusting = dashing || ascending;
    for (const flame of refs.thrusterFlames) {
      flame.visible = thrusting;
      if (thrusting) flame.scale.setScalar(0.8 + Math.random() * 0.5);
    }
  }

  muzzleWorldPosition(out) {
    return this.refs.muzzle.getWorldPosition(out);
  }

  dispose(scene) {
    scene.remove(this.group);
  }
}

export class LocalMech {
  constructor(scene, loadout, colors, stats) {
    this.actor = new MechActor(scene, loadout, colors);
    this.stats = stats;
    this.ranged = rangedWeapon(loadout);
    this.melee = meleeWeapon(loadout);
    this.position = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.yaw = 0;
    this.boost = stats.boostMax;
    this.grounded = true;
    this.dashTimer = 0;
    this.dashDirection = new THREE.Vector3();
    this.fireCooldown = 0;
    this.meleeCooldown = 0;
    this.meleePhase = 'none'; // none | lunge
    this.meleeTimer = 0;
    this.scratch = new THREE.Vector3();
  }

  reset(position) {
    this.position.copy(position);
    this.velocity.set(0, 0, 0);
    this.boost = this.stats.boostMax;
    this.dashTimer = 0;
    this.fireCooldown = 0;
    this.meleeCooldown = 0;
    this.meleePhase = 'none';
    this.actor.setDestroyed(false);
    this.syncVisual(0);
  }

  // input: { move: Vector3 (world XZ, length<=1), ascend, dash, fire, melee }
  // Returns events: { fired, dashed, meleeHit, meleeStarted }
  update(dt, input, targetPosition) {
    const events = { fired: false, dashed: false, meleeHit: false, meleeStarted: false };
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.meleeCooldown = Math.max(0, this.meleeCooldown - dt);

    if (this.meleePhase === 'lunge') {
      this.updateLunge(dt, targetPosition, events);
    } else {
      this.updateMovement(dt, input);
      if (input.melee) this.tryStartMelee(targetPosition, events);
    }

    if (input.fire && this.canFire()) {
      this.fireCooldown = this.ranged.cooldown;
      this.actor.triggerRecoil();
      events.fired = true;
    }

    this.integrate(dt);
    this.regenerateBoost(dt, input);
    this.facePoint(targetPosition, dt);
    this.syncVisual(dt, input);
    return events;
  }

  updateMovement(dt, input) {
    if (this.dashTimer > 0) {
      this.dashTimer -= dt;
      this.velocity.x = this.dashDirection.x * DASH_SPEED;
      this.velocity.z = this.dashDirection.z * DASH_SPEED;
      this.velocity.y = Math.max(this.velocity.y, 0);
      return;
    }
    if (input.dash && this.boost >= DASH_BOOST_COST) {
      this.boost -= DASH_BOOST_COST;
      this.dashTimer = DASH_DURATION;
      const dir = input.move.lengthSq() > 0.01 ? input.move : this.forwardDirection();
      this.dashDirection.copy(dir).setY(0).normalize();
      return;
    }

    const targetVelX = input.move.x * this.stats.speed;
    const targetVelZ = input.move.z * this.stats.speed;
    const blend = Math.min(1, dt * WALK_ACCELERATION);
    this.velocity.x += (targetVelX - this.velocity.x) * blend;
    this.velocity.z += (targetVelZ - this.velocity.z) * blend;

    if (input.ascend && this.boost > 0) {
      this.velocity.y = ASCEND_SPEED;
      this.boost = Math.max(0, this.boost - ASCEND_BOOST_DRAIN * dt);
    } else {
      this.velocity.y -= GRAVITY * dt;
    }
  }

  tryStartMelee(targetPosition, events) {
    if (this.meleeCooldown > 0) return;
    this.meleeCooldown = this.melee.cooldown;
    events.meleeStarted = true;
    const distance = this.position.distanceTo(targetPosition);
    if (distance <= MELEE_TRIGGER_RANGE) {
      this.meleePhase = 'lunge';
      this.meleeTimer = 0;
    } else {
      this.actor.triggerSwing();
    }
  }

  updateLunge(dt, targetPosition, events) {
    this.meleeTimer += dt;
    const toTarget = this.scratch.copy(targetPosition).sub(this.position);
    const distance = toTarget.length();
    if (distance <= this.melee.reach + 1.6) {
      this.meleePhase = 'none';
      this.actor.triggerSwing();
      events.meleeHit = true;
      this.velocity.multiplyScalar(0.2);
      return;
    }
    if (this.meleeTimer >= MELEE_LUNGE_MAX_TIME) {
      this.meleePhase = 'none';
      this.actor.triggerSwing();
      return;
    }
    this.velocity.copy(toTarget.normalize().multiplyScalar(MELEE_LUNGE_SPEED));
  }

  integrate(dt) {
    this.position.addScaledVector(this.velocity, dt);
    if (this.position.y <= 0) {
      this.position.y = 0;
      this.velocity.y = 0;
      this.grounded = true;
    } else {
      this.grounded = false;
    }
    this.position.x = THREE.MathUtils.clamp(this.position.x, -BOUNDS, BOUNDS);
    this.position.z = THREE.MathUtils.clamp(this.position.z, -BOUNDS, BOUNDS);
    this.resolveObstacles();
  }

  resolveObstacles() {
    if (!this.obstacles) return;
    const radius = MECH_HIT_RADIUS * 0.6;
    for (const box of this.obstacles) {
      if (this.position.y > box.height) continue;
      const { x, z } = this.position;
      if (x < box.minX - radius || x > box.maxX + radius) continue;
      if (z < box.minZ - radius || z > box.maxZ + radius) continue;
      const pushLeft = x - (box.minX - radius);
      const pushRight = (box.maxX + radius) - x;
      const pushNear = z - (box.minZ - radius);
      const pushFar = (box.maxZ + radius) - z;
      const smallest = Math.min(pushLeft, pushRight, pushNear, pushFar);
      if (smallest === pushLeft) this.position.x = box.minX - radius;
      else if (smallest === pushRight) this.position.x = box.maxX + radius;
      else if (smallest === pushNear) this.position.z = box.minZ - radius;
      else this.position.z = box.maxZ + radius;
    }
  }

  regenerateBoost(dt, input) {
    const consuming = this.dashTimer > 0 || (input.ascend && this.boost > 0);
    if (consuming) return;
    const factor = this.grounded ? 1 : AIR_BOOST_REGEN_FACTOR;
    this.boost = Math.min(this.stats.boostMax, this.boost + this.stats.boostRegen * factor * dt);
  }

  facePoint(targetPosition, dt) {
    const desiredYaw = Math.atan2(
      targetPosition.x - this.position.x,
      targetPosition.z - this.position.z,
    );
    let delta = desiredYaw - this.yaw;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    this.yaw += delta * Math.min(1, dt * 10);
  }

  syncVisual(dt, input = null) {
    this.actor.group.position.copy(this.position);
    this.actor.group.rotation.y = this.yaw;
    if (dt > 0) {
      this.actor.animate(dt, {
        speed: Math.hypot(this.velocity.x, this.velocity.z),
        grounded: this.grounded,
        dashing: this.dashTimer > 0 || this.meleePhase === 'lunge',
        ascending: !!input?.ascend && this.boost > 0 && !this.grounded,
      });
    }
  }

  canFire() {
    return this.fireCooldown <= 0 && this.meleePhase === 'none';
  }

  forwardDirection() {
    return this.scratch.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }

  applyKnockback(fromPosition) {
    const push = this.scratch.copy(this.position).sub(fromPosition).setY(0).normalize();
    this.velocity.addScaledVector(push, MELEE_KNOCKBACK);
    this.velocity.y += 7;
  }

  getPosition(out) {
    return out.copy(this.position);
  }

  muzzleWorldPosition(out) {
    return this.actor.muzzleWorldPosition(out);
  }

  netState() {
    return {
      p: [round2(this.position.x), round2(this.position.y), round2(this.position.z)],
      yaw: round2(this.yaw),
      fl: {
        dash: this.dashTimer > 0 || this.meleePhase === 'lunge',
        fly: !this.grounded && this.velocity.y > 1,
      },
    };
  }

  dispose(scene) {
    this.actor.dispose(scene);
  }
}

export class RemoteMech {
  constructor(scene, loadout, colors) {
    this.actor = new MechActor(scene, loadout, colors);
    this.snapshots = [];
    this.position = new THREE.Vector3();
    this.lastPosition = new THREE.Vector3();
    this.flags = { dash: false, fly: false };
  }

  reset(position) {
    this.snapshots.length = 0;
    this.position.copy(position);
    this.actor.group.position.copy(position);
    this.actor.setDestroyed(false);
  }

  addSnapshot(state) {
    this.snapshots.push({ time: performance.now(), ...state });
    if (this.snapshots.length > 40) this.snapshots.shift();
  }

  triggerRecoil() { this.actor.triggerRecoil(); }
  triggerSwing() { this.actor.triggerSwing(); }

  update(dt) {
    const renderTime = performance.now() - NET_RENDER_DELAY_MS;
    const snaps = this.snapshots;
    if (snaps.length === 0) return;

    let older = snaps[0];
    let newer = snaps[snaps.length - 1];
    for (let i = snaps.length - 1; i > 0; i--) {
      if (snaps[i - 1].time <= renderTime) {
        older = snaps[i - 1];
        newer = snaps[i];
        break;
      }
    }
    const span = Math.max(1, newer.time - older.time);
    const alpha = THREE.MathUtils.clamp((renderTime - older.time) / span, 0, 1);

    this.lastPosition.copy(this.position);
    this.position.set(
      THREE.MathUtils.lerp(older.p[0], newer.p[0], alpha),
      THREE.MathUtils.lerp(older.p[1], newer.p[1], alpha),
      THREE.MathUtils.lerp(older.p[2], newer.p[2], alpha),
    );
    this.actor.group.position.copy(this.position);
    this.actor.group.rotation.y = lerpAngle(older.yaw, newer.yaw, alpha);
    this.flags = newer.fl;

    const speed = this.lastPosition.distanceTo(this.position) / Math.max(dt, 0.001);
    this.actor.animate(dt, {
      speed,
      grounded: this.position.y < 0.2,
      dashing: !!this.flags.dash,
      ascending: !!this.flags.fly,
    });
  }

  getPosition(out) {
    return out.copy(this.position);
  }

  dispose(scene) {
    this.actor.dispose(scene);
  }
}

function lerpAngle(a, b, t) {
  let delta = b - a;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return a + delta * t;
}

function round2(value) {
  return Math.round(value * 100) / 100;
}
