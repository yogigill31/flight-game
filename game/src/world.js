// The game's rules and state, with no drawing and no browser in it: the aircraft,
// its rings, mountains and trees, spawning, collisions, score, lives, level and
// the countdown. step() advances one fixed step and returns what happened as bit
// flags, so the caller can react without the world knowing about screens or
// sound. Nothing here allocates after createWorld returns.
import {
  CAMERA, LEVEL, LIVES, MOUNTAIN, PLANE, POOL_MOUNTAINS, POOL_RINGS, POOL_TREES,
  RING, RUNWAY, TIME_MAX, TIME_PER_RING, TIME_START, TREE,
} from './config.js';

export const EVENT_HIT = 1;
export const EVENT_RING = 2;
export const EVENT_OVER = 4;

const DEG = Math.PI / 180;

export function createWorld(random) {
  const plane = {
    x: 0, alt: 2, z: 0, speed: 0, heading: 0, bank: 0, pitch: 0,
    invulnerable: 0, airborne: false,
  };
  const rings = [];
  for (let index = 0; index < POOL_RINGS; index += 1) {
    rings.push({ active: false, x: 0, alt: 0, z: 0, radius: RING.radius, passed: false });
  }
  const mountains = [];
  for (let index = 0; index < POOL_MOUNTAINS; index += 1) {
    mountains.push({ active: false, x: 0, z: 0, height: 0, radius: 0 });
  }
  const trees = [];
  for (let index = 0; index < POOL_TREES; index += 1) {
    trees.push({ active: false, x: 0, z: 0, height: 0 });
  }
  const state = {
    plane, rings, mountains, trees,
    score: 0, ringsCollected: 0, lives: LIVES, level: 1,
    elapsed: 0, timeLeft: TIME_START, nextRingZ: RING.firstZ,
    nextMountainZ: 900, nextTreeZ: 300, over: false,
  };

  function reset() {
    plane.x = 0;
    plane.alt = 2;
    plane.z = 0;
    plane.speed = 0;
    plane.heading = 0;
    plane.bank = 0;
    plane.pitch = 0;
    plane.invulnerable = 0;
    plane.airborne = false;
    for (const ring of rings) ring.active = false;
    for (const mountain of mountains) mountain.active = false;
    for (const tree of trees) tree.active = false;
    state.score = 0;
    state.ringsCollected = 0;
    state.lives = LIVES;
    state.level = 1;
    state.elapsed = 0;
    state.timeLeft = TIME_START;
    state.nextRingZ = RING.firstZ;
    state.nextMountainZ = 900;
    state.nextTreeZ = 300;
    state.over = false;
  }

  function freeRing() {
    for (let index = 0; index < rings.length; index += 1) if (!rings[index].active) return rings[index];
    return null;
  }

  function freeMountain() {
    for (let index = 0; index < mountains.length; index += 1) if (!mountains[index].active) return mountains[index];
    return null;
  }

  function freeTree() {
    for (let index = 0; index < trees.length; index += 1) if (!trees[index].active) return trees[index];
    return null;
  }

  function spawnRing() {
    const ring = freeRing();
    if (ring === null) return;
    ring.active = true;
    ring.passed = false;
    ring.x = (random() * 2 - 1) * RING.xRange;
    // Early rings stay low enough to reach from the take-off climb; the ceiling
    // on ring altitude rises with distance so later rings demand real climbing.
    const altSpan = (RING.altMax - RING.altMin) * Math.min(1, state.nextRingZ / 6000);
    ring.alt = RING.altMin + random() * altSpan;
    ring.z = state.nextRingZ;
    ring.radius = RING.radius;
    state.nextRingZ += RING.gapMin + random() * (RING.gapMax - RING.gapMin);
  }

  function spawnMountain() {
    const mountain = freeMountain();
    if (mountain === null) return;
    mountain.active = true;
    mountain.x = (random() * 2 - 1) * MOUNTAIN.xRange;
    mountain.z = state.nextMountainZ;
    mountain.height = MOUNTAIN.heightMin + random() * (MOUNTAIN.heightMax - MOUNTAIN.heightMin);
    mountain.radius = MOUNTAIN.radiusMin + random() * (MOUNTAIN.radiusMax - MOUNTAIN.radiusMin);
    state.nextMountainZ += MOUNTAIN.gapMin + random() * (MOUNTAIN.gapMax - MOUNTAIN.gapMin);
  }

  function spawnTree() {
    const tree = freeTree();
    if (tree === null) return;
    tree.active = true;
    tree.x = (random() * 2 - 1) * TREE.xRange;
    tree.z = state.nextTreeZ;
    tree.height = TREE.heightMin + random() * (TREE.heightMax - TREE.heightMin);
    state.nextTreeZ += TREE.gapMin + random() * (TREE.gapMax - TREE.gapMin);
  }

  /** The nearest ring still ahead of the aircraft, or null. */
  function nextRing() {
    let best = null;
    for (let index = 0; index < rings.length; index += 1) {
      const ring = rings[index];
      if (!ring.active || ring.passed || ring.z <= plane.z) continue;
      if (best === null || ring.z < best.z) best = ring;
    }
    return best;
  }

  /** The nearest mountain still ahead of the aircraft, or null. */
  function nextMountain() {
    let best = null;
    for (let index = 0; index < mountains.length; index += 1) {
      const mountain = mountains[index];
      if (!mountain.active || mountain.z <= plane.z) continue;
      if (best === null || mountain.z < best.z) best = mountain;
    }
    return best;
  }

  function crash() {
    state.lives -= 1;
    plane.invulnerable = PLANE.invulnerable;
    if (state.lives <= 0) {
      state.over = true;
      return EVENT_HIT | EVENT_OVER;
    }
    // Respawn in the air, centred, wings level, at a safe altitude.
    plane.x = 0;
    plane.alt = 260;
    plane.heading = 0;
    plane.bank = 0;
    plane.pitch = 0;
    plane.speed = Math.max(plane.speed, PLANE.speedBase);
    return EVENT_HIT;
  }

  /**
   * One fixed step. `lateral` is -1..1 (bank left/right), `vertical` is -1..1
   * (pitch down/up). With `harmless` set (the title screen's backdrop) the aircraft
   * taxis down the runway and nothing scores, crashes or ends the run.
   */
  function step(dt, lateral, vertical, harmless) {
    let events = 0;
    const prevZ = plane.z;
    state.elapsed += dt;
    state.level = Math.min(LEVEL.max, 1 + Math.floor(state.elapsed / LEVEL.seconds));

    // Speed: ramp up from the take-off roll toward the level's cruise speed.
    const cruise = Math.min(PLANE.speedMax, PLANE.speedBase + PLANE.speedPerLevel * (state.level - 1));
    plane.speed = Math.min(cruise, plane.speed + 26 * dt);

    // Bank toward the steered bank angle, then back toward level flight.
    const bankTarget = lateral * PLANE.bankMax;
    if (bankTarget !== plane.bank) {
      const rate = lateral === 0 ? PLANE.bankReturn : PLANE.bankRate;
      const move = Math.max(-rate * dt, Math.min(rate * dt, bankTarget - plane.bank));
      plane.bank += move;
    }
    plane.heading = Math.max(-PLANE.headingMax, Math.min(PLANE.headingMax,
      plane.heading + plane.bank * PLANE.turnPerBank * dt));

    // Pitch toward the steered pitch angle, then back toward level flight.
    const pitchTarget = vertical > 0 ? PLANE.pitchMaxUp : vertical < 0 ? PLANE.pitchMaxDown : 0;
    if (pitchTarget !== plane.pitch) {
      const rate = vertical === 0 ? PLANE.pitchReturn : PLANE.pitchRate;
      const move = Math.max(-rate * dt, Math.min(rate * dt, pitchTarget - plane.pitch));
      plane.pitch += move;
    }

    // Forward motion and climb; below lift speed the aircraft stays on the runway.
    plane.z += Math.cos(plane.heading * DEG) * plane.speed * dt;
    plane.x += Math.sin(plane.heading * DEG) * plane.speed * dt;
    plane.x = Math.max(-750, Math.min(750, plane.x));
    if (plane.speed >= PLANE.liftSpeed) {
      plane.alt += Math.sin(plane.pitch * DEG) * plane.speed * dt;
      plane.airborne = true;
    } else {
      plane.alt = 2;
    }
    if (plane.alt > PLANE.ceiling) plane.alt = PLANE.ceiling;
    if (plane.invulnerable > 0) plane.invulnerable = Math.max(0, plane.invulnerable - dt);

    // Spawn what lies ahead.
    while (state.nextRingZ < plane.z + 2200) spawnRing();
    while (state.nextMountainZ < plane.z + MOUNTAIN.spawnAhead) spawnMountain();
    while (state.nextTreeZ < plane.z + TREE.spawnAhead) spawnTree();

    // Rings: crossing a ring's plane inside its circle collects it.
    for (let index = 0; index < rings.length; index += 1) {
      const ring = rings[index];
      if (!ring.active) continue;
      if (ring.z < plane.z - 120) {
        ring.active = false;
        continue;
      }
      if (!ring.passed && prevZ < ring.z && ring.z <= plane.z) {
        ring.passed = true;
        const dx = plane.x - ring.x;
        const dy = plane.alt - ring.alt;
        if (!harmless && dx * dx + dy * dy < ring.radius * ring.radius) {
          state.ringsCollected += 1;
          state.score += RING.points;
          state.timeLeft = Math.min(TIME_MAX, state.timeLeft + TIME_PER_RING);
          events |= EVENT_RING;
        }
      }
    }

    // Mountains: crossing a mountain's plane inside its cone (at this altitude) crashes.
    if (!harmless && plane.invulnerable === 0) {
      for (let index = 0; index < mountains.length; index += 1) {
        const mountain = mountains[index];
        if (!mountain.active) continue;
        if (mountain.z < plane.z - 200) {
          mountain.active = false;
          continue;
        }
        if (prevZ < mountain.z && mountain.z <= plane.z) {
          const cone = mountain.radius * Math.max(0, 1 - plane.alt / mountain.height);
          if (Math.abs(plane.x - mountain.x) < cone) {
            events |= crash();
            break;
          }
        }
      }
    }

    // Trees far behind are freed; the ground itself is the other hazard.
    for (let index = 0; index < trees.length; index += 1) {
      const tree = trees[index];
      if (tree.active && tree.z < plane.z - 120) tree.active = false;
    }
    if (!harmless && plane.airborne && plane.alt <= PLANE.ground && plane.invulnerable === 0) {
      events |= crash();
    }

    // Distance pays a little, and the clock runs down.
    state.score = Math.floor(plane.z / 10) + state.ringsCollected * RING.points;
    if (!harmless) {
      state.timeLeft -= dt;
      if (state.timeLeft <= 0) {
        state.timeLeft = 0;
        state.over = true;
        events |= EVENT_OVER;
      }
    }

    // Title backdrop: loop the taxi back to the runway threshold.
    if (harmless && plane.z > RUNWAY.z1) {
      plane.z = RUNWAY.z0;
      plane.speed = 40;
      plane.x = 0;
      plane.heading = 0;
    }
    return events;
  }

  reset();
  return { state, reset, step, nextRing, nextMountain };
}
