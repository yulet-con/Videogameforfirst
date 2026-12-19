import type { HazardWire, LaserGate, Obstacle, RoomObjectiveDef, SearchlightDef, ZoneDef, ZoneId } from './types.ts';

export const MAP_BOUNDS = {
  minX: -41,
  maxX: 41,
  minZ: -45,
  maxZ: 41,
};

export const PLAYER_RADIUS = 0.58;
export const EXIT_GATE_POS = { x: 0, z: -40.5, radius: 4.0 };

export const ZONES: ZoneDef[] = [
  {
    id: 'celdas',
    name: 'Bloque de Celdas',
    shortName: 'Celdas',
    x: 0,
    z: 28,
    w: 48,
    d: 24,
    color: '#f59e0b',
    beaconX: 0,
    beaconZ: 28,
  },
  {
    id: 'patio',
    name: 'Patio Central',
    shortName: 'Patio',
    x: 0,
    z: 0,
    w: 36,
    d: 32,
    color: '#38bdf8',
    beaconX: 0,
    beaconZ: 8,
  },
  {
    id: 'comedor',
    name: 'Comedor',
    shortName: 'Comedor',
    x: -29,
    z: 0,
    w: 22,
    d: 32,
    color: '#34d399',
    beaconX: -29,
    beaconZ: 0,
  },
  {
    id: 'taller',
    name: 'Taller y Lavandería',
    shortName: 'Taller',
    x: 29,
    z: 0,
    w: 22,
    d: 32,
    color: '#fb923c',
    beaconX: 29,
    beaconZ: 0,
  },
  {
    id: 'seguridad',
    name: 'Ala de Seguridad',
    shortName: 'Seguridad',
    x: 0,
    z: -26,
    w: 64,
    d: 20,
    color: '#f43f5e',
    beaconX: 0,
    beaconZ: -21,
  },
];

export const ALL_ZONE_IDS: ZoneId[] = ZONES.map((z) => z.id);

