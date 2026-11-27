// Drawing only: the world's state and the current screen in, pixels out. The
// 1280x720 playfield is scaled to fit the window and centred, the margin filled
// with the backdrop colour. The world is a pseudo-3D chase view: sky, clouds,
// a striped ground plane, a river, the runway, mountains, trees and target rings
// are projected from world metres, then the aircraft is drawn rear-on in the
// middle, then the HUD and the instrument panel. Text that holds a number is
// rebuilt only when the number changes, so a frame allocates nothing.
import { CAMERA, FIELD, FONT, LIVES, PALETTE, PLANE, RUNWAY } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const DEG = Math.PI / 180;
/** The vanishing line when the aircraft flies level. */
const HORIZON_BASE = 300;
/** Where the aircraft sits on screen (chase view). */
const PLANE_X = 640;
const PLANE_Y = 498;
/** Instrument panel geometry. */
const PANEL = { width: 620, top: 128, line: 34, bottom: 70 };
const LIFE_SIZE = 18;
const LIFE_GAP = 8;

function mulberry32(seed) {
  let a = seed | 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function cachedLabel(prefix) {
  let value = -1;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const scoreLabel = cachedLabel('SCORE ');
  const ringsLabel = cachedLabel('RINGS ');
  const altLabel = cachedLabel('ALT ');
  const spdLabel = cachedLabel('SPD ');
  const hdgLabel = cachedLabel('HDG ');
  const timeLabel = cachedLabel('TIME ');
  const levelLabel = cachedLabel('LVL ');
  const finalLabel = cachedLabel('Score ');
  const ringsFinalLabel = cachedLabel('Rings ');
  const bestLabel = cachedLabel('Best ');

  // Clouds live in screen space and drift with heading and time: cheap parallax.
  const cloudRandom = mulberry32(20261126);
  const clouds = [];
  for (let index = 0; index < 14; index += 1) {
    clouds.push({
      x: cloudRandom() * 1500,
      y: 40 + cloudRandom() * 210,
      w: 70 + cloudRandom() * 130,
      h: 16 + cloudRandom() * 16,
      drift: 4 + cloudRandom() * 8,
    });
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align) {
    if (!fonts.has(size)) fonts.set(size, `${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  /** Project a world point to screen space; null when behind the camera. */
  function project(wx, wy, wz, cam) {
    const dz = wz - cam.z;
    if (dz < 10) return null;
    const scale = CAMERA.focal / dz;
    return {
      x: FIELD.width / 2 + (wx - cam.x) * scale,
      y: cam.horizon + (cam.y - wy) * scale,
      scale,
    };
  }

  function drawSky(state) {
    const plane = state.plane;
    const horizon = HORIZON_BASE + plane.pitch * 5;
    const gradient = context.createLinearGradient(0, 0, 0, horizon);
    gradient.addColorStop(0, PALETTE.skyTop);
    gradient.addColorStop(0.6, PALETTE.skyMid);
    gradient.addColorStop(1, PALETTE.skyLow);
    context.fillStyle = gradient;
    context.fillRect(0, 0, FIELD.width, Math.max(0, horizon + 1));
    // Sun, top right.
    context.fillStyle = PALETTE.sun;
    context.beginPath();
    context.arc(1120, 92, 34, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = 'rgba(255, 243, 196, 0.35)';
    context.beginPath();
    context.arc(1120, 92, 52, 0, Math.PI * 2);
    context.fill();
    // Clouds drift with heading and time.
    context.fillStyle = 'rgba(255, 255, 255, 0.9)';
    for (let index = 0; index < clouds.length; index += 1) {
      const cloud = clouds[index];
      const x = (((cloud.x - plane.heading * 9 - state.elapsed * cloud.drift) % 1500) + 1500) % 1500 - 110;
      context.beginPath();
      context.ellipse(x, cloud.y, cloud.w, cloud.h, 0, 0, Math.PI * 2);
      context.ellipse(x + cloud.w * 0.5, cloud.y + 6, cloud.w * 0.6, cloud.h * 0.7, 0, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawGround(state) {
    const plane = state.plane;
    const cam = {
      x: plane.x * 0.55,
      y: plane.alt + CAMERA.above,
      z: plane.z - CAMERA.behind,
      horizon: HORIZON_BASE + plane.pitch * 5,
    };
    // Ground base.
    context.fillStyle = PALETTE.groundFar;
    context.fillRect(0, cam.horizon, FIELD.width, FIELD.height - cam.horizon);
    // Distance bands: alternating field colours that scroll as the aircraft flies.
    const bandColors = [PALETTE.fieldA, PALETTE.fieldB, PALETTE.fieldC];
    const distances = [2600, 2000, 1550, 1180, 880, 650, 470, 330, 225, 150, 95, 58, 34, 18, 9];
    const bandShift = Math.floor(cam.z / 150);
    for (let index = 0; index < distances.length - 1; index += 1) {
      const yFar = cam.horizon + (cam.y * CAMERA.focal) / distances[index];
      const yNear = cam.horizon + (cam.y * CAMERA.focal) / distances[index + 1];
      if (yFar >= FIELD.height) continue;
      context.fillStyle = bandColors[(index + bandShift) % 3];
      context.fillRect(0, Math.max(cam.horizon, yFar), FIELD.width, Math.min(FIELD.height, yNear) - Math.max(cam.horizon, yFar));
    }
    // Converging field lines.
    context.strokeStyle = 'rgba(0, 0, 0, 0.18)';
    context.lineWidth = 2;
    for (let wx = -600; wx <= 600; wx += 150) {
      const far = project(wx, 0, cam.z + 2500, cam);
      const near = project(wx, 0, cam.z + 14, cam);
      if (far === null || near === null) continue;
      context.beginPath();
      context.moveTo(far.x, far.y);
      context.lineTo(near.x, near.y);
      context.stroke();
    }
    // The river: a meandering blue band across the fields.
    context.fillStyle = PALETTE.river;
    for (let z = Math.floor((cam.z + 60) / 100) * 100; z < cam.z + 2500; z += 100) {
      const centre = 200 + 140 * Math.sin(z * 0.0013);
      const leftFar = project(centre - 28, 0, z, cam);
      const rightFar = project(centre + 28, 0, z, cam);
      const leftNear = project(centre - 28, 0, z + 100, cam);
      const rightNear = project(centre + 28, 0, z + 100, cam);
      if (leftFar === null || rightFar === null || leftNear === null || rightNear === null) continue;
      context.beginPath();
      context.moveTo(leftFar.x, leftFar.y);
      context.lineTo(rightFar.x, rightFar.y);
      context.lineTo(rightNear.x, rightNear.y);
      context.lineTo(leftNear.x, leftNear.y);
      context.closePath();
      context.fill();
    }
    // The runway, when it is in view.
    if (RUNWAY.z1 > cam.z + 10 && RUNWAY.z0 < cam.z + 2600) {
      const zNear = Math.max(RUNWAY.z0, cam.z + 12);
      const zFar = Math.min(RUNWAY.z1, cam.z + 2600);
      const a = project(RUNWAY.x - RUNWAY.halfWidth, 0, zNear, cam);
      const b = project(RUNWAY.x + RUNWAY.halfWidth, 0, zNear, cam);
      const c = project(RUNWAY.x + RUNWAY.halfWidth, 0, zFar, cam);
      const d = project(RUNWAY.x - RUNWAY.halfWidth, 0, zFar, cam);
      if (a !== null && b !== null && c !== null && d !== null) {
        context.fillStyle = PALETTE.runway;
        context.beginPath();
        context.moveTo(a.x, a.y);
        context.lineTo(b.x, b.y);
        context.lineTo(c.x, c.y);
        context.lineTo(d.x, d.y);
        context.closePath();
        context.fill();
        // Centreline dashes.
        context.fillStyle = PALETTE.runwayMark;
        for (let z = Math.floor(zNear / 80) * 80; z < zFar; z += 80) {
          const p1 = project(-3, 0, z, cam);
          const p2 = project(3, 0, z, cam);
          const p3 = project(3, 0, z + 42, cam);
          const p4 = project(-3, 0, z + 42, cam);
          if (p1 === null || p2 === null || p3 === null || p4 === null) continue;
          context.beginPath();
          context.moveTo(p1.x, p1.y);
          context.lineTo(p2.x, p2.y);
          context.lineTo(p3.x, p3.y);
          context.lineTo(p4.x, p4.y);
          context.closePath();
          context.fill();
        }
      }
    }
    return cam;
  }

  /** Far-to-near terrain features: mountains, trees and rings. */
  function drawFeatures(state, cam) {
    const items = [];
    for (let index = 0; index < state.mountains.length; index += 1) {
      const mountain = state.mountains[index];
      if (mountain.active && mountain.z > cam.z + 8) items.push({ z: mountain.z, kind: 0, item: mountain });
    }
    for (let index = 0; index < state.trees.length; index += 1) {
      const tree = state.trees[index];
      if (tree.active && tree.z > cam.z + 8) items.push({ z: tree.z, kind: 1, item: tree });
    }
    for (let index = 0; index < state.rings.length; index += 1) {
      const ring = state.rings[index];
      if (ring.active && !ring.passed && ring.z > cam.z + 8) items.push({ z: ring.z, kind: 2, item: ring });
    }
    items.sort((a, b) => b.z - a.z);
    for (let index = 0; index < items.length; index += 1) {
      const entry = items[index];
      if (entry.kind === 0) drawMountain(entry.item, cam);
      else if (entry.kind === 1) drawTree(entry.item, cam);
      else drawRing(entry.item, cam);
    }
  }

  function drawMountain(mountain, cam) {
    const base = project(mountain.x, 0, mountain.z, cam);
    const peak = project(mountain.x, mountain.height, mountain.z, cam);
    if (base === null || peak === null) return;
    const half = mountain.radius * base.scale;
    const far = mountain.z - cam.z > 1500;
    context.fillStyle = far ? PALETTE.mountainFar : PALETTE.mountain;
    context.beginPath();
    context.moveTo(base.x - half, base.y);
    context.lineTo(peak.x, peak.y);
    context.lineTo(base.x + half, base.y);
    context.closePath();
    context.fill();
    // Snow cap: the top quarter of the cone.
    const capY = peak.y + (base.y - peak.y) * 0.28;
    const capHalf = half * 0.28;
    context.fillStyle = PALETTE.mountainSnow;
    context.beginPath();
    context.moveTo(peak.x - capHalf, capY);
    context.lineTo(peak.x, peak.y);
    context.lineTo(peak.x + capHalf, capY);
    context.closePath();
    context.fill();
  }

  function drawTree(tree, cam) {
    const base = project(tree.x, 0, tree.z, cam);
    const top = project(tree.x, tree.height, tree.z, cam);
    if (base === null || top === null) return;
    const half = Math.max(1.5, tree.height * 0.32 * base.scale);
    context.fillStyle = PALETTE.treeTrunk;
    context.fillRect(base.x - half * 0.14, base.y - (base.y - top.y) * 0.3, half * 0.28, (base.y - top.y) * 0.3);
    context.fillStyle = PALETTE.tree;
    context.beginPath();
    context.moveTo(base.x - half, base.y - (base.y - top.y) * 0.3);
    context.lineTo(top.x, top.y);
    context.lineTo(base.x + half, base.y - (base.y - top.y) * 0.3);
    context.closePath();
    context.fill();
  }

  function drawRing(ring, cam) {
    const centre = project(ring.x, ring.alt, ring.z, cam);
    if (centre === null) return;
    const radius = Math.max(2, ring.radius * centre.scale);
    const dz = ring.z - cam.z;
    context.lineWidth = dz < 500 ? 9 : 6;
    context.strokeStyle = PALETTE.ringGlow;
    context.globalAlpha = 0.45;
    context.beginPath();
    context.ellipse(centre.x, centre.y, radius + 5, radius * 0.92 + 5, 0, 0, Math.PI * 2);
    context.stroke();
    context.globalAlpha = 1;
    context.lineWidth = dz < 500 ? 6 : 4;
    context.strokeStyle = PALETTE.ring;
    context.beginPath();
    context.ellipse(centre.x, centre.y, radius, radius * 0.92, 0, 0, Math.PI * 2);
    context.stroke();
    // Chevrons on the ring point the way in.
    context.fillStyle = PALETTE.ringGlow;
    context.beginPath();
    context.moveTo(centre.x - 8, centre.y - radius * 0.5);
    context.lineTo(centre.x + 8, centre.y - radius * 0.5);
    context.lineTo(centre.x, centre.y - radius * 0.5 + 12);
    context.closePath();
    context.fill();
  }

  /** The aircraft, rear chase view, banked with the turn. */
  function drawPlane(state) {
    const plane = state.plane;
    if (plane.invulnerable > 0 && Math.floor(plane.invulnerable * 10) % 2 === 0) return;
    context.save();
    context.translate(PLANE_X, PLANE_Y);
    context.rotate(-plane.bank * DEG * 0.55);
    // Engine flames (longer at speed).
    const flameLen = 14 + (plane.speed / PLANE.speedMax) * 22;
    context.fillStyle = PALETTE.flame;
    for (const side of [-1, 1]) {
      context.beginPath();
      context.ellipse(side * 15, 56, 7, flameLen / 2 + 6, 0, 0, Math.PI * 2);
      context.fill();
    }
    context.fillStyle = '#ffd27a';
    for (const side of [-1, 1]) {
      context.beginPath();
      context.ellipse(side * 15, 54, 3.5, flameLen / 3 + 3, 0, 0, Math.PI * 2);
      context.fill();
    }
    // Swept wings.
    context.fillStyle = PALETTE.planeDark;
    context.beginPath();
    context.moveTo(-14, -6);
    context.lineTo(-158, 40);
    context.lineTo(-146, 58);
    context.lineTo(-10, 18);
    context.closePath();
    context.fill();
    context.beginPath();
    context.moveTo(14, -6);
    context.lineTo(158, 40);
    context.lineTo(146, 58);
    context.lineTo(10, 18);
    context.closePath();
    context.fill();
    // Wingtip accents.
    context.fillStyle = PALETTE.planeAccent;
    context.beginPath();
    context.moveTo(-158, 40);
    context.lineTo(-146, 58);
    context.lineTo(-136, 54);
    context.lineTo(-146, 38);
    context.closePath();
    context.fill();
    context.beginPath();
    context.moveTo(158, 40);
    context.lineTo(146, 58);
    context.lineTo(136, 54);
    context.lineTo(146, 38);
    context.closePath();
    context.fill();
    // Tailplane.
    context.fillStyle = PALETTE.planeDark;
    context.beginPath();
    context.moveTo(-12, 30);
    context.lineTo(-62, 52);
    context.lineTo(-54, 60);
    context.lineTo(-8, 44);
    context.closePath();
    context.fill();
    context.beginPath();
    context.moveTo(12, 30);
    context.lineTo(62, 52);
    context.lineTo(54, 60);
    context.lineTo(8, 44);
    context.closePath();
    context.fill();
    // Fuselage: narrow nose far away, wide tail near the camera.
    context.fillStyle = PALETTE.planeBody;
    context.beginPath();
    context.moveTo(0, -82);
    context.lineTo(-13, -38);
    context.lineTo(-19, 34);
    context.lineTo(-13, 56);
    context.lineTo(13, 56);
    context.lineTo(19, 34);
    context.lineTo(13, -38);
    context.closePath();
    context.fill();
    // Centre stripe.
    context.fillStyle = PALETTE.planeAccent;
    context.fillRect(-2.5, -60, 5, 104);
    // Canopy.
    context.fillStyle = PALETTE.planeGlass;
    context.beginPath();
    context.ellipse(0, -52, 8, 15, 0, 0, Math.PI * 2);
    context.fill();
    // Vertical stabiliser.
    context.fillStyle = PALETTE.planeDark;
    context.beginPath();
    context.moveTo(-7, -18);
    context.lineTo(0, -62);
    context.lineTo(7, -18);
    context.closePath();
    context.fill();
    context.restore();
  }

  function drawHud(state) {
    const plane = state.plane;
    const altFt = Math.round(plane.alt * 3.28084);
    const spdKt = Math.round(plane.speed * 1.94384);
    const heading = Math.round(((plane.heading % 360) + 360) % 360);
    const minutes = Math.floor(state.timeLeft / 60);
    const seconds = Math.floor(state.timeLeft % 60);
    const timeText = `${minutes}:${String(seconds).padStart(2, '0')}`;
    // A dark strip behind the top HUD: white text is unreadable against white
    // clouds and snowcaps without it.
    context.fillStyle = 'rgba(10, 14, 24, 0.55)';
    context.fillRect(0, 0, FIELD.width, 118);
    context.fillStyle = PALETTE.panelEdge;
    context.fillRect(0, 118, FIELD.width, 2);
    context.textBaseline = 'top';
    text(altLabel(altFt) + ' FT', 24, 18, 26, PALETTE.hud, 'left');
    text(spdLabel(spdKt) + ' KT', 24, 52, 26, PALETTE.hud, 'left');
    text(hdgLabel(String(heading).padStart(3, '0')) + '°', 24, 86, 26, PALETTE.hud, 'left');
    text(scoreLabel(state.score), FIELD.width / 2, 18, 28, PALETTE.hud, 'center');
    text(ringsLabel(state.ringsCollected), FIELD.width / 2, 52, 22, PALETTE.hudDim, 'center');
    const timeColor = state.timeLeft <= 10 ? PALETTE.danger : PALETTE.hud;
    text(timeLabel(timeText), FIELD.width - 24, 18, 28, timeColor, 'right');
    text(levelLabel(state.level), FIELD.width - 24, 52, 22, PALETTE.hudDim, 'right');
    // Lives: little aircraft silhouettes.
    for (let life = 0; life < LIVES; life += 1) {
      const x = FIELD.width - 24 - (LIVES - life) * (LIFE_SIZE + LIFE_GAP) + LIFE_GAP;
      context.fillStyle = life < state.lives ? PALETTE.planeAccent : PALETTE.panelEdge;
      context.beginPath();
      context.moveTo(x + LIFE_SIZE / 2, 92);
      context.lineTo(x + LIFE_SIZE, 92 + LIFE_SIZE);
      context.lineTo(x, 92 + LIFE_SIZE);
      context.closePath();
      context.fill();
    }
    // Warnings.
    if (plane.airborne && plane.alt < 60 && plane.pitch < 0) {
      const blink = Math.floor(state.elapsed * 4) % 2 === 0;
      if (blink) text('PULL UP', FIELD.width / 2, 130, 34, PALETTE.danger, 'center');
    }
    drawInstruments(state);
  }

  /** Bottom instrument panel: attitude, altitude tape, speed tape, compass. */
  function drawInstruments(state) {
    const plane = state.plane;
    const panelY = 612;
    context.fillStyle = 'rgba(20, 26, 38, 0.88)';
    context.fillRect(0, panelY, FIELD.width, FIELD.height - panelY);
    context.fillStyle = PALETTE.panelEdge;
    context.fillRect(0, panelY, FIELD.width, 2);

    // Artificial horizon.
    const ax = 170;
    const ay = panelY + 54;
    const ar = 42;
    context.save();
    context.beginPath();
    context.arc(ax, ay, ar, 0, Math.PI * 2);
    context.clip();
    context.translate(ax, ay);
    context.rotate(-plane.bank * DEG);
    const pitchPx = Math.max(-ar, Math.min(ar, plane.pitch * 1.6));
    context.fillStyle = '#3f8fd0';
    context.fillRect(-ar - 4, -ar - 4 - pitchPx, ar * 2 + 8, ar + 4 + pitchPx);
    context.fillStyle = '#8a6b3d';
    context.fillRect(-ar - 4, pitchPx, ar * 2 + 8, ar + 4 - pitchPx);
    context.strokeStyle = '#ffffff';
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(-ar, pitchPx);
    context.lineTo(ar, pitchPx);
    context.stroke();
    context.restore();
    context.strokeStyle = PALETTE.hudDim;
    context.lineWidth = 2;
    context.beginPath();
    context.arc(ax, ay, ar, 0, Math.PI * 2);
    context.stroke();
    // Fixed wings marker on the attitude indicator.
    context.strokeStyle = PALETTE.hud;
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(ax - 26, ay);
    context.lineTo(ax - 8, ay);
    context.moveTo(ax + 8, ay);
    context.lineTo(ax + 26, ay);
    context.stroke();
    context.beginPath();
    context.arc(ax, ay, 3, 0, Math.PI * 2);
    context.fillStyle = PALETTE.hud;
    context.fill();
    text('ATT', ax, panelY + 8, 13, PALETTE.hudDim, 'center');

    // Altitude tape.
    const altFt = Math.round(plane.alt * 3.28084);
    drawTape(430, panelY, altFt, 500, 'ALT FT', (value) => String(value));
    // Speed tape.
    const spdKt = Math.round(plane.speed * 1.94384);
    drawTape(850, panelY, spdKt, 20, 'SPD KT', (value) => String(value));
    // Compass strip.
    const cx = 640;
    const cy = panelY + 54;
    const heading = ((plane.heading % 360) + 360) % 360;
    context.fillStyle = PALETTE.panelEdge;
    context.fillRect(cx - 150, cy - 26, 300, 52);
    for (let offset = -150; offset <= 150; offset += 15) {
      const deg = Math.round(heading + offset / 5) % 360;
      const norm = ((deg % 360) + 360) % 360;
      const x = cx + offset;
      const major = norm % 30 === 0;
      context.strokeStyle = major ? PALETTE.hud : PALETTE.hudDim;
      context.lineWidth = major ? 2 : 1;
      context.beginPath();
      context.moveTo(x, cy - 24);
      context.lineTo(x, cy - (major ? 8 : 16));
      context.stroke();
      if (major) text(String(norm).padStart(3, '0'), x, cy + 2, 13, PALETTE.hud, 'center');
    }
    context.fillStyle = PALETTE.planeAccent;
    context.beginPath();
    context.moveTo(cx - 7, cy - 26);
    context.lineTo(cx + 7, cy - 26);
    context.lineTo(cx, cy - 14);
    context.closePath();
    context.fill();
    text('HDG', cx, panelY + 8, 13, PALETTE.hudDim, 'center');
  }

  /** A vertical tape gauge: the value scrolls past a fixed centre marker. */
  function drawTape(x, panelY, value, step, label, format) {
    const cy = panelY + 54;
    context.fillStyle = PALETTE.panelEdge;
    context.fillRect(x - 46, cy - 46, 92, 92);
    context.save();
    context.beginPath();
    context.rect(x - 46, cy - 46, 92, 92);
    context.clip();
    const pxPerUnit = 46 / (step * 2);
    const base = Math.floor(value / step) * step;
    for (let mark = base - step * 2; mark <= base + step * 2; mark += step) {
      const y = cy + (value - mark) * pxPerUnit;
      if (y < cy - 46 || y > cy + 46) continue;
      context.strokeStyle = PALETTE.hudDim;
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(x - 46, y);
      context.lineTo(x - 34, y);
      context.stroke();
      // The tape label sits at the top of the box: keep scrolling tick numbers
      // out of its band so the two never print over each other.
      if (y >= cy - 24) text(format(mark), x - 30, y - 7, 13, PALETTE.hudDim, 'left');
    }
    context.restore();
    context.fillStyle = PALETTE.planeAccent;
    context.fillRect(x - 46, cy - 2, 92, 4);
    // A dark chip behind the value so scrolling tick numbers never show through it.
    context.fillStyle = 'rgba(20, 26, 38, 0.92)';
    context.fillRect(x - 30, cy - 34, 60, 22);
    text(format(value), x, cy - 32, 16, PALETTE.hud, 'center');
    text(label, x, panelY + 8, 13, PALETTE.hudDim, 'center');
  }

  function drawPanel(title, lines, prompt) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = 'rgba(20, 26, 38, 0.92)';
    context.fillRect(x, y, PANEL.width, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, PANEL.width, height);
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 78, 46, PALETTE.hud, 'center');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + PANEL.top + index * PANEL.line, 21, PALETTE.hudDim, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 38, 23, PALETTE.ring, 'center');
  }

  const TITLE_LINES = [
    'Fly the rings. Dodge the mountains. Beat the clock.',
    'Steer with ← → or A D, climb and dive with ↑ ↓ or W S.',
    'Mouse: hold and drag to steer. Pause with P.',
    '',
  ];
  const PAUSED_LINES = ['The sky will wait for you.'];
  const OVER_LINES = ['', '', ''];

  /** Paint one frame: the world, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, best) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    // The world rolls gently against the bank.
    context.save();
    context.translate(FIELD.width / 2, FIELD.height / 2);
    context.rotate(-state.plane.bank * DEG * 0.22);
    context.translate(-FIELD.width / 2, -FIELD.height / 2);
    drawSky(state);
    const cam = drawGround(state);
    drawFeatures(state, cam);
    context.restore();
    if (screen !== SCREEN_TITLE) drawPlane(state);
    else drawPlane(state);
    if (screen === SCREEN_TITLE) {
      TITLE_LINES[3] = bestLabel(best);
      drawPanel('SKYLINE RUNNER', TITLE_LINES, 'Press Space or click to take off');
      return;
    }
    drawHud(state);
    if (screen === SCREEN_PAUSED) drawPanel('Paused', PAUSED_LINES, 'Press P to resume');
    else if (screen === SCREEN_OVER) {
      OVER_LINES[0] = finalLabel(state.score);
      OVER_LINES[1] = ringsFinalLabel(state.ringsCollected);
      OVER_LINES[2] = bestLabel(best);
      drawPanel('Flight over', OVER_LINES, 'Press Space or click to fly again');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
