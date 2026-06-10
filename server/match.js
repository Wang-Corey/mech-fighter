// Server-authoritative match state: HP, rounds, timers, and rewards live
// here. Movement is client-simulated and relayed; damage claims are
// validated against the attacker's real loadout and weapon cooldowns.

import {
  ROUND_TIME_SECONDS, ROUNDS_TO_WIN, ROUND_INTERMISSION_MS, REWARD,
} from '../shared/constants.js';
import {
  computeStats, rangedWeapon, meleeWeapon, rangedHitDamage, meleeHitDamage,
} from '../shared/parts.js';
import { updateAccount, getAccount } from './db.js';

const COOLDOWN_SLACK = 0.7;
const PELLET_WINDOW_MS = 350;
const OTHER_SIDE = { a: 'b', b: 'a' };

export class Match {
  constructor(playerA, playerB, onMatchOver) {
    this.players = { a: playerA, b: playerB };
    this.onMatchOver = onMatchOver;
    this.maxHp = {
      a: computeStats(playerA.loadout).hp,
      b: computeStats(playerB.loadout).hp,
    };
    this.hp = { ...this.maxHp };
    this.roundWins = { a: 0, b: 0 };
    this.roundNumber = 0;
    this.damageDealt = { a: 0, b: 0 };
    this.hitTracking = { a: {}, b: {} };
    this.roundActive = false;
    this.roundTimer = null;
    this.over = false;
  }

  start() {
    for (const side of ['a', 'b']) {
      const opponent = this.players[OTHER_SIDE[side]];
      this.players[side].send('matchFound', {
        yourSide: side,
        opponent: {
          username: opponent.username,
          loadout: opponent.loadout,
          colors: opponent.colors,
        },
        maxHp: this.maxHp,
      });
    }
    setTimeout(() => this.startRound(), 1500);
  }

  broadcast(type, payload) {
    this.players.a.send(type, payload);
    this.players.b.send(type, payload);
  }

  startRound() {
    if (this.over) return;
    this.roundNumber += 1;
    this.hp = { ...this.maxHp };
    this.hitTracking = { a: {}, b: {} };
    this.roundActive = true;
    this.broadcast('roundStart', {
      round: this.roundNumber,
      roundWins: this.roundWins,
      timeSeconds: ROUND_TIME_SECONDS,
    });
    this.roundTimer = setTimeout(() => this.endRoundOnTimeout(), ROUND_TIME_SECONDS * 1000);
  }

  handleMessage(side, type, payload) {
    if (this.over) return;
    const opponent = this.players[OTHER_SIDE[side]];
    switch (type) {
      case 'state':
        opponent.send('oppState', payload);
        break;
      case 'shoot':
        opponent.send('oppShoot', payload);
        break;
      case 'meleeSwing':
        opponent.send('oppMeleeSwing', payload);
        break;
      case 'hit':
        this.handleHitClaim(side, payload);
        break;
    }
  }

  handleHitClaim(attackerSide, payload) {
    if (!this.roundActive) return;
    const kind = payload?.kind === 'melee' ? 'melee' : 'ranged';
    if (!this.passesCooldownCheck(attackerSide, kind)) return;

    const attacker = this.players[attackerSide];
    const defenderSide = OTHER_SIDE[attackerSide];
    const damage = kind === 'melee'
      ? meleeHitDamage(attacker.loadout)
      : rangedHitDamage(attacker.loadout);

    this.hp[defenderSide] = Math.max(0, this.hp[defenderSide] - damage);
    this.damageDealt[attackerSide] += damage;
    this.broadcast('hpUpdate', {
      hp: this.hp,
      hit: { side: defenderSide, damage, kind },
    });

    if (this.hp[defenderSide] <= 0) {
      this.endRound(attackerSide, 'destroyed');
    }
  }

  // Clients claim hits (they own collision detection for responsiveness);
  // the server only accepts claims compatible with the weapon's fire rate.
  passesCooldownCheck(side, kind) {
    const weapon = kind === 'melee'
      ? meleeWeapon(this.players[side].loadout)
      : rangedWeapon(this.players[side].loadout);
    const tracking = this.hitTracking[side];
    const now = Date.now();
    const entry = tracking[kind] ?? { windowStart: 0, count: 0 };
    const pelletLimit = weapon.pellets ?? 1;
    const withinPelletWindow = now - entry.windowStart < PELLET_WINDOW_MS;

    if (withinPelletWindow && entry.count < pelletLimit) {
      entry.count += 1;
      tracking[kind] = entry;
      return true;
    }
    const minIntervalMs = weapon.cooldown * COOLDOWN_SLACK * 1000;
    if (now - entry.windowStart < minIntervalMs) return false;
    tracking[kind] = { windowStart: now, count: 1 };
    return true;
  }

  endRoundOnTimeout() {
    if (!this.roundActive) return;
    const winner = this.hp.a === this.hp.b
      ? (Math.random() < 0.5 ? 'a' : 'b')
      : (this.hp.a > this.hp.b ? 'a' : 'b');
    this.endRound(winner, 'timeout');
  }

  endRound(winnerSide, reason) {
    if (!this.roundActive) return;
    this.roundActive = false;
    clearTimeout(this.roundTimer);
    this.roundWins[winnerSide] += 1;
    this.broadcast('roundEnd', {
      winner: winnerSide,
      reason,
      roundWins: this.roundWins,
    });
    if (this.roundWins[winnerSide] >= ROUNDS_TO_WIN) {
      setTimeout(() => this.endMatch(winnerSide, reason), 1200);
    } else {
      setTimeout(() => this.startRound(), ROUND_INTERMISSION_MS);
    }
  }

  endMatch(winnerSide, reason) {
    if (this.over) return;
    this.over = true;
    clearTimeout(this.roundTimer);
    for (const side of ['a', 'b']) {
      const player = this.players[side];
      const won = side === winnerSide;
      const rewards = this.computeRewards(side, won);
      const account = getAccount(player.username);
      if (account) {
        updateAccount(player.username, {
          credits: account.credits + rewards.total,
          wins: account.wins + (won ? 1 : 0),
          losses: account.losses + (won ? 0 : 1),
        });
      }
      player.send('matchEnd', {
        winner: winnerSide,
        reason,
        rewards,
        newCredits: getAccount(player.username)?.credits ?? 0,
      });
    }
    this.onMatchOver(this);
  }

  computeRewards(side, won) {
    const damageCredits = Math.min(
      REWARD.damageCreditCap,
      Math.round(this.damageDealt[side] * REWARD.damageCreditRate),
    );
    const winCredits = won ? REWARD.winBonus : 0;
    return {
      base: REWARD.matchBase,
      damage: damageCredits,
      win: winCredits,
      total: REWARD.matchBase + damageCredits + winCredits,
    };
  }

  handleDisconnect(side) {
    if (this.over) return;
    this.roundActive = false;
    const winnerSide = OTHER_SIDE[side];
    this.roundWins[winnerSide] = ROUNDS_TO_WIN;
    this.endMatch(winnerSide, 'forfeit');
  }
}
