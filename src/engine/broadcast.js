import pack from "./ui/broadcast.json" with { type: "json" };
import schema from "./ui/extension.schema.json" with { type: "json" };
import { error } from "./ui/schema-error.js";
import { fail } from "./util.js";

const content = ["eyebrow", "headline", "secondary", "body"];

export function graphicTemplates(contributes) {
  const templates = new Map();
  for (const [index, { point, id, view }] of contributes.entries()) {
    if (point !== "city.cutSceneGraphics") continue;
    if (!view.fields.includes("headline")) throw new TypeError(`extension.contributes[${index}].view.fields: include headline`);
    templates.set(id, {
      layout: "strap", tone: "success", material: "ink", typeface: "sans", size: 30,
      padding: 16, width: 0.48, minWidth: 220, placement: "bottom-left",
      enter: "reveal", exit: "fade", entranceTime: 0.5, exitTime: 0.5, minimumHold: 2,
      ...view,
    });
  }
  return templates;
}

const builtin = graphicTemplates(pack.contributes);

function checked(rule, value, path) {
  const issue = error(rule, value, path);
  if (issue) fail(issue);
}

export function pace(spec, scenes, targets, checkTarget, templates) {
  const { reading = {}, pacing = "manual" } = spec;
  checked(schema.definitions.graphicReading, reading, "mosaic.reading");
  checked(schema.definitions.cutScene.properties.pacing, pacing, "mosaic.pacing");
  const { wpm = 150, orientation = 1, observation = 0, perPane = 0.4, movement = 0.5,
    technicalWeight = 1.5, locale = "en" } = reading;
  if (!Number.isFinite(wpm) || !Number.isFinite(orientation + observation + perPane + movement + technicalWeight))
    fail("mosaic.reading: expected finite values");
  let segmenter;
  try { segmenter = new Intl.Segmenter(locale, { granularity: "word" }); }
  catch { fail("mosaic.reading.locale: expected a language tag such as en or ja"); }
  const auto = pacing === "auto";
  let shift = 0;
  return scenes.map((scene, i) => {
    const path = `mosaic.scenes[${i}].graphics`, { graphics: input = [] } = spec.scenes[i];
    checked(schema.definitions.graphics, input, path);
    const authoredAt = scene.at;
    scene.at += shift;
    scene.end += shift;
    const cut = (scenes[i + 1]?.at ?? Infinity) + shift;
    const extra = observation + (scene.views.length - 1) * perPane + (scene.end > scene.at ? movement : 0);
    const graphics = input.map((item, j) => {
      const here = `${path}[${j}]`;
      const style = templates?.get(item.template) ?? builtin.get(item.template);
      if (!style) fail(`${here}.template: unknown graphic ${item.template}; contribute it in this extension`);
      if (item.pane && !scene.views.some(p => p.id === item.pane)) fail(`${here}.pane: use ${scene.views.map(p => p.id).join(" or ")}`);
      if (item.subject) {
        checkTarget?.(item.subject, `${here}.subject`);
        targets.add(item.subject);
      }
      let words = 0;
      for (const key of content) {
        const text = item[key];
        if (!text) continue;
        if (!style.fields.includes(key)) fail(`${here}.${key}: not supported by ${item.template}`);
        if (text.startsWith("$")) checkTarget?.(text, `${here}.${key}`);
        for (const { segment, isWordLike } of segmenter.segment(text)) {
          if (isWordLike) words += /[0-9_]|[A-Z]{2}|[a-z][A-Z]/.test(segment) ? technicalWeight : 1;
        }
      }
      const start = scene.end + (item.at ?? 0), read = 60 * words / wpm;
      const readable = start + style.entranceTime;
      const hold = Math.max(style.minimumHold, orientation + read + extra);
      const required = style.entranceTime + hold + style.exitTime;
      if (!Number.isFinite(start + required + (item.duration ?? 0))) fail(`${here}: expected finite timing`);
      return { item, style, start, readable, words, read, required, warnings: [], available: 0, fullyReadable: 0, end: 0 };
    });
    // One viewer, one reading queue. Reserve each complete message in reveal order;
    // simultaneous messages stay up through the last reading slot.
    const ordered = [...graphics].sort((a, b) => a.readable - b.readable);
    let free = 0;
    for (const g of ordered) {
      const delay = Math.max(0, free - g.readable);
      free = g.readable + delay + orientation + g.read;
      g.required = Math.max(g.required, free - g.start + extra + g.style.exitTime);
    }
    for (const g of ordered) {
      for (const other of ordered) {
        if (other !== g && other.readable === g.readable)
          g.required = Math.max(g.required, other.start + other.required - other.style.exitTime + g.style.exitTime - g.start);
      }
      const duration = auto ? Math.max(g.required, g.item.duration ?? 0) : g.item.duration ?? g.required;
      g.end = auto ? g.start + duration : Math.min(cut, g.start + duration);
      g.available = Math.max(0, g.end - g.start);
      g.fullyReadable = Math.max(0, g.end - g.readable - g.style.exitTime);
      if (g.start + duration > cut && !auto) g.warnings.push("Truncated by next shot; move the cut or use automatic pacing");
      if (g.available + 1e-8 < g.required) {
        if (g.available <= g.style.entranceTime + g.style.exitTime) g.warnings.push("Reveal leaves no fully readable hold");
        if (ordered.some(o => o !== g && o.readable < g.start + g.required && g.readable < o.start + o.required))
          g.warnings.push("Simultaneous workload: stagger messages or extend the shot");
        g.warnings.push(`Need ${g.required.toFixed(2)}s, have ${g.available.toFixed(2)}s; omit duration and use pacing:auto`);
      }
    }
    if (auto) shift += Math.max(0, ...graphics.map(g => g.end - cut));
    return { authoredAt, at: scene.at, transitionEnd: scene.end, graphics, subjects: scene.views.map(v => v.target).filter(Boolean) };
  });
}
