// input.js — keyboard + mouse for Ember Circuit.
// Keys are read as a held set; edge actions (Enter, P, M) go through a
// queue the main loop drains once per frame. Mouse clicks are reported in
// logical canvas coordinates for menu hit-testing.

export function createInput(canvas, toLogical) {
  const keys = new Set();
  const actions = [];
  const mouse = { x: 0, y: 0, clicked: false, clickX: 0, clickY: 0 };

  const GAME_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'];

  window.addEventListener('keydown', (e) => {
    if (GAME_KEYS.includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'Enter') actions.push('enter');
    if (e.code === 'KeyP') actions.push('pause');
    if (e.code === 'KeyM') actions.push('mute');
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('pointerdown', (e) => {
    const p = toLogical(e.clientX, e.clientY);
    mouse.x = p.x;
    mouse.y = p.y;
    mouse.clicked = true;
    mouse.clickX = p.x;
    mouse.clickY = p.y;
    actions.push('click');
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = toLogical(e.clientX, e.clientY);
    mouse.x = p.x;
    mouse.y = p.y;
  });

  function readPlayerInput() {
    const up = keys.has('ArrowUp') || keys.has('KeyW');
    const down = keys.has('ArrowDown') || keys.has('KeyS');
    const left = keys.has('ArrowLeft') || keys.has('KeyA');
    const right = keys.has('ArrowRight') || keys.has('KeyD');
    return {
      throttle: up ? 1 : 0,
      brake: down ? 1 : 0,
      steer: (left ? -1 : 0) + (right ? 1 : 0),
      handbrake: keys.has('Space'),
    };
  }

  function drainActions() {
    const out = actions.splice(0, actions.length);
    const hadClick = mouse.clicked;
    mouse.clicked = false;
    return { actions: out, click: hadClick ? { x: mouse.clickX, y: mouse.clickY } : null };
  }

  return { keys, mouse, readPlayerInput, drainActions };
}
