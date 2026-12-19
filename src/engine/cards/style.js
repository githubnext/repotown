import { width, height, paperTint } from "./ground.js";

export const CSS = `
.ccity-cards {
  --paper:color-mix(in srgb,var(--_cc-fg) ${paperTint}%,var(--_cc-bg));
  --edge:color-mix(in srgb,var(--_cc-fg) 32%,var(--_cc-bg));
  --card-height:206px;--lift:56px;--card-width:178px;
  position:absolute;inset:0;overflow:clip;pointer-events:none;font-variant-ligatures:none;
}
.ccity-cards [hidden],.card-handle[aria-expanded=false] .card-hide,.card-handle[aria-expanded=true] .card-show {display:none}
.ccity-cards button {background:var(--paper);border-color:var(--edge);pointer-events:auto;min-height:44px;font-size:14px}
.ccity-cards button:is(:hover,:focus-visible,[aria-pressed=true]) {border-color:var(--_cc-accent)}
.card-bottom .card-slot,.card-exit .card-slot,.card-slot.card-selected {
  display:flex;flex-direction:column;position:relative;flex:none;overflow:clip;
  width:var(--card-width);height:var(--card-height);background:var(--paper);
  border:1px solid var(--edge);border-radius:12px;box-shadow:inset 0 3px var(--_cc-accent);
}
.ccity-cards .card-slot.card-selected {
  height:calc(var(--card-height) + var(--lift));border-color:var(--_cc-bg);
  outline:3px solid var(--_cc-accent);box-shadow:0 3px 0 var(--_cc-bg);
}
.card-bottom .card-selected {margin-top:calc(-1 * var(--lift))}
.card-swipe {user-select:none}
.card-swipe:not([aria-pressed=true].card-scroll),.card-swipe > :is(.ccity-oct,.card-subtitle,strong) {touch-action:pan-x pinch-zoom}
.ccity-cards .card-face {
  display:flex;flex-direction:column;align-items:flex-start;text-align:left;overflow-wrap:anywhere;gap:6px;line-height:1.35;
  flex:auto;width:100%;overflow:hidden;padding:12px;background:none;border:0;
}
.ccity-cards .card-face:hover {background:color-mix(in srgb,var(--_cc-accent) 7%,transparent)}
.card-selected .card-face {overflow:auto;scrollbar-width:thin;overscroll-behavior:contain}
.card-selected .card-face > * {flex:none}
.ccity-cards .card-back {align-items:center;justify-content:center;border:3px double var(--edge);min-height:76px}
.ccity-cards .ccity-oct {color:var(--_cc-accent);width:20px;height:20px}
.ccity-cards .card-art {width:100%;aspect-ratio:3/2;object-fit:cover;border-radius:8px;background:var(--_cc-bg)}
.card-slot:not(.card-selected) .card-face:has(.card-art) .card-body {display:none}
.ccity-cards :is(.card-subtitle,.card-field,.card-hint) {color:var(--_cc-muted);font:500 12px/1.4 var(--mono,monospace)}
.card-face :is(.card-subtitle,.card-field) {color:color-mix(in srgb,var(--_cc-fg) 32%,var(--_cc-muted))}
.ccity-cards .card-body {font-weight:400;white-space:pre-wrap}
.ccity-cards .card-face strong {font-size:16px;line-height:1.2}
.card-slot:not(.card-selected) .card-face :is(strong,.card-body,.card-subtitle) {display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.card-slot:not(.card-selected) .card-face .card-body {-webkit-line-clamp:3}
.card-face .card-field {margin-top:auto}
.card-slot:not(.card-selected) .card-field ~ .card-field {display:none}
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
.ccity-cards .card-handle {padding:8px 12px 8px 16px;border-radius:24px;border-color:var(--_cc-accent);background:var(--_cc-bg)}
.card-handle .ccity-oct {vertical-align:middle;margin-right:8px}
.card-count {
  display:inline-block;min-width:24px;margin-left:8px;padding:0 5px;border-radius:12px;
  background:color-mix(in srgb,var(--_cc-accent) 16%,var(--_cc-bg));font-variant-numeric:tabular-nums;line-height:24px;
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
.ccity-cards .card-action:first-child {border-color:var(--_cc-accent)}
.card-action[data-swipe=up]::before {content:"↑ " / ""}
.card-action[data-swipe=down]::before {content:"↓ " / ""}
.card-actions button:disabled {color:var(--_cc-muted);cursor:default}
.card-controls:not(:empty) {display:flex;flex-wrap:wrap;justify-content:center;gap:6px;max-height:140px;overflow:auto;pointer-events:auto}
.card-controls .card-action {padding:6px 12px;border-radius:8px;background:var(--_cc-bg)}
.card-controls button:disabled {color:var(--_cc-muted);cursor:default}
@container ccity (max-width:760px) {
  .card-messages span {display:block}
}
@media (max-height:560px) {
  .ccity-cards {--card-height:106px}
  .card-slot:not(.card-selected) .card-face :is(.card-body,.card-field,.card-art) {display:none}
}
@media (forced-colors:active) {
  .ccity-cards .card-slot.card-selected {outline-color:Highlight}
}
`;
