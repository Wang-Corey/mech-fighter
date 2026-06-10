// App controller: screen routing, auth, matchmaking, and results.

import * as net from './net.js';
import { sfx } from './game/sfx.js';
import { createGame } from './game/game.js';
import { createHangar } from './ui/hangar.js';
import { partsForSlot, SLOTS } from '/shared/parts.js';

const el = (id) => document.getElementById(id);
const store = { account: null };

let game = null;
let hangar = null;

function showScreen(id) {
  for (const screen of document.querySelectorAll('.screen')) {
    screen.classList.toggle('hidden', screen.id !== id);
  }
  if (hangar) {
    if (id === 'screen-hangar') hangar.show();
    else hangar.hide();
  }
}

// ---------- auth ----------

async function submitAuth(isRegister) {
  const username = el('login-username').value.trim();
  const password = el('login-password').value;
  const errorText = el('login-error');
  errorText.textContent = '';
  sfx.unlock();
  try {
    if (isRegister) {
      await net.request('register', { username, password });
    }
    const data = await net.request('login', { username, password });
    store.account = data.account;
    enterHangar();
  } catch (err) {
    sfx.error();
    errorText.textContent = err.message;
  }
}

function enterHangar() {
  if (!game) {
    game = createGame(el('game-canvas'), {
      onPvpFinished: showPvpResults,
      onPracticeFinished: submitPracticeResults,
    });
    hangar = createHangar(el('hangar-canvas'), store);
    wireMatchmaking();
  }
  showScreen('screen-hangar');
}

// ---------- matchmaking & match flow ----------

function wireMatchmaking() {
  el('btn-find-match').onclick = async () => {
    sfx.click();
    try {
      await net.request('queue');
      el('matchmaking-overlay').classList.remove('hidden');
    } catch (err) {
      console.error(err);
    }
  };

  el('btn-cancel-queue').onclick = async () => {
    sfx.click();
    el('matchmaking-overlay').classList.add('hidden');
    await net.request('cancelQueue').catch(console.error);
  };

  el('btn-practice').onclick = () => {
    sfx.click();
    showScreen('screen-game');
    game.startPractice(store.account, randomBotLoadout(), randomBotColors());
  };

  net.on('matchFound', (payload) => {
    el('matchmaking-overlay').classList.add('hidden');
    showScreen('screen-game');
    game.startPvp(payload, store.account);
  });

  window.addEventListener('keydown', (event) => {
    const inMatch = !el('screen-game').classList.contains('hidden');
    if (event.code === 'Escape' && inMatch) {
      game.abandon();
      showScreen('screen-hangar');
    }
  });

  el('btn-return-hangar').onclick = () => {
    sfx.click();
    el('results-overlay').classList.add('hidden');
    showScreen('screen-hangar');
  };
}

function randomBotLoadout() {
  const loadout = {};
  for (const slot of SLOTS) {
    const options = partsForSlot(slot);
    loadout[slot] = options[Math.floor(Math.random() * options.length)].id;
  }
  return loadout;
}

function randomBotColors() {
  const hue = Math.floor(Math.random() * 360);
  const hex = (h, s, l) => {
    const a = s * Math.min(l, 1 - l);
    const f = (n) => {
      const k = (n + h / 30) % 12;
      const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
      return Math.round(255 * c).toString(16).padStart(2, '0');
    };
    return `#${f(0)}${f(8)}${f(4)}`;
  };
  return {
    primary: hex(hue, 0.15, 0.75),
    secondary: hex((hue + 160) % 360, 0.6, 0.4),
    accent: hex((hue + 40) % 360, 0.8, 0.55),
  };
}

// ---------- results ----------

const REASON_TEXT = {
  destroyed: 'Enemy unit destroyed',
  timeout: 'Decided by remaining armor',
  forfeit: 'Opponent withdrew from combat',
};

function showPvpResults({ won, reason, rewards, newCredits }) {
  store.account.credits = newCredits;
  if (won) store.account.wins += 1;
  else store.account.losses += 1;
  renderResults(won, REASON_TEXT[reason] ?? '', [
    ['Sortie pay', rewards.base],
    ['Combat performance', rewards.damage],
    ['Victory bonus', rewards.win],
    ['Total earned', rewards.total],
  ]);
}

async function submitPracticeResults({ won, damageDealt }) {
  let reward = 0;
  try {
    const data = await net.request('practiceResult', { won, damageDealt });
    reward = data.reward;
    store.account.credits = data.credits;
  } catch (err) {
    console.error(err);
  }
  renderResults(won, reward > 0
    ? 'Training complete'
    : 'Training complete — rewards recharging, try again shortly', [
    ['Training reward', reward],
  ]);
}

function renderResults(won, reasonText, rewardRows) {
  const title = el('results-title');
  title.textContent = won ? 'VICTORY' : 'DEFEAT';
  title.className = won ? 'win' : 'lose';
  el('results-reason').textContent = reasonText;

  const container = el('results-rewards');
  container.innerHTML = '';
  for (const [label, amount] of rewardRows) {
    const row = document.createElement('div');
    row.className = `reward-row${label.startsWith('Total') ? ' total' : ''}`;
    row.innerHTML = `<span>${label}</span><span>+${amount} ⬡</span>`;
    container.appendChild(row);
  }
  el('results-overlay').classList.remove('hidden');
  if (won) sfx.buy();
}

// ---------- boot ----------

async function boot() {
  const status = el('conn-status');
  const loginAction = () => submitAuth(false);
  el('btn-login').onclick = loginAction;
  el('btn-register').onclick = () => submitAuth(true);
  el('login-password').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') loginAction();
  });

  try {
    await net.connect();
    status.textContent = 'Connected to server';
  } catch {
    status.textContent = '';
    el('login-error').textContent = 'Cannot reach server — is it running?';
  }

  net.on('disconnected', () => {
    showScreen('screen-login');
    el('login-error').textContent = 'Connection lost — reload the page.';
  });
}

boot();
