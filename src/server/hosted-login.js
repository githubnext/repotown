const { document, fetch, URL } = globalThis;
const town = document.querySelector(".town");
const status = document.querySelector("#status");

function svg(tag, attrs = {}) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, String(value));
  return node;
}

function building(floors) {
  const height = 5 + floors * 12;
  const block = svg("g", {
    id: `block-${floors}`, transform: `translate(0 ${-height})`,
    class: floors ? floors > 3 ? "tower" : "house" : "lot",
  });
  block.append(
    svg("path", { fill: "var(--left)", d: `M-20 0L0 10v${height}l-20-10z` }),
    svg("path", { fill: "var(--right)", d: `M20 0L0 10v${height}l20-10z` }),
    svg("path", { fill: "var(--roof)", d: "M0-10L20 0 0 10-20 0Z" }));
  const windows = svg("g", { fill: "#bfffd1", opacity: ".7" });
  for (let i = 0; i < floors; i++) windows.append(svg("path", {
    transform: `translate(0 ${7 + i * 12})`, d: "M-16 0l11 5.5v4l-11-5.5zM5 5.5L16 0v4L5 9.5z",
  }));
  block.append(windows);
  if (floors === 7) block.append(
    svg("path", { stroke: "currentColor", "stroke-width": 2, d: "M0 0v-37" }),
    svg("path", { fill: "var(--ui-accent)", d: "M1-37l23 7-23 7z" }));
  return block;
}

const lots = ["0110200", "1023010", "0230521", "1307030", "0120341", "1032010", "0101010"];
const defs = svg("defs");
for (const level of new Set(lots.join(""))) defs.append(building(Number(level)));
town.append(defs);
lots.forEach((levels, row) => [...levels].forEach((level, column) => {
  town.append(svg("use", { href: `#block-${level}`, x: (column - row) * 22, y: (column + row) * 11 }));
}));

try {
  const response = await fetch("/.repotown/auth/login.json", { mode: "same-origin", redirect: "error", cache: "no-store" });
  if (!response.ok) throw new Error("Sign-in settings unavailable");
  const { verification } = await response.json();
  const actions = document.getElementById("actions");
  if (verification !== null) {
    const { deviceLogin } = await import("./device-login.js");
    deviceLogin(actions.querySelector("a"), new URL(verification));
  }
  actions.hidden = false;
} catch (error) {
  status.textContent = "Could not load sign-in. Reload the page to try again.";
  throw error;
}
