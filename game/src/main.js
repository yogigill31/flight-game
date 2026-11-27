// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The game
// moves between four screens: title, play, paused and game over.
//
// ?seed=N fixes the terrain and ring pattern. ?shot=start|play|ring|end (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets window.__shotReady for a
// screenshot. ?test=core runs the self-checks and sets window.__testResult.
import { BEST_KEY, LIVES, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_HIT, EVENT_OVER, EVENT_RING } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const test = params.get('test');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);

/** A small digest of the world state, for the determinism check and live playtests. */
function digest() {
  const plane = world.state.plane;
  return {
    x: Math.round(plane.x * 100) / 100,
    alt: Math.round(plane.alt * 100) / 100,
    z: Math.round(plane.z * 100) / 100,
    speed: Math.round(plane.speed * 100) / 100,
    score: world.state.score,
    rings: world.state.ringsCollected,
    lives: world.state.lives,
    timeLeft: Math.round(world.state.timeLeft * 100) / 100,
    over: world.state.over,
  };
}

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

/** The self-checks behind ?test=core. Each returns { name, ok, detail }. */
function runTests() {
  const checks = [];
  function check(name, ok, detail) {
    checks.push({ name, ok, detail: String(detail) });
  }

  // 1. Determinism: the same seed and the same inputs give the same world.
  function drive(seedValue, seconds) {
    const w = createWorld(createRandom(seedValue));
    for (let index = 0; index < seconds / STEP; index += 1) {
      w.step(STEP, index % 240 < 120 ? 1 : -1, index % 300 < 150 ? 1 : -1, false);
      if (w.state.over) break;
    }
    const p = w.state.plane;
    return `${p.x.toFixed(4)}|${p.alt.toFixed(4)}|${p.z.toFixed(4)}|${w.state.score}|${w.state.ringsCollected}`;
  }
  const first = drive(7, 30);
  const second = drive(7, 30);
  check('determinism', first === second, first);

  // 2. Take-off: the aircraft lifts off the runway and gets airborne.
  const takeoff = createWorld(createRandom(11));
  for (let index = 0; index < 4 / STEP; index += 1) takeoff.step(STEP, 0, 1, false);
  check('takeoff', takeoff.state.plane.airborne && takeoff.state.plane.alt > 10,
    `alt=${takeoff.state.plane.alt.toFixed(1)} speed=${takeoff.state.plane.speed.toFixed(1)}`);

  // 3. Rings: a competent pilot collects at least one ring in 40 seconds.
  const pilot = createWorld(createRandom(1));
  pilot.state.world = pilot;
  // Reuse the shot autopilot through the staged play scene's logic: steer at the next ring.
  let collected = 0;
  for (let index = 0; index < 40 / STEP; index += 1) {
    const plane = pilot.state.plane;
    const ring = pilot.nextRing();
    let lateral = 0;
    let vertical = 0;
    if (ring !== null) {
      if (ring.x - plane.x > 10) lateral = 1;
      else if (ring.x - plane.x < -10) lateral = -1;
      if (ring.alt - plane.alt > 12) vertical = 1;
      else if (ring.alt - plane.alt < -12) vertical = -1;
    }
    const events = pilot.step(STEP, lateral, vertical, false);
    if (events & EVENT_RING) collected += 1;
    if (events & EVENT_OVER) break;
  }
  check('ring-collect', collected >= 1, `collected=${collected} score=${pilot.state.score}`);

  // 4. Mountains: flying straight into a mountain below its peak is a crash.
  // Step forward first so the mountains ahead have spawned.
  const crashWorld = createWorld(createRandom(3));
  for (let index = 0; index < 2 / STEP; index += 1) crashWorld.step(STEP, 0, 0, true);
  const mountain = crashWorld.nextMountain();
  let hit = false;
  if (mountain !== null) {
    const plane = crashWorld.state.plane;
    plane.x = mountain.x;
    plane.alt = Math.min(120, mountain.height * 0.5);
    plane.z = mountain.z - 60;
    plane.speed = 100;
    plane.airborne = true;
    for (let index = 0; index < 3 / STEP; index += 1) {
      if (crashWorld.step(STEP, 0, 0, false) & EVENT_HIT) {
        hit = true;
        break;
      }
    }
  }
  check('mountain-crash', hit, mountain === null ? 'no mountain spawned' : `height=${mountain.height.toFixed(0)}`);

  // 5. The clock: a run ends when the time runs out.
  const clock = createWorld(createRandom(5));
  for (let index = 0; index < 120 / STEP; index += 1) {
    if (clock.step(STEP, 0, 0, false) & EVENT_OVER) break;
  }
  check('timer-ends-run', clock.state.over && clock.state.timeLeft === 0,
    `over=${clock.state.over} timeLeft=${clock.state.timeLeft}`);

  // 6. The staged scenes are all reachable and distinct.
  const scenes = {};
  for (const name of ['start', 'play', 'ring', 'end']) {
    const staged = createWorld(createRandom(1));
    const scene = stageShot(name, staged);
    scenes[name] = `${scene.screen}:${Math.round(staged.state.plane.z)}:${staged.state.score}`;
  }
  check('shots-stage', scenes.start.startsWith('title') && scenes.play.startsWith('play')
    && scenes.ring.startsWith('play') && scenes.end.startsWith('over'),
    JSON.stringify(scenes));

  const failed = checks.filter((c) => !c.ok).length;
  return { pass: checks.length - failed, fail: failed, checks };
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes and each hit.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce(`Playing. ${LIVES} lives, 90 seconds. Fly the rings.`);
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    announce(`Flight over. Score ${world.state.score}. Rings ${world.state.ringsCollected}. Best ${best}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, 0, 0, true);
      return;
    }
    const steer = input.steer();
    const events = world.step(STEP, steer.lateral, steer.vertical, false);
    if (events & EVENT_OVER) endGame();
    else if (events & EVENT_HIT) announce(world.state.lives === 1 ? 'Crash. 1 life left.' : `Crash. ${world.state.lives} lives left.`);
    else if (events & EVENT_RING) announce(`Ring. ${world.state.ringsCollected} rings, +3 seconds.`);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best);
  }

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  // Live-playtest hook: the driver reads state and steers through this.
  window.__skyliner = {
    digest,
    state: world.state,
    start: startGame,
    steer(lateral, vertical, seconds) {
      const steps = Math.round(seconds / STEP);
      for (let index = 0; index < steps; index += 1) {
        world.step(STEP, lateral, vertical, false);
        if (world.state.over) break;
      }
      return digest();
    },
  };

  announce('Skyline Runner. Press Space or click to take off.');
  requestAnimationFrame(frame);
}

if (test === 'core') {
  window.__testResult = runTests();
} else if (shot) {
  runShot(shot);
} else {
  runGame();
}
