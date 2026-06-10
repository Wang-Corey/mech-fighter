// Builds a stylized low-poly mech from a loadout + paint colors.
// Every part id in shared/parts.js has a distinct silhouette here.
// The returned refs are the "bones" the controller animates.

import * as THREE from 'three';

const HIP_HEIGHT = 1.95;
const SHOULDER_HEIGHT = 1.15; // relative to hip
const SHOULDER_WIDTH = 0.95;

export function buildMech(loadout, colors) {
  const mats = buildMaterials(colors);
  const root = new THREE.Group();

  const legs = buildLegs(loadout.legs, mats);
  root.add(legs.group);

  const upper = new THREE.Group();
  upper.position.y = HIP_HEIGHT;
  root.add(upper);

  buildTorso(loadout.torso, mats, upper);

  const head = buildHead(loadout.head, mats);
  head.position.y = SHOULDER_HEIGHT + 0.42;
  upper.add(head);

  const leftArm = buildArm(loadout.arms, mats, -1);
  leftArm.position.set(-SHOULDER_WIDTH, SHOULDER_HEIGHT, 0);
  upper.add(leftArm);

  const rightArm = buildArm(loadout.arms, mats, 1);
  rightArm.position.set(SHOULDER_WIDTH, SHOULDER_HEIGHT, 0);
  upper.add(rightArm);

  const rangedWeapon = buildRangedWeapon(loadout.ranged, mats);
  rangedWeapon.position.set(0.12, -1.35, 0.45);
  rightArm.add(rangedWeapon);

  const melee = buildMeleeWeapon(loadout.melee, mats);
  melee.group.position.set(0.05, -1.3, 0.3);
  melee.group.visible = false;
  leftArm.add(melee.group);

  const pack = buildBackpack(loadout.backpack, mats);
  pack.group.position.set(0, SHOULDER_HEIGHT - 0.1, -0.55);
  upper.add(pack.group);

  return {
    group: root,
    refs: {
      upper,
      head,
      leftArm,
      rightArm,
      leftLeg: legs.left,
      rightLeg: legs.right,
      muzzle: rangedWeapon.userData.muzzle,
      meleeBlade: melee.group,
      thrusterFlames: pack.flames,
    },
    materials: mats,
  };
}

function buildMaterials(colors) {
  const standard = (color) => new THREE.MeshStandardMaterial({
    color, roughness: 0.55, metalness: 0.35, flatShading: true,
  });
  return {
    primary: standard(colors.primary),
    secondary: standard(colors.secondary),
    accent: standard(colors.accent),
    joint: standard('#23262e'),
    visor: new THREE.MeshStandardMaterial({
      color: '#0c3', emissive: '#37ffb0', emissiveIntensity: 1.6, roughness: 0.3,
    }),
    core: new THREE.MeshStandardMaterial({
      color: '#066', emissive: '#4dd8ff', emissiveIntensity: 1.4, roughness: 0.3,
    }),
    gunmetal: standard('#3a4250'),
  };
}

function box(w, h, d, material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}

// ---------- Heads ----------
function buildHead(partId, mats) {
  const head = new THREE.Group();
  head.add(box(0.34, 0.18, 0.34, mats.joint, 0, -0.12, 0)); // neck

  if (partId === 'recon_head') {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), mats.secondary);
    dome.position.y = 0.12;
    head.add(dome);
    head.add(box(0.14, 0.1, 0.06, mats.visor, 0, 0.12, 0.28)); // mono-eye
    head.add(box(0.05, 0.5, 0.05, mats.gunmetal, 0.18, 0.42, 0)); // antenna
    return head;
  }

  const wide = partId === 'heavy_head' ? 0.62 : 0.5;
  head.add(box(wide, 0.42, 0.5, mats.primary, 0, 0.14, 0));
  head.add(box(wide * 0.72, 0.1, 0.08, mats.visor, 0, 0.16, 0.24)); // visor
  head.add(box(0.12, 0.16, 0.1, mats.accent, 0, 0.16, 0.27)); // face crest
  head.add(box(0.16, 0.5, 0.16, mats.secondary, 0, 0.18, -0.18)); // crest fin

  if (partId === 'commander_head' || partId === 'blade_head') {
    const finSize = partId === 'blade_head' ? 0.55 : 0.38;
    for (const side of [-1, 1]) {
      const fin = box(finSize, 0.05, 0.1, mats.accent, side * finSize * 0.42, 0.4, 0.2);
      fin.rotation.z = side * 0.5;
      head.add(fin);
    }
  }
  if (partId === 'heavy_head') {
    head.add(box(0.7, 0.12, 0.54, mats.secondary, 0, 0.38, 0)); // brow armor
  }
  return head;
}

