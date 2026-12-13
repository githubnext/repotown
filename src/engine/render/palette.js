import schema from "../ui/extension.schema.json" with { type: "json" };
import { fail, isObject } from "../util.js";
import { DARK, LIGHT, mix } from "./style.js";

export const tones = Object.freeze(schema.definitions.tone.enum);
const themeTokens = (bg, fg, muted, line, accent, extra = {}) => ({ "--ui-bg": bg, "--ui-hi": fg, "--ui-fg": muted, "--ui-line": line, "--ui-accent": accent, ...extra });
export const skins = {
  night: { title: "Night shift", scheme: "dark", tokens: themeTokens("#0d1117", "#f0f6fc", "#9198a1", "#3d444d", "#3fb950") },
  daylight: { title: "Daylight", scheme: "light", tokens: themeTokens("#f6f8fa", "#1f2328", "#59636e", "#d1d9e0", "#0969da") },
  dimmed: { title: "Dark dimmed", scheme: "dark", tokens: themeTokens("#212830", "#d1d7e0", "#9198a1", "#3d444d", "#478be6", { "--city-ground": "#262c36", "--city-road": "#3d444d" }) },
  contrast: { title: "High contrast", scheme: "dark", tokens: themeTokens("#010409", "#ffffff", "#b7bdc8", "#9ea7b3", "#71b7ff", { "--city-ok": "#26cd4d", "--city-open": "#26cd4d", "--city-fail": "#ff6a69", "--city-done": "#b780ff", "--city-run": "#f0b72f" }) },
};

export const rgbHex = value => [1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16) / 255);
export const INK = rgbHex("#010409");
const white = [1, 1, 1], black = [0, 0, 0];
export function luminance(color) {
  const [r, g, b] = color.map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a, b) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

// Test the rounded sRGB actually sent to CSS/canvas, not an unrounded interpolation.
export function readable(color, background, minimum = 4.5) {
  const surface = background.slice(0, 3).map(v => Math.round(v * 255) / 255);
  const end = contrast(white, surface) > contrast(black, surface) ? white : black;
  for (let i = 0; i < 20; i++) {
    const candidate = mix(color, end, i / 20).map(v => Math.round(v * 255) / 255);
    if (contrast(candidate, surface) >= minimum) return candidate;
  }
  return end;
}

/** @param {(value: string, fallback: string) => number[]} rgb */
export function semanticColors(token, light, bg, rgb = rgbHex) {
  const defaults = light ? LIGHT : DARK;
  return Object.fromEntries(tones.map(name => {
    const fallback = name === "accent" ? defaults.ok : defaults[name];
    const value = token(`--city-${name}`) || (name === "accent" && token("--ui-accent")) || fallback;
    return [name, readable(rgb(value, fallback), bg)];
  }));
}

// Maps use a constant dark keyline even in daylight. Sample the upper
// portion of Cividis so the lowest bin is still visible against that rim.
export const scales = {
  cividis: ["#666970", "#7d7c78", "#958f78", "#afa36f", "#caba62", "#e5d04e", "#fee838"].map(rgbHex),
  balance: ["#4493f8", "#79c0ff", "#f0f6fc", "#ffb86c", "#db6d28"].map(rgbHex),
};

export function defineScale(palette, path) {
  const { minimum, maximum } = schema.definitions.bound;
  if (!isObject(palette) || typeof palette.name !== "string" || !Object.hasOwn(scales, palette.name) ||
      Object.keys(palette).some(key => !["name", "min", "max"].includes(key)))
    fail(`${path}: expected a registered numerical palette with min and max`);
  const { name, min, max } = palette;
  if (![min, max].every(Number.isFinite) || min < minimum || max > maximum || min >= max)
    fail(`${path}: expected ${minimum} <= min < max <= ${maximum}`);
  return { name, min, max };
}

export function scaleColor({ name, min, max }, value) {
  const stops = scales[name];
  const fraction = Math.max(0, Math.min(1, (value - min) / (max - min)));
  return stops[Math.min(stops.length - 1, Math.floor(fraction * stops.length))];
}

// Blue, vermilion and neutral, ordered by series position, not magnitude.
export function categorical(bg) {
  const colors = luminance(bg) > 0.18 ? ["#0050a4", "#ae4100", "#17191b"] : ["#58a6ff", "#ff924a", "#ffffff"];
  return colors.map(value => readable(rgbHex(value), bg, 3));
}