export const OBSTACLES: Obstacle[] = [
  // === OUTER PERIMETER WALLS (with Exit Gate opening at x in [-5, 5], z = -36..-44) ===
  // South wall (Celdas back)
  { id: 'perim_s', x: 0, z: 41, w: 84, d: 2, h: 6.5, kind: 'wall', blocksSight: true },
  // West wall
  { id: 'perim_w_mid', x: -41, z: -2, w: 2, d: 38, h: 6.5, kind: 'wall', blocksSight: true },
  { id: 'perim_w_south', x: -25, z: 29, w: 2, d: 26, h: 6.5, kind: 'wall', blocksSight: true },
  // East wall
  { id: 'perim_e_mid', x: 41, z: -2, w: 2, d: 38, h: 6.5, kind: 'wall', blocksSight: true },
  { id: 'perim_e_south', x: 25, z: 29, w: 2, d: 26, h: 6.5, kind: 'wall', blocksSight: true },
  // Connect south wing outer walls to west/east wings at z = 16
  { id: 'conn_sw_w', x: -33, z: 16, w: 16, d: 1.5, h: 5.5, kind: 'wall', blocksSight: true },
  { id: 'conn_se_e', x: 33, z: 16, w: 16, d: 1.5, h: 5.5, kind: 'wall', blocksSight: true },

  // North wing outer walls flanking Seguridad (x in [-32, 32], z = -36)
  { id: 'perim_n_west_side', x: -32, z: -26, w: 2, d: 20, h: 6.5, kind: 'wall', blocksSight: true },
  { id: 'perim_n_east_side', x: 32, z: -26, w: 2, d: 20, h: 6.5, kind: 'wall', blocksSight: true },
  { id: 'conn_nw_w', x: -36.5, z: -16, w: 9, d: 1.5, h: 5.5, kind: 'wall', blocksSight: true },
  { id: 'conn_ne_e', x: 36.5, z: -16, w: 9, d: 1.5, h: 5.5, kind: 'wall', blocksSight: true },
  // North wall with central exit opening x in [-5, 5]
  { id: 'perim_n_l', x: -18.5, z: -36, w: 27, d: 2, h: 6.5, kind: 'wall', blocksSight: true },
  { id: 'perim_n_r', x: 18.5, z: -36, w: 27, d: 2, h: 6.5, kind: 'wall', blocksSight: true },
  // Exit tunnel flanking walls (leading to Exit Gate at z = -40.5)
  { id: 'exit_post_l', x: -5.6, z: -39.5, w: 1.8, d: 8, h: 7.5, kind: 'gate_post', blocksSight: true },
  { id: 'exit_post_r', x: 5.6, z: -39.5, w: 1.8, d: 8, h: 7.5, kind: 'gate_post', blocksSight: true },
  { id: 'exit_back_fence', x: 0, z: -44.2, w: 13, d: 1.2, h: 6.0, kind: 'fence' },

  // === INTERNAL DIVIDERS (Wide >= 5m openings for smooth flow) ===
  // Between Celdas and Patio (z = 16): central door x in [-4, 4], side doors x in [-23, -17] & [17, 23]
  { id: 'div_cp_l', x: -10.5, z: 16, w: 13, d: 1.4, h: 4.8, kind: 'bars' },
  { id: 'div_cp_r', x: 10.5, z: 16, w: 13, d: 1.4, h: 4.8, kind: 'bars' },

  // Between Patio and Comedor (x = -18): openings at z in [-10, -4] and [4, 10]
  { id: 'div_pc_mid', x: -18, z: 0, w: 1.4, d: 8, h: 4.5, kind: 'wall', blocksSight: true },
  { id: 'div_pc_n', x: -18, z: -13, w: 1.4, d: 6, h: 4.5, kind: 'bars' },
  { id: 'div_pc_s', x: -18, z: 13, w: 1.4, d: 6, h: 4.5, kind: 'bars' },

  // Between Patio and Taller (x = 18): openings at z in [-10, -4] and [4, 10]
  { id: 'div_pt_mid', x: 18, z: 0, w: 1.4, d: 8, h: 4.5, kind: 'wall', blocksSight: true },
  { id: 'div_pt_n', x: 18, z: -13, w: 1.4, d: 6, h: 4.5, kind: 'bars' },
  { id: 'div_pt_s', x: 18, z: 13, w: 1.4, d: 6, h: 4.5, kind: 'bars' },

  // Between Patio/Wings and Seguridad (z = -16):
  // Central laser gate opening x in [-4, 4], side doors x in [-28, -22] and [22, 28]
  { id: 'div_ps_l', x: -13, z: -16, w: 18, d: 1.4, h: 5.0, kind: 'wall', blocksSight: true },
  { id: 'div_ps_r', x: 13, z: -16, w: 18, d: 1.4, h: 5.0, kind: 'wall', blocksSight: true },
  { id: 'div_ps_wl', x: -30, z: -16, w: 4, d: 1.4, h: 5.0, kind: 'wall', blocksSight: true },
  { id: 'div_ps_er', x: 30, z: -16, w: 4, d: 1.4, h: 5.0, kind: 'wall', blocksSight: true },

  // === BLOQUE DE CELDAS INTERIOR ===
  // Left cell dividers (open front faces toward central corridor)
  { id: 'cell_div_l1', x: -15, z: 25, w: 10, d: 0.7, h: 4.0, kind: 'wall', blocksSight: true },
  { id: 'cell_div_l2', x: -15, z: 33, w: 10, d: 0.7, h: 4.0, kind: 'wall', blocksSight: true },
  // Right cell dividers
  { id: 'cell_div_r1', x: 15, z: 25, w: 10, d: 0.7, h: 4.0, kind: 'wall', blocksSight: true },
  { id: 'cell_div_r2', x: 15, z: 33, w: 10, d: 0.7, h: 4.0, kind: 'wall', blocksSight: true },
  // Bunk beds tucked in cells
  { id: 'bunk_l1', x: -20.5, z: 21, w: 2.2, d: 3.4, h: 2.6, kind: 'bunk' },
  { id: 'bunk_l2', x: -20.5, z: 29, w: 2.2, d: 3.4, h: 2.6, kind: 'bunk' },
  { id: 'bunk_l3', x: -20.5, z: 37, w: 2.2, d: 3.4, h: 2.6, kind: 'bunk' },
  { id: 'bunk_r1', x: 20.5, z: 21, w: 2.2, d: 3.4, h: 2.6, kind: 'bunk' },
  { id: 'bunk_r2', x: 20.5, z: 29, w: 2.2, d: 3.4, h: 2.6, kind: 'bunk' },
  { id: 'bunk_r3', x: 20.5, z: 37, w: 2.2, d: 3.4, h: 2.6, kind: 'bunk' },

  // Guard desk in Cell Block center-south + hiding lockers & crates
  { id: 'cell_desk', x: 0, z: 24.5, w: 4.2, d: 1.5, h: 1.2, kind: 'console' },
  { id: 'cell_locker_l', x: -8.5, z: 20.5, w: 2.8, d: 1.4, h: 2.7, kind: 'locker', blocksSight: true },
  { id: 'cell_locker_r', x: 8.5, z: 20.5, w: 2.8, d: 1.4, h: 2.7, kind: 'locker', blocksSight: true },
  { id: 'cell_crate_l', x: -11, z: 36.5, w: 2.2, d: 2.2, h: 2.1, kind: 'crate', blocksSight: true },
  { id: 'cell_crate_r', x: 11, z: 36.5, w: 2.2, d: 2.2, h: 2.1, kind: 'crate', blocksSight: true },

  // === PATIO CENTRAL INTERIOR ===
  // Central Watchtower 4 legs (so players can duck under the watchtower deck!)
  { id: 'wt_leg_nw', x: -2.4, z: -2.4, w: 0.9, d: 0.9, h: 7.5, kind: 'tower_leg' },
  { id: 'wt_leg_ne', x: 2.4, z: -2.4, w: 0.9, d: 0.9, h: 7.5, kind: 'tower_leg' },
  { id: 'wt_leg_sw', x: -2.4, z: 2.4, w: 0.9, d: 0.9, h: 7.5, kind: 'tower_leg' },
  { id: 'wt_leg_se', x: 2.4, z: 2.4, w: 0.9, d: 0.9, h: 7.5, kind: 'tower_leg' },

  // Tactical concrete barriers, barrels & tall hiding crates in Patio
  { id: 'patio_bar_nw', x: -9.5, z: -6.5, w: 4.0, d: 1.2, h: 1.6, kind: 'barrier', blocksSight: true },
  { id: 'patio_bar_ne', x: 9.5, z: -6.5, w: 4.0, d: 1.2, h: 1.6, kind: 'barrier', blocksSight: true },
  { id: 'patio_bar_sw', x: -9.5, z: 6.5, w: 4.0, d: 1.2, h: 1.6, kind: 'barrier', blocksSight: true },
  { id: 'patio_bar_se', x: 9.5, z: 6.5, w: 4.0, d: 1.2, h: 1.6, kind: 'barrier', blocksSight: true },
  { id: 'patio_crate_w', x: -11, z: 0, w: 2.4, d: 2.4, h: 2.3, kind: 'crate', blocksSight: true },
  { id: 'patio_crate_e', x: 11, z: 0, w: 2.4, d: 2.4, h: 2.3, kind: 'crate', blocksSight: true },
  { id: 'patio_barrel_nw', x: -5.8, z: -11.2, w: 1.7, d: 1.7, h: 1.8, kind: 'barrel', blocksSight: true },
  { id: 'patio_barrel_ne', x: 5.8, z: -11.2, w: 1.7, d: 1.7, h: 1.8, kind: 'barrel', blocksSight: true },
  { id: 'patio_barrel_sw', x: -6.2, z: 11.2, w: 1.7, d: 1.7, h: 1.8, kind: 'barrel', blocksSight: true },
  { id: 'patio_barrel_se', x: 6.2, z: 11.2, w: 1.7, d: 1.7, h: 1.8, kind: 'barrel', blocksSight: true },

  // === COMEDOR (West Wing) ===
  { id: 'com_table_1', x: -26.5, z: -7.5, w: 6.0, d: 2.0, h: 1.15, kind: 'table' },
  { id: 'com_table_2', x: -26.5, z: 0, w: 6.0, d: 2.0, h: 1.15, kind: 'table' },
  { id: 'com_table_3', x: -26.5, z: 7.5, w: 6.0, d: 2.0, h: 1.15, kind: 'table' },
  { id: 'com_kitchen', x: -37.2, z: 0, w: 2.6, d: 14, h: 1.6, kind: 'console', blocksSight: true },
  { id: 'com_locker_n', x: -33.5, z: -12, w: 3.0, d: 1.5, h: 2.7, kind: 'locker', blocksSight: true },
  { id: 'com_locker_s', x: -33.5, z: 12, w: 3.0, d: 1.5, h: 2.7, kind: 'locker', blocksSight: true },
  { id: 'com_barrel_w', x: -22.5, z: 12.2, w: 1.8, d: 1.8, h: 1.9, kind: 'barrel', blocksSight: true },

  // === TALLER Y LAVANDERÍA (East Wing) ===
  { id: 'tal_mach_1', x: 36.2, z: -8.5, w: 3.4, d: 3.2, h: 2.5, kind: 'machine', blocksSight: true },
  { id: 'tal_mach_2', x: 36.2, z: 0, w: 3.4, d: 3.2, h: 2.5, kind: 'machine', blocksSight: true },
  { id: 'tal_mach_3', x: 36.2, z: 8.5, w: 3.4, d: 3.2, h: 2.5, kind: 'machine', blocksSight: true },
  { id: 'tal_crate_1', x: 26, z: -6, w: 2.6, d: 2.6, h: 2.3, kind: 'crate', blocksSight: true },
  { id: 'tal_crate_2', x: 28, z: 5, w: 2.8, d: 2.8, h: 2.6, kind: 'crate', blocksSight: true },
  { id: 'tal_crate_3', x: 24.5, z: 6.5, w: 2.0, d: 2.0, h: 1.8, kind: 'crate', blocksSight: true },
  { id: 'tal_locker_1', x: 31.2, z: -13.2, w: 3.2, d: 1.4, h: 2.7, kind: 'locker', blocksSight: true },
  { id: 'tal_barrel_1', x: 22.8, z: -12.2, w: 1.8, d: 1.8, h: 1.9, kind: 'barrel', blocksSight: true },
  { id: 'tal_barrel_2', x: 22.8, z: 12.2, w: 1.8, d: 1.8, h: 1.9, kind: 'barrel', blocksSight: true },

  // === ALA DE SEGURIDAD (North Wing) ===
  { id: 'seg_console', x: 0, z: -26.5, w: 8.5, d: 2.6, h: 1.6, kind: 'console', blocksSight: true },
  { id: 'seg_pillar_l1', x: -15, z: -24, w: 2.2, d: 2.2, h: 5.5, kind: 'pillar', blocksSight: true },
  { id: 'seg_pillar_r1', x: 15, z: -24, w: 2.2, d: 2.2, h: 5.5, kind: 'pillar', blocksSight: true },
  { id: 'seg_bar_l', x: -19, z: -31, w: 4.5, d: 1.2, h: 1.6, kind: 'barrier', blocksSight: true },
  { id: 'seg_bar_r', x: 19, z: -31, w: 4.5, d: 1.2, h: 1.6, kind: 'barrier', blocksSight: true },
  { id: 'seg_locker_l', x: -27, z: -26, w: 1.8, d: 3.4, h: 2.8, kind: 'locker', blocksSight: true },
  { id: 'seg_locker_r', x: 27, z: -26, w: 1.8, d: 3.4, h: 2.8, kind: 'locker', blocksSight: true },
  { id: 'seg_crate_l', x: -8.5, z: -20.5, w: 2.2, d: 2.2, h: 2.2, kind: 'crate', blocksSight: true },
  { id: 'seg_crate_r', x: 8.5, z: -20.5, w: 2.2, d: 2.2, h: 2.2, kind: 'crate', blocksSight: true },
];

