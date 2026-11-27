// SKYLINE RUNNER — a pseudo-3D chase-view flight game. Every tuning number and
// colour in one place. The playfield is a fixed 1280x720 logical area; the
// renderer scales it to the window, so no rule below depends on screen size.
// World units are metres: x is lateral, alt is height above the ground, z is
// distance flown forward. The camera chases the aircraft from behind.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Flight model. */
export const PLANE = {
  /** Lateral corridor the aircraft is expected to stay in (mountains spawn wider). */
  corridor: 420,
  /** Cruise speed at level 1, m/s; grows with level. */
  speedBase: 95,
  speedPerLevel: 9,
  speedMax: 185,
  /** Take-off roll: speed ramps from 0; below this the aircraft cannot climb. */
  liftSpeed: 55,
  /** Bank limits and rates (degrees). */
  bankMax: 38,
  bankRate: 95,
  bankReturn: 70,
  /** Heading changes with bank: degrees of heading per degree of bank per second. */
  turnPerBank: 0.85,
  /** Heading is clamped; beyond it the aircraft just slides sideways. */
  headingMax: 42,
  /** Pitch limits and rates (degrees). */
  pitchMaxUp: 16,
  pitchMaxDown: -13,
  pitchRate: 55,
  pitchReturn: 45,
  /** Climb rate is pitch * speed * this factor (m/s per degree of pitch at speed 1). */
  climbFactor: 0.42,
  /** Ceiling and floor. */
  ceiling: 880,
  ground: 0,
  /** Seconds of invulnerability after a crash respawn. */
  invulnerable: 2.5,
};

export const LIVES = 3;
export const TIME_START = 90;
export const TIME_PER_RING = 3;
export const TIME_MAX = 99;

/** Rings: a ring every RING_GAP metres of z, at a random lateral offset and altitude. */
export const RING = {
  firstZ: 1250,
  gapMin: 700,
  gapMax: 1150,
  xRange: 300,
  altMin: 70,
  altMax: 620,
  radius: 30,
  points: 100,
};

/** Mountains: spawned ahead of the aircraft, a hazard when the aircraft is below their peak. */
export const MOUNTAIN = {
  spawnAhead: 2600,
  gapMin: 380,
  gapMax: 720,
  xRange: 560,
  heightMin: 160,
  heightMax: 720,
  radiusMin: 70,
  radiusMax: 190,
};

/** Trees are scenery only (no collision), scattered on the ground. */
export const TREE = {
  spawnAhead: 2400,
  gapMin: 60,
  gapMax: 190,
  xRange: 700,
  heightMin: 10,
  heightMax: 26,
};

/** The runway the aircraft starts on: a strip of tarmac from z=-200 to z=900. */
export const RUNWAY = { x: 0, halfWidth: 26, z0: -200, z1: 900 };

/** Level length in seconds; speed grows one level per LEVEL.seconds of flight. */
export const LEVEL = { seconds: 22, max: 8 };

/** How many rings / mountains / trees can exist at once; pools are allocated once, at boot. */
export const POOL_RINGS = 8;
export const POOL_MOUNTAINS = 24;
export const POOL_TREES = 90;

/** The camera sits this far behind the aircraft and this high above it. */
export const CAMERA = { behind: 46, above: 7, focal: 520 };

export const PALETTE = {
  backdrop: '#0b1020',
  skyTop: '#2f6fb2',
  skyMid: '#7fb2dd',
  skyLow: '#cfe4f2',
  sun: '#fff3c4',
  cloud: '#ffffff',
  groundNear: '#5d8a4a',
  groundFar: '#7fae62',
  fieldA: '#6f9a52',
  fieldB: '#597f43',
  fieldC: '#8aa860',
  river: '#3f8fd0',
  runway: '#3a3f47',
  runwayMark: '#f2f2e6',
  mountain: '#5b6a7d',
  mountainSnow: '#eef3f7',
  mountainFar: '#7d8ea3',
  tree: '#2f6b2f',
  treeTrunk: '#6b4a2f',
  ring: '#ffb02e',
  ringGlow: '#ffe9a8',
  planeBody: '#dfe6ee',
  planeDark: '#5a6b7d',
  planeAccent: '#e5534b',
  planeGlass: '#1d3a5f',
  flame: '#ff9a3c',
  panel: '#141a26',
  panelEdge: '#2c3648',
  hud: '#eef1f5',
  hudDim: '#9fb2c8',
  warn: '#ffb02e',
  danger: '#ff5a4b',
  good: '#7be495',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'skyline-runner.best';
