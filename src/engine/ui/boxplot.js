import { svgElements } from "../dom.js";

export function boxPlotKey(boxes) {
  if (!boxes.some(box => box.min !== box.max)) return "";
  const range = "Box: middle 50% · Ends: min–max";
  return boxes.some(box => box.interval) ? `${range} · Dot: mean with 95% bootstrap CI` : range;
}

export function meanBars(h, { bars, zero }) {
  if (!bars.length) return h("p", {}, "No data.");
  const hasIntervals = bars.some(bar => bar.whisker);
  const rows = bars.map(({ label, count, text, end, whisker, interval }) => {
    const description = [label, text, `n=${count}`, interval].filter(Boolean).join(" · ");
    return [
      h("div", { class: "measure" }, label, h("b", {}, text)),
      h("div", { class: "track", role: "img", "aria-label": description, title: description },
        zero > 0 && zero < 1 ? h("i", { class: "ccity-mean-zero", style: { left: `${100 * zero}%` } }) : null,
        end === null ? null : h("span", { style: {
          marginLeft: `${100 * Math.min(zero, end)}%`, width: `${100 * Math.abs(end - zero)}%`,
        } }),
        whisker ? h("i", { class: "ccity-mean-ci", style: {
          left: `${100 * whisker[0]}%`, width: `${100 * (whisker[1] - whisker[0])}%`,
        } }) : null),
    ];
  });
  const details = hasIntervals ? h("details", { class: "ccity-dashboard-readings" }, h("summary", {}, "View data"),
    h("div", { class: "ccity-mean-details" }, bars.map(({ label, count, interval }) =>
      h("div", {}, h("span", {}, `${label} · n=${count}`),
        h("span", {}, interval ?? (count > 1 ? "No observed spread" : count ? "Single sample" : "No data")))))) : null;
  return h("div", {}, h("div", { class: "ccity-mean-bars" }, rows,
    hasIntervals ? h("small", { class: "ccity-mean-key" }, "Whiskers: 95% CI") : null), details);
}

export function boxPlot(h, doc, { boxes, domain }) {
  if (!boxes.length) return h("p", {}, "No data.");
  const element = svgElements(doc);
  const percent = x => `${100 * x}%`;
  const rows = boxes.map(({ label, count, text, center, average, interval, min, max, x }) => {
    const heading = h("div", { class: "ccity-boxplot-label" }, h("strong", {}, label),
      h("span", {}, count > 1 ? `${center} · n=${count}` : count ? "n=1" : "No data"));
    if (!count) return h("div", {}, heading);
    const description = interval ? `${text} · Mean ${average} · ${interval}` : text;
    const svg = element("svg", { width: "100%", height: interval ? 36 : 22, overflow: "visible", role: "img",
      "aria-label": `${label}: ${description}`, stroke: "currentColor", "stroke-width": 1.5 });
    const tip = element("title");
    tip.textContent = description;
    svg.append(tip);
    if (min === max) {
      svg.append(element("circle", { cx: percent(x.median), cy: 11, r: 3, fill: "currentColor" }));
    } else {
      for (const end of [x.min, x.max]) svg.append(element("line", {
        x1: percent(end), x2: percent(end), y1: 7, y2: 15,
      }));
      for (const [a, b] of [[x.min, x.q1], [x.q3, x.max]]) svg.append(element("line", {
        x1: percent(a), x2: percent(b), y1: 11, y2: 11,
      }));
      svg.append(element("rect", { x: percent(x.q1), width: percent(x.q3 - x.q1), y: 5, height: 12,
        fill: "currentColor", "fill-opacity": 0.16 }),
        element("line", { x1: percent(x.median), x2: percent(x.median), y1: 2, y2: 20, "stroke-width": 3 }));
      if (interval) {
        const band = element("g", { class: "ccity-boxplot-ci", stroke: "currentColor" });
        band.append(element("line", { x1: percent(x.ci95[0]), x2: percent(x.ci95[1]), y1: 28, y2: 28, "stroke-width": 2 }),
          element("circle", { cx: percent(x.mean), cy: 28, r: 3, fill: "currentColor" }));
        svg.append(band);
      }
    }
    const note = interval ?? (min === max ? "No observed spread" : null);
    const caption = count === 1 ? text : [`Mean ${average}`, note].filter(Boolean).join(" · ");
    return h("div", {}, heading, svg, h("div", {}, caption));
  });
  return h("div", { class: "ccity-boxplot" },
    rows, domain && domain.start !== domain.end ? h("div", { class: "ccity-boxplot-label ccity-boxplot-axis" },
      h("span", {}, domain.start), h("span", {}, domain.end)) : null);
}
