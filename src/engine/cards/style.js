import { width, height, paperTint } from "./ground.js";
import { tones as TONES } from "../render/palette.js";

export const CSS = `
.ccity-cards {
  --paper:var(--city-card-paper,color-mix(in srgb,var(--_cc-fg) ${paperTint}%,var(--_cc-bg)));
  --edge:var(--city-card-edge,color-mix(in srgb,var(--_cc-fg) 32%,var(--_cc-bg)));
  --_k-root-accent:var(--city-card-accent,var(--_cc-accent));
  --card-height:var(--city-card-height,268px);--lift:56px;--card-width:var(--city-card-width,184px);
  position:absolute;inset:0;overflow:clip;pointer-events:none;font-variant-ligatures:none;
}
/* Resolve per card so a face's tone recolors every derived token. Skins override the public --city-card-* tokens. */
.ccity-cards .card-slot {
  --_k-accent:var(--_k-root-accent);
  --_k-surface:var(--city-card-surface,var(--_cc-bg));
  --_k-ink:var(--city-card-ink,var(--_cc-fg));
  --_k-muted:var(--city-card-muted,color-mix(in srgb,var(--_cc-fg) 32%,var(--_cc-muted)));
  --_k-tint:color-mix(in srgb,var(--_k-accent) 16%,var(--_k-surface));
  --_k-frame:var(--city-card-frame,color-mix(in srgb,var(--_k-accent) 45%,var(--edge)));
  --_k-glow:color-mix(in srgb,var(--_k-accent) 33%,transparent);
  --_k-line:color-mix(in srgb,var(--_k-accent) 10%,transparent);
  --_k-art:var(--city-card-art,radial-gradient(circle at 50% 55%,color-mix(in srgb,var(--_k-accent) 30%,var(--_k-surface)),var(--_k-surface) 72%));
  --_k-pattern:repeating-linear-gradient(0deg,var(--_k-line) 0 1px,transparent 1px 12px),repeating-linear-gradient(90deg,var(--_k-line) 0 1px,transparent 1px 12px);
  --_k-gem:var(--city-card-gem,var(--_k-accent));
  --_k-gem-ink:var(--city-card-gem-ink,var(--_k-surface));
  --_k-back:var(--city-card-back,repeating-linear-gradient(45deg,var(--_k-tint) 0 6px,transparent 6px 12px));
  --_k-radius:var(--city-card-radius,14px);
  --_k-shadow:var(--city-card-shadow,0 6px 16px #0006);
  --_k-art-height:var(--city-card-art-height,72px);
  --_k-title:var(--city-card-title-font,700 15px/1.2 var(--display,var(--sans,system-ui,sans-serif)));
  --_k-text:var(--city-card-text-font,400 13px/1.35 var(--sans,system-ui,sans-serif));
  --_k-label:var(--city-card-label-font,500 11px/1.4 var(--mono,monospace));
  --_k-number:var(--city-card-number-font,700 17px/1.2 var(--mono,monospace));
}
${TONES.map(tone => `.ccity-cards .card-slot[data-tone=${tone}] {--_k-accent:var(--_cc-${tone})}`).join("\n")}
.card-slot[data-pattern=dots] {--_k-pattern:radial-gradient(circle,color-mix(in srgb,var(--_k-accent) 22%,transparent) 1.5px,transparent 2px) 0 0/10px 10px}
.card-slot[data-pattern=stripes] {--_k-pattern:repeating-linear-gradient(135deg,var(--_k-line) 0 3px,transparent 3px 11px)}
.card-slot[data-pattern=plain] {--_k-pattern:linear-gradient(transparent,transparent)}
.ccity-cards[hidden],.ccity-cards [hidden],.card-handle[aria-expanded=false] .card-hide,.card-handle[aria-expanded=true] .card-show {display:none}
.card-controls:empty {display:none}
.card-controls:not(:empty) {display:flex;gap:6px;max-width:100%;overflow:auto;pointer-events:auto}
.card-controls button {white-space:nowrap;border-radius:8px;padding:6px 12px}
.ccity-cards button {background:var(--paper);border-color:var(--edge);pointer-events:auto;min-height:44px;font-size:14px}
.ccity-cards button:is(:hover,:focus-visible,[aria-pressed=true]) {border-color:var(--_k-accent,var(--_k-root-accent))}
.card-bottom .card-slot,.card-exit .card-slot,.card-preview .card-slot,.card-slot.card-selected {
  display:flex;flex-direction:column;position:relative;flex:none;overflow:clip;
  width:var(--card-width);height:var(--card-height);color:var(--_k-ink);
  background:var(--paper) linear-gradient(var(--_k-tint),var(--paper) 45%);
  border:2px solid var(--_k-frame);border-radius:var(--_k-radius);
  box-shadow:inset 0 0 0 3px var(--paper),inset 0 0 0 4px var(--edge),var(--_k-shadow);
}
.ccity-cards .card-slot.card-selected {
  height:calc(var(--card-height) + var(--lift));border-color:var(--_k-surface);
  outline:3px solid var(--_k-accent);box-shadow:0 3px 0 var(--_k-surface),0 0 18px var(--_k-glow);
}
.card-bottom .card-selected {margin-top:calc(-1 * var(--lift))}
.card-swipe {user-select:none}
.card-swipe:not([aria-pressed=true].card-scroll),.card-swipe > :is(.card-head,.card-window,.card-subtitle,.card-stats) {touch-action:pan-x pinch-zoom}
.ccity-cards .card-face {
  display:flex;flex-direction:column;align-items:flex-start;text-align:left;overflow-wrap:anywhere;gap:6px;line-height:1.35;
  flex:auto;width:100%;overflow:hidden;padding:9px;background:none;border:0;color:inherit;
}
.ccity-cards .card-face:hover {background:color-mix(in srgb,var(--_k-accent) 7%,transparent)}
.card-selected .card-face {overflow:auto;scrollbar-width:thin;overscroll-behavior:contain}
.card-selected .card-face > * {flex:none}
.ccity-cards .card-back {align-items:center;justify-content:center;min-height:76px;background:var(--_k-back)}
.card-pattern {display:grid;place-items:center;width:64px;height:64px;border-radius:50%;border:2px solid var(--_k-frame);background:var(--_k-surface)}
.ccity-cards .ccity-oct {color:var(--_k-accent,var(--_k-root-accent));width:20px;height:20px;flex:none}
.card-face > * {width:100%}
.card-face > .card-pattern {width:64px}
.ccity-cards.card-preview {position:static;overflow:visible;pointer-events:auto;white-space:normal}
.card-preview-row {display:flex;gap:10px;overflow-x:auto;overscroll-behavior-x:contain;scrollbar-width:thin;padding:4px 2px 6px}
.card-preview figure {display:flex;flex:none;flex-direction:column;align-items:center;gap:4px;margin:0}
.card-preview figcaption {max-width:var(--card-width);color:var(--_cc-muted);font:11px/1.3 var(--mono,monospace);text-align:center;overflow-wrap:anywhere}
.ccity-cards.card-preview .card-face:hover {background:none}
.card-head {
  display:flex;align-items:center;gap:7px;min-height:32px;padding:3px 10px 3px 3px;border-radius:16px;
  background:var(--_k-surface);border:1px solid var(--_k-frame);
}
.card-head:not(:has(.card-cost)) {padding-left:10px}
.ccity-cards .card-head strong {flex:1;min-width:0;font:var(--_k-title);color:var(--_k-ink)}
.ccity-cards .card-cost {
  display:grid;place-items:center;flex:none;width:26px;height:26px;border-radius:50%;
  background:var(--_k-gem);color:var(--_k-gem-ink);border:1px solid var(--_k-surface);box-shadow:0 0 0 1px var(--_k-gem);
}
.ccity-cards .card-cost b {font:700 14px/1 var(--mono,monospace);font-variant-numeric:tabular-nums;color:inherit}
.card-cost :is(.ccity-oct,.card-field-label),.card-stat .card-colon {
  position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;
}
.card-window {
  display:grid;place-items:center;flex:none;height:var(--_k-art-height);overflow:clip;border-radius:8px;border:1px solid var(--_k-frame);
  background:var(--_k-art);
}
.card-window:not(:has(.card-art)) {background:var(--_k-pattern),var(--_k-art)}
.ccity-cards .card-window .ccity-oct {width:46px;height:46px;filter:drop-shadow(0 0 8px var(--_k-glow))}
.ccity-cards .card-art {display:block;width:100%;height:100%;object-fit:cover}
.ccity-cards :is(.card-field,.card-hint) {color:var(--_cc-muted);font:500 12px/1.4 var(--mono,monospace)}
.ccity-cards .card-subtitle {
  display:flex;align-items:center;gap:6px;font:var(--_k-label);text-transform:uppercase;letter-spacing:.06em;color:var(--_k-muted);
}
.card-slot:not(.card-selected) .card-subtitle {white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.card-subtitle::after {content:"";flex:1;min-width:12px;height:1px;background:var(--_k-frame)}
.card-text {
  display:flex;flex-direction:column;gap:4px;min-height:0;padding:6px 8px;border-radius:6px;
  background:color-mix(in srgb,var(--_k-surface) 55%,var(--paper));border:1px solid var(--edge);
}
.card-slot:not(.card-selected) .card-text {flex:1 1 0;min-height:44px;overflow:hidden}
.card-text .card-field {margin-top:auto}
.card-text .card-field ~ .card-field {margin-top:0}
.ccity-cards .card-body {font:var(--_k-text);white-space:pre-wrap}
.ccity-cards .card-face .card-field {color:var(--_k-muted);font:var(--_k-label)}
.card-field b {color:var(--_k-ink)}
.card-stats {display:flex;gap:6px;margin-top:auto}
.ccity-cards .card-stat {
  display:grid;grid-template-columns:auto auto;justify-content:center;align-items:center;column-gap:5px;flex:1;min-width:0;
  padding:2px 6px 3px;border-radius:8px;background:var(--_k-surface);border:1px solid var(--_k-frame);
}
.card-stat:not(:has(.ccity-oct)) {grid-template-columns:auto}
.ccity-cards .card-stat .ccity-oct {grid-area:1/1;width:14px;height:14px}
.card-stat:has(.ccity-oct) b {grid-column:2}
.card-stat b {grid-row:1;font:var(--_k-number);font-variant-numeric:tabular-nums}
.ccity-cards .card-stat .card-field-label {grid-row:2;grid-column:1/-1;text-align:center;min-width:0;font-size:10px;line-height:1.2;text-transform:uppercase;letter-spacing:.06em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.card-slot:not(.card-selected) .card-head strong {display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.card-slot:not(.card-selected) .card-face .card-body {display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden}
.card-slot:not(.card-selected) .card-text .card-field {white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ccity-cards :is(.card-left,.card-right) .card-slot:not(.card-selected) .card-face {
  position:absolute;left:0;top:0;transform-origin:0 0;transform:var(--projection,translate(-200%,-200%));
  width:${width}px;height:${height}px;opacity:0;background:none;border:0;box-shadow:none;
}
:is(.card-left,.card-right) .card-slot:not(.card-selected) .card-face > * {opacity:0}
.ccity-cards :is(.card-left,.card-right) .card-slot:not(.card-selected) .card-face:is(:hover,:focus-visible) {
  opacity:1;outline:6px solid var(--_cc-fg);outline-offset:3px;
}
.ccity-cards :is(.card-left,.card-right) .card-selected {
  position:absolute;z-index:1;max-height:calc(100% - 100px);
  left:clamp(8px,var(--card-x,50%) - var(--card-width)/2,100% - var(--card-width) - 8px);
  top:clamp(8px,var(--card-y,50%) - (var(--card-height) + var(--lift))/2,100% - var(--card-height) - var(--lift) - 92px);
}
.card-hud {
  position:absolute;bottom:84px;left:8px;right:8px;display:flex;flex-direction:column;
  align-items:center;gap:3px;max-height:calc(100% - 94px);
}
.card-bottom {max-width:100%;min-height:0;overflow:auto;scrollbar-width:thin}
.card-bottom .card-zone {display:flex;flex-direction:column-reverse;align-items:center;gap:6px;padding:3px;overflow:clip}
.card-bottom .card-row {max-width:100%;overflow-x:auto;overflow-y:hidden;overscroll-behavior:contain;padding:calc(var(--lift) + 4px) 4px 4px;gap:10px}
@media (min-height:561px) {
  .card-bottom .card-row:has(.card-selected .card-swipe) {padding-top:calc(var(--lift) + 52px)}
}
.card-bottom .card-row:not([hidden]):not(:empty) {display:flex}
.card-bottom .card-row:empty {display:none}
@media (prefers-reduced-motion:no-preference) {
  .ccity:not(.ccity-no-motion) .card-bottom .card-row:not(:empty) {
    transform:translateY(0);clip-path:inset(0);
    transition:transform 220ms ease-out,clip-path 220ms ease-out,display 220ms allow-discrete;
  }
  .ccity:not(.ccity-no-motion) .card-bottom .card-row[hidden] {
    transform:translateY(100%);clip-path:inset(0 0 100%);transition-timing-function:ease-in;
  }
  @starting-style {
    .ccity:not(.ccity-no-motion) .card-bottom .card-row:not([hidden]) {transform:translateY(100%);clip-path:inset(0 0 100%)}
  }
}
.card-exit {position:absolute;overflow:clip}
.card-exit .card-slot {position:absolute}
.ccity-cards .card-handle {padding:8px 12px 8px 16px;border-radius:24px;border-color:var(--_k-root-accent);background:var(--_cc-bg)}
.card-handle .ccity-oct {vertical-align:middle;margin-right:8px}
.card-count {
  display:inline-block;min-width:24px;margin-left:8px;padding:0 5px;border-radius:12px;
  background:color-mix(in srgb,var(--_k-root-accent) 16%,var(--_cc-bg));font-variant-numeric:tabular-nums;line-height:24px;
}
.card-count .ccity-number {display:inline-block}
.card-messages {background:var(--_cc-bg);padding:3px 10px;border-radius:12px;font-size:13px;overflow-wrap:anywhere;text-align:center}
.card-messages span:empty {display:none}
.card-messages span:not(:empty) + span:not(:empty) {margin-left:10px}
.card-actions:not(:empty) {
  display:flex;flex-wrap:wrap;flex:none;gap:6px;padding:4px 8px 8px;max-height:60%;
  overflow:auto;pointer-events:auto;background:var(--paper);
}
.card-actions[inert] {position:absolute;bottom:0;width:100%}
.ccity-cards .card-action {flex:auto;background:var(--_cc-bg);overflow-wrap:anywhere}
.ccity-cards .card-action:first-child {border-color:var(--_k-root-accent)}
.card-action[data-swipe=up]::before {content:"↑ " / ""}
.card-action[data-swipe=down]::before {content:"↓ " / ""}
.card-actions button:disabled {color:var(--_cc-muted);cursor:default}
.ccity-cards.card-match {
  --card-width:var(--city-card-width,144px);--card-height:var(--city-card-height,210px);
  display:grid;grid-template-rows:minmax(0,1fr) minmax(0,1fr) auto;
  gap:4px;padding:8px 8px 82px;background:var(--_cc-bg);pointer-events:auto;
}
.card-match :is(.card-left,.card-right) {
  display:flex;gap:8px;min-height:0;overflow:auto;align-items:stretch;
  border:1px solid var(--edge);border-radius:8px;padding:4px 8px;
}
.card-match :is(.card-left,.card-right) .card-zone {display:flex;flex-direction:column;min-width:0;gap:2px}
.card-match .card-zone-label {color:var(--_cc-muted);font:500 12px/1.4 var(--mono,monospace)}
.card-match :is(.card-left,.card-right) .card-row {display:flex;gap:8px;min-height:0;overflow:auto}
.card-match :is(.card-left,.card-right) .card-slot {
  display:flex;position:relative;flex:none;flex-direction:column;overflow:clip;
  width:var(--card-width);height:var(--card-height);color:var(--_k-ink);
  background:var(--paper) linear-gradient(var(--_k-tint),var(--paper) 45%);
  border:2px solid var(--_k-frame);border-radius:var(--_k-radius);
}
.ccity-cards.card-match :is(.card-left,.card-right) .card-slot .card-face {
  position:static;transform:none;width:100%;height:auto;opacity:1;
}
.card-match :is(.card-left,.card-right) .card-slot .card-face > * {opacity:1}
.ccity-cards.card-match :is(.card-left,.card-right) .card-slot.card-selected {
  position:relative;inset:auto;max-height:none;height:var(--card-height);
}
.card-match .card-hud {position:static;max-height:none;min-height:0}
.card-match .card-bottom {width:100%}
.card-match .card-bottom .card-zone {padding:0}
.card-match .card-bottom .card-row {padding-top:calc(var(--lift) + 4px)}
.card-match .card-messages {border:1px solid var(--edge)}
@container ccity (max-width:760px) {
  .ccity-cards.card-match {--card-width:var(--city-card-width,120px);--card-height:var(--city-card-height,170px)}
}
@container ccity (max-width:760px) {
  .card-messages span {display:block}
}
@media (max-height:560px) {
  .ccity-cards {--card-height:var(--city-card-compact-height,106px)}
  .card-slot:not(.card-selected) .card-face :is(.card-window,.card-text,.card-stats) {display:none}
}
@media (forced-colors:active) {
  .ccity-cards .card-slot.card-selected {outline-color:Highlight}
  .ccity-cards .card-cost {forced-color-adjust:none;background:CanvasText;color:Canvas}
}
`;
