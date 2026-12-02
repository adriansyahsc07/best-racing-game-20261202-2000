// Keyboard (and click-to-start) input for Sunset Ridge Grand Prix.
//
// Arrow keys or WASD steer and drive, Space fires the nitro, P pauses, R
// restarts a finished race, M mutes, Enter starts from the title screen.
// Keys are tracked as a held set plus one-shot "pressed" edges, so the game
// loop reads smooth steering and the menus read single taps.

const HELD_KEYS = new Set();
const PRESSED_KEYS = new Set();

const CODE_ALIASES = {
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  Space: 'nitro',
  KeyP: 'pause',
  KeyR: 'restart',
  KeyM: 'mute',
  Enter: 'start',
  NumpadEnter: 'start',
};

/** Install the listeners once; call before the game loop starts. */
export function installInput(onFirstGesture) {
  let gestured = false;
  const gesture = () => {
    if (gestured) return;
    gestured = true;
    if (onFirstGesture) onFirstGesture();
  };
  window.addEventListener('keydown', (event) => {
    gesture();
    const action = CODE_ALIASES[event.code];
    if (!action) return;
    if (event.code === 'Space' || event.code.startsWith('Arrow')) event.preventDefault();
    if (!event.repeat) PRESSED_KEYS.add(action);
    HELD_KEYS.add(action);
  });
  window.addEventListener('keyup', (event) => {
    const action = CODE_ALIASES[event.code];
    if (action) HELD_KEYS.delete(action);
  });
  window.addEventListener('blur', () => HELD_KEYS.clear());
  window.addEventListener('pointerdown', gesture);
}

/** True while the action's key is held down. */
export function held(action) {
  return HELD_KEYS.has(action);
}

/** True once, on the frame after the key went down; then cleared. */
export function pressed(action) {
  return PRESSED_KEYS.has(action);
}

/** Clear the one-shot edges; call at the end of every game-loop frame. */
export function endFrame() {
  PRESSED_KEYS.clear();
}
