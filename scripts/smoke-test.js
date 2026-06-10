// End-to-end smoke test: auth, shop, matchmaking, a full match with
// hit claims, rewards, and the practice reward path.

import WebSocket from 'ws';

const URL = 'ws://localhost:3000';
let failures = 0;

function check(label, condition) {
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${label}`);
  if (!condition) failures += 1;
}

function client() {
  const ws = new WebSocket(URL);
  const pushes = [];
  const waiters = [];
  let reqId = 1;
  const pending = new Map();

  ws.on('message', (raw) => {
    const msg = JSON.parse(raw);
    if (msg.t === 'res') {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      msg.ok ? p.resolve(msg.data) : p.reject(new Error(msg.error));
      return;
    }
    pushes.push(msg);
    for (let i = waiters.length - 1; i >= 0; i--) {
      if (waiters[i].type === msg.t) {
        waiters[i].resolve(msg);
        waiters.splice(i, 1);
      }
    }
  });

  return {
    ws,
    ready: new Promise((resolve) => ws.on('open', resolve)),
    request(type, payload = {}) {
      return new Promise((resolve, reject) => {
        const id = reqId++;
        pending.set(id, { resolve, reject });
        ws.send(JSON.stringify({ t: type, id, ...payload }));
      });
    },
    send(type, d) {
      ws.send(JSON.stringify({ t: type, d }));
    },
    waitFor(type, timeoutMs = 8000) {
      const existing = pushes.find((m) => m.t === type);
      if (existing) {
        pushes.splice(pushes.indexOf(existing), 1);
        return Promise.resolve(existing);
      }
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`timeout waiting for ${type}`)), timeoutMs);
        waiters.push({ type, resolve: (m) => { clearTimeout(timer); resolve(m); } });
      });
    },
  };
}

const suffix = Date.now() % 100000;
const nameA = `pilotA${suffix}`;
const nameB = `pilotB${suffix}`;

const a = client();
const b = client();
await Promise.all([a.ready, b.ready]);

// --- auth ---
await a.request('register', { username: nameA, password: 'test1234' });
const loginA = await a.request('login', { username: nameA, password: 'test1234' });
check('register + login', loginA.account.username === nameA);
check('starting credits', loginA.account.credits === 1500);

const badLogin = await a.request('login', { username: nameA, password: 'wrong' }).catch((e) => e.message);
check('wrong password rejected', badLogin === 'Invalid username or password');

await b.request('register', { username: nameB, password: 'test1234' });
await b.request('login', { username: nameB, password: 'test1234' });

// --- shop ---
const buy = await a.request('buyPart', { partId: 'machine_gun' });
check('buy part deducts credits', buy.account.credits === 1500 - 800);
check('buy part adds ownership', buy.account.owned.includes('machine_gun'));
const rebuy = await a.request('buyPart', { partId: 'machine_gun' }).catch((e) => e.message);
check('double purchase rejected', rebuy === 'Already owned');
const tooExpensive = await a.request('buyPart', { partId: 'beam_sniper' }).catch((e) => e.message);
check('insufficient credits rejected', tooExpensive === 'Not enough credits');

const equip = await a.request('saveLoadout', {
  loadout: { ...buy.account.loadout, ranged: 'machine_gun' },
  colors: { primary: '#ff0000', secondary: '#00ff00', accent: '#0000ff' },
});
check('equip purchased part', equip.account.loadout.ranged === 'machine_gun');
const badEquip = await a.request('saveLoadout', {
  loadout: { ...buy.account.loadout, ranged: 'beam_sniper' },
  colors: equip.account.colors,
}).catch((e) => e.message);
check('equipping unowned part rejected', badEquip === 'Invalid loadout');

// --- matchmaking + match ---
await a.request('queue');
await b.request('queue');
const [foundA, foundB] = await Promise.all([a.waitFor('matchFound'), b.waitFor('matchFound')]);
check('both players matched', foundA.yourSide !== foundB.yourSide);
check('opponent loadout shared', foundB.opponent.loadout.ranged === 'machine_gun');

await Promise.all([a.waitFor('roundStart'), b.waitFor('roundStart')]);
check('round started', true);

// relay check
a.send('state', { p: [1, 0, 2], yaw: 0.5, fl: {} });
const stateAtB = await b.waitFor('oppState');
check('state relayed to opponent', stateAtB.p[0] === 1 && stateAtB.p[2] === 2);

a.send('shoot', { o: [0, 2, 0], d: [0, 0, 1] });
await b.waitFor('oppShoot');
check('shoot relayed to opponent', true);

// A spams hit claims; server must clamp by machine gun cooldown (0.13s * 0.7)
for (let i = 0; i < 5; i++) a.send('hit', { kind: 'ranged' });
const firstHp = await b.waitFor('hpUpdate');
const maxHpB = foundB.maxHp[foundB.yourSide];
check('hit applies real loadout damage', firstHp.hit.damage === 22);
await new Promise((r) => setTimeout(r, 300));
const extraHpUpdates = [];
while (true) {
  try {
    extraHpUpdates.push(await b.waitFor('hpUpdate', 200));
  } catch { break; }
}
check('hit spam rejected (≤1 extra in window)', extraHpUpdates.length <= 1);

// A melees B to death to win rounds quickly
async function winRound() {
  for (let i = 0; i < 30; i++) {
    a.send('hit', { kind: 'melee' });
    await new Promise((r) => setTimeout(r, 900)); // beam saber cd 1.2s * 0.7
    try {
      const end = await a.waitFor('roundEnd', 100);
      return end;
    } catch { /* keep swinging */ }
  }
  throw new Error('round never ended');
}

const round1 = await winRound();
check('round won by destruction', round1.winner === foundA.yourSide && round1.reason === 'destroyed');
await a.waitFor('roundStart', 10000);
await winRound();
const [endA, endB] = await Promise.all([a.waitFor('matchEnd'), b.waitFor('matchEnd')]);
check('match ends after 2 rounds', endA.winner === foundA.yourSide);
check('winner gets win bonus', endA.rewards.win === 200 && endA.rewards.total > endB.rewards.total);
check('loser still paid', endB.rewards.total >= 100);
check('credits persisted', endA.newCredits === 700 + endA.rewards.total);

// --- practice rewards ---
const practice = await b.request('practiceResult', { won: true, damageDealt: 2000 });
check('practice reward granted', practice.reward > 0 && practice.reward <= 150);
const practiceAgain = await b.request('practiceResult', { won: true, damageDealt: 2000 });
check('practice reward rate-limited', practiceAgain.reward === 0);

a.ws.close();
b.ws.close();
console.log(failures === 0 ? '\nALL TESTS PASSED' : `\n${failures} TEST(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