export const ROOM_OBJECTIVES: RoomObjectiveDef[] = [
  {
    id: 'obj_celdas',
    zoneId: 'celdas',
    title: 'Plano de celdas',
    clueText: 'Pista 1: La Llave Única la porta el Comandante de policía.',
    x: -17,
    z: 29,
    rewardCoins: 20,
  },
  {
    id: 'obj_patio',
    zoneId: 'patio',
    title: 'Caja de focos',
    clueText: 'Pista 2: Solo el último policía vivo deja caer la Llave Única.',
    x: 0,
    z: -4.2,
    rewardCoins: 20,
  },
  {
    id: 'obj_comedor',
    zoneId: 'comedor',
    title: 'Radio de cocina',
    clueText: 'Pista 3: Agáchate (C / Abajo) detrás de taquillas para ocultarte.',
    x: -34.2,
    z: 0,
    rewardCoins: 20,
  },
  {
    id: 'obj_taller',
    zoneId: 'taller',
    title: 'Generador eléctrico',
    clueText: 'Pista 4: Usa Cortador Láser (1) o EMP (E) para cruzar sin morir.',
    x: 33,
    z: -4.5,
    rewardCoins: 25,
  },
  {
    id: 'obj_seguridad',
    zoneId: 'seguridad',
    title: 'Terminal de seguridad',
    clueText: 'Pista 5: ¡Rastreador activo! Mira en la esquina superior la zona exacta de la llave.',
    x: 0,
    z: -28.8,
    rewardCoins: 30,
  },
];

