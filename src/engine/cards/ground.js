import { OCTICONS } from "../octicons.js";
import { hex, mix } from "../render/style.js";

const unit = 60;
export const width = 2 * unit, height = 3 * unit;
export const margin = 5;
export const paperTint = 12;
const gap = 14, top = 78;
const pictures = new Map();

// Paint tile art once it has decoded; ask for another frame when it arrives.
function picture(url, schedule) {
  let img = pictures.get(url);
  if (!img) {
    img = new Image();
    img.onload = () => schedule?.();
    img.src = url;
    pictures.set(url, img);
  }
  return img.complete && img.naturalWidth ? img : null;
}

// Local card coordinates run along -z and +x. Use the same world transform for
// the painted face and its keyboard/touch target, even mid-camera rotation.
export function drawSide({ ctx, bounds, project, theme, schedule }, side, zones) {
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
  const paper = hex(mix(theme.bg, theme.fg, paperTint / 100)), ink = hex(theme.fg);
  for (const [i, cards] of zones.entries()) {
    if (!cards.length) continue;
    const center = span * (i + 0.5);
    const step = Math.min(width + gap, Math.max(0, span - gap - width) / Math.max(1, cards.length - 1));
    for (const [j, { card, button }] of cards.entries()) {
      const left = center + (j - (cards.length - 1) / 2) * step - width / 2;
      const transform = `matrix(${matrix}) translate(${left}px, ${top}px)`;
      if (button.style.getPropertyValue("--projection") !== transform) {
        button.style.setProperty("--projection", transform);
        const point = project(x + (top + height / 2) / unit, z1 - (left + width / 2) / unit);
        button.parentElement.style.setProperty("--card-x", `${point.x}px`);
        button.parentElement.style.setProperty("--card-y", `${point.y}px`);
      }
      const edge = hex(theme[card.tone] ?? theme.ok);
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
      const art = !hidden && card.image ? picture(card.image, schedule) : null;
      const icon = hidden ? "stack" : art ? null : card.icon;
      const showTitle = !(icon || art) || Math.hypot(matrix[0], matrix[1]) >= 0.55;
      if (art) {
        const size = width - 20;
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(10, showTitle ? 10 : (height - size) / 2, size, size, 6);
        ctx.clip();
        ctx.drawImage(art, 10, showTitle ? 10 : (height - size) / 2, size, size);
        ctx.restore();
      } else if (icon) {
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
        ctx.fillText(hidden ? "Face down" : card.title, width / 2, icon || art ? 136 : height / 2, width - 14);
      }
      ctx.restore();
    }
  }
  ctx.restore();
}
