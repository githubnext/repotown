import { OCTICONS } from "../engine/octicons.js";

// A static contribution skyline so the sign-in page needs no game scripts or assets.
function building(floors) {
  const height = 5 + floors * 12;
  const windows = Array.from({ length: floors }, (_, i) =>
    `<path transform="translate(0 ${7 + i * 12})" d="M-16 0l11 5.5v4l-11-5.5zM5 5.5L16 0v4L5 9.5z"/>`).join("");
  return `<g id="block-${floors}" transform="translate(0 ${-height})" class="${floors ? floors > 3 ? "tower" : "house" : "lot"}">
    <path fill="var(--left)" d="M-20 0L0 10v${height}l-20-10z"/>
    <path fill="var(--right)" d="M20 0L0 10v${height}l20-10z"/>
    <path fill="var(--roof)" d="M0-10L20 0 0 10-20 0Z"/>
    <g fill="#bfffd1" opacity=".7">${windows}</g>
    ${floors === 7 ? '<path stroke="currentColor" stroke-width="2" d="M0 0v-37"/><path fill="var(--ui-accent)" d="M1-37l23 7-23 7z"/>' : ""}
  </g>`;
}

const lots = ["0110200", "1023010", "0230521", "1307030", "0120341", "1032010", "0101010"];
const skyline = `<svg class="town" viewBox="-158 -66 316 214" aria-hidden="true">
  <defs>${Array.from(new Set(lots.join("")), level => building(Number(level))).join("")}</defs>
  ${lots.flatMap((levels, row) => [...levels].map((level, column) =>
    `<use href="#block-${level}" x="${(column - row) * 22}" y="${(column + row) * 11}"/>`)).join("")}
</svg>`;

const mark = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z"/></svg>`;
const lock = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${OCTICONS.lock.join(" ")}"/></svg>`;

