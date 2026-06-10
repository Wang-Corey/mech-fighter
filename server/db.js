// Tiny JSON-file account store. Fine for a small game server; swap for a
// real database if this ever needs to scale past a few hundred accounts.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DATA_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'data');
const ACCOUNTS_FILE = path.join(DATA_DIR, 'accounts.json');
const SAVE_DEBOUNCE_MS = 500;

let accounts = loadAccounts();
let saveTimer = null;

function loadAccounts() {
  try {
    return JSON.parse(fs.readFileSync(ACCOUNTS_FILE, 'utf8'));
  } catch {
    return {};
  }
}

function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tempFile = `${ACCOUNTS_FILE}.tmp`;
    fs.writeFileSync(tempFile, JSON.stringify(accounts, null, 2));
    fs.renameSync(tempFile, ACCOUNTS_FILE);
  }, SAVE_DEBOUNCE_MS);
}

export function getAccount(username) {
  return accounts[username.toLowerCase()] ?? null;
}

export function createAccount(username, account) {
  accounts[username.toLowerCase()] = account;
  scheduleSave();
}

export function updateAccount(username, changes) {
  const account = getAccount(username);
  if (!account) return null;
  Object.assign(account, changes);
  scheduleSave();
  return account;
}
