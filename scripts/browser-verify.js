// Browser verification: register, hangar interactions (buy/equip/paint),
// and a practice match with real input, ending in screenshots.

import { chromium } from 'playwright-core';
import fs from 'node:fs';

const SHOT_DIR = 'scripts/shots';
fs.mkdirSync(SHOT_DIR, { recursive: true });

const headed = process.argv.includes('--headed');
const browser = await chromium.launch({ headless: !headed });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 860 } })).newPage();

const consoleErrors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text());
});
page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${err.message}`));

const shot = (name) => page.screenshot({ path: `${SHOT_DIR}/${name}.png` });

await page.goto('http://localhost:3000');
await page.waitForSelector('text=Connected to server', { timeout: 10000 });
await shot('1-login');

// register + login
const pilot = `browser${Date.now() % 100000}`;
await page.fill('#login-username', pilot);
await page.fill('#login-password', 'test1234');
await page.click('#btn-register');
await page.waitForSelector('#screen-hangar:not(.hidden)', { timeout: 8000 });
await page.waitForTimeout(800);
await shot('2-hangar');

// open torso slot, buy + equip Fortress Frame (1400 of 1500 credits)
await page.click('.slot-row:has-text("TORSO")');
await page.click('.part-row:has-text("Fortress Frame")');
await page.waitForSelector('.part-row.equipped:has-text("Fortress Frame")', { timeout: 5000 });
const credits = await page.textContent('#pilot-credits');
console.log(`CHECK buy+equip: credits now ${credits} (expect 100)`);

// repaint
await page.fill('#color-secondary', '#cc2244');
await page.waitForTimeout(600);
await shot('3-hangar-customized');

// practice match
await page.click('#btn-practice');
await page.waitForSelector('#screen-game:not(.hidden)', { timeout: 5000 });
await page.waitForFunction(() => document.getElementById('hud-announce').textContent.includes('FIGHT'), { timeout: 8000 });
await page.waitForTimeout(700);
await shot('4-match-start');

// fight: hold W + fire bursts + dash + ascend for ~12 seconds
await page.mouse.move(720, 430);
await page.keyboard.down('w');
for (let i = 0; i < 12; i++) {
  await page.mouse.down();
  await page.waitForTimeout(400);
  await page.mouse.up();
  if (i === 3 || i === 8) await page.keyboard.press('Shift');
  if (i === 5) {
    await page.keyboard.down(' ');
    await page.waitForTimeout(600);
    await page.keyboard.up(' ');
  }
  await page.waitForTimeout(500);
}
await page.keyboard.up('w');
await shot('5-match-combat');

const oppHpWidth = await page.$eval('#hp-fill-opp', (el) => el.style.width);
const timer = await page.textContent('#hud-timer');
console.log(`CHECK combat: opponent HP bar at "${oppHpWidth}", timer "${timer}"`);

// melee attempt + a few more seconds of fighting
await page.keyboard.press('e');
await page.waitForTimeout(2500);
await shot('6-match-later');

if (consoleErrors.length) {
  console.log('CONSOLE ERRORS:');
  for (const e of consoleErrors) console.log('  ' + e);
} else {
  console.log('CHECK console: no errors');
}

await browser.close();
console.log('BROWSER VERIFY DONE');
