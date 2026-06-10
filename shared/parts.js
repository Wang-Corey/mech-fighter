// Part catalog shared by client (visuals, stat preview) and server
// (authoritative damage, shop prices). Every stat that affects combat
// outcomes is derived from this file on the server side.

export const SLOTS = ['head', 'torso', 'arms', 'legs', 'backpack', 'ranged', 'melee'];

export const BASE_STATS = {
  hp: 400,
  speed: 16,
  boostMax: 100,
  boostRegen: 22,
  rangedBonus: 0,
  meleeBonus: 0,
};

export const PARTS = {
  // --- Heads ---
  std_head: {
    slot: 'head', name: 'Standard Type', cost: 0,
    desc: 'Reliable all-purpose head unit.',
    stats: { hp: 20 },
  },
  recon_head: {
    slot: 'head', name: 'Recon Sensor', cost: 600,
    desc: 'Lightweight sensor suite. Improves mobility systems.',
    stats: { speed: 0.5, boostRegen: 2 },
  },
  heavy_head: {
    slot: 'head', name: 'Armored Visor', cost: 700,
    desc: 'Reinforced mono-eye housing.',
    stats: { hp: 60 },
  },
  commander_head: {
    slot: 'head', name: 'Commander Fin', cost: 900,
    desc: 'Command antenna boosts all weapon output.',
    stats: { rangedBonus: 0.05, meleeBonus: 0.05 },
  },
  blade_head: {
    slot: 'head', name: 'Blade Antenna', cost: 1200,
    desc: 'Twin V-fin tuned for close combat targeting.',
    stats: { meleeBonus: 0.10 },
  },

  // --- Torsos ---
  std_torso: {
    slot: 'torso', name: 'Standard Frame', cost: 0,
    desc: 'Balanced reactor and armor layout.',
    stats: { hp: 180 },
  },
  assault_torso: {
    slot: 'torso', name: 'Assault Frame', cost: 1000,
    desc: 'Overcharged generator feeds the beam systems.',
    stats: { hp: 120, rangedBonus: 0.08 },
  },
  scout_torso: {
    slot: 'torso', name: 'Scout Frame', cost: 1100,
    desc: 'Stripped armor for superior mobility.',
    stats: { hp: 80, speed: 1.5, boostRegen: 4 },
  },
  fortress_torso: {
    slot: 'torso', name: 'Fortress Frame', cost: 1400,
    desc: 'Massive composite armor. Slow but very tough.',
    stats: { hp: 300, speed: -1.5 },
  },
  core_torso: {
    slot: 'torso', name: 'Core Block Frame', cost: 2200,
    desc: 'Modular core system with expanded thruster fuel.',
    stats: { hp: 200, boostMax: 20 },
  },

  // --- Arms ---
  std_arms: {
    slot: 'arms', name: 'Standard Arms', cost: 0,
    desc: 'Dependable manipulator units.',
    stats: { hp: 60 },
  },
  gunner_arms: {
    slot: 'arms', name: 'Gunner Arms', cost: 900,
    desc: 'Recoil-stabilized for ranged weapons.',
    stats: { rangedBonus: 0.10 },
  },
  brawler_arms: {
    slot: 'arms', name: 'Brawler Arms', cost: 900,
    desc: 'Hydraulic actuators built for melee strikes.',
    stats: { meleeBonus: 0.12, hp: 20 },
  },
  heavy_arms: {
    slot: 'arms', name: 'Heavy Arms', cost: 1300,
    desc: 'Shield-plated arm armor.',
    stats: { hp: 140, speed: -0.5 },
  },
  precision_arms: {
    slot: 'arms', name: 'Precision Arms', cost: 1800,
    desc: 'Fire-control servos for maximum weapon accuracy.',
    stats: { rangedBonus: 0.15, meleeBonus: 0.05 },
  },

  // --- Legs ---
  std_legs: {
    slot: 'legs', name: 'Standard Legs', cost: 0,
    desc: 'General-purpose leg units.',
    stats: { hp: 60 },
  },
  runner_legs: {
    slot: 'legs', name: 'Runner Legs', cost: 1000,
    desc: 'High-output knee actuators for ground speed.',
    stats: { speed: 2.5 },
  },
  jumper_legs: {
    slot: 'legs', name: 'Jumper Legs', cost: 1000,
    desc: 'Auxiliary calf verniers extend boost fuel.',
    stats: { boostMax: 25 },
  },
  heavy_legs: {
    slot: 'legs', name: 'Heavy Legs', cost: 1200,
    desc: 'Armored leg units. Sturdy but slower.',
    stats: { hp: 160, speed: -1 },
  },
  striker_legs: {
    slot: 'legs', name: 'Striker Legs', cost: 2000,
    desc: 'Elite frame legs: fast and fuel-efficient.',
    stats: { speed: 1.5, boostRegen: 5 },
  },

  // --- Backpacks ---
  std_pack: {
    slot: 'backpack', name: 'Standard Thrusters', cost: 0,
    desc: 'Factory-issue thruster pack.',
    stats: { boostRegen: 2 },
  },
  twin_pack: {
    slot: 'backpack', name: 'Twin Thrusters', cost: 800,
    desc: 'Dual nozzles recharge boost quickly.',
    stats: { boostRegen: 6 },
  },
  shield_pack: {
    slot: 'backpack', name: 'Shield Binder', cost: 1100,
    desc: 'Back-mounted shield plating.',
    stats: { hp: 150, boostRegen: -2 },
  },
  flight_pack: {
    slot: 'backpack', name: 'Flight Unit', cost: 1400,
    desc: 'Winged flight pack with a huge fuel reserve.',
    stats: { boostMax: 40 },
  },
  vernier_pack: {
    slot: 'backpack', name: 'Vernier Array', cost: 2400,
    desc: 'Elite thruster array. Better everything.',
    stats: { boostMax: 20, boostRegen: 6, speed: 1 },
  },

  // --- Ranged weapons ---
  beam_rifle: {
    slot: 'ranged', name: 'Beam Rifle', cost: 0,
    desc: 'The classic. Solid damage, good tracking.',
    weapon: { damage: 90, cooldown: 0.8, projectileSpeed: 65, homing: 0.12, pellets: 1, color: '#ff66ff' },
  },
  machine_gun: {
    slot: 'ranged', name: 'Machine Gun', cost: 800,
    desc: 'Rapid-fire shells. Low damage, constant pressure.',
    weapon: { damage: 22, cooldown: 0.13, projectileSpeed: 75, homing: 0.05, pellets: 1, color: '#ffd24d' },
  },
  scatter_gun: {
    slot: 'ranged', name: 'Scatter Beam Gun', cost: 1600,
    desc: 'Fires a spread of five beams. Brutal up close.',
    weapon: { damage: 32, cooldown: 1.2, projectileSpeed: 60, homing: 0.03, pellets: 5, spread: 0.12, color: '#66ffcc' },
  },
  bazooka: {
    slot: 'ranged', name: 'Hyper Bazooka', cost: 2000,
    desc: 'Slow rocket with heavy impact damage.',
    weapon: { damage: 170, cooldown: 1.7, projectileSpeed: 42, homing: 0.06, pellets: 1, color: '#ff8844' },
  },
  beam_sniper: {
    slot: 'ranged', name: 'Beam Sniper', cost: 2800,
    desc: 'Very fast, very painful, very slow to recharge.',
    weapon: { damage: 230, cooldown: 2.3, projectileSpeed: 130, homing: 0.02, pellets: 1, color: '#66aaff' },
  },

  // --- Melee weapons ---
  beam_saber: {
    slot: 'melee', name: 'Beam Saber', cost: 0,
    desc: 'Standard-issue beam saber.',
    weapon: { damage: 140, cooldown: 1.2, reach: 4.5, color: '#ff66ff' },
  },
  heat_hawk: {
    slot: 'melee', name: 'Heat Hawk', cost: 1200,
    desc: 'Heavy axe. Slow swing, crushing damage.',
    weapon: { damage: 210, cooldown: 1.9, reach: 4.5, color: '#ffaa33' },
  },
  twin_sabers: {
    slot: 'melee', name: 'Twin Sabers', cost: 1800,
    desc: 'A saber in each hand for relentless combos.',
    weapon: { damage: 90, cooldown: 0.7, reach: 4.5, color: '#66ffcc' },
  },
  beam_lance: {
    slot: 'melee', name: 'Beam Lance', cost: 2400,
    desc: 'Long reach lets you strike from further away.',
    weapon: { damage: 160, cooldown: 1.5, reach: 6.5, color: '#66aaff' },
  },
};

