// The screenshot scenes behind ?shot=start|play|ring|end. Each one plays the real
// rules forward from a fresh world for a fixed number of steps, steered by an
// autopilot that chases the next ring and climbs over mountains, so the frame is
// what a short game really looks like and the same seed always gives the same
// frame. The end scene's pilot is reckless: it chases rings and ignores the
// mountains, so it is caught out, as a hurried player is.
import { PLANE, STEP } from './config.js';
import { EVENT_OVER } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 5;
const PLAY_SECONDS = 26;
const END_LIMIT_SECONDS = 600;
/** How close, in metres, the ring scene stops before the next ring. */
const RING_STOP = 230;

/**
 * Steering for one step: lateral -1..1 (bank) and vertical -1..1 (pitch, 1 is
 * climb). An intercept controller: it works out the lateral and vertical speed
 * needed to arrive at the ring exactly when the aircraft gets there, turns
 * those into a heading and a pitch, and banks toward the heading with a damped
 * (proportional-derivative) loop, so the aircraft tracks the ring instead of
 * weaving past it. With `reckless` set the pilot ignores mountains entirely.
 */
function autopilot(state, reckless) {
  const plane = state.plane;
  const ring = state.world.nextRing();
  let lateral = 0;
  let vertical = 0;
  if (ring !== null) {
    const timeToRing = Math.max(1, (ring.z - plane.z) / Math.max(1, plane.speed));
    // Lateral speed that closes the gap in exactly the time to the ring.
    const vx = Math.max(-55, Math.min(55, (ring.x - plane.x) / timeToRing));
    const wantHeading = Math.asin(Math.max(-0.9, Math.min(0.9, vx / Math.max(1, plane.speed)))) * 180 / Math.PI;
    lateral = Math.max(-1, Math.min(1, (wantHeading - plane.heading) / 20 - plane.bank / 45));
    // Vertical speed that closes the altitude gap in the same time.
    const vy = Math.max(-14, Math.min(26, (ring.alt - plane.alt) / timeToRing));
    const wantPitch = Math.asin(Math.max(-0.99, Math.min(0.99, vy / Math.max(1, plane.speed)))) * 180 / Math.PI;
    vertical = Math.max(-1, Math.min(1, wantPitch / (wantPitch >= 0 ? 16 : 13)));
  } else {
    // No ring ahead: ease back to the middle of the sky at 320 m.
    const vx = Math.max(-40, Math.min(40, -plane.x / 3));
    const wantHeading = Math.asin(Math.max(-0.9, Math.min(0.9, vx / Math.max(1, plane.speed)))) * 180 / Math.PI;
    lateral = Math.max(-1, Math.min(1, (wantHeading - plane.heading) / 20 - plane.bank / 45));
    const vy = Math.max(-14, Math.min(26, (320 - plane.alt) / 5));
    const wantPitch = Math.asin(Math.max(-0.99, Math.min(0.99, vy / Math.max(1, plane.speed)))) * 180 / Math.PI;
    vertical = Math.max(-1, Math.min(1, wantPitch / (wantPitch >= 0 ? 16 : 13)));
  }
  if (!reckless) {
    // A mountain only matters if the current heading actually carries the
    // aircraft into its cone: project the flight path to the mountain's plane
    // and check the cone radius at this altitude. When it does threaten, climb
    // if still low, else ease around its side — never a full-bank slam.
    const mountain = state.world.nextMountain();
    if (mountain !== null) {
      const ahead = mountain.z - plane.z;
      if (ahead > 0 && ahead < 500) {
        const xAtMountain = plane.x + Math.tan(plane.heading * Math.PI / 180) * ahead;
        const coneAtAlt = mountain.radius * Math.max(0, 1 - plane.alt / mountain.height);
        if (Math.abs(xAtMountain - mountain.x) < coneAtAlt + 25 && plane.alt < mountain.height + 40) {
          if (plane.alt < mountain.height * 0.7) vertical = 1;
          lateral = mountain.x >= plane.x ? -0.6 : 0.6;
        }
      }
    }
    // Never scrape the ground.
    if (plane.airborne && plane.alt < 45) vertical = 1;
    if (plane.alt > 800) vertical = -1;
  }
  return { lateral, vertical };
}

/**
 * Set `world` to the named scene (start, play, ring or end; any other name is
 * start) and return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  const state = world.state;
  // The autopilot needs the world's own helpers; hang them on the state for this call.
  state.world = world;
  if (name !== 'play' && name !== 'ring' && name !== 'end') {
    for (let index = 0; index < START_SECONDS / STEP; index += 1) {
      world.step(STEP, 0, 0, true);
    }
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'ring') {
    for (let index = 0; index < 600 / STEP; index += 1) {
      const steer = autopilot(state, false);
      if (world.step(STEP, steer.lateral, steer.vertical, false) & EVENT_OVER) break;
      const ring = world.nextRing();
      if (ring !== null && ring.z - state.plane.z < RING_STOP) break;
      if (state.plane.z > 9000) break;
    }
    return { screen: SCREEN_PLAY, best: state.score };
  }
  const limit = name === 'end' ? END_LIMIT_SECONDS : PLAY_SECONDS;
  const reckless = name === 'end';
  for (let index = 0; index < limit / STEP; index += 1) {
    const steer = autopilot(state, reckless);
    if (world.step(STEP, steer.lateral, steer.vertical, false) & EVENT_OVER) break;
  }
  const over = state.over;
  return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: state.score };
}
