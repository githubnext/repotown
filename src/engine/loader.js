const CSS = `
.ccity-loader{position:absolute;inset:0;display:grid;place-items:center;padding:24px;box-sizing:border-box;
  font-family:var(--sans,"Mona Sans",-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif);color:#e6edf3;
  background:radial-gradient(ellipse 60% 50% at 50% 45%,rgba(63,185,80,.10),transparent 70%)}
.ccity-loader-card{display:flex;flex-direction:column;align-items:center;gap:14px;max-width:360px;text-align:center}
.ccity-loader svg{width:132px;height:112px;overflow:visible}
.ccity-loader-ground{fill:#151b23;stroke:#30363d;stroke-width:1}
.ccity-loader-grid{stroke:#3d444d;stroke-width:.5;opacity:.7}
.ccity-loader-b{transform-box:fill-box;transform-origin:50% 100%;animation:ccity-loader-rise 2.4s cubic-bezier(.3,.7,.3,1) infinite}
.ccity-loader-b .t{fill:#5fed83}.ccity-loader-b .l{fill:#0fbf3e}.ccity-loader-b .r{fill:#08872b}
.ccity-loader-b.hi .t{fill:#bfffd1}.ccity-loader-b.hi .l{fill:#5fed83}.ccity-loader-b.hi .r{fill:#0fbf3e}
.ccity-loader-glow{fill:#3fb950;opacity:.35;transform-box:fill-box;transform-origin:center;animation:ccity-loader-pulse 2.4s ease-in-out infinite}
.ccity-loader-title{margin:0;font-size:15px;font-weight:600;color:#f0f6fc}
.ccity-loader-detail{margin:-8px 0 0;font:12px/1.4 var(--mono,"Monaspace Neon",ui-monospace,SFMono-Regular,Menlo,monospace);color:#9198a1}
.ccity-loader-detail:empty{display:none}
.ccity-loader-bar{position:relative;width:180px;height:4px;border-radius:2px;background:#30363d;overflow:hidden}
.ccity-loader-bar::after{content:"";position:absolute;inset:0;width:40%;border-radius:2px;
  background:linear-gradient(90deg,transparent,#3fb950,#7ee787,transparent);animation:ccity-loader-scan 1.4s ease-in-out infinite}
.ccity-loader.failed .ccity-loader-b,.ccity-loader.failed .ccity-loader-glow,.ccity-loader.failed .ccity-loader-bar::after{animation:none}
.ccity-loader.failed .ccity-loader-glow{fill:#f85149}
.ccity-loader.failed .ccity-loader-bar::after{width:100%;background:#f85149}
.ccity-loader.failed .ccity-loader-title{color:#ff7b72}
@keyframes ccity-loader-rise{0%{transform:scaleY(.12)}35%,70%{transform:scaleY(1)}100%{transform:scaleY(.12)}}
@keyframes ccity-loader-pulse{0%,100%{transform:scale(.85);opacity:.2}50%{transform:scale(1.1);opacity:.45}}
@keyframes ccity-loader-scan{0%{transform:translateX(-100%)}100%{transform:translateX(250%)}}
@media(prefers-color-scheme:light){
  .ccity-loader{color:#1f2328;background:radial-gradient(ellipse 60% 50% at 50% 45%,rgba(26,127,55,.08),transparent 70%)}
  .ccity-loader-ground{fill:#f6f8fa;stroke:#d1d9e0}.ccity-loader-grid{stroke:#d1d9e0}
  .ccity-loader-title{color:#1f2328}.ccity-loader-detail{color:#59636e}.ccity-loader-bar{background:#d1d9e0}
  .ccity-loader.failed .ccity-loader-title{color:#d1242f}
}
@media(prefers-reduced-motion:reduce){.ccity-loader-b,.ccity-loader-glow{animation:none}.ccity-loader-bar::after{animation-duration:3s}}
`;

const NS = "http://www.w3.org/2000/svg";
const pts = list => list.map(p => p.join(",")).join(" ");

// An isometric block whose base diamond is centred on (x, y).
function block(doc, x, y, w, h, delay, hi) {
  const d = w / 2, g = doc.createElementNS(NS, "g");
  g.setAttribute("class", `ccity-loader-b${hi ? " hi" : ""}`);
  g.style.animationDelay = `${delay}s`;
  for (const [cls, shape] of [
    ["l", [[x - w, y - h], [x, y - h + d], [x, y + d], [x - w, y]]],
    ["r", [[x + w, y - h], [x, y - h + d], [x, y + d], [x + w, y]]],
    ["t", [[x, y - h - d], [x + w, y - h], [x, y - h + d], [x - w, y - h]]],
  ]) {
    const p = doc.createElementNS(NS, "polygon");
    p.setAttribute("class", cls); p.setAttribute("points", pts(shape));
    g.append(p);
  }
  return g;
}

function townArt(doc) {
  const svg = doc.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 132 112"); svg.setAttribute("aria-hidden", "true");
  const ground = doc.createElementNS(NS, "polygon");
  ground.setAttribute("class", "ccity-loader-ground");
  ground.setAttribute("points", pts([[66, 54], [122, 82], [66, 110], [10, 82]]));
  const glow = doc.createElementNS(NS, "ellipse");
  glow.setAttribute("class", "ccity-loader-glow");
  for (const [k, v] of Object.entries({ cx: 66, cy: 82, rx: 40, ry: 20 })) glow.setAttribute(k, v);
  svg.append(ground, glow);
  for (const t of [1 / 3, 2 / 3]) {
    for (const [a, b] of [[[66, 54], [10, 82]], [[66, 54], [122, 82]]]) {
      const line = doc.createElementNS(NS, "line"), o = [b[0] - a[0], b[1] - a[1]];
      const s = [a[0] + o[0] * t, a[1] + o[1] * t], e = [s[0] + 56 * Math.sign(-o[0]), s[1] + 28];
      line.setAttribute("class", "ccity-loader-grid");
      for (const [k, v] of Object.entries({ x1: s[0], y1: s[1], x2: e[0], y2: e[1] })) line.setAttribute(k, v);
      svg.append(line);
    }
  }
  // Back to front so nearer blocks overlap farther ones.
  svg.append(
    block(doc, 66, 68, 12, 44, 0, false),
    block(doc, 38, 82, 12, 26, 0.3, false),
    block(doc, 94, 82, 12, 34, 0.6, false),
    block(doc, 66, 96, 12, 20, 0.9, true),
  );
  return svg;
}

/** A branded loading screen. Returns { el, set(title, detail), fail(title), remove() }. */
function loader(doc, h, title, detail = "") {
  if (!doc.getElementById("repotown-city-loader-css")) doc.head.appendChild(h("style", { id: "repotown-city-loader-css", textContent: CSS }));
  const heading = h("p", { class: "ccity-loader-title" }, title);
  const sub = h("p", { class: "ccity-loader-detail" }, detail);
  const el = h("div", { class: "ccity-loader", role: "status", "aria-live": "polite" },
    h("div", { class: "ccity-loader-card" }, townArt(doc), heading, sub, h("div", { class: "ccity-loader-bar" })));
  return {
    el,
    set(text, more = sub.textContent) { el.classList.remove("failed"); heading.textContent = text; sub.textContent = more; },
    fail(text) { el.classList.add("failed"); heading.textContent = text; },
    remove() { el.remove(); },
  };
}

export { loader };
