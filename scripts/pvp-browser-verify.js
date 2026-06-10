// PvP verification: two browser windows register, queue, get matched,
// fight a real networked match, and both reach the results screen.

import { chromium } from 'playwright-core';
import fs from 'node:fs';

const SHOT_DIR = 'scripts/shots';
fs.mkdirSync(SHOT_DIR, { recursive: true });

const browser = await chromium.launch({ headless: false });

async function pilotPage(name) {
  const page = await (await browser.newContext({ viewport: { width: 1200, height: 750 } })).newPage();
  page.on('pageerror', (err) => console.log(`[${name}] pageerror: ${err.message}`));
  await page.goto('http://localhost:3000');
  await page.waitForSelector('text=Connected to server');
  await page.fill('#login-username', name);
  await page.fill('#login-password', 'test1234');
  await page.click('#btn-register');
  await page.waitForSelector('#screen-hangar:not(.hidden)');
  return page;
}

const suffix = Date.now() % 100000;
const alice = await pilotPage(`ace${suffix}`);
const bruno = await pilotPage(`rookie${suffix}`);

await alice.click('#btn-find-match');
await bruno.click('#btn-find-match');

await Promise.all([
  alice.waitForSelector('#screen-game:not(.hidden)', { timeout: 10000 }),
  bruno.waitForSelector('#screen-game:not(.hidden)', { timeout: 10000 }),
]);
console.log('CHECK matchmaking: both clients entered the match');

await alice.waitForFunction(
  () => document.getElementById('hud-announce').textContent.includes('FIGHT'),
  { timeout: 10000 },
);

// Alice attacks relentlessly; Bruno strafes but never fires.
const fightUntil = Date.now() + 90000;
let resultsSeen = false;
await bruno.keyboard.down('a');
while (Date.now() < fightUntil) {
  await alice.mouse.down();
  await alice.waitForTimeout(120);
  await alice.mouse.up();
  await alice.waitForTimeout(300);
  if (await alice.$('#results-overlay:not(.hidden)')) {
    resultsSeen = true;
    break;
  }
}
await bruno.keyboard.up('a');
console.log(`CHECK match completes: ${resultsSeen ? 'results shown' : 'TIMED OUT'}`);

await bruno.waitForSelector('#results-overlay:not(.hidden)', { timeout: 15000 });
const aliceTitle = await alice.textContent('#results-title');
const brunoTitle = await bruno.textContent('#results-title');
const aliceTotal = await alice.textContent('.reward-row.total span:last-child');
console.log(`CHECK outcomes: alice=${aliceTitle} (${aliceTotal.trim()}), bruno=${brunoTitle}`);

await alice.screenshot({ path: `${SHOT_DIR}/7-pvp-results-winner.png` });
await bruno.screenshot({ path: `${SHOT_DIR}/8-pvp-results-loser.png` });

await alice.click('#btn-return-hangar');
await alice.waitForSelector('#screen-hangar:not(.hidden)');
const credits = await alice.textContent('#pilot-credits');
const record = await alice.textContent('#pilot-record');
console.log(`CHECK persistence: winner back in hangar with ${credits} credits, record ${record}`);

await browser.close();
console.log('PVP VERIFY DONE');