export const INITIAL_LASERS: LaserGate[] = [
  // Central gate from Patio to Seguridad
  {
    id: 'laser_seg_center',
    x: 0,
    z: -16,
    w: 8.0,
    d: 0.45,
    axis: 'x',
    cyclePeriod: 7.0,
    onDuration: 3.1,
    phaseOffset: 0,
    active: true,
    disabledUntil: 0,
  },
  // West flank into Seguridad
  {
    id: 'laser_seg_west',
    x: -25,
    z: -16,
    w: 6.0,
    d: 0.45,
    axis: 'x',
    cyclePeriod: 6.8,
    onDuration: 2.9,
    phaseOffset: 2.2,
    active: false,
    disabledUntil: 0,
  },
  // East flank into Seguridad
  {
    id: 'laser_seg_east',
    x: 25,
    z: -16,
    w: 6.0,
    d: 0.45,
    axis: 'x',
    cyclePeriod: 6.8,
    onDuration: 2.9,
    phaseOffset: 4.4,
    active: false,
    disabledUntil: 0,
  },
  // South courtyard entrance from Celdas
  {
    id: 'laser_patio_south',
    x: 0,
    z: 16,
    w: 8.0,
    d: 0.45,
    axis: 'x',
    cyclePeriod: 8.0,
    onDuration: 2.5,
    phaseOffset: 1.0,
    active: false,
    disabledUntil: 0,
  },
  // Comedor North doorway (Z-axis)
  {
    id: 'laser_com_n',
    x: -18,
    z: -7,
    w: 0.45,
    d: 6.0,
    axis: 'z',
    cyclePeriod: 7.5,
    onDuration: 2.7,
    phaseOffset: 3.1,
    active: false,
    disabledUntil: 0,
  },
  // Comedor South doorway (Z-axis)
  {
    id: 'laser_com_s',
    x: -18,
    z: 7,
    w: 0.45,
    d: 6.0,
    axis: 'z',
    cyclePeriod: 7.5,
    onDuration: 2.7,
    phaseOffset: 0.6,
    active: false,
    disabledUntil: 0,
  },
  // Taller North doorway (Z-axis)
  {
    id: 'laser_tal_n',
    x: 18,
    z: -7,
    w: 0.45,
    d: 6.0,
    axis: 'z',
    cyclePeriod: 7.2,
    onDuration: 2.6,
    phaseOffset: 2.0,
    active: false,
    disabledUntil: 0,
  },
  // Taller South doorway (Z-axis)
  {
    id: 'laser_tal_s',
    x: 18,
    z: 7,
    w: 0.45,
    d: 6.0,
    axis: 'z',
    cyclePeriod: 7.2,
    onDuration: 2.6,
    phaseOffset: 5.0,
    active: false,
    disabledUntil: 0,
  },
];