export const STARTER_PARTS = [
  'std_head', 'std_torso', 'std_arms', 'std_legs', 'std_pack', 'beam_rifle', 'beam_saber',
];

export const DEFAULT_LOADOUT = {
  head: 'std_head',
  torso: 'std_torso',
  arms: 'std_arms',
  legs: 'std_legs',
  backpack: 'std_pack',
  ranged: 'beam_rifle',
  melee: 'beam_saber',
};

export const DEFAULT_COLORS = {
  primary: '#e8e8ee',
  secondary: '#2b4fd8',
  accent: '#d8262b',
};

export function partsForSlot(slot) {
  return Object.entries(PARTS)
    .filter(([, part]) => part.slot === slot)
    .map(([id, part]) => ({ id, ...part }))
    .sort((a, b) => a.cost - b.cost);
}

export function computeStats(loadout) {
  const stats = { ...BASE_STATS };
  for (const slot of SLOTS) {
    const part = PARTS[loadout[slot]];
    if (!part || !part.stats) continue;
    for (const [key, value] of Object.entries(part.stats)) {
      stats[key] += value;
    }
  }
  return stats;
}

export function rangedWeapon(loadout) {
  return PARTS[loadout.ranged]?.weapon ?? PARTS.beam_rifle.weapon;
}

export function meleeWeapon(loadout) {
  return PARTS[loadout.melee]?.weapon ?? PARTS.beam_saber.weapon;
}

export function rangedHitDamage(loadout) {
  const stats = computeStats(loadout);
  return Math.round(rangedWeapon(loadout).damage * (1 + stats.rangedBonus));
}

export function meleeHitDamage(loadout) {
  const stats = computeStats(loadout);
  return Math.round(meleeWeapon(loadout).damage * (1 + stats.meleeBonus));
}

export function isValidLoadout(loadout, ownedIds) {
  if (!loadout || typeof loadout !== 'object') return false;
  return SLOTS.every((slot) => {
    const id = loadout[slot];
    return typeof id === 'string' && PARTS[id]?.slot === slot && ownedIds.includes(id);
  });
}
