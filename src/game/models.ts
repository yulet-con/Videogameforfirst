import * as THREE from 'three';
import type { Role } from './types.ts';

export interface CharacterRig {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  weaponMesh: THREE.Mesh;
  shieldRing: THREE.Mesh;
  stunHalo: THREE.Mesh;
  commanderHalo: THREE.Mesh | null;
  keyIndicator: THREE.Mesh;
  flashLightCone: THREE.Mesh | null;
  hpFill: THREE.Mesh;
  hpBarGroup: THREE.Group;
  hitMaterials: THREE.MeshStandardMaterial[];
  baseColors: Map<THREE.MeshStandardMaterial, number>;
  shadowDisc: THREE.Mesh;
}

export function createCharacterRig(
  role: Role,
  isCommander: boolean,
  shadowTex: THREE.CanvasTexture,
  isLocal: boolean = false
): CharacterRig {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const hitMaterials: THREE.MeshStandardMaterial[] = [];
  const baseColors = new Map<THREE.MeshStandardMaterial, number>();

  const trackMat = (mat: THREE.MeshStandardMaterial) => {
    hitMaterials.push(mat);
    baseColors.set(mat, mat.color.getHex());
    return mat;
  };

  // Grounded contact shadow disc
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.52,
  });
  const shadowDisc = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), shadowMat);
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.03;
  group.add(shadowDisc);

  const skinMat = trackMat(new THREE.MeshStandardMaterial({ color: role === 'prisoner' ? 0xd9a883 : 0xe0b592, roughness: 0.72, metalness: 0.02 }));
  const suitColor = role === 'prisoner' ? (isLocal ? 0xf97316 : 0xea580c) : (isCommander ? 0x172554 : 0x1e3a5f);
  const suitMat = trackMat(new THREE.MeshStandardMaterial({ color: suitColor, roughness: 0.78, metalness: 0.05 }));
  const darkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1c212b, roughness: 0.55, metalness: 0.25 }));
  const accentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: role === 'police' ? (isCommander ? 0xfbbf24 : 0x93c5fd) : 0xfde68a,
      roughness: 0.28,
      metalness: 0.85,
    })
  );

  // Pelvis / hips
  const hips = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.22, 0.34), role === 'police' ? darkMat : suitMat);
  hips.position.y = 0.78;
  hips.castShadow = true;
  bodyGroup.add(hips);

  // Legs (articulated at hip joints)
  const legGeo = new THREE.BoxGeometry(0.22, 0.66, 0.24);
  const bootGeo = new THREE.BoxGeometry(0.23, 0.14, 0.32);

  const makeLeg = (xOff: number) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(xOff, 0.72, 0);
    const leg = new THREE.Mesh(legGeo, suitMat);
    leg.position.y = -0.33;
    leg.castShadow = true;
    legPivot.add(leg);
    const boot = new THREE.Mesh(bootGeo, darkMat);
    boot.position.set(0, -0.65, 0.04);
    boot.castShadow = true;
    legPivot.add(boot);
    bodyGroup.add(legPivot);
    return legPivot;
  };
  const leftLeg = makeLeg(-0.16);
  const rightLeg = makeLeg(0.16);

  // Torso
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.68, 0.38), suitMat);
  torso.position.y = 1.22;
  torso.castShadow = true;
  bodyGroup.add(torso);

  if (role === 'police') {
    // Tactical vest & duty belt
    const vest = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.52, 0.44), darkMat);
    vest.position.y = 1.24;
    vest.castShadow = true;
    bodyGroup.add(vest);
    const badge = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.04), accentMat);
    badge.position.set(0.16, 1.36, 0.23);
    bodyGroup.add(badge);
    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.63, 0.1, 0.41), new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.3 }));
    belt.position.y = 0.89;
    bodyGroup.add(belt);
    if (isCommander) {
      // Distinct golden shoulder pauldrons
      const pL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.4), accentMat);
      pL.position.set(-0.38, 1.5, 0);
      const pR = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.4), accentMat);
      pR.position.set(0.38, 1.5, 0);
      bodyGroup.add(pL, pR);
    }
  } else {
    // Prisoner striped back tag
    const backPatch = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.22, 0.03),
      new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.85, metalness: 0 })
    );
    backPatch.position.set(0, 1.28, -0.2);
    bodyGroup.add(backPatch);
    // White collar undershirt
    const shirt = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 0.14, 0.39),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.9 })
    );
    shirt.position.set(0, 1.51, 0);
    bodyGroup.add(shirt);
  }

  // Head
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), skinMat);
  head.position.y = 1.8;
  head.castShadow = true;
  bodyGroup.add(head);

  // Simple eyes facing +Z
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
  const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.03), eyeMat);
  eyeL.position.set(-0.09, 1.83, 0.215);
  const eyeR = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.03), eyeMat);
  eyeR.position.set(0.09, 1.83, 0.215);
  bodyGroup.add(eyeL, eyeR);

  // Headgear
  if (role === 'police') {
    const capTop = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.14, 0.5), isCommander ? accentMat : darkMat);
    capTop.position.y = 2.06;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.04, 0.24), darkMat);
    visor.position.set(0, 1.98, 0.24);
    const capBadge = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.04), accentMat);
    capBadge.position.set(0, 2.06, 0.26);
    bodyGroup.add(capTop, visor, capBadge);
  } else {
    // Prisoner beanie
    const beanie = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.16, 0.45), darkMat);
    beanie.position.y = 2.04;
    bodyGroup.add(beanie);
  }

  // Arms
  const armGeo = new THREE.BoxGeometry(0.2, 0.56, 0.2);
  const handGeo = new THREE.BoxGeometry(0.18, 0.16, 0.18);
  const makeArm = (xOff: number) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(xOff, 1.48, 0);
    const arm = new THREE.Mesh(armGeo, suitMat);
    arm.position.y = -0.26;
    arm.castShadow = true;
    armPivot.add(arm);
    const hand = new THREE.Mesh(handGeo, skinMat);
    hand.position.y = -0.58;
    armPivot.add(hand);
    bodyGroup.add(armPivot);
    return armPivot;
  };
  const leftArm = makeArm(-0.42);
  const rightArm = makeArm(0.42);

  // Weapon held in right hand
  const weaponGeo = role === 'police'
    ? new THREE.CylinderGeometry(0.045, 0.04, 0.72, 8)
    : new THREE.BoxGeometry(0.09, 0.65, 0.12);
  const weaponMat = new THREE.MeshStandardMaterial({
    color: role === 'police' ? 0x38bdf8 : 0x94a3b8,
    emissive: role === 'police' ? 0x0284c7 : 0x000000,
    emissiveIntensity: role === 'police' ? 0.45 : 0,
    roughness: 0.25,
    metalness: 0.85,
  });
  const weaponMesh = new THREE.Mesh(weaponGeo, weaponMat);
  weaponMesh.rotation.x = Math.PI / 2 - 0.2;
  weaponMesh.position.set(0, -0.56, 0.34);
  weaponMesh.castShadow = true;
  rightArm.add(weaponMesh);

  // Shield aura ring around waist
  const shieldRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.68, 0.045, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.7 })
  );
  shieldRing.rotation.x = Math.PI / 2;
  shieldRing.position.y = 1.1;
  shieldRing.visible = false;
  group.add(shieldRing);

  // Stun halo above head
  const stunHalo = new THREE.Mesh(
    new THREE.TorusGeometry(0.42, 0.05, 8, 20),
    new THREE.MeshBasicMaterial({ color: 0xfef08a })
  );
  stunHalo.rotation.x = Math.PI / 2;
  stunHalo.position.y = 2.45;
  stunHalo.visible = false;
  group.add(stunHalo);

  // Commander golden key-guardian halo
  let commanderHalo: THREE.Mesh | null = null;
  if (role === 'police') {
    commanderHalo = new THREE.Mesh(
      new THREE.TorusGeometry(0.85, 0.05, 8, 28),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.85 })
    );
    commanderHalo.rotation.x = Math.PI / 2;
    commanderHalo.position.y = 0.08;
    commanderHalo.visible = isCommander;
    group.add(commanderHalo);
  }

  // Forward flashlight cone for police officers
  let flashLightCone: THREE.Mesh | null = null;
  if (role === 'police') {
    const coneGeo = new THREE.ConeGeometry(1.75, 5.2, 16, 1, true);
    coneGeo.rotateX(-Math.PI / 2);
    coneGeo.translate(0, 0, 2.7);
    const coneMat = new THREE.MeshBasicMaterial({
      color: isCommander ? 0xfde68a : 0xbae6fd,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    flashLightCone = new THREE.Mesh(coneGeo, coneMat);
    flashLightCone.position.set(0, 1.1, 0.2);
    bodyGroup.add(flashLightCone);
  }

  // Floating world HP bar (hidden for local player who sees HUD)
  const hpBarGroup = new THREE.Group();
  hpBarGroup.position.set(0, 2.55, 0);
  const hpBg = new THREE.Mesh(
    new THREE.PlaneGeometry(1.05, 0.13),
    new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide })
  );
  const hpFillGeo = new THREE.PlaneGeometry(0.98, 0.085);
  hpFillGeo.translate(0.49, 0, 0); // anchor left
  const hpFill = new THREE.Mesh(
    hpFillGeo,
    new THREE.MeshBasicMaterial({ color: role === 'police' ? 0xef4444 : 0x22c55e, side: THREE.DoubleSide })
  );
  hpFill.position.set(-0.49, 0, 0.01);
  hpBarGroup.add(hpBg, hpFill);
  hpBarGroup.visible = !isLocal;
  group.add(hpBarGroup);

  // Floating golden key-carrier diamond indicator above head
  const keyIndicator = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.28, 0),
    new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xd97706,
      emissiveIntensity: 0.75,
      roughness: 0.15,
      metalness: 0.95,
    })
  );
  keyIndicator.position.set(0, 2.9, 0);
  keyIndicator.visible = false;
  group.add(keyIndicator);

  return {
    group,
    bodyGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    weaponMesh,
    shieldRing,
    stunHalo,
    commanderHalo,
    keyIndicator,
    flashLightCone,
    hpFill,
    hpBarGroup,
    hitMaterials,
    baseColors,
    shadowDisc,
  };
}