export const HAZARD_WIRES: HazardWire[] = [
  { id: 'wire_patio_w', x: -14.5, z: -11.5, w: 4.0, d: 1.8 },
  { id: 'wire_patio_e', x: 14.5, z: 11.5, w: 4.0, d: 1.8 },
  { id: 'wire_taller', x: 31.5, z: -1, w: 2.6, d: 4.8 },
  { id: 'wire_seg_l', x: -9.5, z: -31, w: 4.5, d: 1.8 },
  { id: 'wire_seg_r', x: 9.5, z: -31, w: 4.5, d: 1.8 },
];

export const SEARCHLIGHTS: SearchlightDef[] = [
  {
    id: 'light_1',
    originX: 0,
    originZ: 0,
    radius: 3.8,
    sweepDist: 10.5,
    speed: 0.55,
    phase: 0,
    spotX: 10.5,
    spotZ: 0,
  },
  {
    id: 'light_2',
    originX: 0,
    originZ: 0,
    radius: 3.8,
    sweepDist: 10.5,
    speed: 0.55,
    phase: Math.PI,
    spotX: -10.5,
    spotZ: 0,
  },
];

export const COIN_SPAWNS: { id: string; x: number; z: number; value: number }[] = [
  // Celdas
  { id: 'c_cel_1', x: -11, z: 21, value: 15 },
  { id: 'c_cel_2', x: 11, z: 21, value: 15 },
  { id: 'c_cel_3', x: -13, z: 37, value: 15 },
  { id: 'c_cel_4', x: 13, z: 37, value: 15 },
  { id: 'c_cel_5', x: 0, z: 34, value: 20 },
  // Patio
  { id: 'c_pat_1', x: 0, z: 0, value: 25 },
  { id: 'c_pat_2', x: -6, z: -11, value: 15 },
  { id: 'c_pat_3', x: 6, z: -11, value: 15 },
  { id: 'c_pat_4', x: -6, z: 11, value: 15 },
  { id: 'c_pat_5', x: 6, z: 11, value: 15 },
  { id: 'c_pat_6', x: -14, z: 0, value: 20 },
  { id: 'c_pat_7', x: 14, z: 0, value: 20 },
  // Comedor
  { id: 'c_com_1', x: -32, z: -11, value: 20 },
  { id: 'c_com_2', x: -32, z: 11, value: 20 },
  { id: 'c_com_3', x: -32, z: 0, value: 25 },
  { id: 'c_com_4', x: -22, z: -4, value: 15 },
  // Taller
  { id: 'c_tal_1', x: 31.5, z: -10, value: 20 },
  { id: 'c_tal_2', x: 31.5, z: 10, value: 20 },
  { id: 'c_tal_3', x: 31.5, z: 0, value: 30 }, // near barbed wire risk/reward!
  { id: 'c_tal_4', x: 22.5, z: -11, value: 15 },
  // Seguridad
  { id: 'c_seg_1', x: -11, z: -21, value: 25 },
  { id: 'c_seg_2', x: 11, z: -21, value: 25 },
  { id: 'c_seg_3', x: -24, z: -28, value: 25 },
  { id: 'c_seg_4', x: 24, z: -28, value: 25 },
  { id: 'c_seg_5', x: 0, z: -32, value: 30 },
];

