// Keyboard and pointer input. Held keys give steering and pitch; one-shot presses
// (start or restart, pause) are queued as bit flags and taken once by the loop, so
// a press between two frames is never lost and never counted twice. While the
// pointer is held down, its position relative to the canvas centre steers the
// aircraft too (drag left/right to bank, up/down to climb and dive).

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;

const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);

export function createInput(target) {
  let left = false;
  let right = false;
  let up = false;
  let down = false;
  let actions = 0;
  let pointerActive = false;
  let pointerX = 0;
  let pointerY = 0;

  window.addEventListener('keydown', (event) => {
    if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (UP.has(event.code)) up = true;
    else if (DOWN.has(event.code)) down = true;
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (UP.has(event.code)) up = false;
    else if (DOWN.has(event.code)) down = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    left = false;
    right = false;
    up = false;
    down = false;
    pointerActive = false;
  });
  target.addEventListener('pointerdown', (event) => {
    actions |= ACTION_CONFIRM;
    pointerActive = true;
    pointerX = event.clientX;
    pointerY = event.clientY;
  });
  window.addEventListener('pointermove', (event) => {
    if (!pointerActive) return;
    pointerX = event.clientX;
    pointerY = event.clientY;
  });
  window.addEventListener('pointerup', () => {
    pointerActive = false;
  });

  /** Steering as { lateral: -1..1, vertical: -1..1 } (vertical 1 is climb). */
  function steer() {
    let lateral = (right ? 1 : 0) - (left ? 1 : 0);
    let vertical = (up ? 1 : 0) - (down ? 1 : 0);
    if (lateral === 0 && vertical === 0 && pointerActive) {
      const rect = target.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      lateral = Math.max(-1, Math.min(1, (pointerX - cx) / (rect.width * 0.25)));
      vertical = Math.max(-1, Math.min(1, (cy - pointerY) / (rect.height * 0.25)));
    }
    return { lateral, vertical };
  }

  return {
    steer,
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
