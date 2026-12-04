// Keyboard and pointer input. Held keys steer, thrust, scan and harvest; one-shot
// presses (confirm, pause, dock, warp, shield) are queued as bit flags and taken
// once by the loop, so a press between two frames is never lost and never counted
// twice. The mouse position is tracked for clickable panels.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_INTERACT = 4;
export const ACTION_WARP = 8;
export const ACTION_SHIELD = 16;

const TURN_LEFT = new Set(['ArrowLeft', 'KeyA']);
const TURN_RIGHT = new Set(['ArrowRight', 'KeyD']);
const THRUST = new Set(['ArrowUp', 'KeyW']);
const SCAN = new Set(['KeyQ']);
const INTERACT = new Set(['KeyE']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const WARP = new Set(['KeyF']);
const SHIELD = new Set(['ShiftLeft', 'ShiftRight']);

export function createInput(target) {
  const heldKeys = new Set();
  let actions = 0;
  let click = null;
  const mouse = { x: 0, y: 0 };

  function press(code) {
    if (CONFIRM.has(code)) {
      actions |= ACTION_CONFIRM;
      return true;
    }
    if (PAUSE.has(code)) {
      actions |= ACTION_PAUSE;
      return true;
    }
    if (INTERACT.has(code)) {
      actions |= ACTION_INTERACT;
      return true;
    }
    if (WARP.has(code)) {
      actions |= ACTION_WARP;
      return true;
    }
    if (SHIELD.has(code)) {
      actions |= ACTION_SHIELD;
      return true;
    }
    return false;
  }

  window.addEventListener('keydown', (event) => {
    if (event.repeat) {
      if (THRUST.has(event.code) || TURN_LEFT.has(event.code) || TURN_RIGHT.has(event.code) || SCAN.has(event.code) || INTERACT.has(event.code)) event.preventDefault();
      return;
    }
    heldKeys.add(event.code);
    if (press(event.code) || THRUST.has(event.code) || TURN_LEFT.has(event.code) || TURN_RIGHT.has(event.code) || SCAN.has(event.code) || INTERACT.has(event.code)) {
      event.preventDefault();
    }
  });
  window.addEventListener('keyup', (event) => {
    heldKeys.delete(event.code);
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    heldKeys.clear();
  });
  target.addEventListener('pointerdown', (event) => {
    actions |= ACTION_CONFIRM;
    click = { x: event.clientX, y: event.clientY };
  });
  target.addEventListener('pointermove', (event) => {
    mouse.x = event.clientX;
    mouse.y = event.clientY;
  });

  const anyHeld = (set) => {
    for (const code of set) if (heldKeys.has(code)) return true;
    return false;
  };

  return {
    /** -1 for left, 1 for right, 0 for neither or both. */
    turn() {
      return (anyHeld(TURN_RIGHT) ? 1 : 0) - (anyHeld(TURN_LEFT) ? 1 : 0);
    },
    held() {
      return {
        turn: this.turn(),
        thrust: anyHeld(THRUST),
        scan: anyHeld(SCAN),
        interact: anyHeld(INTERACT),
      };
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** The last pointer click since the last call, in client pixels, or null. */
    takeClick() {
      const taken = click;
      click = null;
      return taken;
    },
    mouse,
  };
}
