// Browser slots can be sparse. Read fresh snapshots, not the objects from connection events.
export function gamepadInput(win) {
  let available = typeof win.navigator?.getGamepads === "function";
  return () => {
    if (!available) return [];
    try {
      return win.navigator.getGamepads();
    } catch (error) {
      if (error.name !== "SecurityError") throw error;
      available = false;
      console.warn("RepoTown: gamepad access blocked by browser policy.");
      return [];
    }
  };
}

export function padMotion(pad, dt) {
  const pressed = i => Number(!!pad.buttons[i]?.pressed);
  const x = pressed(15) - pressed(14), y = pressed(13) - pressed(12);
  const [ax = 0, ay = 0] = pad.axes;
  const dx = x || y ? x : ax, dy = x || y ? y : ay;
  const length = Math.hypot(dx, dy);
  if (length <= 0.18) return { dx: 0, dy: 0 };
  const speed = 600 * ((Math.min(length, 1) - 0.18) / 0.82) ** 2;
  const scale = speed * Math.min(dt, 0.05) / length;
  return { dx: dx * scale, dy: dy * scale };
}