// ---------- Torsos ----------
function buildTorso(partId, mats, upper) {
  const width = { fortress_torso: 1.5, scout_torso: 0.95 }[partId] ?? 1.15;
  const depth = partId === 'fortress_torso' ? 0.95 : 0.75;

  upper.add(box(width * 0.6, 0.35, depth * 0.7, mats.joint, 0, 0.1, 0)); // waist
  upper.add(box(width, 0.85, depth, mats.primary, 0, 0.72, 0)); // chest
  upper.add(box(width * 0.5, 0.3, 0.1, mats.secondary, 0, 0.55, depth / 2)); // hatch
  upper.add(box(0.22, 0.22, 0.1, mats.accent, 0, 0.92, depth / 2 + 0.02)); // chest crest

  for (const side of [-1, 1]) { // chest intake vents
    upper.add(box(0.26, 0.3, 0.08, mats.accent, side * width * 0.3, 0.88, depth / 2 + 0.01));
  }
  if (partId === 'core_torso') {
    upper.add(box(0.3, 0.3, 0.12, mats.core, 0, 0.6, depth / 2 + 0.04));
  }
  if (partId === 'assault_torso') {
    upper.add(box(width * 0.9, 0.2, depth * 0.9, mats.secondary, 0, 1.18, 0)); // collar armor
  }
  if (partId === 'fortress_torso') {
    for (const side of [-1, 1]) { // big shoulder bulwarks
      upper.add(box(0.45, 0.6, 0.9, mats.secondary, side * (width / 2 + 0.1), 1.0, 0));
    }
  }
}

// ---------- Arms ----------
function buildArm(partId, mats, side) {
  const arm = new THREE.Group();
  const heavy = partId === 'heavy_arms';
  const brawler = partId === 'brawler_arms';
  const slim = partId === 'precision_arms';

  const shoulderSize = heavy ? 0.62 : 0.48;
  arm.add(box(shoulderSize, 0.42, 0.52, mats.secondary, side * 0.1, 0, 0)); // shoulder pad
  arm.add(box(0.26, 0.6, 0.28, mats.joint, 0, -0.45, 0)); // upper arm
  const forearmW = heavy ? 0.46 : slim ? 0.28 : 0.36;
  arm.add(box(forearmW, 0.65, forearmW + 0.04, mats.primary, 0, -1.0, 0)); // forearm
  const fistSize = brawler ? 0.4 : 0.28;
  arm.add(box(fistSize, fistSize, fistSize, mats.joint, 0, -1.42, 0.05)); // hand

  if (heavy) {
    arm.add(box(0.12, 0.8, 0.6, mats.secondary, side * 0.3, -1.0, 0)); // forearm shield
  }
  if (partId === 'gunner_arms') {
    arm.add(box(0.1, 0.18, 0.4, mats.accent, side * 0.22, -1.0, 0.1)); // targeting pod
  }
  if (slim) {
    arm.add(box(0.3, 0.08, 0.34, mats.accent, 0, -0.78, 0)); // precision band
  }
  return arm;
}

// ---------- Legs ----------
function buildLegs(partId, mats) {
  const group = new THREE.Group();
  const heavy = partId === 'heavy_legs';
  const runner = partId === 'runner_legs';
  const thighW = heavy ? 0.5 : runner ? 0.32 : 0.4;
  const shinW = heavy ? 0.58 : runner ? 0.36 : 0.46;

  const makeLeg = (side) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.55, HIP_HEIGHT, 0);
    leg.add(box(thighW, 0.85, thighW + 0.06, mats.joint, 0, -0.45, 0));
    leg.add(box(shinW, 0.95, shinW + 0.08, mats.primary, 0, -1.3, 0));
    leg.add(box(shinW + 0.1, 0.22, 0.78, mats.secondary, 0, -1.85, 0.14)); // foot
    if (partId === 'jumper_legs') {
      leg.add(box(0.18, 0.4, 0.18, mats.gunmetal, 0, -1.25, -shinW / 2 - 0.12)); // calf thruster
    }
    if (partId === 'striker_legs') {
      leg.add(box(shinW + 0.06, 0.16, 0.2, mats.accent, 0, -1.05, shinW / 2 + 0.06)); // knee trim
    }
    if (heavy) {
      leg.add(box(shinW + 0.14, 0.3, 0.2, mats.secondary, 0, -0.95, shinW / 2 + 0.04)); // knee plate
    }
    group.add(leg);
    return leg;
  };

  return { group, left: makeLeg(-1), right: makeLeg(1) };
}

