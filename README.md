# MECH FIGHTER

Online 1v1 mech arena fighter inspired by Mobile Suit Gundam, built with
Three.js and Node. Customize your mech with parts that change both its look
and its stats, earn credits in battle, and spend them in the hangar shop.

## Run

```bash
npm install
npm start
```

Open http://localhost:3000 in a browser. For online PvP, a second player on
your network opens `http://<your-ip>:3000` (or run the server on a host both
players can reach), registers a pilot, and both hit **FIND MATCH**.

To try PvP alone, open two browser windows and log in with two different
accounts (an account can only be online once).

## Controls

| Input | Action |
|---|---|
| WASD | Move (relative to lock-on camera) |
| SHIFT | Boost dash |
| SPACE (hold) | Boost ascend / fly |
| Left click (hold) | Fire ranged weapon |
| E or right click | Melee (lunges when in range) |
| ESC | Abandon match (counts as forfeit in PvP) |

Aiming is automatic — you are always locked onto the enemy. Matches are
best-of-3 rounds, 99 seconds each.

## Progression

- New pilots start with 1,500 credits and the standard frame + beam rifle + beam saber.
- PvP pays per match: sortie pay + damage-based performance pay + a win bonus.
- **PRACTICE VS AI** fights a randomized training unit; it pays a smaller,
  rate-limited reward (server-capped, since practice runs client-side).
- The hangar shop has 5 options per slot (head, torso, arms, legs, backpack,
  ranged, melee), each with distinct geometry and stats, plus three paint channels.

## Architecture

- `server/` — Express static host + WebSocket gameplay server. Authoritative
  over accounts, credits, shop, HP, rounds, and rewards. Hit claims are
  validated against the attacker's real loadout and weapon fire rate.
  Accounts persist to `server/data/accounts.json` (scrypt-hashed passwords).
- `client/` — Three.js game. Mechs are built procedurally from the part
  catalog. Movement is client-simulated and relayed at 20 Hz; the remote
  opponent is interpolated ~120 ms behind.
- `shared/` — the part catalog, stat math, and combat constants used by both
  sides, so the shop, the HUD preview, and server damage always agree.
- `scripts/` — `smoke-test.js` (protocol/e2e tests against a running server)
  and `browser-verify.js` / `pvp-browser-verify.js` (Playwright UI checks).