const styles = `
:root {
  color-scheme: light dark;
  --ui-bg: light-dark(#f6f8fa, #0d1117);
  --ui-panel: light-dark(#fff, #151b23);
  --ui-hi: light-dark(#1f2328, #f0f6fc);
  --ui-body: light-dark(#424a53, #c9d1d9);
  --ui-line: light-dark(#d1d9e0, #3d444d);
  --ui-accent: light-dark(#1a7f37, #3fb950);
  --grid: light-dark(#1f23280d, #ffffff0d);
  background: var(--ui-bg);
  color: var(--ui-hi);
  font: 16px/1.5 var(--sans, "Mona Sans", system-ui, sans-serif);
  font-variant-ligatures: none;
}
* { box-sizing: border-box }
[hidden] { display: none !important }
body { margin: 0; display: grid; min-height: 100svh; place-items: center; padding: 2rem 1rem;
  background: radial-gradient(ellipse at 25% 50%, #0fbf3e1a, transparent 55%) }
body::before { content: ""; position: fixed; inset: 0; z-index: -1;
  background: linear-gradient(var(--grid) 1px, transparent 1px) center/40px 40px,
    linear-gradient(90deg, var(--grid) 1px, transparent 1px) center/40px 40px;
  mask-image: radial-gradient(ellipse at 35% 50%, black, transparent 78%) }
main { width: min(100%, 60rem); display: grid; grid-template-columns: 1fr minmax(0, 26rem);
  gap: clamp(2rem, 7vw, 6rem); align-items: center }
header { text-align: center }
.town { display: block; width: min(100%, 24rem); margin: 0 auto 1.25rem }
.lot { --roof: light-dark(#d1d9e0,#3d444d); --left: light-dark(#b6bfb8,#30363d); --right: light-dark(#909692,#212830) }
.house { --roof: #5fed83; --left: #0fbf3e; --right: #08872b }
.tower { --roof: #bfffd1; --left: #08872b; --right: #054d1b }
h1, h2, p { margin: 0 }
h1 { font: 700 clamp(2.25rem, 6vw, 4.5rem)/1 var(--display, "Mona Sans", system-ui, sans-serif) }
h1 span { color: light-dark(#1a7f37, #5fed83) }
h1::after { content: ""; display: inline-block; width: .15em; height: .15em; vertical-align: .32em;
  margin: 0 .19em 0 .1em; background: var(--ui-accent); box-shadow: .19em 0 #5fed83, 0 .19em #0fbf3e, .19em .19em #08872b }
.panel { background: var(--ui-panel); padding: clamp(1.25rem, 4vw, 2rem);
  border: 1px solid var(--ui-line); border-radius: 1rem; box-shadow: 0 12px 36px -18px #01040940 }
h2 { font: 700 1.5rem/1.25 var(--display, "Mona Sans", system-ui, sans-serif) }
p { color: var(--ui-body); text-wrap: pretty }
#status { margin: .625rem 0 1.5rem }
svg:not(.town) { width: 1.25em; height: 1.25em; flex: none; fill: currentColor }
button, a { display: flex; align-items: center; justify-content: center; width: 100%; gap: .6rem;
  min-height: 2.875rem; padding: .6rem .875rem; border-radius: .5rem; border: 1px solid var(--ui-line);
  background: var(--ui-bg); color: inherit; cursor: pointer; text-decoration: none; overflow-wrap: anywhere;
  font: inherit; font-weight: 600; text-align: center }
.primary { background: #1a7f37; border-color: #116329; color: white }
.primary:hover { background: #116329 }
#cancel:hover, #copy:hover { border-color: var(--ui-hi) }
:focus-visible { outline: 3px solid light-dark(#0969da, #79c0ff); outline-offset: 3px }
button:disabled { cursor: wait; background: var(--ui-bg); color: var(--ui-body); border-color: var(--ui-line) }
.notice { display: flex; align-items: flex-start; gap: .5rem; margin-top: 1.5rem; padding-top: 1.125rem;
  border-top: 1px solid var(--ui-line); font-size: .875rem }
.notice svg { margin-top: .1em }
.device-code { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: .5rem;
  margin-bottom: 1.25rem; padding: .5rem; background: var(--ui-bg);
  border: 1px dashed var(--ui-accent); border-radius: .5rem }
code { flex: auto; text-align: center; user-select: all; white-space: nowrap;
  font: 700 clamp(1.35rem, 6vw, 2rem)/1.3 var(--mono, "Monaspace Neon", ui-monospace, monospace) }
#copy { width: 6rem; padding: .5rem; font-size: .875rem; background: var(--ui-panel) }
#copy-error:not(:empty) { margin: -.5rem 0 1rem; font-size: .875rem }
#cancel { margin-top: .75rem }
@media (max-width: 48rem) {
  main { grid-template-columns: minmax(0, 1fr); max-width: 26rem; gap: 1.75rem }
  .town { width: min(50%, 12rem); margin-bottom: .75rem }
  body { padding-block: 1.5rem }
  body:has(section:not([hidden])) .town { display: none }
}
@media (max-height: 32rem) { .town { display: none } }
@media (max-width: 24rem) { section a { font-size: .875rem; padding-inline: .5rem } }
@media (forced-colors: active) { .town, h1::after { display: none } }
`;

export function signInPage(prefix, verification) {
  const label = `${mark}Sign in with GitHub`;
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Sign in - RepoTown</title><style>${styles}</style></head>
<body><main>
  <header>${skyline}<h1>Repo<span>Town</span></h1></header>
  <div class="panel">
    <h2>Sign in to play</h2>
    <p id="status" role="status">${verification ? "Get a one-time code, then approve it on GitHub to enter the town." : "Use your GitHub account to enter the hosted simulation."}</p>
    ${verification ? `<button class="primary" id="start" disabled>${label}</button>
    <section hidden>
      <a class="primary" href="${verification}" target="_blank" rel="noopener noreferrer">${mark}<span>Open ${verification.replace("https://", "")}</span></a>
      <button id="cancel">Cancel</button>
    </section>
    <noscript>Enable JavaScript to sign in with a device code.</noscript>` :
    `<a class="primary" href="${prefix}login">${label}</a>`}
    <p class="notice">${lock}<span>${verification ? "Only approve a sign-in you started here. Never share a code or enter one sent by someone else." : "Only approved GitHub accounts can sign in."}</span></p>
  </div>
</main>${verification ? `<script type="module" src="${prefix}device.js"></script>` : ""}</body></html>`;
}
