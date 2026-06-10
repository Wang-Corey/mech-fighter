// Hangar screen: rotating mech preview, part shop, loadout editing,
// paint colors, and live stat bars.

import * as THREE from 'three';
import * as net from '../net.js';
import { sfx } from '../game/sfx.js';
import { buildMech } from '../game/mechBuilder.js';
import {
  SLOTS, PARTS, partsForSlot, computeStats, rangedHitDamage, meleeHitDamage,
} from '/shared/parts.js';

const SLOT_LABELS = {
  head: 'HEAD', torso: 'TORSO', arms: 'ARMS', legs: 'LEGS',
  backpack: 'PACK', ranged: 'RANGED', melee: 'MELEE',
};

const STAT_BARS = [
  { key: 'hp', label: 'ARMOR', max: 1300 },
  { key: 'speed', label: 'SPEED', max: 26 },
  { key: 'boostMax', label: 'BOOST', max: 200 },
  { key: 'boostRegen', label: 'RECHARGE', max: 40 },
];

const el = (id) => document.getElementById(id);

export function createHangar(canvas, store) {
  let selectedSlot = 'ranged';
  let previewMech = null;
  let visible = false;
  let saveTimer = null;

  // --- preview scene ---
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  camera.position.set(0, 3.4, 9.5);
  camera.lookAt(0, 2.3, 0);

  scene.add(new THREE.HemisphereLight('#9db5e0', '#1a1410', 1.1));
  const key = new THREE.DirectionalLight('#ffe2b8', 1.8);
  key.position.set(5, 8, 6);
  scene.add(key);
  const rim = new THREE.DirectionalLight('#4dd8ff', 1.0);
  rim.position.set(-6, 4, -6);
  scene.add(rim);

  const pedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(3.4, 3.8, 0.5, 32),
    new THREE.MeshStandardMaterial({ color: '#1c2436', emissive: '#173a52', emissiveIntensity: 0.5 }),
  );
  pedestal.position.y = -0.26;
  scene.add(pedestal);

  let lastTime = performance.now();
  function renderLoop(now) {
    if (!visible) return;
    const dt = (now - lastTime) / 1000;
    lastTime = now;
    if (previewMech) previewMech.group.rotation.y += dt * 0.6;
    fitRenderer();
    renderer.render(scene, camera);
    requestAnimationFrame(renderLoop);
  }

  function fitRenderer() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (canvas.width !== w || canvas.height !== h) {
      renderer.setSize(w, h, false);
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
    }
  }

  function rebuildPreview() {
    if (previewMech) scene.remove(previewMech.group);
    previewMech = buildMech(store.account.loadout, store.account.colors);
    previewMech.refs.rightArm.rotation.x = -0.35;
    scene.add(previewMech.group);
  }

  // --- DOM rendering ---

  function renderAll() {
    renderHeader();
    renderSlots();
    renderPartsList();
    renderStats();
    syncColorInputs();
    rebuildPreview();
  }

  function renderHeader() {
    const { username, credits, wins, losses } = store.account;
    el('pilot-name').textContent = username.toUpperCase();
    el('pilot-record').textContent = `${wins}W / ${losses}L`;
    el('pilot-credits').textContent = credits.toLocaleString();
  }

  function renderSlots() {
    const container = el('slot-list');
    container.innerHTML = '';
    for (const slot of SLOTS) {
      const row = document.createElement('div');
      row.className = `slot-row${slot === selectedSlot ? ' selected' : ''}`;
      row.innerHTML = `
        <span class="slot-label">${SLOT_LABELS[slot]}</span>
        <span class="slot-part">${PARTS[store.account.loadout[slot]].name}</span>
      `;
      row.onclick = () => {
        sfx.click();
        selectedSlot = slot;
        renderSlots();
        renderPartsList();
      };
      container.appendChild(row);
    }
  }

  function renderPartsList() {
    el('parts-panel-title').textContent = `${SLOT_LABELS[selectedSlot]} — PARTS & SHOP`;
    const container = el('parts-list');
    container.innerHTML = '';
    for (const part of partsForSlot(selectedSlot)) {
      const owned = store.account.owned.includes(part.id);
      const equipped = store.account.loadout[selectedSlot] === part.id;
      const row = document.createElement('div');
      row.className = `part-row${equipped ? ' equipped' : ''}${owned ? '' : ' locked'}`;
      const status = equipped ? '<span class="part-owned">EQUIPPED</span>'
        : owned ? '<span class="part-owned">OWNED</span>'
          : `<span class="part-price">⬡ ${part.cost.toLocaleString()}</span>`;
      row.innerHTML = `
        <div class="part-head"><span>${part.name}</span>${status}</div>
        <div class="part-desc">${part.desc}</div>
        <div class="part-stats">${describePart(part)}</div>
      `;
      row.onclick = () => (owned ? equipPart(part.id) : buyPart(part));
      container.appendChild(row);
    }
  }

  function describePart(part) {
    if (part.weapon) {
      const w = part.weapon;
      const rate = `CD ${w.cooldown}s`;
      if (part.slot === 'melee') return `DMG ${w.damage} · ${rate} · REACH ${w.reach}`;
      const pellets = w.pellets > 1 ? ` ×${w.pellets}` : '';
      return `DMG ${w.damage}${pellets} · ${rate} · VEL ${w.projectileSpeed}`;
    }
    const labels = {
      hp: 'ARMOR', speed: 'SPD', boostMax: 'BOOST', boostRegen: 'RCHG',
      rangedBonus: 'RNG DMG', meleeBonus: 'MLE DMG',
    };
    const entries = Object.entries(part.stats ?? {});
    if (entries.length === 0) return 'No stat changes';
    return entries.map(([statKey, value]) => {
      const formatted = statKey.endsWith('Bonus') ? `${value > 0 ? '+' : ''}${Math.round(value * 100)}%`
        : `${value > 0 ? '+' : ''}${value}`;
      return `${formatted} ${labels[statKey]}`;
    }).join(' · ');
  }

  function renderStats() {
    const stats = computeStats(store.account.loadout);
    const container = el('stats-panel');
    container.innerHTML = '';
    for (const { key: statKey, label, max } of STAT_BARS) {
      container.appendChild(statRow(label, stats[statKey], stats[statKey] / max));
    }
    const ranged = rangedHitDamage(store.account.loadout);
    const melee = meleeHitDamage(store.account.loadout);
    container.appendChild(statRow('SHOT DMG', ranged, ranged / 320));
    container.appendChild(statRow('MELEE DMG', melee, melee / 320));
  }

  function statRow(label, value, fraction) {
    const row = document.createElement('div');
    row.className = 'stat-row';
    row.innerHTML = `
      <span class="stat-name">${label}</span>
      <div class="stat-bar"><div class="stat-bar-fill" style="width:${Math.min(100, fraction * 100)}%"></div></div>
      <span class="stat-value">${Math.round(value * 10) / 10}</span>
    `;
    return row;
  }

  function syncColorInputs() {
    el('color-primary').value = store.account.colors.primary;
    el('color-secondary').value = store.account.colors.secondary;
    el('color-accent').value = store.account.colors.accent;
  }

  // --- actions ---

  async function equipPart(partId) {
    sfx.click();
    const loadout = { ...store.account.loadout, [selectedSlot]: partId };
    try {
      const data = await net.request('saveLoadout', { loadout, colors: store.account.colors });
      store.account = data.account;
      renderAll();
    } catch (err) {
      sfx.error();
      console.error(err);
    }
  }

  async function buyPart(part) {
    if (store.account.credits < part.cost) {
      sfx.error();
      flashCredits();
      return;
    }
    try {
      const data = await net.request('buyPart', { partId: part.id });
      store.account = data.account;
      sfx.buy();
      await equipPart(part.id);
    } catch (err) {
      sfx.error();
      console.error(err);
    }
  }

  function flashCredits() {
    const credits = el('pilot-credits');
    credits.style.color = '#ff4d5e';
    setTimeout(() => { credits.style.color = ''; }, 600);
  }

  function onColorChange() {
    store.account.colors = {
      primary: el('color-primary').value,
      secondary: el('color-secondary').value,
      accent: el('color-accent').value,
    };
    rebuildPreview();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      net.request('saveLoadout', {
        loadout: store.account.loadout,
        colors: store.account.colors,
      }).catch(console.error);
    }, 400);
  }

  for (const inputId of ['color-primary', 'color-secondary', 'color-accent']) {
    el(inputId).addEventListener('input', onColorChange);
  }

  return {
    show() {
      visible = true;
      lastTime = performance.now();
      renderAll();
      requestAnimationFrame(renderLoop);
    },
    hide() {
      visible = false;
    },
    refresh: renderAll,
  };
}