// ---------- Backpacks ----------
function buildBackpack(partId, mats) {
  const group = new THREE.Group();
  const flames = [];
  group.add(box(0.75, 0.7, 0.3, mats.secondary));

  const addNozzle = (x, y, scale = 1) => {
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.1 * scale, 0.16 * scale, 0.3, 8), mats.gunmetal);
    nozzle.position.set(x, y, -0.25);
    nozzle.rotation.x = Math.PI / 2.4;
    group.add(nozzle);
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.13 * scale, 0.9, 8),
      new THREE.MeshBasicMaterial({ color: '#6fd4ff', transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    flame.position.set(x, y - 0.35, -0.5);
    flame.rotation.x = Math.PI / 1.16;
    flame.visible = false;
    group.add(flame);
    flames.push(flame);
  };

  if (partId === 'std_pack') { addNozzle(-0.22, 0); addNozzle(0.22, 0); }
  if (partId === 'twin_pack') { addNozzle(-0.26, 0.1, 1.5); addNozzle(0.26, 0.1, 1.5); }
  if (partId === 'vernier_pack') { [-0.3, -0.1, 0.1, 0.3].forEach((x) => addNozzle(x, 0.05, 0.9)); }
  if (partId === 'shield_pack') {
    addNozzle(0.24, 0);
    group.add(box(0.14, 1.4, 0.9, mats.primary, -0.5, 0, -0.1));
  }
  if (partId === 'flight_pack') {
    addNozzle(-0.2, -0.1, 1.2); addNozzle(0.2, -0.1, 1.2);
    for (const side of [-1, 1]) {
      const wing = box(1.5, 0.08, 0.5, mats.accent, side * 0.95, 0.35, -0.1);
      wing.rotation.z = side * 0.45;
      group.add(wing);
    }
  }
  return { group, flames };
}

// ---------- Ranged weapons ----------
function buildRangedWeapon(partId, mats) {
  const gun = new THREE.Group();
  const muzzle = new THREE.Object3D();

  if (partId === 'bazooka') {
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 2.4, 10), mats.gunmetal);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(0, 0.2, 0.4);
    gun.add(tube);
    muzzle.position.set(0, 0.2, 1.6);
  } else if (partId === 'beam_sniper') {
    gun.add(box(0.16, 0.3, 2.6, mats.gunmetal, 0, 0, 0.9));
    gun.add(box(0.12, 0.2, 0.5, mats.accent, 0, 0.25, 0.4)); // scope
    muzzle.position.set(0, 0, 2.2);
  } else if (partId === 'scatter_gun') {
    gun.add(box(0.5, 0.34, 1.1, mats.gunmetal, 0, 0, 0.4));
    gun.add(box(0.56, 0.4, 0.2, mats.accent, 0, 0, 0.95));
    muzzle.position.set(0, 0, 1.1);
  } else if (partId === 'machine_gun') {
    gun.add(box(0.2, 0.3, 1.2, mats.gunmetal, 0, 0, 0.35));
    gun.add(box(0.16, 0.4, 0.18, mats.joint, 0, -0.3, 0.3)); // magazine
    muzzle.position.set(0, 0, 1.0);
  } else { // beam_rifle
    gun.add(box(0.2, 0.34, 1.6, mats.gunmetal, 0, 0, 0.5));
    gun.add(box(0.14, 0.18, 0.4, mats.accent, 0, 0.24, 0.2)); // sight
    muzzle.position.set(0, 0, 1.35);
  }
  gun.add(muzzle);
  gun.userData.muzzle = muzzle;
  return gun;
}

// ---------- Melee weapons ----------
function buildMeleeWeapon(partId, mats) {
  const group = new THREE.Group();
  const bladeMaterial = (color) => new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false,
  });

  if (partId === 'heat_hawk') {
    group.add(box(0.1, 1.2, 0.1, mats.gunmetal, 0, 0.4, 0));
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.7, 0.5), bladeMaterial('#ffaa33'));
    blade.position.set(0, 1.0, 0.25);
    group.add(blade);
  } else if (partId === 'beam_lance') {
    group.add(box(0.09, 1.6, 0.09, mats.gunmetal, 0, 0.5, 0));
    const blade = new THREE.Mesh(new THREE.ConeGeometry(0.12, 2.2, 6), bladeMaterial('#66aaff'));
    blade.position.set(0, 2.2, 0);
    group.add(blade);
  } else if (partId === 'twin_sabers') {
    for (const offset of [-0.18, 0.18]) {
      group.add(box(0.08, 0.35, 0.08, mats.gunmetal, offset, 0, 0));
      const blade = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.6, 6), bladeMaterial('#66ffcc'));
      blade.position.set(offset, 1.0, 0);
      group.add(blade);
    }
  } else { // beam_saber
    group.add(box(0.1, 0.4, 0.1, mats.gunmetal, 0, 0, 0));
    const blade = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.9, 6), bladeMaterial('#ff66ff'));
    blade.position.set(0, 1.15, 0);
    group.add(blade);
  }
  return { group };
}
