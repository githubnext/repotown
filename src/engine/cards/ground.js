import { OCTICONS } from "../octicons.js";
import { hex, mix } from "../render/style.js";

const unit = 60;
export const width = 2 * unit, height = 3 * unit;
export const margin = 5;
const gap = 14, padding = 28, top = 78;

function drawMat(ctx, theme, center, size, empty) {
  const depth = top + height + padding;
  const felt = mix(theme.bg, theme.fg, 0.14);
  ctx.save();
  ctx.translate(center - size / 2, 0);
  ctx.beginPath();
  ctx.roundRect(0, 0, size, depth, 26);
  ctx.fillStyle = hex(felt);
  ctx.fill();
  ctx.strokeStyle = hex(mix(felt, theme.fg, 0.3));
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.beginPath();
  ctx.roundRect(12, 12, size - 24, depth - 24, 16);
  ctx.strokeStyle = hex(mix(felt, theme.fg, 0.42));
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 8]);
  ctx.stroke();
  if (empty) {
    ctx.beginPath();
    ctx.roundRect((size - width) / 2, top, width, height, 10);
    ctx.stroke();
  }
  ctx.restore();
}

// Local card coordinates run along -z and +x. Use the same world transform for
// the painted face and its keyboard/touch target, even mid-camera rotation.
export function drawSide({ ctx, bounds, project, theme }, side, zones) {
  const { x0, x1, z0, z1 } = bounds;
  const x = side === "left" ? x0 - margin : x1;
  const origin = project(x, z1), across = project(x, z1 - 1), down = project(x + 1, z1);
  const matrix = [(across.x - origin.x) / unit, (across.y - origin.y) / unit,
    (down.x - origin.x) / unit, (down.y - origin.y) / unit, origin.x, origin.y];
  const span = (z1 - z0) * unit / zones.length;
  ctx.save();
  ctx.transform(...matrix);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const paper = hex(mix(theme.bg, theme.fg, 0.09)), ink = hex(theme.fg), edge = hex(theme.ok);
  for (const [i, { label, cards }] of zones.entries()) {
    const center = span * (i + 0.5);
    const available = Math.max(0, span - gap - width - 2 * padding);
    const row = Math.min(available, Math.max(4, cards.length - 1) * (width + gap));
    const size = row + width + 2 * padding;
    drawMat(ctx, theme, center, size, !cards.length);
    ctx.fillStyle = ink;
    ctx.font = `700 42px ${theme.mono}`;
    ctx.fillText(label, center, (top + 12) / 2, size - 2 * padding);
    const step = Math.min(width + gap, row / Math.max(1, cards.length - 1));
    for (const [j, { card, button }] of cards.entries()) {
      const left = center + (j - (cards.length - 1) / 2) * step - width / 2;
      const transform = `matrix(${matrix}) translate(${left}px, ${top}px)`;
      if (button.style.transform !== transform) button.style.transform = transform;
      ctx.save();
      ctx.translate(left, top);
      ctx.beginPath();
      ctx.roundRect(0, 0, width, height, 10);
      ctx.fillStyle = paper;
      ctx.fill();
      ctx.strokeStyle = edge;
      ctx.lineWidth = 5;
      ctx.stroke();
      const hidden = card.face === "down";
      const icon = hidden ? "stack" : card.icon;
      const showTitle = !icon || Math.hypot(matrix[0], matrix[1]) >= 0.55;
      if (icon) {
        ctx.save();
        ctx.translate(18, showTitle ? 22 : (height - 84) / 2);
        ctx.scale(3.5, 3.5);
        ctx.fillStyle = edge;
        for (const path of OCTICONS[icon]) ctx.fill(new Path2D(path));
        ctx.restore();
      }
      if (showTitle) {
        ctx.fillStyle = ink;
        ctx.font = `700 24px ${theme.sans}`;
        ctx.fillText(hidden ? "Face down" : card.title, width / 2, icon ? 136 : height / 2, width - 14);
      }
      ctx.restore();
    }
  }
  ctx.restore();
}