export const PRISONER_SPAWNS = [
  { x: -10, z: 30 },
  { x: 10, z: 30 },
  { x: -6, z: 36 },
  { x: 6, z: 36 },
  { x: -14, z: 21 },
  { x: 14, z: 21 },
];

export const POLICE_SPAWNS = [
  { x: 0, z: -20 },   // Commander / key guard near Seguridad
  { x: -9, z: -1 },   // Patio West patrol
  { x: 9, z: -1 },    // Patio East patrol
  { x: -28, z: -12 }, // Comedor patrol
  { x: 28, z: 11 },   // Taller patrol
];

export const POLICE_PATROL_WAYPOINTS: { x: number; z: number }[][] = [
  // Bot 0 (Commander): Seguridad & North Patio
  [
    { x: 0, z: -21 },
    { x: -10, z: -29 },
    { x: 0, z: -32 },
    { x: 10, z: -29 },
    { x: 0, z: -20 },
  ],
  // Bot 1: Patio West & Comedor
  [
    { x: -10, z: -10 },
    { x: -21, z: -7 },
    { x: -32, z: 4 },
    { x: -21, z: 7 },
    { x: -8, z: 10 },
  ],
  // Bot 2: Patio East & Taller
  [
    { x: 10, z: -10 },
    { x: 22, z: -7 },
    { x: 31, z: 10 },
    { x: 22, z: 7 },
    { x: 8, z: 10 },
  ],
  // Bot 3: Celdas North & Patio South
  [
    { x: -10, z: 11 },
    { x: 0, z: 20 },
    { x: 10, z: 20 },
    { x: 10, z: 11 },
    { x: 0, z: 8 },
  ],
  // Bot 4: Seguridad Flanks & North Exit Guard
  [
    { x: -24, z: -28 },
    { x: -10, z: -29 },
    { x: 0, z: -32 },
    { x: 10, z: -29 },
    { x: 24, z: -28 },
  ],
];

