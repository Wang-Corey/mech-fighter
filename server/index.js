import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer } from 'ws';

import { getAccount, createAccount, updateAccount } from './db.js';
import { hashPassword, verifyPassword, isValidUsername, isValidPassword } from './auth.js';
import { Match } from './match.js';
import { STARTING_CREDITS, REWARD } from '../shared/constants.js';
import {
  PARTS, STARTER_PARTS, DEFAULT_LOADOUT, DEFAULT_COLORS, isValidLoadout,
} from '../shared/parts.js';

const PORT = process.env.PORT ?? 3000;
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const app = express();
app.use(express.static(path.join(ROOT, 'client')));
app.use('/shared', express.static(path.join(ROOT, 'shared')));
app.get('/vendor/three.module.js', (_req, res) => {
  res.sendFile(path.join(ROOT, 'node_modules/three/build/three.module.js'));
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server });

const onlineSessions = new Map(); // username -> session
const matchQueue = [];
const activeMatches = new Set();

wss.on('connection', (ws) => {
  const session = {
    ws,
    username: null,
    match: null,
    side: null,
    send(type, payload = {}) {
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify({ t: type, ...payload }));
    },
  };

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    try {
      routeMessage(session, msg);
    } catch (err) {
      console.error('message handling error:', err);
    }
  });

  ws.on('close', () => handleDisconnect(session));
});

function routeMessage(session, msg) {
  const { t: type, id, ...payload } = msg;
  const reply = (ok, data) => session.send('res', { id, ok, ...(ok ? { data } : { error: data }) });

  if (type === 'register') return reply(...register(payload));
  if (type === 'login') return reply(...login(session, payload));

  if (!session.username) return reply(false, 'Not logged in');

  switch (type) {
    case 'queue': return reply(...joinQueue(session));
    case 'cancelQueue': return reply(...leaveQueue(session));
    case 'buyPart': return reply(...buyPart(session, payload));
    case 'saveLoadout': return reply(...saveLoadout(session, payload));
    case 'practiceResult': return reply(...grantPracticeReward(session, payload));
    case 'state':
    case 'shoot':
    case 'meleeSwing':
    case 'hit':
      session.match?.handleMessage(session.side, type, payload.d);
      return;
    case 'leaveMatch':
      session.match?.handleDisconnect(session.side);
      return;
  }
}

function register({ username, password }) {
  if (!isValidUsername(username)) return [false, 'Username must be 3-16 letters, numbers, or _'];
  if (!isValidPassword(password)) return [false, 'Password must be at least 4 characters'];
  if (getAccount(username)) return [false, 'Username already taken'];
  const { salt, hash } = hashPassword(password);
  createAccount(username, {
    username,
    salt,
    hash,
    credits: STARTING_CREDITS,
    owned: [...STARTER_PARTS],
    loadout: { ...DEFAULT_LOADOUT },
    colors: { ...DEFAULT_COLORS },
    wins: 0,
    losses: 0,
    lastPracticeRewardAt: 0,
  });
  return [true, { registered: true }];
}

function login(session, { username, password }) {
  const account = typeof username === 'string' ? getAccount(username) : null;
  if (!account || !verifyPassword(String(password ?? ''), account.salt, account.hash)) {
    return [false, 'Invalid username or password'];
  }
  if (onlineSessions.has(account.username)) return [false, 'Account already logged in'];
  session.username = account.username;
  onlineSessions.set(account.username, session);
  return [true, { account: accountSnapshot(account) }];
}

function accountSnapshot(account) {
  const { username, credits, owned, loadout, colors, wins, losses } = account;
  return { username, credits, owned, loadout, colors, wins, losses };
}

function joinQueue(session) {
  if (session.match) return [false, 'Already in a match'];
  if (matchQueue.includes(session)) return [true, { queued: true }];
  matchQueue.push(session);
  tryStartMatch();
  return [true, { queued: true }];
}

function leaveQueue(session) {
  const index = matchQueue.indexOf(session);
  if (index !== -1) matchQueue.splice(index, 1);
  return [true, { queued: false }];
}

function tryStartMatch() {
  while (matchQueue.length >= 2) {
    const [sessionA, sessionB] = matchQueue.splice(0, 2);
    const match = new Match(
      matchPlayer(sessionA),
      matchPlayer(sessionB),
      () => cleanUpMatch(match, sessionA, sessionB),
    );
    sessionA.match = match;
    sessionA.side = 'a';
    sessionB.match = match;
    sessionB.side = 'b';
    activeMatches.add(match);
    match.start();
  }
}

function matchPlayer(session) {
  const account = getAccount(session.username);
  return {
    username: account.username,
    loadout: { ...account.loadout },
    colors: { ...account.colors },
    send: session.send,
  };
}

function cleanUpMatch(match, ...sessions) {
  activeMatches.delete(match);
  for (const session of sessions) {
    if (session.match === match) {
      session.match = null;
      session.side = null;
    }
  }
}

function buyPart(session, { partId }) {
  const account = getAccount(session.username);
  const part = PARTS[partId];
  if (!part) return [false, 'Unknown part'];
  if (account.owned.includes(partId)) return [false, 'Already owned'];
  if (account.credits < part.cost) return [false, 'Not enough credits'];
  updateAccount(session.username, {
    credits: account.credits - part.cost,
    owned: [...account.owned, partId],
  });
  return [true, { account: accountSnapshot(getAccount(session.username)) }];
}

function saveLoadout(session, { loadout, colors }) {
  const account = getAccount(session.username);
  if (!isValidLoadout(loadout, account.owned)) return [false, 'Invalid loadout'];
  updateAccount(session.username, {
    loadout: { ...loadout },
    colors: sanitizeColors(colors, account.colors),
  });
  return [true, { account: accountSnapshot(getAccount(session.username)) }];
}

function sanitizeColors(colors, fallback) {
  const isHex = (value) => typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value);
  return {
    primary: isHex(colors?.primary) ? colors.primary : fallback.primary,
    secondary: isHex(colors?.secondary) ? colors.secondary : fallback.secondary,
    accent: isHex(colors?.accent) ? colors.accent : fallback.accent,
  };
}

// Practice fights run fully client-side, so rewards are small, capped,
// and rate-limited rather than trusted.
function grantPracticeReward(session, { won, damageDealt }) {
  const account = getAccount(session.username);
  const now = Date.now();
  if (now - account.lastPracticeRewardAt < REWARD.practiceCooldownMs) {
    return [true, { credits: account.credits, reward: 0 }];
  }
  const damageCredits = Math.round(Math.max(0, Number(damageDealt) || 0) * REWARD.practiceDamageRate);
  const reward = Math.min(
    REWARD.practiceCap,
    REWARD.practiceBase + damageCredits + (won ? REWARD.practiceWinBonus : 0),
  );
  updateAccount(session.username, {
    credits: account.credits + reward,
    lastPracticeRewardAt: now,
  });
  return [true, { credits: account.credits + reward, reward }];
}

function handleDisconnect(session) {
  leaveQueue(session);
  session.match?.handleDisconnect(session.side);
  if (session.username && onlineSessions.get(session.username) === session) {
    onlineSessions.delete(session.username);
  }
}

server.listen(PORT, () => {
  console.log(`Mech Fighter server running at http://localhost:${PORT}`);
});
