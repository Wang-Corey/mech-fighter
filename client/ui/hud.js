// In-match HUD: health bars, boost gauge, timer, round pips,
// announcements, lock-on reticle, and floating damage numbers.

import { ROUNDS_TO_WIN } from '/shared/constants.js';

const el = (id) => document.getElementById(id);

let announceTimer = null;
let lockReticle = null;

function ensureLockReticle() {
  if (lockReticle) return lockReticle;
  lockReticle = document.createElement('div');
  lockReticle.style.cssText = `
    position: absolute; width: 46px; height: 46px; margin: -23px 0 0 -23px;
    border: 2px solid #ff4d5e; transform: rotate(45deg); opacity: 0.85;
    box-shadow: 0 0 12px #ff4d5e88; pointer-events: none;
  `;
  el('hud').appendChild(lockReticle);
  return lockReticle;
}

export const hud = {
  setNames(you, opponent) {
    el('hud-name-you').textContent = you.toUpperCase();
    el('hud-name-opp').textContent = opponent.toUpperCase();
  },

  setHp(youFraction, oppFraction) {
    applyHpFill(el('hp-fill-you'), youFraction);
    applyHpFill(el('hp-fill-opp'), oppFraction);
  },

  setBoost(fraction) {
    const fill = el('boost-fill');
    fill.style.width = `${Math.max(0, fraction) * 100}%`;
    fill.classList.toggle('depleted', fraction < 0.25);
  },

  setTimer(seconds) {
    el('hud-timer').textContent = Math.max(0, Math.ceil(seconds));
  },

  setRoundPips(youWins, oppWins) {
    renderPips(el('pips-you'), youWins);
    renderPips(el('pips-opp'), oppWins);
  },

  announce(text, durationMs = 1600) {
    const banner = el('hud-announce');
    banner.textContent = text;
    banner.classList.add('show');
    clearTimeout(announceTimer);
    if (durationMs > 0) {
      announceTimer = setTimeout(() => banner.classList.remove('show'), durationMs);
    }
  },

  clearAnnounce() {
    el('hud-announce').classList.remove('show');
  },

  setLockPosition(x, y, visible) {
    const reticle = ensureLockReticle();
    reticle.style.display = visible ? 'block' : 'none';
    reticle.style.left = `${x}px`;
    reticle.style.top = `${y}px`;
  },

  damagePopup(x, y, amount, taken) {
    const popup = document.createElement('div');
    popup.className = `damage-popup${taken ? ' taken' : ''}`;
    popup.textContent = Math.round(amount);
    popup.style.left = `${x + (Math.random() - 0.5) * 40}px`;
    popup.style.top = `${y - 20}px`;
    el('damage-popups').appendChild(popup);
    setTimeout(() => popup.remove(), 800);
  },
};

function applyHpFill(fill, fraction) {
  const clamped = Math.max(0, Math.min(1, fraction));
  fill.style.width = `${clamped * 100}%`;
  fill.classList.toggle('low', clamped < 0.3);
}

function renderPips(container, wins) {
  container.innerHTML = '';
  for (let i = 0; i < ROUNDS_TO_WIN; i++) {
    const pip = document.createElement('div');
    pip.className = `round-pip${i < wins ? ' won' : ''}`;
    container.appendChild(pip);
  }
}