export function getZoneAt(x: number, z: number): ZoneId | null {
  for (const zone of ZONES) {
    if (
      x >= zone.x - zone.w / 2 &&
      x <= zone.x + zone.w / 2 &&
      z >= zone.z - zone.d / 2 &&
      z <= zone.z + zone.d / 2
    ) {
      return zone.id;
    }
  }
  return null;
}

/**
 * Resolves circle vs AABB collision against all static prison obstacles and map bounds.
 * Mutates and returns `{ x, z }`.
 */
export function resolveCollisions(
  x: number,
  z: number,
  radius: number = PLAYER_RADIUS,
  gateOpen: boolean = false
): { x: number; z: number } {
  let nx = Math.max(MAP_BOUNDS.minX + radius, Math.min(MAP_BOUNDS.maxX - radius, x));
  let nz = Math.max(MAP_BOUNDS.minZ + radius, Math.min(MAP_BOUNDS.maxZ - radius, z));

  // Locked exit gate acts as a barrier at z = -37.2 unless opened
  const gateBarrier: Obstacle | null = gateOpen
    ? null
    : { id: 'exit_gate_solid', x: 0, z: -37.2, w: 10.4, d: 0.9, h: 6.5, kind: 'bars' };

  const count = gateBarrier ? OBSTACLES.length + 1 : OBSTACLES.length;

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < count; i++) {
      const ob = i < OBSTACLES.length ? OBSTACLES[i] : gateBarrier!;
      const halfW = ob.w / 2;
      const halfD = ob.d / 2;
      const closestX = Math.max(ob.x - halfW, Math.min(nx, ob.x + halfW));
      const closestZ = Math.max(ob.z - halfD, Math.min(nz, ob.z + halfD));
      const dx = nx - closestX;
      const dz = nz - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        if (distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const overlap = radius - dist;
          nx += (dx / dist) * overlap;
          nz += (dz / dist) * overlap;
        } else {
          // Inside box: push out along minimum penetration axis
          const penLeft = Math.abs(nx - (ob.x - halfW));
          const penRight = Math.abs(ob.x + halfW - nx);
          const penTop = Math.abs(nz - (ob.z - halfD));
          const penBottom = Math.abs(ob.z + halfD - nz);
          const minPen = Math.min(penLeft, penRight, penTop, penBottom);
          if (minPen === penLeft) nx = ob.x - halfW - radius;
          else if (minPen === penRight) nx = ob.x + halfW + radius;
          else if (minPen === penTop) nz = ob.z - halfD - radius;
          else nz = ob.z + halfD + radius;
        }
      }
    }
  }

  return { x: nx, z: nz };
}

export function isInsideHazardWire(x: number, z: number): boolean {
  for (const w of HAZARD_WIRES) {
    if (x >= w.x - w.w / 2 && x <= w.x + w.w / 2 && z >= w.z - w.d / 2 && z <= w.z + w.d / 2) {
      return true;
    }
  }
  return false;
}

/**
 * Checks whether a straight line from (x1, z1) to (x2, z2) is unobstructed by solid walls.
 * Prevents police AI from seeing prisoners through concrete walls.
 */
export function hasLineOfSight(x1: number, z1: number, x2: number, z2: number): boolean {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.5) return true;
  const steps = Math.max(4, Math.ceil(dist / 0.85));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const px = x1 + dx * t;
    const pz = z1 + dz * t;
    for (const ob of OBSTACLES) {
      if (!ob.blocksSight) continue;
      if (
        px >= ob.x - ob.w / 2 &&
        px <= ob.x + ob.w / 2 &&
        pz >= ob.z - ob.d / 2 &&
        pz <= ob.z + ob.d / 2
      ) {
        return false;
      }
    }
  }
  return true;
}
