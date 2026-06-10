// Keyboard/mouse input with edge detection for dash and melee.

export function createInput(canvas) {
  const held = new Set();
  let dashEdge = false;
  let meleeEdge = false;
  let fireHeld = false;
  let enabled = false;

  const onKeyDown = (event) => {
    if (!enabled || event.repeat) return;
    held.add(event.code);
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') dashEdge = true;
    if (event.code === 'KeyE') meleeEdge = true;
    if (event.code === 'Space') event.preventDefault();
  };
  const onKeyUp = (event) => held.delete(event.code);
  const onMouseDown = (event) => {
    if (!enabled) return;
    if (event.button === 0) fireHeld = true;
    if (event.button === 2) meleeEdge = true;
  };
  const onMouseUp = (event) => {
    if (event.button === 0) fireHeld = false;
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  window.addEventListener('blur', () => { held.clear(); fireHeld = false; });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    setEnabled(value) {
      enabled = value;
      if (!value) { held.clear(); fireHeld = false; dashEdge = false; meleeEdge = false; }
    },
    // Returns raw screen-space movement; the game rotates it into world space.
    snapshot() {
      const moveX = (held.has('KeyD') ? 1 : 0) - (held.has('KeyA') ? 1 : 0);
      const moveZ = (held.has('KeyW') ? 1 : 0) - (held.has('KeyS') ? 1 : 0);
      const snapshot = {
        moveX,
        moveZ,
        ascend: held.has('Space'),
        dash: dashEdge,
        melee: meleeEdge,
        fire: fireHeld,
      };
      dashEdge = false;
      meleeEdge = false;
      return snapshot;
    },
  };
}
