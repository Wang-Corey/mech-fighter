// Match orchestrator: owns the renderer/scene, runs the combat loop,
// wires PvP traffic to the server, and fully simulates practice matches.

import * as THREE from 'three';
import * as net from '../net.js';
import { hud } from '../ui/hud.js';
import { createArena } from './arena.js';
import { createEffects } from './effects.js';
import { createProjectileSystem } from './projectiles.js';
import { LocalMech, RemoteMech } from './mechController.js';
import { createInput } from './input.js';
import { createBot } from './bot.js';
import { sfx } from './sfx.js';
import {
  SPAWN_POINTS, ROUND_TIME_SECONDS, ROUNDS_TO_WIN, ROUND_INTERMISSION_MS,
  STATE_SEND_RATE_HZ, MECH_HEIGHT,
} from '/shared/constants.js';
import { computeStats, rangedWeapon, rangedHitDamage, meleeHitDamage } from '/shared/parts.js';

const CAMERA_DISTANCE = 13;
const CAMERA_HEIGHT = 6.5;
const CAMERA_SMOOTHING = 8;
const MAX_FRAME_DT = 0.05;
const NEUTRAL_INPUT = {
  move: new THREE.Vector3(), ascend: false, dash: false, fire: false, melee: false,
};

export function createGame(canvas, callbacks) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.shadowMap.enabled = true;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 400);
  const obstacles = createArena(scene);
  const effects = createEffects(scene);
  const projectiles = createProjectileSystem(scene, effects, obstacles);
  const input = createInput(canvas);

  let match = null;
  let rafHandle = 0;
  let lastFrameTime = 0;

  const scratchA = new THREE.Vector3();
  const scratchB = new THREE.Vector3();
  const moveVector = new THREE.Vector3();
  const oppPositionFrame = new THREE.Vector3();
  const cameraForward = new THREE.Vector3();
  const cameraDesired = new THREE.Vector3();
  const cameraLook = new THREE.Vector3();

  function resize() {
    const { innerWidth: w, innerHeight: h } = window;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);

  // ---------- match setup ----------

  function startPvp(payload, account) {
    const side = payload.yourSide;
    match = baseMatch('pvp', account, payload.opponent.loadout);
    match.side = side;
    match.maxHp = payload.maxHp;
    match.hp = { ...payload.maxHp };
    match.opp = new RemoteMech(scene, payload.opponent.loadout, payload.opponent.colors);
    match.oppRangedWeapon = rangedWeapon(payload.opponent.loadout);
    placeMechs();
    hud.setNames(account.username, payload.opponent.username);
    beginHud();
    hud.announce('OPPONENT FOUND', 1400);
    startLoop();
  }

  function startPractice(account, botLoadout, botColors) {
    match = baseMatch('practice', account, botLoadout);
    match.side = 'a';
    const botStats = computeStats(botLoadout);
    match.maxHp = { a: match.youStats.hp, b: botStats.hp };
    match.hp = { ...match.maxHp };
    match.opp = new LocalMech(scene, botLoadout, botColors, botStats);
    match.opp.obstacles = obstacles;
    match.oppRangedWeapon = rangedWeapon(botLoadout);
    match.bot = createBot();
    match.roundWins = { a: 0, b: 0 };
    placeMechs();
    hud.setNames(account.username, 'TRAINING UNIT');
    beginHud();
    startLoop();
    startPracticeRound(1);
  }

  function baseMatch(mode, account, oppLoadout) {
    const youStats = computeStats(account.loadout);
    const you = new LocalMech(scene, account.loadout, account.colors, youStats);
    you.obstacles = obstacles;
    return {
      mode,
      you,
      youStats,
      youLoadout: account.loadout,
      oppLoadout,
      inputEnabled: false,
      timeLeft: ROUND_TIME_SECONDS,
      damageDealt: 0,
      stateAccumulator: 0,
      prevDashTimer: 0,
      ended: false,
    };
  }

  function placeMechs() {
    const yourSpawn = SPAWN_POINTS[match.side];
    const oppSpawn = SPAWN_POINTS[match.side === 'a' ? 'b' : 'a'];
    match.you.reset(scratchA.set(yourSpawn.x, yourSpawn.y, yourSpawn.z));
    match.opp.reset(scratchB.set(oppSpawn.x, oppSpawn.y, oppSpawn.z));
    camera.position.set(yourSpawn.x * 1.4, CAMERA_HEIGHT, yourSpawn.z);
  }

  function beginHud() {
    hud.setHp(1, 1);
    hud.setBoost(1);
    hud.setTimer(ROUND_TIME_SECONDS);
    hud.setRoundPips(0, 0);
  }

  // ---------- game loop ----------

  function startLoop() {
    lastFrameTime = performance.now();
    cancelAnimationFrame(rafHandle);
    const tick = (now) => {
      if (!match) return;
      const dt = Math.min(MAX_FRAME_DT, (now - lastFrameTime) / 1000);
      lastFrameTime = now;
      updateFrame(dt);
      rafHandle = requestAnimationFrame(tick);
    };
    rafHandle = requestAnimationFrame(tick);
  }

  function updateFrame(dt) {
    const you = match.you;
    const oppPosition = match.opp.getPosition(oppPositionFrame);

    const frameInput = match.inputEnabled ? worldInput(oppPosition) : NEUTRAL_INPUT;
    const events = you.update(dt, frameInput, oppPosition);
    handleLocalEvents(events);

    if (match.mode === 'pvp') {
      match.opp.update(dt);
      sendStateSnapshots(dt);
    } else {
      updatePracticeOpponent(dt);
      updatePracticeTimer(dt);
    }

    projectiles.update(dt, [
      { id: 'you', getPosition: (out) => match.you.getPosition(out) },
      { id: 'opp', getPosition: (out) => match.opp.getPosition(out) },
    ], handleProjectileHit);

    effects.update(dt);
    updateCamera(dt, oppPosition);
    updateHudFrame(oppPosition);
    renderer.render(scene, camera);
  }

  function worldInput(oppPosition) {
    const raw = input.snapshot();
    const forward = scratchA.copy(oppPosition).sub(match.you.position);
    forward.y = 0;
    if (forward.lengthSq() < 0.01) forward.set(0, 0, 1);
    forward.normalize();
    moveVector.set(
      forward.x * raw.moveZ - forward.z * raw.moveX,
      0,
      forward.z * raw.moveZ + forward.x * raw.moveX,
    );
    if (moveVector.lengthSq() > 1) moveVector.normalize();
    return { move: moveVector, ascend: raw.ascend, dash: raw.dash, fire: raw.fire, melee: raw.melee };
  }

  function handleLocalEvents(events) {
    const you = match.you;
    if (you.dashTimer > match.prevDashTimer) sfx.dash();
    match.prevDashTimer = you.dashTimer;

    if (events.fired) fireLocalShot();
    if (events.meleeStarted) {
      sfx.melee();
      if (match.mode === 'pvp') net.send('meleeSwing', {});
    }
    if (events.meleeHit) {
      if (match.mode === 'pvp') net.send('hit', { kind: 'melee' });
      else applyPracticeDamage('you', 'melee');
    }
  }

  function fireLocalShot() {
    const you = match.you;
    const origin = you.muzzleWorldPosition(scratchA.clone());
    const target = match.opp.getPosition(scratchB).clone();
    target.y += MECH_HEIGHT / 2;
    const direction = target.sub(origin).normalize();
    projectiles.fire({
      origin,
      direction,
      weapon: you.ranged,
      ownerId: 'you',
      getTargetPosition: (out) => match.opp.getPosition(out),
    });
    you.ranged.damage > 150 ? sfx.shootHeavy() : sfx.shoot();
    if (match.mode === 'pvp') {
      net.send('shoot', { o: origin.toArray(), d: direction.toArray() });
    }
  }

  function handleProjectileHit(ownerId, targetId, position) {
    if (ownerId === 'you' && targetId === 'opp') {
      if (match.mode === 'pvp') net.send('hit', { kind: 'ranged' });
      else applyPracticeDamage('you', 'ranged');
    } else if (match.mode === 'practice' && ownerId === 'opp' && targetId === 'you') {
      applyPracticeDamage('opp', 'ranged');
    }
  }

  function sendStateSnapshots(dt) {
    match.stateAccumulator += dt;
    const interval = 1 / STATE_SEND_RATE_HZ;
    if (match.stateAccumulator >= interval) {
      match.stateAccumulator %= interval;
      net.send('state', match.you.netState());
    }
  }

  function updateCamera(dt, oppPosition) {
    const you = match.you;
    cameraForward.copy(oppPosition).sub(you.position);
    cameraForward.y = 0;
    if (cameraForward.lengthSq() < 0.01) cameraForward.set(0, 0, 1);
    cameraForward.normalize();

    cameraDesired.copy(you.position)
      .addScaledVector(cameraForward, -CAMERA_DISTANCE);
    cameraDesired.y = Math.max(2.2, cameraDesired.y + CAMERA_HEIGHT);
    camera.position.lerp(cameraDesired, 1 - Math.exp(-CAMERA_SMOOTHING * dt));

    cameraLook.copy(you.position).addScaledVector(cameraForward, 14);
    cameraLook.y = you.position.y * 0.6 + oppPosition.y * 0.4 + 4;
    camera.lookAt(cameraLook);
  }

  function updateHudFrame(oppPosition) {
    hud.setBoost(match.you.boost / match.youStats.boostMax);
    const screen = projectToScreen(scratchA.copy(oppPosition).setY(oppPosition.y + MECH_HEIGHT / 2));
    hud.setLockPosition(screen.x, screen.y, screen.visible && match.inputEnabled);
  }

  function projectToScreen(worldPosition) {
    const projected = worldPosition.project(camera);
    return {
      x: (projected.x + 1) / 2 * window.innerWidth,
      y: (1 - projected.y) / 2 * window.innerHeight,
      visible: projected.z < 1,
    };
  }

  // ---------- PvP server events ----------

  net.on('roundStart', (payload) => {
    if (!match || match.mode !== 'pvp') return;
    projectiles.clear();
    placeMechs();
    match.timeLeft = payload.timeSeconds;
    match.inputEnabled = true;
    setHpHud();
    hud.setRoundPips(payload.roundWins[match.side], payload.roundWins[otherSide()]);
    hud.announce(`ROUND ${payload.round} — FIGHT`, 1500);
    sfx.roundStart();
    match.roundTimerInterval ??= setInterval(() => {
      if (match?.inputEnabled) {
        match.timeLeft = Math.max(0, match.timeLeft - 1);
        hud.setTimer(match.timeLeft);
      }
    }, 1000);
  });

  net.on('hpUpdate', (payload) => {
    if (!match || match.mode !== 'pvp') return;
    match.hp = payload.hp;
    setHpHud();
    const { side: hitSide, damage, kind } = payload.hit;
    const hitYou = hitSide === match.side;
    if (!hitYou) match.damageDealt += damage;
    sfx.hit();

    const mech = hitYou ? match.you : match.opp;
    const screen = projectToScreen(mech.getPosition(scratchA).setY(mech.getPosition(scratchB).y + MECH_HEIGHT));
    hud.damagePopup(screen.x, screen.y, damage, hitYou);

    if (hitYou && kind === 'melee') {
      match.you.applyKnockback(match.opp.getPosition(scratchA));
    }
  });

  net.on('oppState', (state) => {
    if (match?.mode === 'pvp') match.opp.addSnapshot(state);
  });

  net.on('oppShoot', (payload) => {
    if (!match || match.mode !== 'pvp') return;
    match.opp.triggerRecoil();
    sfx.shoot();
    projectiles.fire({
      origin: scratchA.fromArray(payload.o).clone(),
      direction: scratchB.fromArray(payload.d).clone(),
      weapon: match.oppRangedWeapon,
      ownerId: 'opp',
      getTargetPosition: (out) => match.you.getPosition(out),
    });
  });

  net.on('oppMeleeSwing', () => {
    if (!match || match.mode !== 'pvp') return;
    match.opp.triggerSwing();
    sfx.melee();
  });

  net.on('roundEnd', (payload) => {
    if (!match || match.mode !== 'pvp') return;
    match.inputEnabled = false;
    hud.setRoundPips(payload.roundWins[match.side], payload.roundWins[otherSide()]);
    const won = payload.winner === match.side;
    if (payload.reason === 'destroyed') destroyMech(won ? match.opp : match.you);
    hud.announce(won ? 'ROUND WON' : 'ROUND LOST', 2200);
  });

  net.on('matchEnd', (payload) => {
    if (!match || match.mode !== 'pvp') return;
    const summary = {
      won: payload.winner === match.side,
      reason: payload.reason,
      rewards: payload.rewards,
      newCredits: payload.newCredits,
    };
    setTimeout(() => {
      cleanupMatch();
      callbacks.onPvpFinished(summary);
    }, 1600);
  });

  function setHpHud() {
    hud.setHp(
      match.hp[match.side] / match.maxHp[match.side],
      match.hp[otherSide()] / match.maxHp[otherSide()],
    );
  }

  function otherSide() {
    return match.side === 'a' ? 'b' : 'a';
  }

  // ---------- practice mode ----------

  function updatePracticeOpponent(dt) {
    const botMech = match.opp;
    const botInput = match.inputEnabled
      ? match.bot.update(dt, botMech, match.you.position)
      : NEUTRAL_INPUT;
    const events = botMech.update(dt, botInput, match.you.position);
    if (events.fired) {
      const origin = botMech.muzzleWorldPosition(scratchA.clone());
      const target = match.you.getPosition(scratchB).clone();
      target.y += MECH_HEIGHT / 2;
      projectiles.fire({
        origin,
        direction: target.sub(origin).normalize(),
        weapon: match.oppRangedWeapon,
        ownerId: 'opp',
        getTargetPosition: (out) => match.you.getPosition(out),
      });
      sfx.shoot();
    }
    if (events.meleeStarted) sfx.melee();
    if (events.meleeHit) applyPracticeDamage('opp', 'melee');
  }

  function updatePracticeTimer(dt) {
    if (!match.inputEnabled) return;
    match.timeLeft -= dt;
    hud.setTimer(match.timeLeft);
    if (match.timeLeft <= 0) {
      const winner = match.hp.a >= match.hp.b ? 'a' : 'b';
      endPracticeRound(winner, 'timeout');
    }
  }

  function startPracticeRound(round) {
    projectiles.clear();
    placeMechs();
    match.hp = { ...match.maxHp };
    match.timeLeft = ROUND_TIME_SECONDS;
    match.inputEnabled = true;
    setHpHud();
    hud.setTimer(ROUND_TIME_SECONDS);
    hud.announce(`ROUND ${round} — FIGHT`, 1500);
    sfx.roundStart();
  }

  function applyPracticeDamage(attackerId, kind) {
    if (!match.inputEnabled) return;
    const attackerLoadout = attackerId === 'you' ? match.youLoadout : match.oppLoadout;
    const damage = kind === 'melee' ? meleeHitDamage(attackerLoadout) : rangedHitDamage(attackerLoadout);
    const defenderSide = attackerId === 'you' ? 'b' : 'a';
    match.hp[defenderSide] = Math.max(0, match.hp[defenderSide] - damage);
    setHpHud();
    sfx.hit();

    const defender = attackerId === 'you' ? match.opp : match.you;
    const screen = projectToScreen(defender.getPosition(scratchA).setY(defender.position.y + MECH_HEIGHT));
    hud.damagePopup(screen.x, screen.y, damage, attackerId !== 'you');

    if (attackerId === 'you') {
      match.damageDealt += damage;
      match.bot.notifyDamaged();
      if (kind === 'melee') match.opp.applyKnockback(match.you.position);
    } else if (kind === 'melee') {
      match.you.applyKnockback(match.opp.position);
    }

    if (match.hp[defenderSide] <= 0) {
      endPracticeRound(attackerId === 'you' ? 'a' : 'b', 'destroyed');
    }
  }

  function endPracticeRound(winner, reason) {
    match.inputEnabled = false;
    match.roundWins[winner] += 1;
    hud.setRoundPips(match.roundWins.a, match.roundWins.b);
    const won = winner === 'a';
    if (reason === 'destroyed') destroyMech(won ? match.opp : match.you);
    hud.announce(won ? 'ROUND WON' : 'ROUND LOST', 2200);

    if (match.roundWins[winner] >= ROUNDS_TO_WIN) {
      const summary = { won, damageDealt: Math.round(match.damageDealt) };
      setTimeout(() => {
        cleanupMatch();
        callbacks.onPracticeFinished(summary);
      }, 2000);
    } else {
      const nextRound = match.roundWins.a + match.roundWins.b + 1;
      setTimeout(() => match && startPracticeRound(nextRound), ROUND_INTERMISSION_MS);
    }
  }

  // ---------- shared ----------

  function destroyMech(mech) {
    effects.explosion(mech.getPosition(scratchA).clone().setY(mech.getPosition(scratchB).y + 2));
    mech.actor.setDestroyed(true);
    sfx.explosion();
  }

  function cleanupMatch() {
    if (!match) return;
    clearInterval(match.roundTimerInterval);
    match.you.dispose(scene);
    match.opp.dispose(scene);
    projectiles.clear();
    effects.clear();
    input.setEnabled(false);
    hud.clearAnnounce();
    hud.setLockPosition(0, 0, false);
    match = null;
    cancelAnimationFrame(rafHandle);
  }

  return {
    startPvp(payload, account) {
      resize();
      input.setEnabled(true);
      startPvp(payload, account);
    },
    startPractice(account, botLoadout, botColors) {
      resize();
      input.setEnabled(true);
      startPractice(account, botLoadout, botColors);
    },
    abandon() {
      if (match?.mode === 'pvp') net.send('leaveMatch', {});
      cleanupMatch();
    },
  };
}