export function createMasterKeyMesh(): THREE.Group {
  const g = new THREE.Group();
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xd97706,
    emissiveIntensity: 0.55,
    roughness: 0.18,
    metalness: 0.96,
  });

  // Bow (ring)
  const bow = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.11, 12, 24), goldMat);
  bow.position.y = 0.65;
  bow.castShadow = true;
  // Shaft
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.35, 10), goldMat);
  shaft.position.y = -0.3;
  // Collar ring
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.045, 8, 16), goldMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.16;
  // Key teeth (bits)
  const tooth1 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.13, 0.09), goldMat);
  tooth1.position.set(0.2, -0.68, 0);
  const tooth2 = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.13, 0.09), goldMat);
  tooth2.position.set(0.15, -0.88, 0);

  // Towering beacon beam so players can spot it from anywhere in prison
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.95, 22, 16, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  beam.position.y = 10.5;

  // Pulsing ground halo (animated via scale in render loop)
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.9, 1.25, 32),
    new THREE.MeshBasicMaterial({ color: 0xfde047, side: THREE.DoubleSide, transparent: true, opacity: 0.75 })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = -1.1;

  g.add(bow, shaft, collar, tooth1, tooth2, beam, ring);
  return g;
}

export function createWatchtower(steelMat: THREE.Material, concreteMat: THREE.Material, hazardMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  // Elevated deck at y = 7.4
  const deck = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.55, 6.6), concreteMat);
  deck.position.y = 7.4;
  deck.castShadow = true;
  deck.receiveShadow = true;
  g.add(deck);

  // Hazard trim band
  const trim = new THREE.Mesh(new THREE.BoxGeometry(6.75, 0.28, 6.75), hazardMat);
  trim.position.y = 7.18;
  g.add(trim);

  // Cabin walls (transparent steel glass look)
  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(4.6, 2.3, 4.6),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6, metalness: 0.4 })
  );
  cabin.position.y = 8.8;
  cabin.castShadow = true;
  g.add(cabin);

  // Window glow band around cabin
  const winBand = new THREE.Mesh(
    new THREE.BoxGeometry(4.7, 0.9, 4.7),
    new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.65,
      roughness: 0.2,
      metalness: 0.5,
    })
  );
  winBand.position.y = 9.0;
  g.add(winBand);

  // Roof canopy
  const roof = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.35, 7.2), steelMat);
  roof.position.y = 10.25;
  roof.castShadow = true;
  g.add(roof);

  // Corner guardrails
  for (const [rx, rz] of [[0, 3.15], [0, -3.15], [3.15, 0], [-3.15, 0]] as [number, number][]) {
    const isX = Math.abs(rx) > 0;
    const rail = new THREE.Mesh(new THREE.BoxGeometry(isX ? 0.14 : 6.4, 0.9, isX ? 6.4 : 0.14), steelMat);
    rail.position.set(rx, 8.1, rz);
    g.add(rail);
  }

  // Red aviation beacon on roof
  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 12, 12),
    new THREE.MeshBasicMaterial({ color: 0xef4444 })
  );
  beacon.position.y = 10.65;
  g.add(beacon);

  return g;
}

export interface ExitGateRefs {
  group: THREE.Group;
  doorLeft: THREE.Mesh;
  doorRight: THREE.Mesh;
  lampLeft: THREE.Mesh;
  lampRight: THREE.Mesh;
  beacon: THREE.Mesh;
}

export function createExitGate(steelMat: THREE.Material, concreteMat: THREE.Material, hazardMat: THREE.Material): ExitGateRefs {
  const group = new THREE.Group();
  group.position.set(0, 0, -37.2);

  // Massive overhead lintel arch
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(13.2, 1.8, 2.4), concreteMat);
  lintel.position.y = 7.1;
  lintel.castShadow = true;
  group.add(lintel);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.45, 2.52), hazardMat);
  stripe.position.y = 6.2;
  group.add(stripe);

  // Sliding twin iron doors
  const makeDoor = (x: number) => {
    const door = new THREE.Mesh(new THREE.BoxGeometry(5.1, 6.0, 0.45), steelMat);
    door.position.set(x, 3.0, 0);
    door.castShadow = true;
    // Vertical steel reinforcement ribs
    for (let i = -2; i <= 2; i++) {
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 5.8, 0.62),
        new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.35, metalness: 0.85 })
      );
      bar.position.x = i * 0.95;
      door.add(bar);
    }
    group.add(door);
    return door;
  };

  const doorLeft = makeDoor(-2.55);
  const doorRight = makeDoor(2.55);

  const makeLamp = (x: number) => {
    const lamp = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 14, 14),
      new THREE.MeshBasicMaterial({ color: 0xef4444 })
    );
    lamp.position.set(x, 7.2, 1.35);
    group.add(lamp);
    return lamp;
  };
  const lampLeft = makeLamp(-3.4);
  const lampRight = makeLamp(3.4);

  // Vertical exit guidance beacon behind gate
  const beacon = new THREE.Mesh(
    new THREE.CylinderGeometry(0.3, 1.2, 24, 16, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  beacon.position.set(0, 12, -3.5);
  group.add(beacon);

  return { group, doorLeft, doorRight, lampLeft, lampRight, beacon };
}
