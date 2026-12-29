// Viewer styles and colour helpers: the HUD stylesheet and the Primer semantic palettes the theme falls back to.
import { clamp } from "../util.js";

const CSS = `
.ccity{--_cc-bg:var(--city-bg,var(--ui-bg,#0d1117));--_cc-fg:var(--city-fg,var(--ui-hi,#f0f6fc));--_cc-muted:var(--ui-fg,#9198a1);--_cc-line:var(--city-line,var(--ui-line,#3d444d));--_cc-accent:var(--city-accent,var(--ui-accent,#3fb950));--_cc-panel:color-mix(in srgb,var(--_cc-bg) 82%,transparent);position:relative;display:flex;flex-direction:column;width:100%;height:100%;min-height:220px;background:var(--_cc-bg);color:var(--_cc-fg);font:13px var(--sans,system-ui,sans-serif);overflow:hidden;box-sizing:border-box}
.ccity{container:ccity / inline-size}
.ccity-number{position:relative;font-variant-numeric:tabular-nums}
.ccity-number>span:first-child{opacity:0}
.ccity-reel{position:absolute;right:0;top:0;pointer-events:none}
.ccity-reel::before{content:attr(data-final)}
.ccity-economy-coin{position:absolute;left:-7px;top:-7px;pointer-events:none;border-radius:50%;background:var(--_cc-bg);opacity:0}
.ccity *{box-sizing:border-box}.ccity button{font:600 12px var(--sans,system-ui,sans-serif);color:inherit;background:var(--_cc-panel);border:1px solid var(--_cc-line);border-radius:10px;padding:5px 10px;min-height:32px;min-width:32px;cursor:pointer;transition:background .16s,box-shadow .16s}
.ccity button:hover{background:color-mix(in srgb,var(--_cc-accent) 14%,var(--_cc-bg));box-shadow:0 2px 10px color-mix(in srgb,var(--_cc-accent) 18%,transparent)}.ccity button[aria-pressed=true]{border-color:var(--_cc-accent)}
.ccity :focus-visible{outline:2px solid var(--_cc-accent);outline-offset:-2px}
.ccity-map{position:relative;flex:1;min-height:0;overflow:hidden}.ccity-map canvas{position:absolute;inset:0;display:block;width:100%;height:100%}.ccity-gl{touch-action:none;cursor:grab}.ccity-gl.ccity-drag{cursor:grabbing}.ccity-labels{pointer-events:none}
.ccity-cursor{position:absolute;pointer-events:none;transform:translate(-50%,-50%);width:24px;height:24px;border:3px solid var(--_cc-fg);border-radius:50%;box-shadow:0 0 0 2px var(--_cc-bg),inset 0 0 0 2px var(--_cc-bg)}
.ccity-cursor::after{content:"";position:absolute;inset:6px;border-radius:50%;background:var(--_cc-accent);outline:1px solid var(--_cc-bg)}
.ccity-gamepad{z-index:100;user-select:none}
.ccity-gamepad span{position:absolute;left:18px;top:16px;padding:1px 4px;border:1px solid var(--_cc-accent);border-radius:6px;background:var(--_cc-bg);color:var(--_cc-fg);font:700 12px var(--mono,monospace)}
.ccity-pad-left span{left:auto;right:18px}.ccity-pad-above span{top:auto;bottom:16px}
.ccity-hud{position:absolute;top:10px;left:10px;right:10px;display:flex;gap:8px;align-items:flex-start;justify-content:space-between;pointer-events:none}.ccity-hud>*{pointer-events:auto}
.ccity-hud .ccity-head{display:flex;flex-direction:column;gap:6px;min-width:0;max-width:70%;pointer-events:none}
.ccity-head .ccity-pill,.ccity-head .ccity-chip{pointer-events:auto}
.ccity-goal{width:min(320px,100%);border:1px solid var(--_cc-line);border-radius:14px;background:var(--_cc-bg);padding:10px;font:14px/1.45 var(--sans,system-ui,sans-serif);font-variant-ligatures:none;overflow-wrap:anywhere}
.ccity-goal header{display:flex;align-items:center;gap:10px}.ccity-goal .ccity-face{width:36px;height:36px}
.ccity-goal small{font:12px var(--mono,monospace);color:var(--_cc-muted)}.ccity-goal h2{margin:2px 0 0;font:700 16px/1.2 var(--display,system-ui,sans-serif)}
.ccity-goal p{margin:8px 0 0}.ccity-goal.complete{border-color:var(--_cc-accent)}
.ccity .ccity-goal :is(button,a){display:flex;align-items:center;justify-content:center;pointer-events:auto;width:100%;min-height:32px;margin-top:8px;padding:5px 10px;border:1px solid var(--_cc-accent);border-radius:10px;background:color-mix(in srgb,var(--_cc-accent) 12%,var(--_cc-bg));color:inherit;font:inherit;font-weight:600;text-align:center;text-decoration:none;cursor:pointer}
.ccity-goal :is(button,a):hover{text-decoration:underline}
.ccity-ui-column{flex-direction:column}.ccity-ui-chart{display:flex;align-items:end;gap:1px;height:16px}.ccity-ui-chart i{width:3px}
.ccity-trend{position:relative;display:inline-flex}.ccity-trend-tip{display:none;position:absolute;z-index:8;top:calc(100% + 6px);left:0;width:min(220px,70vw);padding:8px 10px;border:1px solid var(--_cc-line);border-radius:12px;background:var(--_cc-bg);color:var(--_cc-fg);box-shadow:0 8px 28px #0005;font:12px/1.45 var(--sans,system-ui,sans-serif);white-space:normal;text-transform:none;letter-spacing:normal}
.ccity-trend:is(:hover,:focus-within)>.ccity-trend-tip{display:block}.ccity-trend-tip strong{display:block;font-size:13px}.ccity-trend-note{display:block;margin-top:3px;color:var(--_cc-muted);font-size:11px}
.ccity-trend-tip .ccity-ui-history{width:100%;height:42px;justify-content:space-between;gap:2px;margin-top:5px}.ccity-trend-tip .ccity-ui-history i{flex:1;width:auto;max-width:7px;border-radius:2px 2px 0 0}
.ccity-ui-spark{height:12px;gap:1px}.ccity-ui-spark:empty{display:none}.ccity-ui-spark i{width:2px}
.ccity .ccity-chip,.ccity-pill{display:inline-flex;align-items:center;gap:6px;font:600 11px var(--mono,ui-monospace,monospace);letter-spacing:.06em;text-transform:uppercase;white-space:nowrap}
.ccity-pill{padding:2px 8px;border-radius:999px;border:1px solid currentColor}
.ccity button.ccity-stars[aria-disabled=true]{cursor:default;box-shadow:none;background:var(--_cc-panel)}.ccity button.ccity-stars[aria-pressed=true]{border-color:var(--city-attention,var(--city-run,#d29922))}
.ccity-stars .ccity-oct{color:var(--city-attention,var(--city-run,#e3b341))}.ccity-light .ccity-stars .ccity-oct{color:var(--city-attention,var(--city-run,#9a6700))}
.ccity-stars b{text-transform:none}
.ccity-stats{display:flex;flex-wrap:wrap;gap:5px}.ccity .ccity-chip{flex-shrink:0;min-height:0;min-width:0;padding:5px 9px;border:1px solid var(--_cc-line);border-radius:999px;background:var(--_cc-panel);backdrop-filter:blur(10px);color:var(--_cc-muted)}.ccity-chip b{color:var(--_cc-fg);font-size:12px}
@container ccity (max-width:900px){
.ccity-ui-spark{display:none}
}
.ccity-dot{display:inline-block;width:8px;height:8px;border-radius:2px;flex:none}.ccity-oct{display:inline-block;flex:none;vertical-align:-2px;margin-right:4px}.ccity-icons{display:inline-flex;gap:1px;flex:none}.ccity-icons .ccity-oct{margin:0}.ccity-face{width:15px;height:15px;border-radius:50%;border:1.5px solid;object-fit:cover;flex:none;vertical-align:-3px;box-sizing:border-box}.ccity-chip .ccity-icons{margin-right:4px;vertical-align:-3px}
.ccity a.ccity-gh{display:inline-flex;align-items:center;font:600 12px var(--mono,ui-monospace,monospace);color:var(--_cc-accent);background:var(--_cc-panel);border:1px solid var(--_cc-line);border-radius:10px;padding:5px 10px;min-height:32px;box-sizing:border-box;text-decoration:none;max-width:22ch;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ccity a.ccity-gh:hover,.ccity a.ccity-gh:focus-visible{text-decoration:underline}.ccity a.ccity-gh[hidden]{display:none}
.ccity-bar{display:flex;flex-wrap:wrap;gap:4px;justify-content:flex-end;min-width:0;max-width:100%}
.ccity-hud>.ccity-bar{pointer-events:none}.ccity-bar :is(button,a[href]){pointer-events:auto}
.ccity-dashboard-dock{display:flex;flex-wrap:wrap;gap:4px}.ccity-dashboard-dock:empty{display:none}
.ccity .ccity-dashboard-button{display:inline-flex;align-items:center;pointer-events:auto;max-width:100%;overflow-wrap:anywhere;border-radius:12px}
.ccity .ccity-dashboard-button,.ccity-minimap summary{font:600 11px var(--mono,ui-monospace,monospace);letter-spacing:.08em;text-transform:uppercase;color:var(--_cc-muted)}
.ccity-dashboard{position:absolute;z-index:4;inset:var(--_cc-dock-top,10px) 10px auto auto;width:min(296px,calc(100% - 20px));height:auto;max-width:none;max-height:calc(100% - var(--_cc-dock-top,10px) - var(--_cc-dock-bottom,10px));margin:0;padding:6px 8px 8px;border:1px solid var(--_cc-line);border-radius:12px;background:color-mix(in srgb,var(--_cc-bg) 55%,transparent);backdrop-filter:blur(4px);box-shadow:0 8px 24px color-mix(in srgb,#010409 40%,transparent);color:var(--_cc-fg);overflow:auto;overscroll-behavior:contain;font:12px/1.4 var(--sans,system-ui,sans-serif);font-variant-ligatures:none;scrollbar-width:thin}
.ccity-dashboard[open]{display:flex;flex-direction:column}.ccity-dashboard>*{flex:none}
.ccity-dashboard[data-side=left]{inset:var(--_cc-dock-top,10px) auto auto 10px}
.ccity-dashboard[data-full-size]{position:fixed;z-index:8;inset:10px;width:auto;height:auto;max-height:none;translate:none!important;background:var(--_cc-bg);backdrop-filter:none}
.ccity-dashboard[data-collapsed]{width:auto;max-width:min(296px,calc(100% - 20px));padding:6px 10px}
.ccity-dashboard[data-collapsed]>:not(header){display:none}
.ccity-dashboard>header{display:flex;justify-content:space-between;align-items:center;gap:6px}
.ccity-dashboard:not([data-collapsed])>header{padding-bottom:6px}
.ccity-dashboard[data-full-size]>header{position:sticky;top:-6px;z-index:2;background:inherit}
.ccity .ccity-dashboard-size{display:grid;place-items:center;flex:none;padding:4px;min-width:28px;min-height:28px;border-radius:6px}
.ccity-dashboard:is(.ccity-project,[data-collapsed]) .ccity-dashboard-size{display:none}
.ccity-dashboard h2,.ccity-dashboard h3{margin:0;font-variant-ligatures:none}
.ccity-dashboard h2{min-width:0;overflow:hidden;font:inherit}
.ccity-dashboard .ccity-dashboard-toggle{display:block;max-width:100%;min-height:0;min-width:0;padding:0;border:0;border-radius:6px;background:none;box-shadow:none;color:var(--_cc-muted);font:600 11px/1.4 var(--mono,ui-monospace,monospace);letter-spacing:.08em;text-transform:uppercase;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer}
.ccity-dashboard .ccity-dashboard-toggle:hover{background:none;box-shadow:none;color:var(--_cc-fg)}
.ccity-dashboard-marker-toggle::before{content:"▼︎";display:inline-block;width:1.4em;font-size:.8em;letter-spacing:0}
.ccity-dashboard[data-collapsed] .ccity-dashboard-marker-toggle::before,.ccity-dashboard-button[aria-pressed=false] .ccity-dashboard-marker-toggle::before{content:"▶︎"}
.ccity-dashboard-filters{display:flex;flex-wrap:wrap;gap:6px;padding-bottom:6px}
.ccity-dashboard-filters:empty{display:none}
.ccity-dashboard-filters label{display:flex;flex:1 1 120px;flex-direction:column;align-items:stretch;gap:2px;color:var(--_cc-muted);font:600 10px/1.4 var(--mono,monospace);letter-spacing:.08em;text-transform:uppercase}
.ccity-dashboard input[type=text],.ccity-dashboard-filters select{width:100%;min-height:24px;max-width:none;padding:2px 6px;color:var(--_cc-fg);background:var(--_cc-bg);border:1px solid var(--_cc-line);border-radius:6px;font:12px var(--sans,system-ui,sans-serif);letter-spacing:normal;text-transform:none}
.ccity-dashboard-filters .ccity-dashboard-range{display:grid;flex-basis:100%;grid-template-columns:1fr auto;align-items:center}
.ccity-dashboard-range-value{color:var(--_cc-fg);font:600 12px var(--sans,system-ui,sans-serif);letter-spacing:normal;text-transform:none}
.ccity-dashboard input[type=range]{grid-column:1/-1;width:100%;min-width:0;min-height:24px;margin:0;accent-color:var(--_cc-accent)}
.ccity-dashboard :is(button,select,input):focus-visible{outline:2px solid var(--_cc-accent);outline-offset:2px}
.ccity-dashboard>[role=status]{order:9;margin:0;padding:4px 2px 0;color:var(--_cc-muted);font:10px var(--mono,monospace)}
.ccity-dashboard-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
.ccity-dashboard:has(.ccity-cognition):not([data-collapsed],[data-full-size]){width:min(410px,calc(100% - 20px));background:var(--_cc-bg)}
.ccity-cognition [role=group]{display:flex;gap:4px;flex-wrap:wrap;margin-bottom:6px}
.ccity-cognition p{margin:4px 0;overflow-wrap:anywhere}
.ccity-project{--_cc-inset:color-mix(in srgb,var(--_cc-fg) 4%,var(--_cc-bg));background:var(--_cc-bg);padding:6px 8px 8px;overflow:hidden}
.ccity-project:not([data-collapsed]){width:min(760px,calc(100% - 20px));max-height:min(404px,calc(100% - var(--_cc-dock-top,10px) - var(--_cc-dock-bottom,10px)))}
.ccity-project:has(.ccity-project-columns>section:only-child){max-width:260px}
.ccity-project:has(.ccity-project-columns>section:nth-child(2):last-child){max-width:510px}
.ccity-project .ccity-dashboard-toggle{font:700 15px/1.4 var(--display,var(--sans,system-ui));color:var(--_cc-fg);letter-spacing:normal;text-transform:none}
.ccity-project-tools{display:flex;gap:4px}
.ccity-project-tools:empty,.ccity-project[data-collapsed] .ccity-project-tools,.ccity-project>[role=status]:empty{display:none}
.ccity .ccity-project-tools button:not([hidden]){display:grid;place-items:center;padding:4px;min-width:26px;min-height:26px;border-radius:6px}
.ccity .ccity-project-tools button:disabled{color:var(--_cc-muted);cursor:default;box-shadow:none;background:none}
.ccity-project-tools button:first-child svg{transform:rotate(180deg)}
.ccity-project .ccity-project-columns{display:flex;flex:0 1 auto;min-height:0;overflow:auto;gap:8px;scrollbar-width:thin;scroll-snap-type:x proximity;overscroll-behavior:contain}
.ccity-project-columns section{display:flex;flex:1 0 min(242px,100%);flex-direction:column;min-width:0;background:var(--_cc-inset);border:1px solid var(--_cc-line);border-radius:8px;scroll-snap-align:start}
.ccity-project-columns section[data-drop]{outline:2px solid var(--_cc-accent);outline-offset:-2px;background:color-mix(in srgb,var(--_cc-accent) 12%,var(--_cc-bg))}
.ccity-project-columns h3{display:flex;align-items:center;gap:6px;overflow-wrap:anywhere;padding:6px 8px 0;font-size:12px;font-weight:600}
.ccity-project-columns svg{flex:none;width:14px;height:14px}
.ccity-project-columns h3 svg{color:var(--_cc-muted)}
.ccity-project-count{padding:0 6px;border-radius:2em;font:600 11px/16px var(--sans,system-ui);background:color-mix(in srgb,var(--_cc-fg) 10%,var(--_cc-bg))}
.ccity-project-columns ul{list-style:none;overflow:auto;scrollbar-width:thin;margin:0;padding:5px}
.ccity-project-columns ul:empty::before{content:"No items";display:block;color:var(--_cc-muted);text-align:center;padding:5px 0;border:1px dashed var(--_cc-line);border-radius:6px}
.ccity-project-columns li{display:flex;align-items:center;background:var(--_cc-bg);border:1px solid var(--_cc-line);border-radius:6px;padding:1px 2px}
.ccity-project-columns li+li{margin-top:3px}
.ccity-project-columns li[draggable=true]{cursor:grab}
.ccity-project-columns li:hover,.ccity-project-columns li:focus-within{border-color:var(--_cc-accent)}
.ccity-project-columns li button{display:flex;align-items:center;gap:5px;flex:1;min-width:0;min-height:24px;padding:0 4px;border:0;border-radius:4px;white-space:nowrap;font:600 12px/1.4 var(--sans,system-ui);background:none}
.ccity-project-columns li :is(small,span){overflow:hidden;text-overflow:ellipsis}
.ccity-project-columns small{flex:none;max-width:30%;color:var(--_cc-muted);font:11px var(--mono,monospace)}
.ccity-project-columns select{appearance:none;flex:none;width:24px;height:24px;padding:0;border:0;border-radius:4px;background:none;color:var(--_cc-muted);font:700 16px/1 system-ui;text-align:center;cursor:pointer}
.ccity-project-columns select:hover{color:var(--_cc-fg);background:var(--_cc-inset)}
.ccity-project-columns option{font:12px var(--sans,system-ui);color:var(--_cc-fg);background:var(--_cc-bg)}
.ccity-project-columns li button:hover{background:none;box-shadow:none;text-decoration:underline}
.ccity-dashboard-card{grid-column:span 2;min-width:0;overflow:auto;padding:8px 10px;background:color-mix(in srgb,var(--_cc-bg) 72%,transparent);border:1px solid var(--_cc-line);border-radius:8px}
.ccity-dashboard-card[data-kind=stat]{grid-column:span 1}
.ccity-dashboard-card>h3{font:600 12px/1.35 var(--sans,system-ui,sans-serif)}
.ccity-dashboard-stats{display:flex;flex-wrap:wrap;gap:6px;margin-top:4px}
.ccity-dashboard-stats>div{flex:1 1 72px;min-width:0}
.ccity-dashboard-stats strong{display:block;overflow-wrap:anywhere;font:700 16px/1.3 var(--mono,monospace)}
.ccity-dashboard-stats small{display:block;color:var(--_cc-muted);font:10px var(--mono,monospace)}
.ccity-dashboard-table{max-width:100%;max-height:168px;overflow:auto;margin-top:4px}
.ccity-dashboard table{border-collapse:collapse;width:100%;text-align:left;font:11px/1.35 var(--mono,monospace)}
.ccity-dashboard caption{display:none}
.ccity-dashboard :is(th,td){padding:3px 6px;border-bottom:1px solid var(--_cc-line);white-space:nowrap}
.ccity-dashboard th{position:sticky;top:0;background:var(--_cc-bg);color:var(--_cc-muted);font-weight:600}
.ccity-dashboard tbody tr:hover{background:color-mix(in srgb,var(--_cc-accent) 7%,var(--_cc-bg))}
.ccity-calendar-months{max-height:300px;overflow:auto;outline-offset:2px}
.ccity-dashboard table.ccity-calendar{--_cc-tone:var(--_cc-ok);table-layout:fixed;border-collapse:separate;border-spacing:2px}
.ccity-dashboard .ccity-calendar caption{display:table-caption;text-align:left;color:var(--_cc-fg);font:600 12px var(--sans,system-ui,sans-serif);padding:4px 0}
.ccity-dashboard .ccity-calendar :is(th,td){position:static;text-align:center;padding:3px 1px;border:0;white-space:normal;overflow-wrap:anywhere}
.ccity-dashboard .ccity-calendar th{font:600 10px var(--sans,system-ui,sans-serif)}
.ccity-dashboard .ccity-calendar td[data-level]{border:1px solid var(--_cc-line);border-radius:4px;color:var(--_cc-fg);vertical-align:top}
.ccity-calendar-date,.ccity-calendar-value{display:block}.ccity-calendar-value{font-size:10px}
.ccity-calendar td[data-level="1"]{background:color-mix(in srgb,var(--_cc-tone) 7%,var(--_cc-bg))}
.ccity-calendar td[data-level="2"]{background:color-mix(in srgb,var(--_cc-tone) 12%,var(--_cc-bg))}
.ccity-calendar td[data-level="3"]{background:color-mix(in srgb,var(--_cc-tone) 18%,var(--_cc-bg))}
.ccity-calendar td[data-level="4"]{background:color-mix(in srgb,var(--_cc-tone) 24%,var(--_cc-bg))}
.ccity-calendar-legend .ccity-activity i[data-level="1"]{background:color-mix(in srgb,var(--_cc-tone) 7%,var(--_cc-bg))}
.ccity-calendar-legend .ccity-activity i[data-level="2"]{background:color-mix(in srgb,var(--_cc-tone) 12%,var(--_cc-bg))}
.ccity-calendar-legend .ccity-activity i[data-level="3"]{background:color-mix(in srgb,var(--_cc-tone) 18%,var(--_cc-bg))}
.ccity-calendar-legend .ccity-activity i[data-level="4"]{background:color-mix(in srgb,var(--_cc-tone) 24%,var(--_cc-bg))}
.ccity-calendar[data-tone=open]{--_cc-tone:var(--_cc-open)}.ccity-calendar[data-tone=ok]{--_cc-tone:var(--_cc-ok)}.ccity-calendar[data-tone=warn]{--_cc-tone:var(--_cc-warn)}.ccity-calendar[data-tone=fail]{--_cc-tone:var(--_cc-fail)}.ccity-calendar[data-tone=info]{--_cc-tone:var(--_cc-info)}.ccity-calendar[data-tone=accent]{--_cc-tone:var(--_cc-accent)}.ccity-calendar[data-tone=done]{--_cc-tone:var(--_cc-done)}.ccity-calendar[data-tone=agent]{--_cc-tone:var(--_cc-agent)}.ccity-calendar[data-tone=run]{--_cc-tone:var(--_cc-run)}.ccity-calendar[data-tone=idle]{--_cc-tone:var(--_cc-idle)}
.ccity-dashboard-progress{--_cc-tone:var(--_cc-accent);display:block;height:4px;margin-top:4px;border-radius:2px;background:color-mix(in srgb,var(--_cc-line) 60%,transparent);overflow:hidden}.ccity-dashboard-progress>span{display:block;height:100%;border-radius:inherit;background:var(--_cc-tone)}
.ccity-dashboard-labels{display:inline-flex;flex-wrap:wrap;gap:4px}.ccity-dashboard-label{--_cc-tone:var(--_cc-idle);display:inline-block;padding:0 7px;border:1px solid color-mix(in srgb,var(--_cc-tone) 40%,transparent);border-radius:2em;background:color-mix(in srgb,var(--_cc-tone) 15%,var(--_cc-bg));color:var(--_cc-tone);font:600 10px/18px var(--sans,system-ui,sans-serif)}
.ccity-dashboard-label[data-tone=open],.ccity-dashboard-progress[data-tone=open]{--_cc-tone:var(--_cc-open)}.ccity-dashboard-label[data-tone=ok],.ccity-dashboard-progress[data-tone=ok]{--_cc-tone:var(--_cc-ok)}.ccity-dashboard-label[data-tone=warn],.ccity-dashboard-progress[data-tone=warn]{--_cc-tone:var(--_cc-warn)}.ccity-dashboard-label[data-tone=fail],.ccity-dashboard-progress[data-tone=fail]{--_cc-tone:var(--_cc-fail)}.ccity-dashboard-label[data-tone=info],.ccity-dashboard-progress[data-tone=info]{--_cc-tone:var(--_cc-info)}.ccity-dashboard-label[data-tone=accent],.ccity-dashboard-progress[data-tone=accent]{--_cc-tone:var(--_cc-accent)}.ccity-dashboard-label[data-tone=done],.ccity-dashboard-progress[data-tone=done]{--_cc-tone:var(--_cc-done)}.ccity-dashboard-label[data-tone=agent],.ccity-dashboard-progress[data-tone=agent]{--_cc-tone:var(--_cc-agent)}.ccity-dashboard-label[data-tone=run],.ccity-dashboard-progress[data-tone=run]{--_cc-tone:var(--_cc-run)}.ccity-dashboard-progress[data-tone=idle]{--_cc-tone:var(--_cc-idle)}
.ccity-dashboard-chart{--_cc-chart:var(--_cc-info,var(--_cc-accent));margin-top:4px}
.ccity-dashboard-card[data-kind=boxplot],.ccity-dashboard-card:has(.ccity-mean-bars){background:var(--_cc-bg)}
.ccity-mean-bars .measure{display:flex;justify-content:space-between;gap:6px;overflow-wrap:anywhere;margin-top:6px}
.ccity-mean-bars b{font:600 12px var(--mono,monospace)}
.ccity-mean-bars .track{position:relative;height:7px;margin:5px 0 8px;background:var(--_cc-line);border-radius:3px}
.ccity-mean-bars .track span{display:block;height:100%;background:var(--_cc-ok);border-radius:inherit}
.ccity-mean-zero{position:absolute;inset-block:-2px;border-left:1px solid var(--_cc-muted)}
.ccity-mean-ci{position:absolute;inset-block:-2px;border-inline:1px solid currentColor}
.ccity-mean-ci::before{content:"";position:absolute;inset:5px 0;border-top:1px solid currentColor;outline:1px solid var(--_cc-bg)}
.ccity-mean-key{float:right;color:var(--_cc-muted);font-size:11px}
.ccity-mean-details>div{display:flex;flex-wrap:wrap;justify-content:space-between;gap:0 6px;overflow-wrap:anywhere;font:11px/1.6 var(--sans,system-ui,sans-serif);font-variant-numeric:tabular-nums}
.ccity-mean-details{clear:both;padding-top:4px}
@media(forced-colors:active){.ccity-mean-bars .track span{forced-color-adjust:none;background:Highlight}}
.ccity-dashboard-readings .ccity-dashboard-distribution{background:var(--_cc-bg);padding:4px;margin-top:4px;border-radius:4px;font-family:var(--sans,system-ui,sans-serif)}
.ccity-boxplot{display:grid;gap:8px;margin:6px 4px;overflow-wrap:anywhere;font:11px/1.45 var(--sans,system-ui,sans-serif);font-variant-numeric:tabular-nums}
.ccity-boxplot-label{display:flex;justify-content:space-between;gap:6px}
.ccity-boxplot-axis{border-top:1px solid var(--_cc-line);padding-top:2px}
.ccity-boxplot-axis,.ccity-boxplot-key{font-size:11px;color:var(--_cc-muted)}
.ccity-boxplot svg{display:block;color:var(--_cc-info,var(--_cc-accent))}
.ccity-boxplot-ci{color:var(--_cc-fg)}
@media(forced-colors:active){.ccity-boxplot svg,.ccity-boxplot-ci{color:CanvasText}}
.ccity-dashboard-readings{margin-top:4px;font:11px var(--mono,monospace)}
.ccity-dashboard-readings summary{width:fit-content;color:var(--_cc-fg);cursor:pointer}
.ccity-dashboard-readings pre{max-height:168px;overflow:auto;margin:4px 0 0;font:inherit;white-space:pre-wrap;overflow-wrap:anywhere}
.ccity-dashboard-bars{display:grid;grid-template-columns:fit-content(35%) minmax(36px,1fr) fit-content(35%);gap:4px 8px;max-height:240px;overflow:auto;margin:6px 0 0;padding:0;list-style:none;font:11px/1.4 var(--mono,monospace);overflow-wrap:anywhere}
.ccity-dashboard-bars li{display:grid;grid-template-columns:subgrid;grid-column:1/-1;align-items:center}
.ccity-dashboard-bars li>span:last-child{text-align:right}
.ccity-dashboard-bars [aria-hidden]{position:relative;height:10px}
.ccity-dashboard-bars [aria-hidden]::before{content:"";position:absolute;left:clamp(0px,var(--zero),100% - 1px);top:-2px;bottom:-2px;border-left:1px solid var(--_cc-muted)}
.ccity-dashboard-bars i{display:block;height:100%;background:var(--_cc-info,var(--_cc-accent));border-radius:2px}
.ccity-dashboard-bin{fill:var(--_cc-chart);stroke:var(--_cc-bg);stroke-width:1}
@media(forced-colors:active){.ccity-dashboard-bars i{forced-color-adjust:none;background:Highlight}.ccity-dashboard-bin{fill:Highlight;stroke:Canvas}}
.ccity-dashboard-plot{display:grid;grid-template-columns:minmax(0,auto) minmax(0,1fr);align-items:stretch;gap:6px}
.ccity-dashboard-plot-area{position:relative;min-width:0}
.ccity-dashboard-plot-svg{display:block;width:100%;height:64px;overflow:visible}
.ccity-dashboard[data-full-size] .ccity-dashboard-plot-svg{height:clamp(128px,28dvh,320px)}
.ccity-activity{--_cc-tone:var(--_cc-ok);--_cc-cell:8px;display:inline-grid;grid-auto-flow:column;grid-template-rows:repeat(var(--_cc-rows,7),var(--_cc-cell));grid-auto-columns:var(--_cc-cell);gap:2px;vertical-align:middle}.ccity-activity i{border-radius:2px;background:color-mix(in srgb,var(--_cc-line) 50%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--_cc-fg) 6%,transparent)}.ccity-activity i[data-level="1"]{background:color-mix(in srgb,var(--_cc-tone) 32%,var(--_cc-bg))}.ccity-activity i[data-level="2"]{background:color-mix(in srgb,var(--_cc-tone) 56%,var(--_cc-bg))}.ccity-activity i[data-level="3"]{background:color-mix(in srgb,var(--_cc-tone) 78%,var(--_cc-bg))}.ccity-activity i[data-level="4"]{background:var(--_cc-tone)}.ccity-activity i[data-empty]{opacity:.4}.ccity-activity[data-tone=open]{--_cc-tone:var(--_cc-open)}.ccity-activity[data-tone=ok]{--_cc-tone:var(--_cc-ok)}.ccity-activity[data-tone=warn]{--_cc-tone:var(--_cc-warn)}.ccity-activity[data-tone=fail]{--_cc-tone:var(--_cc-fail)}.ccity-activity[data-tone=info]{--_cc-tone:var(--_cc-info)}.ccity-activity[data-tone=accent]{--_cc-tone:var(--_cc-accent)}.ccity-activity[data-tone=done]{--_cc-tone:var(--_cc-done)}.ccity-activity[data-tone=agent]{--_cc-tone:var(--_cc-agent)}.ccity-activity[data-tone=run]{--_cc-tone:var(--_cc-run)}.ccity-activity[data-tone=idle]{--_cc-tone:var(--_cc-idle)}.ccity-activity-legend{display:inline-flex;align-items:center;gap:4px;color:var(--_cc-muted);font-size:11px}.ccity-activity-legend .ccity-activity{--_cc-cell:9px}.ccity-activity-foot{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:4px 8px;margin-top:6px;color:var(--_cc-muted);font-size:11px}.ccity-dashboard-activity figure{margin:0;overflow-x:auto}.ccity-dashboard-activity figure+figure{margin-top:8px}.ccity-dashboard-activity figcaption{color:var(--_cc-muted);font-size:11px;margin-bottom:4px}.ccity-dashboard-activity figure>.ccity-activity{--_cc-cell:9px;gap:3px}.ccity-dashboard[data-full-size] .ccity-dashboard-activity figure>.ccity-activity{--_cc-cell:14px}.ccity-chip.ccity-ui-activity{display:inline-flex;align-items:center;gap:6px}.ccity-ui-activity .ccity-activity{--_cc-cell:6px;gap:1px}
.ccity-dashboard-gridline{stroke:var(--_cc-line);stroke-width:.35;vector-effect:non-scaling-stroke}
.ccity-dashboard-line{stroke:var(--_cc-chart);stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round;vector-effect:non-scaling-stroke}
.ccity-dashboard-point{fill:var(--_cc-bg);stroke:var(--_cc-chart);stroke-width:1.2;vector-effect:non-scaling-stroke}
.ccity-dashboard-point-open{fill:none}
.ccity-dashboard-y-axis{display:flex;flex-direction:column;justify-content:space-between;max-width:16ch;color:var(--_cc-muted);font:10px/1.3 var(--mono,monospace);text-align:right}
.ccity-dashboard-y-axis span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ccity-dashboard-axis{grid-column:2;color:var(--_cc-muted);font:10px var(--mono,monospace)}
.ccity-dashboard-axis>div{display:flex;justify-content:space-between;gap:8px}
.ccity-dashboard-chart[data-series="1"] .ccity-dashboard-legend{display:none}
.ccity-dashboard-legend{display:flex;flex-wrap:wrap;gap:2px 10px;margin:4px 0 0;padding:0;list-style:none}
.ccity-dashboard-legend li{display:flex;align-items:center;gap:6px;min-height:18px;color:var(--_cc-fg);font-size:11px}
.ccity-dashboard-legend-sample{display:block;width:20px;height:12px;flex:none;overflow:visible}
@media(forced-colors:active){.ccity-dashboard{forced-color-adjust:auto;color:CanvasText;background:Canvas;border:1px solid CanvasText;backdrop-filter:none;box-shadow:none}.ccity-dashboard .ccity-dashboard-card{background:Canvas;border-color:CanvasText;color:CanvasText}.ccity-dashboard :is(button,select,input){background:Field;color:FieldText;border-color:FieldText}.ccity-dashboard :is(button,select,input):focus-visible{outline-color:Highlight}.ccity-dashboard-gridline{stroke:CanvasText;stroke-opacity:.35}.ccity-dashboard-line{stroke:Highlight;stroke-width:2}.ccity-dashboard-point{fill:Canvas;stroke:Highlight}.ccity-dashboard-point-open{fill:none}.ccity-dashboard :is(th,td){border-color:CanvasText}.ccity-dashboard tbody tr:hover{outline:1px solid Highlight;background:Canvas}}
.ccity-layers,.ccity-map-data{margin:56px 12px auto auto;width:min(300px,92vw);max-height:calc(100dvh - 72px);overflow:auto;overflow-wrap:anywhere;border-radius:12px;border:1px solid var(--_cc-line);background:var(--_cc-bg);color:var(--_cc-fg);padding:12px;box-shadow:0 8px 24px #0004;font:14px var(--sans,system-ui,sans-serif)}
.ccity-map-data form{display:flex;align-items:center;justify-content:space-between}
.ccity-map-scale:not([hidden]){display:flex;align-items:center;gap:3px;width:272px;padding:3px 6px;color:white;font:11px var(--mono,monospace)}
.ccity-map-scale i{flex:1;height:8px}
.ccity-layers::backdrop{background:transparent}
.ccity-layers form,.ccity-layers label:not([hidden]){display:flex;align-items:center;gap:10px;justify-content:space-between}
.ccity-episodes:not([hidden]),.ccity-layer-controls:not([hidden]){display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin:0 0 8px 4px}
.ccity-layers select{min-height:32px;max-width:100%;font:inherit;color:inherit;background:var(--_cc-bg);border:1px solid var(--_cc-line);border-radius:6px}
.ccity-layers:not([data-graph=towngraph]):has(.ccity-episodes:not([hidden]) .ccity-provenance){width:min(390px,92vw)}
.ccity-provenance{width:100%;min-width:0;display:flex;flex-wrap:wrap;gap:6px;align-items:center;line-height:1.35}
.ccity-provenance>strong,.ccity-provenance ol,.ccity-layers .ccity-provenance input{width:100%;margin:0}
.ccity-layers .ccity-provenance input[type=text]{height:32px;color:inherit;background:var(--_cc-bg);border:1px solid var(--_cc-line);border-radius:6px}
.ccity-provenance ol{max-height:min(27vh,210px);overflow:auto;padding-left:48px}
.ccity-provenance li{padding:5px 0;border-top:1px solid var(--_cc-line)}
.ccity-trace-dialog{width:min(1200px,94vw);max-height:94dvh;overflow:auto;background:var(--_cc-bg);color:var(--_cc-fg);border:1px solid var(--_cc-line);border-radius:12px;padding:12px;font:14px var(--sans,system-ui,sans-serif)}
.ccity-trace-setup,.ccity-trace{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.ccity-trace-setup>p,.ccity-trace-setup>strong{flex-basis:100%;margin:0}
.ccity-trace-setup label,.ccity-trace label{display:flex;align-items:center;gap:6px}
.ccity-trace-setup input[type=text],.ccity-trace input[type=text]{width:min(360px,65vw)}
.ccity-trace-setup :is(input,button),.ccity-trace :is(input,select,button){min-height:32px;font:inherit;color:inherit;background:var(--_cc-bg);border:1px solid var(--_cc-line);border-radius:6px}
.ccity-trace-view{height:68dvh;min-height:420px;margin-top:12px}
.ccity-trace{position:absolute;z-index:5;left:8px;right:8px;bottom:8px;padding:10px;background:var(--_cc-bg);color:var(--_cc-fg);border:1px solid var(--_cc-line);border-radius:8px;max-height:45%;overflow:auto}
.ccity-trace input[type=range]{flex:1;min-width:120px;accent-color:var(--_cc-accent)}
.ccity-trace ol{flex-basis:100%;margin:0;max-height:64px;overflow:auto}
.ccity-trace [role=alert],.ccity-trace-setup [role=alert]{color:var(--_cc-fg)}
@media(forced-colors:active){.ccity-trace-dialog,.ccity-trace{color:CanvasText;background:Canvas;border-color:CanvasText}}
.ccity-layers form{padding-bottom:8px;border-bottom:1px solid var(--_cc-line)}
.ccity-layers label{min-height:40px;cursor:pointer;overflow-wrap:anywhere}
.ccity-layers input{accent-color:var(--_cc-accent);width:16px;height:16px;flex:none}
.ccity-layers label span:last-child{margin-left:auto;border-left:5px solid var(--wire);padding-left:8px;font:12px var(--mono,monospace)}
.ccity-graph-launch:not([hidden]){display:flex;gap:6px;margin:10px 0;flex-wrap:wrap}
.ccity-graph-launch button{flex:auto}
.ccity-layers[data-graph=towngraph] .ccity-graph-evidence,.ccity-graph-stage~.ccity-islands{display:none}
.ccity-graph-options{padding:8px 0;border-bottom:1px solid var(--_cc-line)}
.ccity-graph-options>div{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px}
.ccity-graph-caption{margin-top:6px;font-size:12px;line-height:1.4}
.ccity-graph-stage{position:absolute;inset:0;isolation:isolate;overflow:clip;touch-action:none;cursor:grab;user-select:none}
.ccity-graph-stage::before{content:"";position:absolute;inset:0;background:var(--_cc-bg);opacity:var(--graph-opacity,0)}
.ccity-graph-grid{position:absolute;inset:0;opacity:0;pointer-events:none;background-image:linear-gradient(26.565deg,transparent calc(50% - 1px),var(--_cc-line) 50%,transparent calc(50% + 1px)),linear-gradient(-26.565deg,transparent calc(50% - 1px),var(--_cc-line) 50%,transparent calc(50% + 1px))}
.ccity-graph-stage:active{cursor:grabbing}
.ccity-graph-stage canvas[hidden]{display:none}
.ccity-graph-stage canvas,.ccity-graph-overlay{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.ccity-graph-repo{position:absolute;display:flex;align-items:center;gap:6px;white-space:nowrap}
.ccity-graph-repo strong{overflow:hidden;text-overflow:ellipsis;background:var(--_cc-bg);font:600 12px var(--mono,monospace)}
.ccity-graph-repo::after{content:"";flex:1;border-top:1px solid var(--_cc-line)}
.ccity .ccity-graph-overlay button{position:absolute;display:flex;align-items:end;justify-content:center;pointer-events:auto;color:var(--_cc-fg);background:transparent;padding:0;min-height:0;min-width:0;border:0;outline:none;box-shadow:none}
.ccity .ccity-graph-overlay button span{position:absolute;top:79%;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;background:var(--_cc-bg);padding:0 3px;line-height:1.15}
.ccity .ccity-graph-overlay.compact button:not(:hover,:focus-visible,[aria-pressed=true]) span{display:none}
.ccity .ccity-graph-overlay button:is(:hover,:focus-visible,[aria-pressed=true]){z-index:1}
.ccity .ccity-graph-overlay button:is(:hover,:focus-visible,[aria-pressed=true]) span{display:block;max-width:min(36ch,60vw)}
.ccity .ccity-graph-overlay button:is(:hover,:focus-visible,.source,[aria-pressed=true])::before{content:"";position:absolute;left:18%;top:21.6%;width:64%;height:64%;box-sizing:border-box;transform:scaleY(.5) rotate(45deg);border:3px solid var(--_cc-accent);pointer-events:none}
.ccity .ccity-graph-overlay button.source::before{border-style:dashed}
.ccity-graph-notice:not(:empty){position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);max-width:90%;width:max-content;background:var(--_cc-bg);padding:4px 8px;pointer-events:none}
.ccity[hidden],.ccity-overview .ccity-head{display:none}
.ccity-overview .ccity-foot:not(:has(.ccity-dashboard-dock:not(:empty),.ccity-minimap .ccity-ecosystem)){display:none}
.ccity-overview .ccity-foot .ccity-daylight{display:none}
.ccity-overview .ccity-hud{justify-content:flex-end}
.ccity-gl.ccity-island-hit{cursor:pointer}
.ccity .ccity-island-nav{order:-2;max-width:min(48vw,26ch);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ccity .ccity-island-nav,.ccity .ccity-islands button{background:var(--_cc-bg);color:var(--_cc-fg)}
.ccity-islands{position:absolute;inset:0;pointer-events:none}
.ccity .ccity-islands button{pointer-events:auto;position:absolute;left:0;top:0;max-width:min(32vw,26ch);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;border-radius:16px}
.ccity .ccity-islands button:is(:hover,[aria-current]){border-color:var(--_cc-accent);box-shadow:0 0 0 2px var(--_cc-accent)}
.ccity .ccity-islands .ccity-empty-island{pointer-events:none;opacity:0}
.ccity-compact-map [data-island] span{display:none}
.ccity .ccity-compact-map button.ccity-cargo:not(:hover,:focus-visible){padding:0;min-width:24px;min-height:24px}
.ccity-compact-map .ccity-cargo:not(:hover,:focus-visible) span{display:none}
.ccity .ccity-distant-map [data-island]:not(.ccity-empty-island,[aria-current],:hover,:focus-visible){width:32px;opacity:0}
@media(max-width:540px){.ccity-islands [data-island] span{display:none}}
.ccity .ccity-islands button.ccity-cargo{font:600 11px var(--mono,monospace);padding:0 0 28px;max-width:14ch;background:transparent;border:0;box-shadow:none}
.ccity .ccity-islands button.ccity-delivery{max-width:min(34ch,40vw)}
.ccity-delivery.ccity-route span{border-color:var(--_cc-accent);text-decoration:underline;text-underline-offset:2px}
.ccity-cargo span{display:block;overflow:hidden;text-overflow:ellipsis;background:var(--_cc-bg);border:1px solid var(--_cc-line);border-radius:12px;padding:3px 7px}
.ccity-cargo:hover span{border-color:var(--_cc-accent)}
.ccity-island-form form{display:flex;flex-wrap:wrap;gap:6px}
.ccity-island-form input{flex:1;min-width:0;background:var(--_cc-bg);color:var(--_cc-fg);border:1px solid var(--_cc-line);border-radius:8px;font:inherit;padding:6px 10px}
.ccity .ccity-island-form button:is([type=submit],.ccity-island-form>button){padding:6px 10px;border:1px solid var(--_cc-line);color:var(--_cc-fg)}
.ccity .ccity-island-form button[type=submit]{border-color:var(--_cc-accent)}
.ccity-island-form .ccity-details-bar{justify-content:space-between;padding:8px 0 16px;color:var(--_cc-fg)}
.ccity .ccity-island-form h2{margin:0;letter-spacing:normal;font-weight:700}
.ccity-bar .ccity-bar-icon{padding:5px}.ccity-bar-icon svg{display:block;margin:auto;width:20px;height:20px}
.ccity .ccity-bell{position:relative;display:flex;align-items:center;gap:3px}
.ccity-bell span{border-radius:99px;padding:1px 5px;background:var(--_cc-accent);color:var(--_cc-bg);font:700 12px var(--mono,monospace)}
.ccity-notifications{position:absolute;z-index:6;top:54px;right:10px;width:min(358px,calc(100% - 20px));max-height:calc(100% - 64px);overflow:auto;overscroll-behavior:contain;border-radius:20px;box-shadow:0 8px 28px #0003;background:color-mix(in srgb,var(--_cc-bg) 94%,transparent);backdrop-filter:blur(22px);border:1px solid var(--_cc-line)}
.ccity-notifications header,.ccity-notice,.ccity-notice-meta{display:flex;align-items:center;gap:6px}
.ccity-notifications header{position:sticky;top:0;background:var(--_cc-bg);padding:8px 10px 8px 16px;font-size:15px;z-index:1}
.ccity-notifications header strong{margin-right:auto}
.ccity-notifications p{margin:16px;text-align:center}
.ccity-notifications .ccity-oct{margin:0}
.ccity-notice{padding:5px 8px 5px 5px;background:var(--_cc-bg);border-radius:16px}
.ccity-notifications header~.ccity-notice{margin:0 6px 6px;border:1px solid var(--_cc-line)}
.ccity-notifications button{border-color:transparent;background:transparent;padding:4px}
.ccity-notice-more{width:100%}
.ccity-notice-edit .ccity-oct{margin-right:4px}
.ccity-notice-filter:not([open]){display:none}
dialog.ccity-notice-filter{position:fixed;inset:0;margin:auto;transform:none;width:min(580px,calc(100% - 20px));overflow-wrap:anywhere;--_wf-item-tone:var(--_cc-accent)}
.ccity-notice-ingredients{overflow:auto;padding:4px;margin:-4px;min-height:90px;isolation:isolate}
.ccity-notice-ingredients>div{flex:none}
.ccity-notice-filter .ccity-wf-foot{margin:0 -16px -16px;padding:12px 16px;border-top:1px solid var(--_cc-line)}
.ccity-notice-filter button{overflow-wrap:anywhere}
.ccity-notice-filter label{font-weight:600}.ccity-notice-filter input{margin-top:6px}
.ccity-notice-filter ul{margin:8px 0 0;padding-left:20px;line-height:1.6}.ccity-notice-filter ul:empty{display:none}
.ccity-notice .ccity-notice-open{display:flex;align-items:center;flex:1;min-width:0;padding:8px;gap:12px;color:inherit;text-decoration:none;text-align:left;overflow-wrap:anywhere;font:13px/1.4 var(--sans,system-ui,sans-serif)}
.ccity-notice a:hover{text-decoration:underline}
.ccity-notice-open>.ccity-oct{width:24px;height:24px;color:var(--_cc-accent)}
.ccity-notice-open>span{flex:1;min-width:0}
.ccity-notice-meta,.ccity-notice small{display:flex;justify-content:space-between;color:color-mix(in srgb,var(--_cc-fg) 78%,var(--_cc-bg));font-size:12px}
.ccity-notice-meta time{flex:none}
.ccity-notice strong{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;margin:2px 0}
@container ccity (max-width:760px){.ccity-notifications{top:auto;bottom:10px;max-height:calc(100% - 110px)}.ccity-bell{order:-1}}
.ccity-bar-icon svg:not(.ccity-oct){fill:none;stroke:currentColor;stroke-width:2.5;stroke-linecap:round;stroke-linejoin:round}
.ccity-foot{position:absolute;inset:10px;display:flex;gap:8px;align-items:flex-end;justify-content:space-between;pointer-events:none}.ccity-foot>*{pointer-events:auto}
.ccity-foot .ccity-daylight{height:32px;justify-content:center;min-width:32px;padding:0 12px;border-radius:12px;color:var(--_cc-fg);letter-spacing:0;cursor:default}.ccity-daylight .ccity-oct{margin:0}.ccity-daylight b{font-size:13px}
.ccity-daylight-name{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.ccity-legend{max-width:min(380px,60%);max-height:100%;overflow:auto;overscroll-behavior:contain;overflow-wrap:anywhere;padding:6px 10px;border:1px solid var(--_cc-line);border-radius:12px;background:var(--_cc-panel);backdrop-filter:blur(10px);font-size:12px}
.ccity-legend summary{cursor:pointer;font:600 11px var(--mono,ui-monospace,monospace);letter-spacing:.08em;text-transform:uppercase;color:var(--_cc-muted)}
.ccity-legend ul{margin:6px 0 2px;padding:0;list-style:none;display:grid;gap:4px}.ccity-legend li{display:flex;gap:7px;align-items:center}.ccity-legend li .ccity-dot{transform:translateY(1px)}
.ccity-legend li button{display:flex;align-items:center;gap:7px;width:100%;text-align:left}
.ccity-alert-action{display:flex;align-items:center;gap:6px}.ccity-alert-action button{pointer-events:auto}
.ccity-legend li button:disabled,.ccity-alert-action button:disabled{cursor:default;color:var(--_cc-muted);background:var(--_cc-panel);box-shadow:none}
.ccity-ticker{flex:0 1 320px;min-width:0;max-width:min(320px,32vw);min-height:32px;margin-left:auto;padding:7px 8px;border:1px solid var(--_cc-line);border-radius:12px;background:var(--_cc-panel);backdrop-filter:blur(10px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:11px}
.ccity-ticker[hidden]{display:none}.ccity-ticker b{font:600 10px var(--mono,ui-monospace,monospace);letter-spacing:.08em;text-transform:uppercase;color:var(--_cc-accent);margin-right:6px}
.ccity-minimap[hidden]{display:none}.ccity-minimap{flex:none;padding:6px 10px 8px;border:1px solid var(--_cc-line);border-radius:12px;background:color-mix(in srgb,var(--_cc-bg) 55%,transparent);backdrop-filter:blur(4px)}
.ccity :is(.ccity-minimap,.ccity-legend)>summary,.ccity :is(.ccity-dashboard,.ccity-goal,.ccity-notifications)>header,.ccity .ccity-dashboard .ccity-dashboard-toggle{cursor:grab;touch-action:none;user-select:none;pointer-events:auto}
.ccity :is(.ccity-minimap,.ccity-legend,.ccity-goal).ccity-floating{position:relative}
.ccity .ccity-front{z-index:5}
.ccity .ccity-front>.ccity-drag,.ccity .ccity-dashboard>.ccity-drag .ccity-dashboard-toggle{cursor:grabbing}
.ccity-minimap-layers{display:flex;flex-wrap:wrap;gap:4px;margin:6px 0;width:272px;max-height:80px;overflow:auto}.ccity .ccity-minimap-layers button{flex:1;min-height:24px;min-width:max-content;padding:2px 4px;border-radius:6px;font:600 10px var(--mono,ui-monospace,monospace);letter-spacing:0;text-transform:uppercase;color:var(--_cc-muted)}
.ccity .ccity-minimap-layers button[aria-pressed=true]{color:var(--_cc-fg);background:color-mix(in srgb,var(--_cc-accent) 16%,var(--_cc-bg))}
.ccity-town-layer{display:flex;align-items:center;gap:6px;margin-bottom:6px;padding:4px 6px;border-radius:6px;background:var(--_cc-bg);color:var(--_cc-fg);font-size:12px;cursor:pointer}.ccity-town-layer input{margin:0;accent-color:var(--_cc-accent)}
.ccity-map canvas.ccity-minimap-view{position:static;display:block;width:272px;height:170px;max-height:220px;border-radius:8px;cursor:crosshair;touch-action:none}
.ccity-minimap-footer{display:flex;align-items:center;gap:6px;margin-top:6px;width:272px}
.ccity-minimap-legend:not([hidden]){display:block;width:272px;margin-top:6px;overflow-wrap:anywhere;color:var(--_cc-fg)}
.ccity-minimap-footer button{flex:none}.ccity-minimap-footer button:disabled{cursor:default;color:var(--_cc-muted)}
.ccity-minimap-caption{margin:0;flex:1;font-size:11px;color:var(--_cc-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ccity .ccity-ecosystem-map{max-height:calc(100% - 44px);overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;background:var(--_cc-bg);font-variant-ligatures:none}
.ccity-ecosystem-map :is(.ccity-minimap-footer,.ccity-minimap-legend){display:none}
.ccity-ecosystem{width:272px;font:12px/1.4 var(--sans,system-ui,sans-serif);overflow-wrap:anywhere}
.ccity-ecosystem>*{margin:6px 0}.ccity-ecosystem>div{display:flex;align-items:center;gap:4px}
.ccity-ecosystem :is(input,select){flex:1;min-width:0;width:100%;min-height:28px;accent-color:var(--_cc-accent);font:inherit;color:inherit;background:var(--_cc-bg);border:1px solid var(--_cc-line);border-radius:6px;padding:2px}
.ccity-ecosystem input::placeholder{color:var(--_cc-muted);opacity:1}
.ccity .ccity-ecosystem button{min-height:28px;padding:2px 5px}.ccity-ecosystem button:disabled{color:var(--_cc-muted);cursor:default}
.ccity-ecosystem p{white-space:pre-line}.ccity-ecosystem small{display:block;color:var(--_cc-muted);font-size:11px}
.ccity-info{padding:8px 12px;min-height:34px;flex-shrink:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;border-top:1px solid var(--_cc-line);font-size:12px;color:var(--_cc-muted)}
.ccity-promptbyte{width:min(380px,100%);margin:14px 0 8px;pointer-events:none}
.ccity-promptbyte-bezel{padding:8px;border:1px solid var(--_cc-line);border-radius:12px;background:var(--_cc-panel)}
.ccity-promptbyte-brand{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;color:var(--_cc-muted);font:600 10px var(--mono,ui-monospace,monospace);letter-spacing:.1em}
.ccity-promptbyte-screen{display:grid;gap:4px;padding:10px 12px;min-height:60px;border:1px solid color-mix(in srgb,var(--_cc-accent) 50%,var(--_cc-line));border-radius:6px;background:color-mix(in srgb,var(--_cc-accent) 8%,var(--_cc-bg));color:var(--_cc-fg);font:12px/1.4 var(--mono,ui-monospace,monospace);overflow-wrap:anywhere}
.ccity-promptbyte-screen>div{display:flex;gap:7px}.ccity-promptbyte-screen>div>span{color:var(--_cc-accent)}
.ccity-details button.ccity-pb-launch{display:flex;align-items:center;justify-content:center;gap:6px;margin:10px auto;padding:7px 12px;border:1px solid var(--_cc-line);color:var(--_cc-fg);border-radius:8px}
.ccity-pb-game{
  width:min(1020px,96vw);max-width:none;max-height:94dvh;margin:auto;padding:16px;overflow:auto;overscroll-behavior:contain;
  border:1px solid var(--_cc-line);border-radius:16px;background:var(--_cc-bg);color:var(--_cc-fg);
  box-shadow:0 16px 64px #0006;font:14px/1.45 var(--sans,system-ui,sans-serif);overflow-wrap:anywhere
}
.ccity-pb-game::backdrop{background:#01040999}
.ccity-pb-game [hidden]{display:none!important}
.ccity-pb-game header,.pb-program h3{display:flex;align-items:center;gap:8px;margin:0 0 12px}
.ccity-pb-game h2{margin:0;font:700 20px var(--display,system-ui,sans-serif)}
.ccity-pb-game header span,.pb-program>small{color:var(--_cc-muted);font-size:12px}
.ccity-pb-game header button{margin-left:auto;padding:0}
.ccity-pb-game header button .ccity-oct{margin:0;width:17px;height:17px}
.ccity-pb-game :is(header,h3)>.ccity-oct{color:var(--_cc-ok);width:21px;height:21px}
.ccity-pb-game .pb-workspace{display:grid;grid-template-columns:minmax(165px,1fr) minmax(342px,1.85fr) minmax(265px,310px);gap:16px;align-items:start}
.ccity-pb-game .ccity-wf[data-table=promptbyte]{position:relative;inset:auto;transform:none;width:100%;max-height:none;padding:0;border:0;box-shadow:none;overflow:visible;--_wf-s:clamp(46px,13cqw,58px)}
.ccity-pb-game .ccity-wf-inv{--_wf-s:clamp(42px,12cqw,52px)}
.ccity-pb-game .ccity-wf-chest{display:grid;gap:6px}
.ccity-pb-game .ccity-wf-row:empty{display:none}
.ccity-pb-game .ccity-wf-chest .ccity-wf-row:first-child::before,.ccity-pb-game .ccity-wf-chest .ccity-wf-row:nth-child(2)::before{content:"When";grid-column:1/-1;color:var(--_cc-muted);font-size:12px}
.ccity-pb-game .ccity-wf-chest .ccity-wf-row:nth-child(2)::before{content:"Do"}
.ccity-pb-game .ccity-wf:has(.pb-values:not([hidden])) :is(.ccity-wf-inv,.ccity-wf-cursor){display:none}
.ccity-pb-game .pb-values{--_wf-s:44px}
.pb-values small{max-width:100%;max-height:100%;overflow:hidden;font-size:11px}
.ccity-pb-game .pb-values .ccity-wf-slot,.pb-rules .ccity-wf-slot,.pb-icon{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px}
.pb-icon{max-width:100%;pointer-events:none}
.ccity-pb-game .pb-icon .ccity-wf-item,.pb-rules .ccity-wf-item{width:calc(var(--_wf-s)*.55);height:calc(var(--_wf-s)*.55)}
.ccity-pb-game .pb-icon svg,.pb-rules .ccity-wf-item svg{width:calc(var(--_wf-s)*.37);height:calc(var(--_wf-s)*.37)}
.pb-icon b,.pb-icon small,.pb-rules small{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pb-icon small,.pb-rules small{font:600 10px/1.2 var(--sans,system-ui,sans-serif)}
.pb-icon b{color:var(--_cc-fg);font:600 13px var(--mono,monospace)}
.ccity-pb-game .pb-program{margin:0}
.pb-program h3{font-size:14px;margin:0}
.pb-rules,.ccity-pb-game .pb-tools{display:flex;flex-wrap:wrap;gap:4px}
.pb-rules .pb-rules,.pb-rules code{width:100%}
.pb-rules .pb-rules{border-left:2px solid var(--_cc-line);padding-left:4px}
.pb-rules .ccity-wf-slot>.ccity-oct{position:absolute;top:0;right:0;width:13px;height:13px;margin:0;color:var(--_cc-info)}
.ccity-pb-game .pb-rules [aria-pressed=true]{outline:2px solid var(--_cc-ok);outline-offset:-2px}
.ccity-pb-game .pb-tools .ccity-wf-slot{--_wf-s:38px}
.ccity-pb-game .pb-stage{min-width:0}
.ccity-pb-game .ccity-byte{padding-top:0}
.ccity-pb-game .pb-stage summary{cursor:pointer;font-weight:600}
.ccity-pb-game .pb-stage details pre{max-height:26dvh;overflow:auto;font:12px/1.5 var(--mono,monospace)}
.ccity-pb-game i{display:inline-block;width:16px;height:16px;border-radius:4px;border:1px solid var(--_cc-muted)}
.ccity-pb-game .pb-rules i{position:absolute;left:2px;top:2px;width:11px;height:11px}
.ccity-pb-game [role=alert]:not(:empty){margin:12px;padding:10px;border-left:3px solid var(--_cc-fail)}
@media(max-width:890px){
  .ccity-pb-game .pb-workspace{grid-template-columns:minmax(0,1fr) minmax(260px,310px)}
  .ccity-pb-game .pb-program{grid-column:1/-1}
}
@media(max-width:690px){
  .ccity-pb-game{padding:10px}
  .ccity-pb-game header span{display:none}
  .ccity-pb-game .pb-workspace{grid-template-columns:minmax(0,1fr)}
}
.ccity-tip{position:absolute;z-index:4;pointer-events:none;width:270px;max-width:calc(100% - 20px);padding:12px 14px;border:1px solid var(--_cc-line);border-radius:14px;background:var(--_cc-panel);backdrop-filter:blur(16px);box-shadow:0 10px 40px #0004;font-size:12px;line-height:1.45;overflow-wrap:anywhere}
.ccity-tip[hidden]{display:none}.ccity-tip.ccity-tip-float{z-index:7}.ccity-tip strong{display:block;font-size:14px}.ccity-tip p{margin:2px 0 8px;font:600 10px var(--mono,ui-monospace,monospace);letter-spacing:.08em;text-transform:uppercase;color:var(--_cc-muted)}
.ccity-tip dl{display:grid;grid-template-columns:auto 1fr;gap:3px 12px;margin:0}.ccity-tip dt{color:var(--_cc-muted)}.ccity-tip dd{margin:0;text-align:right;font-weight:600}
.ccity-economy{display:flex;align-items:center;flex-wrap:wrap;gap:4px 12px;margin-top:6px}.ccity-economy:empty{display:none}
.ccity-metric{display:inline-flex;align-items:center;gap:4px;white-space:nowrap;color:var(--_cc-fg);font:600 12px/1.5 var(--sans,system-ui,sans-serif);font-variant-numeric:tabular-nums}
.ccity-metric .ccity-oct{margin:0;width:16px;height:16px}.ccity-tip .ccity-economy,.ccity-details>.ccity-economy{margin-bottom:8px}
.ccity-chat-title .ccity-economy{margin:0}.ccity-build-item[data-kind]>.ccity-metric{margin-left:auto}
.ccity-sr .ccity-metric{vertical-align:middle;margin-left:10px}
.ccity-tip-gh{display:block;margin-top:8px;padding-top:6px;border-top:1px solid var(--_cc-line);font:600 10.5px var(--mono,ui-monospace,monospace);color:var(--_cc-accent)}
.ccity-tip:not([hidden]):has(.ccity-tip-preview){display:flex;flex-direction:column;width:400px;max-height:calc(100% - 20px);overflow:hidden;background:var(--_cc-bg)}
.ccity-tip-preview{display:block;pointer-events:none;width:100%;height:210px;min-height:0;margin-top:8px;border:1px solid var(--_cc-line);border-radius:8px;background:var(--_cc-bg)}
.ccity-details{width:min(520px,92vw);max-height:85dvh;margin:auto;padding:18px 24px 24px;overflow:auto;overscroll-behavior:contain;overflow-wrap:anywhere;user-select:text;border:1px solid var(--_cc-line);border-radius:16px;background:var(--_cc-bg);color:var(--_cc-fg);box-shadow:0 16px 64px #0006;font:14px/1.55 var(--sans,system-ui,sans-serif)}
.ccity-details::backdrop{background:#01040980;backdrop-filter:blur(3px)}
.ccity-details:has(>.ccity-byte:not([hidden])){width:min(460px,94vw);max-height:calc(100dvh - 32px);padding:clamp(10px,2dvh,16px) clamp(12px,4vw,20px)}
.ccity-byte{max-width:420px;margin:auto;padding-top:10px}
.ccity-byte [hidden]{display:none!important}
.ccity-byte-info{margin-bottom:6px;text-align:center;color:var(--_cc-muted);font:12px/1.5 var(--mono,monospace)}
.ccity-byte-shell{
  --case:color-mix(in srgb,var(--_cc-ok) 22%,var(--_cc-bg));
  --rim:color-mix(in srgb,var(--_cc-ok) 42%,var(--_cc-line));
  --cap:color-mix(in srgb,var(--_cc-fg) 9%,var(--_cc-bg));
  container-type:inline-size;width:min(100%,clamp(254px,44dvh,310px));margin:auto;padding:0 14px 14px;
  border:1px solid var(--rim);border-radius:14px;background:var(--case)
}
.ccity-byte-brand{display:flex;align-items:center;gap:5px;font:700 14px/34px var(--display,system-ui,sans-serif)}
.ccity-byte-brand .ccity-oct{width:17px;height:17px;margin:0;color:var(--_cc-ok)}
.ccity-byte-led{margin:0 3px 0 auto;width:10px;height:10px;border-radius:50%;color:var(--_cc-muted);background:currentColor;box-shadow:0 0 0 3px var(--_cc-bg),0 0 8px color-mix(in srgb,currentColor 32%,transparent)}
.ccity-byte-led[data-state=Playing]{color:var(--_cc-ok)}
.ccity-byte-led[data-state=Paused]{color:var(--_cc-run)}
.ccity-byte-led[data-state=Spectating]{color:var(--_cc-info)}
.ccity-byte-led[data-state=Finished]{color:var(--_cc-done)}
.ccity-byte-led:is([data-state=Broken],[data-state=Unavailable],[data-state="Missing source"]){color:var(--_cc-fail)}
.ccity-byte-display{aspect-ratio:4/3;overflow:auto;background:var(--_cc-bg);outline:1px solid var(--rim)}
.ccity-byte canvas{position:static;display:block;width:100%;height:100%;image-rendering:pixelated;cursor:pointer}
.ccity-byte-controls{display:flex;align-items:center;justify-content:space-evenly;gap:8px;margin-top:14px}
.ccity-byte-controls>div:last-child{width:154px;min-width:0}
.ccity-byte-controls button{touch-action:none;user-select:none;padding:0}
.ccity-byte-pad{display:grid;grid-template-areas:". up ." "left . right" ". down .";gap:2px}
.ccity-byte-pad .ccity-bar-icon{width:32px;height:32px;border-radius:7px;background:var(--_cc-bg)}
.ccity-byte-actions{display:flex;justify-content:center;gap:12px}
.ccity-byte-controls .ccity-byte-actions button{width:clamp(42px,17cqw,48px);aspect-ratio:1;border-radius:50%;font-size:18px;font-weight:700;color:var(--_cc-bg);background:color-mix(in srgb,var(--_cc-ok) 68%,var(--_cc-fg));border-color:var(--_cc-ok)}
.ccity-byte-tools{display:grid;grid-template-columns:1.35fr 1fr 1.35fr;gap:4px;margin-top:7px}
.ccity-byte-controls .ccity-byte-tools button{position:relative;isolation:isolate;border:0;border-radius:8px;background:transparent;box-shadow:none;font-size:clamp(10px,4cqw,11px)}
.ccity-byte-tools button::before{content:"";position:absolute;z-index:-1;inset:5px 0;transform:skew(-14deg);border-radius:8px;background:var(--cap);border:1px solid var(--_cc-line)}
.ccity-byte-controls button:disabled{cursor:default;opacity:.65}
.ccity-byte-controls button:enabled:hover{outline:2px solid var(--_cc-fg);outline-offset:1px}
.ccity-byte-controls button:focus-visible{outline-color:var(--_cc-fg);outline-offset:2px}
.ccity-byte-controls button:is([aria-pressed=true],:active){box-shadow:inset 0 3px 5px #0005;border-color:var(--_cc-ok)}
@container (max-width:255px){.ccity-byte-tools{gap:2px}.ccity-byte-controls .ccity-byte-tools button{font-size:9px}}
.ccity-byte summary{cursor:pointer;font:600 13px/1.5 var(--mono,monospace)}
.ccity-byte-conflicts{margin-bottom:12px}
.ccity-byte-conflicts fieldset{min-width:0;border:1px solid var(--_cc-line);border-radius:8px;margin:10px 0}
.ccity-byte-conflicts select{padding:6px;border-radius:6px;color:inherit;background:var(--_cc-bg);border:1px solid var(--_cc-line)}
.ccity-byte-conflicts [role=alert]{display:block}
.ccity-byte-readout{height:36px;margin-top:6px;overflow:auto}
.ccity-byte small{display:block;text-align:center;color:var(--_cc-muted);font:12px/18px var(--sans,system-ui,sans-serif)}
.ccity-byte pre{white-space:pre-wrap;max-height:30vh;overflow:auto;background:var(--_cc-panel);color:var(--_cc-fg);padding:10px;border-radius:6px;font:13px/1.5 var(--mono,monospace)}
.ccity-byte-readout pre{margin:0;padding:0;font:12px/18px var(--mono,monospace);max-height:100%}
.ccity-byte pre button{min-height:0;padding:0;border:0;text-decoration:underline;font:inherit}
.ccity-byte mark{color:inherit;background:color-mix(in srgb,var(--city-warn,#d29922) 24%,var(--_cc-bg))}
.ccity button.ccity-image{display:block;width:min(232px,100%);margin:8px 0;padding:0;overflow:hidden;border:1px solid var(--_cc-line);border-radius:12px;background:var(--_cc-panel);color:var(--_cc-fg);text-align:left;cursor:zoom-in}
.ccity button.ccity-image:hover{border-color:var(--_cc-accent)}
.ccity-image img{display:block;width:100%;height:144px;object-fit:contain;padding:8px;background:color-mix(in srgb,var(--_cc-fg) 5%,var(--_cc-bg))}
.ccity-image span{display:block;width:100%;padding:10px 12px;background:var(--_cc-bg);border-top:1px solid var(--_cc-line);font-size:13px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.ccity-image-view{width:100%;height:100dvh;max-width:none;max-height:none;margin:0;padding:10px;border:0;background:transparent;color:var(--_cc-fg);font:14px var(--sans,system-ui,sans-serif)}
.ccity-image-view::backdrop{background:color-mix(in srgb,var(--_cc-bg) 94%,transparent)}
.ccity-image-view[open]{display:grid;grid-template-rows:auto minmax(0,1fr) auto;gap:10px}
.ccity-image-actions,.ccity-image-zoom{display:flex;align-items:center;gap:6px;justify-self:end}
.ccity-image-zoom,.ccity-image-view button{border:0;border-radius:24px;background:color-mix(in srgb,var(--_cc-fg) 8%,var(--_cc-bg))}
.ccity-image-view button{display:grid;place-items:center;min-width:36px;min-height:36px;padding:0 6px}
.ccity-image-view .ccity-oct{width:18px;height:18px;margin:0}
.ccity-image-zoom{justify-self:center}.ccity-image-zoom button:first-child{font-size:20px;font-weight:400}
.ccity-image-zoom button:disabled{opacity:.45;cursor:default}
.ccity-image-stage{display:flex;overflow:auto;overscroll-behavior:contain;min-width:0}
.ccity-image-stage img{display:block;margin:auto;flex:none;align-self:flex-start;max-width:none;border-radius:10px}
.ccity-image-stage .pannable{cursor:grab}.ccity-image-stage .pannable:active{cursor:grabbing}
.ccity-image-view [role=status]{position:absolute;top:54px;right:10px;max-width:90%;border-radius:8px;background:var(--_cc-bg);overflow-wrap:anywhere}
.ccity-image-view [role=status]:not(:empty){padding:8px 12px}
.ccity-chat{width:min(680px,94vw);padding:14px clamp(14px,3vw,24px) 18px;font-variant-ligatures:none}
.ccity-chat[open]{display:flex;flex-direction:column}.ccity-chat:has(.ccity-chat-log:not([hidden])){height:min(600px,85dvh)}
.ccity-chat-title{display:flex;align-items:center;gap:8px;flex:none;margin:8px 0 16px}
.ccity-chat.ccity-details h2{font:700 18px/1.4 var(--display,var(--sans,system-ui,sans-serif));letter-spacing:normal;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1;margin:0}
.ccity-chat-title button[hidden]{display:none}
.ccity-chat-title button:not([hidden]){display:inline-flex;align-items:center;gap:3px;padding:0 6px;min-height:26px;color:var(--_cc-fg)}
.ccity-chat .ccity-details-bar>.ccity-oct,.ccity-chat-log .ccity-oct{width:18px;height:18px;color:var(--_cc-fg)}
.ccity-chat [role=status]{font-weight:500}.ccity-chat [role=status]:not(:empty)::before{content:"";display:inline-block;width:7px;height:7px;margin-right:6px;border-radius:50%;background:currentColor}
.ccity-chat-log{flex:1;min-height:88px;overflow:auto;overscroll-behavior:contain;white-space:pre-wrap;border-top:1px solid var(--_cc-line);padding:20px 4px 0;margin-bottom:16px}
.ccity-task-context{margin:0 0 14px;padding:10px 12px;border:1px solid var(--_cc-line);border-radius:8px;background:color-mix(in srgb,var(--_cc-accent) 8%,var(--_cc-bg));white-space:pre-wrap}
.ccity-task-context[hidden]{display:none}.ccity-task-context a{display:inline-block;margin-top:6px;font-weight:600;color:var(--_cc-accent)}
.ccity-task-review>strong,.ccity-task-goal{display:block;margin-bottom:6px}
.ccity-chat-log>div{margin-bottom:20px}.ccity-chat-log strong{display:flex;align-items:center;font-size:13px;margin-bottom:4px}
.ccity-chat-you{width:fit-content;max-width:85%;margin-left:auto;padding:10px 16px;border-radius:16px;background:color-mix(in srgb,var(--_cc-fg) 7%,var(--_cc-bg))}
.ccity-chat-copilot .ccity-oct{margin-right:7px}
.ccity-chat-copilot details{font-size:13px;margin:4px 0}
.ccity-chat-copilot summary{width:fit-content;padding:3px 0;color:var(--_cc-muted);font-weight:600;cursor:pointer}
.ccity-chat-copilot summary:hover{color:var(--_cc-fg)}
.ccity-chat-copilot details>div,.ccity-chat-copilot pre{margin:4px 0 10px 5px;padding:4px 12px;border-left:2px solid var(--_cc-line)}
.ccity-chat-copilot pre{white-space:pre-wrap;font:12px/1.55 var(--mono,ui-monospace,monospace)}
.ccity-chat-copilot details+div{margin-top:10px}
.ccity-chat-composer{border:1px solid var(--_cc-line);border-radius:14px;padding:12px;background:var(--_cc-bg)}
.ccity-chat-composer:focus-within{border-color:var(--_cc-accent);box-shadow:0 0 0 1px var(--_cc-accent)}
.ccity-chat textarea{display:block;width:100%;padding:0;resize:none;field-sizing:content;min-height:3.1em;max-height:18dvh;border:0;font:inherit;color:inherit;background:transparent}
.ccity-chat:has(.ccity-chat-log[hidden]) textarea{max-height:30dvh}
.ccity-chat textarea::placeholder{color:var(--_cc-muted);opacity:1}
.ccity-chat textarea:focus-visible{outline:none}.ccity-chat-controls{display:flex;align-items:center;gap:8px;margin-top:6px}
.ccity-chat small,.ccity-chat-hint{font-size:12px;color:var(--_cc-muted)}.ccity-chat small{text-align:center}
.ccity-chat form button{padding:6px 12px;color:inherit;border:1px solid var(--_cc-line)}
.ccity-chat form button[type=submit]{display:inline-flex;gap:5px;margin-left:auto;border-radius:20px;background:color-mix(in srgb,var(--_cc-accent) 20%,var(--_cc-bg));border-color:var(--_cc-accent)}
.ccity-chat-title button .ccity-oct,.ccity-chat button[type=submit] .ccity-oct{transform:rotate(-90deg)}
.ccity-chat form button[type=submit]:enabled:hover{background:color-mix(in srgb,var(--_cc-accent) 30%,var(--_cc-bg))}
.ccity-chat button:disabled{opacity:.55;cursor:not-allowed}.ccity-chat .ccity-is-actions[hidden]{display:none}
.ccity-details-bar{display:flex;align-items:center;gap:6px;font-size:13px;font-weight:600;color:var(--_cc-muted)}
.ccity-details-bar [role=status]{margin-left:auto;font-size:12px}
.ccity-portal-developer{width:100%;padding:8px;border:1px solid var(--_cc-line);border-radius:6px;background:var(--_cc-bg);color:inherit;font:inherit}
.ccity-details button:not(:where(.ccity-byte *)),.ccity-item-ref button{display:inline-grid;place-items:center;vertical-align:middle;padding:0;border:0;border-radius:6px;background:transparent;color:var(--_cc-muted)}
.ccity-details button:not(:where(.ccity-byte *)) .ccity-oct,.ccity-item-ref button .ccity-oct{margin:0;width:17px;height:17px}
.ccity-details button.ccity-relation{display:inline-block;max-width:100%;color:var(--_cc-fg);font:inherit;text-align:left;text-decoration:underline;text-underline-offset:3px;overflow-wrap:anywhere}
.ccity-details button.ccity-relation[hidden]{display:none}
.ccity-is-development{display:inline-flex;flex-wrap:wrap;align-items:center;gap:4px 8px}
.ccity-is-development button.ccity-relation{padding:0;border:0;background:none;color:var(--_work-info,var(--_cc-accent));font:inherit;text-align:left;text-decoration:underline;text-underline-offset:3px;cursor:pointer;overflow-wrap:anywhere}
.ccity-is-development button.ccity-relation:focus-visible{outline:2px solid var(--_cc-accent);outline-offset:2px}
.ccity-details button.ccity-stars{display:inline-flex;margin-top:16px;padding:6px 10px;border:1px solid var(--_cc-line);border-radius:999px}
.ccity-details button.ccity-stars[hidden]{display:none}
.ccity-source{width:100%;min-width:0;border:1px solid var(--_cc-line);border-radius:8px;overflow:hidden}
.ccity-source button,.ccity-source-path{display:flex;align-items:center;gap:8px;padding:6px 10px;text-align:left;color:inherit;font-size:13px;font-weight:600}
.ccity-source button{width:100%;border-radius:0}
.ccity-source button .ccity-oct{flex:none}
.ccity-source-path{border-bottom:1px solid var(--_cc-line);background:color-mix(in srgb,var(--_cc-fg) 5%,var(--_cc-bg))}
.ccity-source-path button{width:auto;padding:0 6px;flex:none}
.ccity-source-path .ccity-oct{transform:rotate(180deg)}
.ccity-source [aria-live]{max-height:32dvh;overflow:auto;padding:6px 10px;font-size:13px}
.ccity-source [aria-live] button{padding:4px;font-weight:500}
.ccity-source pre{margin:0;font:12px/1.6 var(--mono,ui-monospace,monospace)}
.ccity-tb-comment{color:var(--_cc-muted)}
.ccity-tb-keyword{color:var(--city-fail,#ff7b72)}
.ccity-tb-function{color:var(--city-done,#d2a8ff)}
.ccity-tb-constant{color:var(--city-info,#79c0ff)}
.ccity-light .ccity-tb-keyword{color:color-mix(in srgb,var(--city-fail,#d1242f) 65%,var(--_cc-fg))}
.ccity-light .ccity-tb-function{color:color-mix(in srgb,var(--city-done,#8250df) 65%,var(--_cc-fg))}
.ccity-light .ccity-tb-constant{color:color-mix(in srgb,var(--city-info,#0969da) 65%,var(--_cc-fg))}
.ccity-memory-files pre:has([class^=ccity-tb-]){background:var(--_cc-bg)}
.ccity-details button.ccity-session,.ccity-details button.ccity-release{display:inline-flex;align-items:center;gap:7px;margin-top:20px;padding:8px 14px;color:inherit;border:1px solid var(--_cc-accent);background:color-mix(in srgb,var(--_cc-accent) 16%,var(--_cc-bg));font-size:14px}
.ccity-details button.ccity-session:hover,.ccity-details button.ccity-release:hover{background:color-mix(in srgb,var(--_cc-accent) 24%,var(--_cc-bg))}
.ccity-inspector{display:flex;flex-wrap:wrap;gap:10px;margin-top:16px}.ccity-inspector:empty{display:none}
.ccity-inspector section{width:100%}.ccity-inspector :is(h3,p){margin:0}.ccity-inspector h3{margin-bottom:6px}
.ccity-inspector :is(.ccity-chip,.ccity-pill){max-width:100%;white-space:normal;flex-wrap:wrap;text-transform:none;letter-spacing:normal}
.ccity-details h2{margin:8px 0 16px;font:600 22px/1.35 var(--sans,system-ui,sans-serif);letter-spacing:-.02em;color:inherit}
.ccity-item-ref{display:inline-flex;align-items:center;max-width:100%;overflow-wrap:anywhere}.ccity-item-ref a{color:var(--_cc-item-link);text-decoration:none}.ccity-item-ref a:hover,.ccity-item-ref a:focus-visible{text-decoration:underline}
.ccity-site{margin-left:6px;font-size:14px;letter-spacing:normal}.ccity-site a,.ccity a.soc2-source{color:color-mix(in srgb,var(--_cc-fg) 60%,var(--city-info,var(--_cc-accent)));text-decoration:underline;text-underline-offset:3px}
.soc2-status{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px}
.soc2-status>div{flex:1 1 280px}
.soc2-status button.ccity-session{margin:0;padding:8px}
.soc2-status+.ccity-extension:not(:empty){margin-bottom:12px}
.soc2-sources{display:block}.ccity a.soc2-source{white-space:nowrap}
.ccity-details p{white-space:pre-wrap;margin:0 0 18px}
.ccity-details dl{margin:0;padding-top:16px;border-top:1px solid var(--_cc-line);display:grid;grid-template-columns:minmax(0,1fr) minmax(0,2fr);gap:10px 16px}
.ccity-details dl>div{display:contents}.ccity-details dt{color:var(--_cc-muted)}.ccity-details dd{margin:0;font-weight:500}
.ccity-memory-files{margin-top:16px;padding-top:12px;border-top:1px solid var(--_cc-line);display:grid;gap:8px}
.ccity-work [role=tabpanel]>.ccity-memory-files{margin:16px 0 0;padding:0;border:0}
.ccity-work .ccity-memory-files details{border:1px solid var(--_cc-line);border-radius:8px;overflow:hidden}
.ccity-work .ccity-memory-files summary{padding:10px 14px;background:var(--_work-subtle)}
.ccity-work .ccity-memory-files details pre{margin:0;padding:14px;max-height:55dvh;border-radius:0;background:var(--_cc-bg);font-size:13px;white-space:pre}
.ccity-memory-files summary{cursor:pointer;font:600 13px/1.5 var(--mono,ui-monospace,monospace);display:flex;align-items:center;gap:6px}
.ccity-memory-files pre{margin:6px 0 0;padding:10px 12px;max-height:40dvh;overflow:auto;white-space:pre-wrap;border-radius:8px;background:var(--_cc-line);font:12px/1.5 var(--mono,ui-monospace,monospace)}
.ccity-extension{margin-top:16px;padding-top:16px;border-top:1px solid var(--_cc-line);display:grid;gap:16px}
.ccity-extension>p{margin:0;color:var(--_cc-muted)}.ccity-extension>p:empty{display:none}
.ccity-ext-group h3{margin:0 0 8px;color:var(--_cc-muted);font:600 11px/1.4 var(--mono,ui-monospace,monospace);letter-spacing:.08em;text-transform:uppercase}
.ccity-ext-group ul{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.ccity-ext-group [role=alert]:empty{display:none}.ccity-ext-group [role=alert]{display:block;margin-top:4px;color:var(--city-fail,#f85149);font-size:12px}
.ccity-ext-scene{display:grid;gap:8px;padding:12px;border:1px solid var(--_cc-line);border-radius:8px}
.ccity-ext-scene label{display:grid;gap:4px;color:var(--_cc-muted);font-size:12px}
.ccity-details button.ccity-ext-play{display:flex;align-items:center;gap:10px;width:100%;margin:0;padding:10px 12px;border:1px solid var(--_cc-line);border-radius:8px;background:color-mix(in srgb,var(--_cc-fg) 4%,var(--_cc-bg));color:inherit;font:600 14px/1.3 var(--sans,system-ui,sans-serif);text-align:left;cursor:pointer;transition:border-color .12s,background-color .12s}
.ccity-ext-play>span{flex:1;min-width:0;overflow-wrap:anywhere}.ccity-ext-play>svg:first-child{color:var(--_cc-accent)}.ccity-ext-play>svg:last-child:not(:first-child){color:var(--_cc-muted);transition:transform .12s}
.ccity-ext-play small{color:var(--_cc-muted);font:12px var(--mono,ui-monospace,monospace)}
.ccity-details button.ccity-ext-play:hover:not(:disabled),.ccity-details button.ccity-ext-play:focus-visible{border-color:var(--_cc-accent);background:color-mix(in srgb,var(--_cc-accent) 12%,var(--_cc-bg))}
.ccity-ext-play:hover:not(:disabled)>svg:last-child:not(:first-child){color:var(--_cc-accent);transform:translateX(2px)}
.ccity-details button.ccity-ext-play:disabled{opacity:.55;cursor:default}
.ccity-extension details{border:1px solid var(--_cc-line);border-radius:8px}.ccity-extension summary{padding:8px 12px;cursor:pointer;color:var(--_cc-muted);font:600 12px/1.5 var(--mono,ui-monospace,monospace)}
.ccity-extension details pre{margin:0;padding:10px 12px;max-height:40dvh;overflow:auto;white-space:pre-wrap;border-top:1px solid var(--_cc-line);border-radius:0 0 8px 8px;background:color-mix(in srgb,var(--_cc-fg) 4%,var(--_cc-bg));font:12px/1.5 var(--mono,ui-monospace,monospace)}
.ccity-extension>button.ccity-session{justify-self:start;margin:0}
@media (prefers-reduced-motion:reduce){.ccity-ext-play,.ccity-ext-play>svg{transition:none!important}.ccity-ext-play:hover>svg:last-child{transform:none!important}}
.ccity-memory-empty{color:var(--_cc-muted);margin-top:16px}
.ccity-bank{margin-top:16px;display:grid;gap:8px}
.ccity-bank-count{min-width:20px;padding:0 6px;border-radius:2em;background:var(--_cc-line);font-size:12px;line-height:18px;text-align:center}
.ccity-bank-list{list-style:none;margin:0;padding:0;border:1px solid var(--_cc-line);border-radius:8px;max-height:45dvh;overflow:auto}
.ccity-bank-list li{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 12px;padding:8px 12px;border-top:1px solid var(--_cc-line)}
.ccity-bank-list li:first-child{border-top:0}
.ccity-bank-list code{font:600 13px/1.5 var(--mono,ui-monospace,monospace);overflow-wrap:anywhere}
.ccity-bank-list .ccity-bank-value{flex:1;min-width:0;font-weight:400;color:var(--_cc-muted);white-space:pre-wrap}
.ccity-bank-updated,.ccity-bank-note{color:var(--_cc-muted);font-size:12px}
.ccity-bank-note{margin:0}.ccity-bank-note code{white-space:nowrap;font:12px var(--mono,ui-monospace,monospace)}
.ccity-sr,.ccity-notice-status,.ccity-byte-led strong{position:absolute;width:1px;height:1px;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.ccity-sr:focus-within,.ccity-nogl .ccity-sr{z-index:5;inset:auto 10px 10px;width:calc(100% - 20px);height:auto;max-height:55%;overflow:auto;clip-path:none;white-space:normal;padding:6px;background:var(--_cc-bg);border:1px solid var(--_cc-line);border-radius:12px}
.ccity-sr button{display:block;width:100%;text-align:left;margin:2px 0}.ccity-sr h3{margin:4px 6px;font:600 11px var(--mono,ui-monospace,monospace);letter-spacing:.08em;text-transform:uppercase;color:var(--_cc-muted)}
.ccity-wf{--_wf-surface:color-mix(in srgb,var(--_cc-fg) 4%,var(--_cc-bg));--_wf-control:color-mix(in srgb,var(--_cc-fg) 7%,var(--_cc-bg));--_wf-hover:color-mix(in srgb,var(--_cc-fg) 12%,var(--_cc-bg));--_wf-focus:var(--city-info,light-dark(#0969da,#2f81f7));--_wf-selected:color-mix(in srgb,var(--_wf-focus) 14%,var(--_cc-bg));--_wf-s:clamp(32px,min(7vmin,11cqw),56px);container-type:inline-size;position:absolute;z-index:6;top:50%;left:50%;transform:translate(-50%,-50%);width:min(780px,calc(100% - 20px));max-height:calc(100% - 20px);display:flex;flex-direction:column;gap:12px;padding:16px;border:1px solid var(--_cc-line);border-radius:12px;background:var(--_cc-bg);color:var(--_cc-fg);box-shadow:0 0 0 100vmax #01040980,0 8px 24px #01040966;overflow:auto;overscroll-behavior:contain;color-scheme:dark;font-size:13px}
.ccity-light .ccity-wf{color-scheme:light}
.ccity-details .ccity-wf[data-table=hall]{position:relative;inset:auto;transform:none;width:100%;max-height:none;padding:12px 0 0;border:0;box-shadow:none;overflow:visible}
.ccity-details .ccity-wf p{margin-bottom:0}.ccity-details .ccity-wf .ccity-wf-recipe{margin-top:8px}
.ccity-wf[data-table=hall] .ccity-face{width:calc(var(--_wf-s)*.72);height:calc(var(--_wf-s)*.72);pointer-events:none}
.ccity-details .ccity-wf[data-table=hall] .ccity-wf-slot{color:inherit}
.ccity-wf[data-table=hall] .ccity-wf-recipe:empty{display:none}
.ccity-wf[data-table=hall] .ccity-wf-foot [hidden]{display:none}
.ccity-wf[hidden],.ccity-wf-book[hidden],.ccity-wf-panel[hidden],.ccity-wf-fields[hidden],.ccity-wf-tip[hidden],.ccity-wf-cursor[hidden]{display:none}
.ccity-wf h2{margin:0;font:600 16px/1.5 var(--sans,system-ui,sans-serif)}
.ccity-wf h3,.ccity-wf h4,.ccity-wf-book label{display:block;margin:0 0 6px;font:600 13px/1.5 var(--sans,system-ui,sans-serif)}.ccity-wf h4{margin-top:8px;font-size:12px;color:var(--_cc-muted)}
.ccity-wf-head{display:flex;justify-content:space-between;align-items:flex-start;gap:8px;overflow-wrap:anywhere}.ccity-wf-meta{margin:2px 0 0;color:var(--_cc-muted);font-size:12px}
.ccity .ccity-wf button,.ccity .ccity-program .ccity-wf-slot{background:var(--_wf-button-bg,var(--_wf-control));border:1px solid var(--_cc-line);border-radius:6px;box-shadow:none;transition:background .16s}
.ccity .ccity-wf button:not(:disabled):hover{background:var(--_wf-button-hover,var(--_wf-hover))}
.ccity .ccity-wf button[aria-pressed=true]{--_wf-button-bg:var(--_wf-selected);--_wf-button-hover:var(--_wf-selected);border-color:var(--_wf-focus)}
.ccity .ccity-wf button:disabled{opacity:.55;cursor:not-allowed}
.ccity .ccity-wf :focus-visible{outline:2px solid var(--_wf-focus);outline-offset:2px}
.ccity .ccity-wf .ccity-wf-x,.ccity .ccity-wf .ccity-item-ref button{--_wf-button-bg:transparent;border:0;color:var(--_cc-muted);padding:0;justify-content:center}
.ccity-wf-head-end{display:flex;align-items:center;gap:8px;flex:none;color:var(--_cc-muted)}
.ccity .ccity-wf-agent{color:var(--_cc-fg);white-space:nowrap}
@container (max-width:440px){
  .ccity-wf-head:has(.ccity-wf-agent){display:grid;grid-template-columns:minmax(0,1fr) auto}
  .ccity-wf-head-end:has(.ccity-wf-agent){display:contents}
  .ccity-wf-head-end:has(.ccity-wf-agent) [role=status]:empty{display:none}
  .ccity-wf-agent{grid-area:2/1/3/-1;justify-self:start}
  .ccity-wf-agent+.ccity-wf-x{grid-area:1/2}
}
.ccity-wf-tabs{display:flex;flex:none;gap:4px;border-bottom:1px solid var(--_cc-line);overflow-x:auto;scrollbar-width:thin}
.ccity .ccity-wf [role=tab],.ccity-wf-tabs [role=tab]{--_wf-button-bg:transparent;display:inline-flex;flex:none;align-items:center;gap:6px;padding:6px 8px;border:0;border-bottom:2px solid transparent;border-radius:6px 6px 0 0;color:var(--_cc-muted);font-weight:400}
.ccity .ccity-wf [role=tab][aria-selected=true],.ccity-wf-tabs [role=tab][aria-selected=true]{border-bottom-color:light-dark(#bc4c00,#f78166);color:var(--_cc-fg);font-weight:600}.ccity-wf-tabs [role=tab] .ccity-oct{margin:0;width:14px;height:14px}
.ccity .ccity-wf [role=tab]:focus-visible{outline-offset:-4px}
.ccity-wf-badge{min-width:16px;padding:0 5px;border-radius:999px;color:var(--_cc-fg);background:var(--_wf-hover);font:600 11px/16px var(--sans,system-ui,sans-serif);text-align:center}
.ccity-wf-panel{display:flex;flex-direction:column;gap:12px}
.ccity-wf-table,.ccity-wf-book{padding:12px;border:1px solid var(--_cc-line);border-radius:8px;background:var(--_wf-surface)}.ccity-wf-craft{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:12px}
.ccity-wf-grid{display:grid;grid-template-columns:repeat(var(--_wf-cols,3),var(--_wf-s));gap:4px}.ccity-wf-row{display:grid;grid-template-columns:repeat(auto-fill,var(--_wf-s));gap:4px}
.ccity :is(.ccity-wf,.ccity-program) .ccity-wf-slot{position:relative;display:inline-flex;align-items:center;justify-content:center;width:var(--_wf-s);height:var(--_wf-s);min-width:0;min-height:0;padding:0}
.ccity-wf h4.ccity-wf-router-heading{color:var(--_cc-fg)}.ccity-wf-router-heading .ccity-wf-badge{display:inline-block}
.ccity-wf-router-row{grid-template-columns:repeat(auto-fit,minmax(min(100%,106px),1fr));max-width:480px;gap:6px}
.ccity-wf-named{grid-template-columns:repeat(auto-fit,minmax(min(100%,188px),1fr));gap:6px}
.ccity-wf:has(>:is(.ccity-wf-workbench,.ccity-wf-actions):not([hidden])){width:min(1320px,calc(100% - 20px))}
@container (min-width:640px){
  .ccity-wf-workbench:not([hidden]){display:grid;grid-template-columns:344px minmax(0,1fr)}
  :is(.ccity-wf-workbench,.ccity-wf-actions) .ccity-wf-recipe{overflow-wrap:anywhere}
  .ccity-wf-workbench .ccity-wf-book{display:flex;flex-direction:column}
  .ccity-wf-workbench .ccity-wf-prompt{flex:auto}
  .ccity-wf-workbench>.ccity-wf-inv,.ccity-wf-workbench>.ccity-wf-hint{grid-column:1/-1}
  .ccity-wf-workbench .ccity-wf-chest{display:grid;grid-template-columns:minmax(0,128px) minmax(478px,1fr);align-items:center;gap:8px}
  .ccity-wf-workbench .ccity-wf-chest h4{margin:0;text-wrap:balance;overflow-wrap:anywhere}
  .ccity-wf-workbench .ccity-wf-named{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@container (min-width:960px){
  .ccity-wf-actions:not([hidden]){display:grid;grid-template-columns:408px minmax(0,1fr)}
  .ccity-wf-actions>.ccity-wf-hint{grid-column:1/-1}
  :is(.ccity-wf-workbench,.ccity-wf-actions)>.ccity-wf-inv{grid-area:1/2/3/3}
  .ccity-wf-actions:not(:has(>.ccity-wf-jobs))>.ccity-wf-inv{grid-row:1}
}
.ccity .ccity-wf :is(.ccity-wf-router-row,.ccity-wf-named) .ccity-wf-slot{width:100%;height:auto;min-height:36px;justify-content:flex-start;gap:5px;padding:4px 8px 4px 5px;overflow-wrap:anywhere;text-align:left}
:is(.ccity-wf-router-row,.ccity-wf-named) .ccity-wf-item{--_wf-s:32px;flex:none}
.ccity-wf[data-table=person]{width:min(680px,calc(100% - 20px));overflow-wrap:anywhere}
.ccity-wf[data-table=person] .ccity-wf-result .ccity-face{width:var(--_wf-s);height:var(--_wf-s)}
.ccity-wf[data-table=person] .ccity-wf-field{min-width:0;max-width:100%}
.ccity-wf[data-table=person] .ccity-wf-result:disabled{opacity:1;cursor:default}
.ccity .ccity-wf .ccity-wf-empty{--_wf-button-bg:var(--_cc-bg);--_wf-button-hover:var(--_cc-bg);cursor:default}
.ccity .ccity-wf-holding .ccity-wf-empty{--_wf-button-hover:var(--_wf-selected);cursor:pointer}.ccity-wf-lifted .ccity-wf-item{opacity:.3}
.ccity .ccity-wf .ccity-wf-slot[aria-pressed=true]::after{content:"";position:absolute;right:3px;top:3px;width:6px;height:6px;border-radius:50%;background:var(--_wf-focus)}
.ccity .ccity-wf .ccity-wf-slot[data-kind=on]:not([aria-pressed=true]){border-color:var(--city-attention,var(--city-run,light-dark(#9a6700,#d29922)))}
.ccity-wf-item{display:inline-flex;align-items:center;justify-content:center;width:calc(var(--_wf-s) * .72);height:calc(var(--_wf-s) * .72);border-radius:4px;color:var(--_wf-item-tone);background:color-mix(in srgb,var(--_wf-item-tone) 12%,var(--_wf-control))}.ccity-wf-item svg{width:calc(var(--_wf-s) * .44);height:calc(var(--_wf-s) * .44);margin:0}
.ccity-wf-arrow{display:inline-flex;color:var(--_cc-muted)}.ccity-wf-arrow .ccity-oct{width:calc(var(--_wf-s) * .6);height:calc(var(--_wf-s) * .6);margin:0}
.ccity-wf h3 .ccity-oct,.ccity-wf h4 .ccity-oct,.ccity-wf-book label .ccity-oct{margin-right:6px;vertical-align:-3px}.ccity .ccity-wf-foot button,.ccity .ccity-wf .ccity-wf-x{display:inline-flex;align-items:center;gap:6px}.ccity-wf-foot button .ccity-oct,.ccity-wf-x .ccity-oct{margin:0;width:16px;height:16px}
.ccity .ccity-wf .ccity-wf-result{width:calc(var(--_wf-s) * 1.45);height:calc(var(--_wf-s) * 1.45)}.ccity-wf-result .ccity-wf-item{width:calc(var(--_wf-s) * 1.1);height:calc(var(--_wf-s) * 1.1)}.ccity-wf-result .ccity-wf-item svg{width:calc(var(--_wf-s) * .64);height:calc(var(--_wf-s) * .64)}
.ccity-wf-count{position:absolute;right:-5px;bottom:-5px;min-width:18px;padding:0 5px;border-radius:999px;color:var(--_cc-fg);background:var(--_wf-control);border:1px solid var(--_cc-line);font:600 11px/16px var(--sans,system-ui,sans-serif)}
.ccity-wf-running .ccity-wf-item{animation:ccity-wf-pulse 1.2s ease-in-out infinite}@keyframes ccity-wf-pulse{50%{opacity:.65}}
@media(prefers-reduced-motion:reduce){.ccity-wf-running .ccity-wf-item{animation:none;outline:2px solid var(--_wf-item-tone)}}
.ccity-wf-recipe{margin:8px 0 0;text-align:center;color:var(--_cc-muted);font-size:12px;line-height:1.5}.ccity-wf .ccity-wf-key{color:var(--_cc-fg);font-family:var(--mono,ui-monospace,monospace)}.ccity-wf-recipe .ccity-wf-key{color:inherit}
.ccity .ccity-wf .ccity-wf-over{outline:2px dashed var(--_wf-focus);outline-offset:1px}
.ccity-wf-tip{position:absolute;z-index:3;width:max-content;max-width:min(260px,calc(100% - 16px));display:flex;flex-direction:column;gap:2px;padding:6px 8px;pointer-events:none;color:var(--_cc-muted);background:var(--_wf-control);border:1px solid var(--_cc-line);border-radius:6px;box-shadow:0 4px 12px #01040944;font-size:12px;line-height:1.5;overflow-wrap:anywhere}.ccity-wf-tip strong{color:var(--_cc-fg)}.ccity-wf-tip em{margin-top:2px;font-style:normal}
.ccity-wf-cursor{position:absolute;z-index:4;pointer-events:none;transform:translate(-50%,-50%)}
.ccity-wf textarea,.ccity-wf input:not([type=checkbox]),.ccity-wf select{font:13px/1.5 var(--sans,system-ui,sans-serif);color:var(--_cc-fg);background:var(--_cc-bg);border:1px solid var(--_cc-line);border-radius:6px;padding:5px 8px;min-height:32px}.ccity-wf textarea{width:100%;resize:vertical;min-height:58px}.ccity-wf textarea.ccity-wf-prompt{font-family:var(--mono,ui-monospace,monospace)}
.ccity-wf-fields{display:flex;flex-wrap:wrap;gap:10px 16px}.ccity-wf-field{display:inline-flex;flex-direction:column;gap:4px}.ccity-wf-field input:not([type=checkbox]),.ccity-wf-field select{width:10em}.ccity-wf-field input[type=checkbox]{align-self:flex-start;accent-color:var(--_wf-focus)}.ccity-wf-field small,.ccity-wf-hint{color:var(--_cc-muted);font-size:12px;margin:0}.ccity-wf-search{width:100%}
.ccity-wf-recipes{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,200px),1fr));gap:8px}
.ccity-wf-review{overflow-wrap:anywhere}.ccity-wf-review .ccity-wf-item{--_wf-s:30px}.ccity-wf-review h3{margin:0}
.ccity-wf-facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:6px 16px;margin:10px 0 12px;line-height:1.5;white-space:pre-wrap}
.ccity-wf-facts>div:last-child{grid-column:1/-1}.ccity-wf-facts strong{font-weight:600}
.ccity-wf-review .ccity-wf-foot:last-child{justify-content:flex-end}.ccity-wf-review .ccity-wf-foot .ccity-wf-save{margin-left:0}
.ccity-queue{overflow-wrap:anywhere}.ccity-queue .ccity-wf-recipes{max-height:35vh;overflow:auto;flex:none;padding:4px}
.ccity-queue .ccity-wf-item{--_wf-item-tone:var(--city-attention,var(--city-run,light-dark(#9a6700,#d29922)))}
.ccity-pb{overflow-wrap:anywhere}
.ccity-tile-gallery{grid-column:1/-1;min-width:0}
.ccity-program,.ccity-tile-card{display:grid;grid-template-columns:minmax(0,1fr);gap:8px;overflow-wrap:anywhere;text-align:left}
.ccity-program{margin-block:6px}.ccity-program summary{font-weight:600;cursor:pointer}
.ccity-program:not(.ccity-wf *){--_wf-s:48px;--_wf-control:color-mix(in srgb,var(--_cc-fg) 7%,var(--_cc-bg))}
.ccity-tile-card{padding:8px;border:1px solid var(--_cc-line);border-radius:6px;background:color-mix(in srgb,var(--_cc-fg) 4%,var(--_cc-bg))}
.ccity-tile-lane{display:flex;flex-wrap:wrap;align-items:center;gap:6px;min-width:0}
.ccity-tile{display:inline-flex;flex-direction:column;align-items:center;gap:4px;min-width:0;max-width:100%}
.ccity-tile-lane>.ccity-tile,.ccity-tile-lane>.ccity-wf-slot{align-self:flex-start}
.ccity-tile-tools{display:flex;gap:4px}
.ccity-tile-lane>strong{min-width:42px}
.ccity-tile-card:has([data-tile=score]){border-inline-start:3px solid var(--_cc-accent)}
.ccity-program .ccity-wf-slot[role=img]{cursor:help}
.ccity-program .ccity-wf-slot:focus-visible{outline:2px solid var(--_wf-focus,var(--_cc-accent));outline-offset:2px}
.ccity .ccity-program .ccity-tile :is(input,select){padding:2px 4px;min-height:26px;font-size:12px;line-height:1.3;text-align:center}
.ccity .ccity-program .ccity-tile button{min-width:24px;min-height:24px;padding:2px 4px}
.ccity .ccity-program .ccity-tile>code{font-weight:600}
.ccity-program details .ccity-tile-lane{margin-block:4px}
.ccity-program code{font:12px/1.5 var(--mono,monospace);overflow-wrap:anywhere}
.ccity-program input,.ccity-program select{min-width:0;max-width:100%}
.ccity-program input[type=text]{flex:1;width:8em;min-width:min(5em,100%);font-family:var(--mono,monospace)}
.ccity-program select{field-sizing:content;padding-inline:5px}
.ccity .ccity-program button:not(.ccity-wf-slot){padding:4px 8px;min-width:28px;min-height:28px}
.ccity-program button:disabled{opacity:.5}
.ccity-program input[aria-invalid=true]{border-color:var(--city-danger,var(--_cc-fg))}
.ccity-pb .ccity-work-state{margin-inline-end:6px}
.ccity-pb details p{margin:4px 0;line-height:1.5}.ccity-pb summary{cursor:pointer;font-weight:600}
.ccity-pb .ccity-wf-card small{color:var(--_cc-muted)}
.ccity-pb input[type=number]{width:6em}
.ccity-pb-preview{max-height:max(10em,25vh);overflow:auto;line-height:1.5}.ccity-pb-preview div{margin-top:4px}
.ccity-details .ccity-pb-activity[hidden],.ccity .ccity-wf.ccity-pb [hidden]{display:none}
.ccity-details [data-control=playbooks]{display:inline-flex;align-items:center;gap:4px;margin:20px 10px 0 0}
.ccity .ccity-wf .ccity-wf-card{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:4px 10px;padding:8px;text-align:left;overflow-wrap:anywhere}.ccity-wf-card>.ccity-wf-item{--_wf-s:40px;grid-row:span 2}.ccity-wf-card-text{display:flex;flex-direction:column}.ccity-wf-card-ings{display:flex;flex-wrap:wrap;gap:2px}.ccity-wf-card-ings .ccity-wf-item{--_wf-s:24px}
.ccity-wf-jobs{display:flex;flex-wrap:wrap;align-items:center;gap:4px}
.ccity .ccity-wf .ccity-wf-chip{display:inline-flex;align-items:center;gap:6px;padding:3px 8px 3px 3px}.ccity-wf-chip .ccity-wf-item{--_wf-s:24px}
.ccity-wf-foot{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.ccity-wf-status{color:var(--_cc-muted)}.ccity-wf-foot .ccity-wf-save{margin-left:auto}.ccity-wf-kept{margin:6px 0}
.ccity .ccity-wf :is(.ccity-wf-save,.ccity-is-file){--_wf-button-bg:#1a7f37;--_wf-button-hover:light-dark(#116329,#238636);color:#fff;border-color:#ffffff26}
.ccity-wf-lock{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;margin:6px 0 0;color:var(--_cc-muted);font-size:11px}.ccity-wf-lock .ccity-oct{margin:0;width:12px;height:12px}
.ccity .ccity-wf-readonly .ccity-wf-slot{--_wf-button-hover:var(--_wf-button-bg,var(--_wf-control));cursor:default}.ccity-wf-readonly input:read-only,.ccity-wf-readonly textarea:read-only,.ccity-wf-readonly select:disabled,.ccity-wf-readonly input:disabled{opacity:.75;cursor:default}
.ccity-wf-md{margin:0;padding:12px;max-height:300px;overflow:auto;background:var(--_wf-surface);border:1px solid var(--_cc-line);border-radius:6px;font:12px/1.5 var(--mono,ui-monospace,monospace);white-space:pre-wrap;overflow-wrap:anywhere}
.ccity-nogl-msg{position:absolute;inset:40% 10px auto;text-align:center;color:var(--_cc-muted)}
.ccity button.ccity-full{font-size:17px;line-height:1;padding:0 6px}
.ccity-is{width:min(440px,calc(100% - 20px))}.ccity-is-about{margin:2px 0 0;color:var(--_cc-muted);overflow-wrap:anywhere}
.ccity-is .ccity-item-ref{color:var(--_cc-muted)}.ccity-is .ccity-item-ref a{color:inherit;text-decoration:underline}
.ccity-work{--_work-subtle:color-mix(in srgb,var(--_cc-fg) 5%,var(--_cc-bg));--_work-info:var(--city-info,#79c0ff)}
.ccity-light .ccity-work{--_work-info:color-mix(in srgb,var(--city-info,#0969da) 78%,var(--_cc-fg))}
.ccity-details.ccity-work{width:min(760px,94vw);padding:clamp(16px,3vw,28px)}
.ccity-is.ccity-work{width:min(560px,calc(100% - 20px));padding:20px}
.ccity-work-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
.ccity-review:not([hidden]){display:flex;align-items:center;min-height:46px;gap:10px;margin-top:14px;padding-top:12px;border-top:1px solid var(--_cc-line);background:var(--_cc-bg);font-size:13px}
.ccity-work:not(:has(>.ccity-byte:not([hidden]))) .ccity-review:not(:has(details[open])){position:sticky;bottom:0}
.ccity-review details{flex:1;min-width:0}
.ccity-review:has(details[open]){flex-wrap:wrap}.ccity-review details[open]{flex-basis:100%}
.ccity-review summary{cursor:pointer;font-weight:600}
.ccity-review details:not([open]) summary{overflow:hidden;line-height:16px;max-height:32px;text-wrap:balance}
.ccity-review dialog{width:min(460px,94vw);max-width:94vw;max-height:calc(100dvh - 24px);padding:clamp(14px,4vw,20px);overscroll-behavior:contain;border:1px solid var(--_cc-line);border-radius:12px;background:var(--_cc-bg);color:inherit;box-shadow:0 12px 48px #0005;font:14px/1.45 var(--sans,system-ui,sans-serif)}
.ccity-review dialog::backdrop{background:#01040980}
.ccity-review h3{margin:0 0 12px;font-size:16px}
.ccity-review form{display:grid;grid-template-columns:minmax(0,1fr);gap:10px}
.ccity-review textarea{display:block;width:100%;resize:vertical;padding:8px 10px;border:1px solid var(--_cc-line);border-radius:6px;background:var(--_cc-bg);color:inherit;font:inherit;min-height:54px;max-height:24dvh}
.ccity-review textarea::placeholder,.ccity-review small{color:var(--_cc-muted);opacity:1}
.ccity-review form small:not([hidden]){display:block;font-size:13px}
.ccity-review fieldset{min-width:0;margin:0;padding:0;border:0}
.ccity-review label{display:flex;gap:9px;padding:7px 0;cursor:pointer}
.ccity-review label:has(:disabled){color:var(--_cc-muted);cursor:default}
.ccity-review input{flex:none;width:16px;height:16px;margin:2px 0 0;accent-color:var(--_work-info);cursor:inherit}
.ccity-review [role=alert]:empty,.ccity-review button[hidden]{display:none}
.ccity-review [role=alert]{color:var(--_cc-fail)}.ccity-review textarea[aria-invalid]{border-color:var(--_cc-fail)}
.ccity-review-actions{display:flex;justify-content:flex-end;flex-wrap:wrap;gap:8px;padding-top:14px;border-top:1px solid var(--_cc-line)}
.ccity-review button:not([hidden]){padding:5px 14px;background:var(--_work-subtle);color:var(--_cc-fg);border:1px solid var(--_cc-line);font:600 13px/1.5 var(--sans,system-ui,sans-serif)}
.ccity-review>button{margin-inline-start:auto;max-width:100%}
.ccity-review button[data-control]{background:color-mix(in srgb,var(--_cc-ok) 80%,var(--_cc-fg));color:var(--_cc-bg);border-color:transparent}
.ccity-review button:hover,.ccity-review :focus-visible{outline:2px solid var(--_cc-accent);outline-offset:2px}
.ccity-merge:not([hidden]){display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px 12px;margin-top:12px;padding:10px 12px;border:1px solid var(--_cc-line);border-radius:6px;font-size:13px}
.ccity-merge small{color:var(--_cc-muted);font-size:13px}.ccity-merge[data-state=ready]{border-color:var(--_cc-ok)}.ccity-merge[data-state=ready] small{color:var(--_cc-ok)}
.ccity-merge button{padding:5px 14px;border-radius:6px;border:1px solid transparent;background:color-mix(in srgb,var(--_cc-ok) 80%,var(--_cc-fg));color:var(--_cc-bg);font:600 13px/1.5 var(--sans,system-ui,sans-serif);cursor:pointer}
.ccity-merge-buttons{display:flex;gap:8px;flex-wrap:wrap}.ccity-merge button.ccity-merge-close{background:transparent;color:var(--_cc-fg);border-color:var(--_cc-line)}
.ccity-merge button:disabled{background:var(--_work-subtle);color:var(--_cc-muted);border-color:var(--_cc-line);cursor:not-allowed}
.ccity-merge button:focus-visible{outline:2px solid var(--_cc-accent);outline-offset:2px}
@media(max-height:700px){.ccity-work:has(>.ccity-byte:not([hidden])) .ccity-review{margin-top:0;padding-top:6px}}
.ccity-work-head .ccity-details-bar{flex:none;flex-wrap:wrap;justify-content:flex-end;max-width:40%}
.ccity-work h2{font:500 clamp(20px,3vw,26px)/1.35 var(--sans,system-ui,sans-serif);letter-spacing:normal;margin:0;min-width:0}
.ccity-work .ccity-item-ref,.ccity-work .ccity-item-ref a{color:var(--_cc-muted);font-weight:400}
.ccity-work-meta,.ccity-work .ccity-is-about{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin:12px 0 0;color:var(--_cc-muted)}
.ccity-work-state{display:inline-flex;align-items:center;gap:5px;border-radius:9px;padding:4px 10px;font:500 13px/20px var(--sans,system-ui,sans-serif);background:var(--_cc-muted);color:var(--_cc-bg)}
.ccity-work-state[data-tone=open]{background:var(--_cc-open)}
.ccity-work-state[data-tone=done]{background:var(--_cc-done)}
.ccity-work-state[data-tone=fail]{background:var(--_cc-fail)}
.ccity-work-state .ccity-oct{margin:0;width:16px;height:16px}
.ccity-work code{font:13px/1.5 var(--mono,monospace);background:var(--_work-subtle);padding:2px 5px;border-radius:6px}
.ccity-work-meta code{color:var(--_work-info);background:color-mix(in srgb,currentColor 10%,var(--_cc-bg));padding:4px 8px;min-width:0}
.ccity-work-card{margin:18px 0;border:1px solid var(--_cc-line);border-radius:12px;overflow:hidden}
.ccity-work-card header{display:flex;align-items:center;gap:8px;padding:10px 16px;background:var(--_work-subtle);border-bottom:1px solid var(--_cc-line);font-size:13px;font-weight:600}
.ccity-work-card .ccity-face{width:22px;height:22px}
.ccity-work-card time,.ccity-work-card em{font-weight:400;color:var(--_cc-muted)}
.ccity-work-card time::before{content:"· ";margin-right:4px}
.ccity-work-card>div{padding:16px;font-size:15px}
.ccity-work-card :is(p,ul){margin:0}.ccity-work-card ul{padding-left:24px}
.ccity-work-card :is(p,ul)+:is(p,ul){margin-top:12px}
.ccity-checks summary,.ccity-checks li{display:flex;align-items:center;gap:10px;padding:8px 16px;font-size:13px;line-height:1.5}
.ccity-checks summary{padding-block:12px;cursor:pointer;font-size:15px}
.ccity-checks summary::-webkit-details-marker{display:none}
.ccity-checks summary:focus-visible{outline:2px solid var(--_work-info);outline-offset:-3px}
.ccity-checks svg{flex:none;width:16px;height:16px}
.ccity-checks summary>svg:first-child{width:22px;height:22px}
.ccity-checks summary>svg:last-child{transform:rotate(-90deg);color:var(--_cc-muted)}
.ccity-checks[open] summary>svg:last-child{transform:rotate(90deg)}
.ccity-checks span:first-of-type{flex:1;min-width:0;overflow-wrap:anywhere}
.ccity-checks small{font-size:13px;color:var(--_cc-muted)}
.ccity-checks summary small{display:block}
.ccity-checks header,.ccity-checks li+li,.ccity-checks p{border-top:1px solid var(--_cc-line)}
.ccity-checks header,.ccity-checks p{padding:6px 16px;font-size:12px;overflow-wrap:anywhere}
.ccity-checks ul{padding:0;list-style:none}
.ccity-checks summary:hover,.ccity-checks li:hover,.ccity-checks p{background:var(--_work-subtle)}
.ccity-check-badge{border:1px solid var(--_cc-line);border-radius:999px;padding:0 7px;color:var(--_cc-muted);font-size:12px;font-weight:600}
.ccity-related ul{list-style:none;padding:0}
.ccity-related li{display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 12px;padding:9px 16px;overflow-wrap:anywhere}
.ccity-related li+li{border-top:1px solid var(--_cc-line)}
.ccity-related strong{flex:0 0 135px;font-size:13px}
.ccity-related li :is(button,a,span){flex:1 1 220px;min-width:0;overflow-wrap:anywhere}
.ccity-details .ccity-related a{color:var(--_cc-fg);text-decoration:underline;text-underline-offset:3px}
.ccity-run li>svg{flex:none;align-self:center}.ccity-run [data-state=success]>svg{color:var(--_cc-ok)}.ccity-run [data-state=failure]>svg{color:var(--_cc-fail)}
.ccity-run>ul+ul{margin-top:0;border-top:1px solid var(--_cc-line)}.ccity-run-logs{border-top:1px solid var(--_cc-line)}.ccity-run-logs>summary{padding:9px 16px;font-size:13px;font-weight:600;cursor:pointer}
.ccity-run-logs pre{margin:0;padding:10px 16px;max-height:240px;overflow:auto;background:var(--_cc-bg);font:12px/1.5 var(--mono,ui-monospace,monospace);white-space:pre-wrap}
.ccity-work dl{grid-template-columns:repeat(auto-fit,minmax(min(100%,185px),1fr));gap:14px 20px;padding:0;border:0}
.ccity-work dl:empty{display:none}.ccity-work dl>div{display:block;min-width:0}.ccity-work dt{font-size:12px;margin-bottom:2px}
.ccity-work dd button.ccity-relation{color:var(--_work-info);min-height:0}
.ccity-is-form,.ccity-is-fields{display:flex;flex-direction:column;gap:8px}.ccity-is-form label,.ccity-is-form h3{margin:4px 0 0;font-weight:600}.ccity-is input[type=text],.ccity-is-fields textarea{font-size:14px;min-height:36px}
.ccity-is-form h3[hidden],.ccity-is-chips[hidden],.ccity-is-fields[hidden]{display:none}.ccity-is-fields textarea::placeholder{color:var(--_cc-muted);opacity:1}
.ccity-is-comment-actions{display:flex;align-items:center;gap:8px;overflow-wrap:anywhere}.ccity-is-post{margin-left:auto}
.ccity-is-timeline{overflow-wrap:anywhere}.ccity-is-timeline .ccity-wf-hint{margin:2px 0}
.ccity-is-timeline>ol{margin:0;padding:0;list-style:none}
.ccity-is-timeline>ol>li{position:relative;display:flex;gap:12px;padding:8px 0;line-height:1.5}
.ccity-is-timeline>ol>li:not(:last-child)::before{content:"";position:absolute;top:24px;bottom:-8px;inset-inline-start:15px;width:2px;background:var(--_cc-line)}
.ccity-timeline-marker{position:relative;display:flex;flex:none;align-items:center;justify-content:center;width:32px;height:32px;border-radius:50%;background:var(--_cc-line);color:var(--_cc-fg)}
.ccity-timeline-entry{min-width:0;flex:1;padding-top:6px}
.ccity-timeline-time{color:var(--_cc-muted);font-size:12px}
.ccity-timeline-body{margin:8px 0 0;padding:12px 16px;border:1px solid var(--_cc-line);border-radius:6px;white-space:pre-wrap;max-height:12em;overflow:auto}
.ccity-is-status.ccity-is-pending,.ccity-is-comment-actions span:not(.ccity-is-error){color:var(--_cc-muted)}
.ccity-is-chip .ccity-face{width:20px;height:20px;margin:-2px 0 -2px -6px}.ccity-is-chip .ccity-oct{width:16px;height:16px;margin:0 0 0 -4px}.ccity-is-chips{display:flex;flex-wrap:wrap;gap:6px}.ccity .ccity-is .ccity-is-chip{display:inline-flex;align-items:center;gap:6px;border-radius:999px;padding:3px 10px;min-height:28px}
.ccity-is-dot{width:9px;height:9px;border-radius:50%;flex:none}.ccity-is-status,.ccity-is-error{margin:0;color:var(--city-fail,light-dark(#d1242f,#f85149))}.ccity-is-status:empty{position:absolute}
.ccity-is-actions{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:8px;margin-top:4px;padding-top:12px;border-top:1px solid var(--_cc-line)}.ccity-is-gh{display:inline-flex;align-items:center;gap:6px;margin-right:auto;color:var(--_cc-fg)}.ccity-is-gh[hidden]{display:none}
.ccity .ccity-is .ccity-is-file{display:inline-flex;align-items:center;gap:6px}
.ccity-is-split:not([hidden]){position:relative;display:inline-flex}.ccity-is-split .ccity-is-state:has(+ :not([hidden])){border-radius:6px 0 0 6px}
.ccity .ccity-is .ccity-is-toggle{border-radius:0 6px 6px 0;border-left:0;padding:0;color:var(--_cc-muted)}
.ccity-is-toggle::before{content:"";display:inline-block;width:6px;height:6px;border:solid currentColor;border-width:0 2px 2px 0;transform:translateY(-2px) rotate(45deg)}
.ccity-is-reasons{position:absolute;z-index:1;right:0;bottom:calc(100% + 4px);width:max-content;padding:4px;border:1px solid var(--_cc-line);border-radius:8px;background:var(--_cc-bg);box-shadow:0 4px 16px #01040944}
.ccity .ccity-is-reasons button{display:flex;align-items:center;gap:4px;width:100%;background:transparent;border:0;font-weight:400}
.ccity .ccity-is-reasons button[aria-checked=true]{background:var(--_wf-selected);font-weight:600}
.ccity-disc{--disc-subtle:color-mix(in srgb,var(--_cc-fg) 5%,var(--_cc-bg));min-width:0;overflow-wrap:anywhere;font:13px/1.5 var(--sans,system-ui,sans-serif);font-variant-ligatures:none}
.ccity .ccity-disc :is(button,select){display:inline-flex;align-items:center;justify-content:center;gap:6px;min-width:0;max-width:100%;min-height:32px;padding:5px 10px;border:1px solid var(--_cc-line);border-radius:7px;background:var(--_cc-bg);color:var(--_cc-fg);font:600 13px/1.4 var(--sans,system-ui,sans-serif);cursor:pointer}
.ccity .ccity-disc :is(button,select):hover{background:var(--disc-subtle);border-color:var(--_cc-accent)}
.ccity .ccity-disc :focus-visible{outline:2px solid var(--_cc-fg);outline-offset:-3px}
.ccity .ccity-disc :disabled{cursor:not-allowed;color:var(--_cc-muted)}
.ccity .ccity-disc [hidden]{display:none}
.ccity .ccity-disc>button{width:100%;justify-content:flex-start;flex-wrap:wrap;gap:6px 10px;margin-top:10px;padding:8px 12px;text-align:left;background:var(--disc-subtle);font-weight:400}
.ccity .ccity-disc>button .ccity-oct:last-child{margin-left:auto}
.ccity-disc-dialog{width:min(920px,96vw);max-width:none;max-height:94dvh;overscroll-behavior:contain;overflow:auto;margin:auto;padding:clamp(12px,2vw,22px);border:1px solid var(--_cc-line);border-radius:14px;background:var(--_cc-bg);color:var(--_cc-fg);font:inherit}
.ccity-disc-dialog::backdrop{background:color-mix(in srgb,var(--_cc-bg) 72%,transparent)}
.ccity-disc-row{display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px}
.ccity .ccity-disc-row h3{margin:0 auto 0 0;font:700 19px/1.4 var(--display,var(--sans,system-ui,sans-serif));letter-spacing:normal;color:inherit}
.ccity-disc-objective{margin:10px 0;font-size:16px}
.ccity-disc-dialog b{padding:1px 8px;border:1px solid var(--_cc-accent);border-radius:20px;background:color-mix(in srgb,var(--_cc-accent) 10%,var(--_cc-bg));font-size:12px}
.ccity .ccity-disc-dialog small{color:color-mix(in srgb,var(--_cc-muted) 85%,var(--_cc-fg));font:12px/1.5 var(--sans,system-ui,sans-serif);font-variant-numeric:tabular-nums;margin-left:auto}
.ccity-disc-body{display:grid;grid-template-columns:minmax(0,1fr) minmax(290px,35%);gap:16px;margin-top:14px}
.ccity-disc-body:has(aside[hidden]){grid-template-columns:minmax(0,1fr)}
.ccity-disc-body [role=tablist]{display:flex;flex-wrap:wrap;gap:4px;border-bottom:1px solid var(--_cc-line)}
.ccity .ccity-disc button[role=tab]{padding:6px 8px;border:0;border-radius:0;border-bottom:3px solid transparent}
.ccity .ccity-disc button[aria-selected=true]{border-color:var(--_cc-accent)}
.ccity-disc-body [role=tabpanel]{max-height:min(480px,60dvh);overflow:auto;padding:8px 2px;scrollbar-gutter:stable}
.ccity-disc-thread{list-style:none;margin:0;padding:0 0 0 12px;border-left:2px solid var(--_cc-line)}
.ccity-disc-branches,.ccity-disc-branches ol{list-style:none;margin:0;padding:0}
.ccity-disc-branches li{position:relative;margin:8px 0;padding:6px 10px;background:var(--disc-subtle);border-radius:6px}
.ccity-disc-branches ol.ccity-disc-branches{margin-left:4px;padding-left:14px;border-left:2px solid var(--_cc-line)}
.ccity-disc-branches .ccity-disc-branches>li:before{content:"";position:absolute;top:15px;left:-14px;width:12px;border-top:2px solid var(--_cc-line)}
.ccity-disc-branches b{margin-left:6px}
.ccity-disc-thread li,.ccity-disc-body article{margin:3px 0 10px;padding:10px 12px;border:1px solid var(--_cc-line);border-radius:8px}
.ccity-disc-thread .ccity-disc-row{margin:-10px -12px 8px;padding:6px 12px;border-bottom:1px solid var(--_cc-line);border-radius:8px 8px 0 0;background:var(--disc-subtle)}
.ccity-disc-body [data-belief]{margin-top:8px}
.ccity-disc-body aside{display:grid;align-content:start;gap:8px;padding:12px;background:var(--disc-subtle);border:1px solid var(--_cc-line);border-radius:10px}
.ccity-disc-body aside label{display:grid;gap:4px;min-width:0}
.ccity .ccity-disc-body aside select{text-overflow:ellipsis;font-weight:400;width:100%}
.ccity-disc-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
.ccity .ccity-disc-grid button{padding:5px}
.ccity .ccity-disc button[data-control="discussion.record"]{border-color:var(--_cc-accent);background:color-mix(in srgb,var(--_cc-accent) 16%,var(--_cc-bg))}
.ccity-disc-dialog [role=status]:empty{display:none}
@media(max-width:780px){.ccity-disc-body{grid-template-columns:minmax(0,1fr)}.ccity-disc-body [role=tabpanel]{max-height:40dvh}.ccity-disc-dialog>.ccity-disc-row:first-child select{order:1;flex-basis:100%}}
@media(forced-colors:active){.ccity .ccity-disc button[aria-selected=true]{border-color:Highlight}}
.ccity-arch{min-width:0;overflow-wrap:anywhere;font:13px/1.5 var(--sans,system-ui,sans-serif);font-variant-ligatures:none}
.ccity .ccity-arch :is(button,select){display:inline-flex;align-items:center;justify-content:center;gap:6px;min-width:0;max-width:100%;min-height:32px;padding:5px 10px;border:1px solid var(--_cc-line);border-radius:7px;background:var(--_cc-bg);color:var(--_cc-fg);font:600 13px/1.4 var(--sans,system-ui,sans-serif);cursor:pointer}
.ccity .ccity-arch :is(button,select):hover{background:var(--_work-subtle);border-color:var(--_cc-accent)}
.ccity .ccity-arch :focus-visible{outline:2px solid var(--_cc-fg);outline-offset:-3px}
.ccity .ccity-arch button[hidden]{display:none}
.ccity .ccity-arch>button{width:100%;flex-wrap:wrap;justify-content:flex-start;gap:6px 10px;margin-top:10px;padding:8px 12px;background:var(--_work-subtle);font-weight:400;text-align:left}
.ccity .ccity-arch>button .ccity-oct:last-child{margin-left:auto}
.ccity-arch-dialog{width:min(1060px,96vw);max-width:none;max-height:94dvh;overscroll-behavior:contain;margin:auto;padding:clamp(10px,2vw,20px);border:1px solid var(--_cc-line);border-radius:14px;background:var(--_cc-bg);color:var(--_cc-fg);font:inherit;overflow:auto}
.ccity-arch-dialog::backdrop{background:color-mix(in srgb,var(--_cc-bg) 72%,transparent)}
.ccity-arch-tools,.ccity-arch-impact{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.ccity-arch-tools+.ccity-arch-tools{margin:12px 0}
.ccity-arch-tools>span{flex:1;min-width:0}
.ccity .ccity-arch h3,.ccity .ccity-arch h4{margin:0;color:inherit;font:700 15px/1.4 var(--display,var(--sans,system-ui,sans-serif));letter-spacing:normal}
.ccity .ccity-arch h3{font-size:19px}
@media(max-width:560px){.ccity-arch-tools:first-child span{order:2;flex-basis:100%}.ccity-arch-tools:first-child button{margin-left:auto}}
.ccity-arch-impact:not(:empty){max-height:9em;overflow:auto;padding:10px 12px;gap:4px 18px;border:1px solid var(--_cc-line);border-radius:8px;background:var(--_work-subtle)}
.ccity-arch-impact [data-impact=intended] strong{border-bottom:2px solid var(--_cc-accent)}
.ccity-arch-impact [data-impact=predicted] strong{border-bottom:2px dashed var(--_work-info)}
.ccity-arch-impact [data-impact=missed]{border-bottom:2px solid var(--_cc-warn)}
.ccity-arch-panels{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr));gap:16px;margin:14px 0}
.ccity-arch-panels section{min-width:0}
.ccity-arch-map,.ccity-arch-grid{margin:8px 0;border:1px solid var(--_cc-line);border-radius:10px;overflow:auto}
.ccity-arch-map{position:relative;height:300px;overflow:hidden;background:var(--_work-subtle)}
.ccity-arch-map>svg{position:absolute;width:100%;height:100%;color:var(--_cc-muted)}
.ccity-arch-map .bridge{color:var(--_work-info)}
.ccity .ccity-arch button[aria-pressed=true]{background:color-mix(in srgb,var(--_cc-accent) 12%,var(--_cc-bg));text-decoration:underline;text-underline-offset:2px}
.ccity .ccity-arch button.ccity-arch-lot{position:absolute;transform:translate(-50%,-24px);width:30%;padding:0;gap:0;flex-direction:column;line-height:1.25;border:0;background:transparent;box-shadow:none}
.ccity .ccity-arch .ccity-arch-lot svg{width:48px;height:48px;margin-bottom:3px;border:1px solid var(--_cc-line);border-radius:10px;background:var(--_cc-bg)}
.ccity .ccity-arch-lot:is(:hover,[aria-pressed=true]) svg{background:color-mix(in srgb,var(--_cc-accent) 18%,var(--_cc-bg))}
.ccity-arch-lot :is(span,small){display:block;max-width:100%;padding:0 3px;border-radius:3px;background:var(--_work-subtle);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ccity .ccity-arch small{font:12px/1.4 var(--sans,system-ui,sans-serif)}
.ccity .ccity-arch-lot[data-predicted] svg{border:2px dashed var(--_work-info)}
.ccity .ccity-arch-lot[data-intended] svg{border:2px solid var(--_cc-accent)}
.ccity .ccity-arch-lot[data-busy] svg{outline:3px double currentColor;outline-offset:1px}
.ccity-arch-grid table{width:100%;border-collapse:collapse;text-align:center;font:12px/1.4 var(--mono,monospace);font-variant-numeric:tabular-nums}
.ccity-arch-grid :is(th,td){min-width:30px;padding:3px;border:1px solid var(--_cc-line)}
.ccity-arch-grid :is(thead,th){background:var(--_work-subtle)}
.ccity-arch-grid th:first-child{width:36%;padding-inline:6px;text-align:left}
.ccity .ccity-arch-grid button{justify-content:flex-start;width:100%;padding:4px;border-color:transparent;background:transparent;text-align:left}
.ccity-arch-grid .linked{font-weight:700;background:color-mix(in srgb,var(--_work-info) 15%,var(--_cc-bg))}
.ccity-arch-detail{margin-top:12px;padding-top:12px;border-top:1px solid var(--_cc-line)}
.ccity-arch-detail>div{max-height:9.6em;margin-top:6px;white-space:pre-wrap;overflow:auto;font:12px/1.6 var(--mono,monospace)}
@keyframes ccity-impact{45%{box-shadow:0 0 0 3px var(--_work-info)}}
@media(prefers-reduced-motion:no-preference){.ccity:not(.ccity-no-motion) .ccity-arch :is(span[data-predicted],[data-predicted] svg){animation:ccity-impact .8s ease-out var(--delay,0ms)}}
@media(forced-colors:active){.ccity-arch-map>svg,.ccity-arch-map .bridge{color:CanvasText}.ccity .ccity-arch button[aria-pressed=true]{outline:2px solid Highlight;outline-offset:-3px}}
.ccity-gl.ccity-lot{cursor:pointer}.ccity-cover{display:contents}.ccity-cover[href] .ccity-gl:not(.ccity-drag){cursor:pointer}
.ccity-build{position:absolute;z-index:5;display:flex;flex-direction:column;gap:4px;min-width:190px;padding:8px;border:1px solid var(--_cc-line);border-radius:12px;background:var(--_cc-panel);backdrop-filter:blur(16px);box-shadow:0 10px 40px #0004}.ccity-build[hidden]{display:none}
.ccity-build-head{margin:2px 4px 4px;font:600 10px var(--mono,ui-monospace,monospace);letter-spacing:.08em;text-transform:uppercase;color:var(--_cc-muted)}
.ccity .ccity-build .ccity-build-item{display:flex;align-items:center;gap:8px;width:100%;text-align:left;min-height:34px;padding:6px 10px}.ccity .ccity-build .ccity-build-item:hover,.ccity .ccity-build .ccity-build-item:focus-visible{border-color:var(--_cc-accent);background:color-mix(in srgb,var(--_cc-accent) 24%,var(--_cc-bg))}
.ccity-chip-item{display:contents}.ccity-trend.ccity-chip-item{display:inline-flex}.ccity .ccity-stats button.ccity-chip[aria-expanded=true]{border-color:var(--_cc-accent)}
.ccity-counter{position:relative;display:inline-flex;flex:none}
.ccity-counter-tip{position:absolute;z-index:8;top:100%;width:max-content;max-width:min(240px,calc(100cqw - 16px));padding:8px 10px;border:1px solid var(--_cc-line);border-radius:8px;background:var(--_cc-bg);color:var(--_cc-fg);box-shadow:0 8px 28px #0005;font:12px/1.45 var(--sans,system-ui,sans-serif);white-space:normal;overflow-wrap:anywhere;letter-spacing:normal;text-transform:none;pointer-events:auto}
.ccity-counter-tip.above{top:auto;bottom:100%}.ccity-counter-tip>[hidden],.ccity-counter-tip[hidden]{display:none}
.ccity-counter-tip>*{display:block}.ccity-counter-tip strong{font-size:13px}.ccity-counter-tip strong+span:not([hidden]),.ccity-counter-hint{margin-top:4px}.ccity-counter-hint{color:var(--_cc-muted)}
.ccity-pick{width:min(340px,calc(100% - 20px));overflow:hidden}.ccity-pick-items{display:flex;flex-direction:column;gap:4px;min-height:0;overflow:auto}
.ccity-context-actions:not(:empty){display:flex;flex-wrap:wrap;gap:4px;margin-top:10px}
.ccity-canary .ccity-details-bar,.ccity-canary-plan label{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.ccity-canary-plan{display:grid;gap:10px;margin-bottom:18px}
.ccity-canary-plan select{width:min(240px,100%);padding:6px;border:1px solid var(--_cc-line);border-radius:6px;font:inherit;background:var(--_cc-bg);color:var(--_cc-fg)}
.ccity-canary .ccity-context-actions{margin:16px 0;gap:8px}
.ccity-canary .ccity-context-actions button:first-child{border-color:var(--_cc-accent)}
.ccity-pick-row-actions .ccity-context-actions{margin:4px 0 6px 12px}
.ccity .ccity-context-action,.ccity .ccity-catalog-results button{display:flex;align-items:center;gap:8px;padding:6px 10px;border:1px solid var(--_cc-line);color:inherit;white-space:normal;overflow-wrap:anywhere;text-align:left}
.ccity .ccity-context-action:disabled,.ccity .ccity-catalog-results button:disabled{color:var(--_cc-muted);cursor:default;background:var(--_cc-bg);box-shadow:none}
.ccity-catalog .ccity-details-bar{justify-content:space-between}
.ccity-catalog .ccity-pick-filter{width:100%;margin:8px 0}
.ccity-catalog-results{max-height:55dvh;overflow:auto;overscroll-behavior:contain}
.ccity-catalog-results h3{font-size:14px;margin:8px 0}
.ccity-catalog-results button{width:100%;margin-bottom:4px;justify-content:space-between}
.ccity-catalog-results small{white-space:nowrap;font-size:12px;color:var(--_cc-muted)}
.ccity-tile-content{display:grid;grid-template-columns:minmax(120px,1fr) minmax(160px,2fr);gap:12px}
.ccity-tile-content select{width:100%;color:var(--_cc-fg);background:var(--_cc-bg);border:1px solid var(--_cc-line);border-radius:8px;padding:5px;font:inherit}
.ccity-tile-preview{min-width:0}.ccity-tile-preview img{display:block;width:min(100%,240px);aspect-ratio:1;object-fit:contain;border:1px solid var(--_cc-line);border-radius:8px}.ccity-tile-preview img[hidden]{display:none}
.ccity-tile-preview label{display:flex;align-items:center;gap:8px;margin-top:8px}.ccity-tile-preview label[hidden]{display:none}.ccity-tile-preview p{overflow-wrap:anywhere}
.ccity-pick .ccity-pick-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ccity-pick .ccity-build-item small{font:600 10px var(--mono,ui-monospace,monospace);letter-spacing:.06em;text-transform:uppercase;color:var(--_cc-muted)}
.ccity-pick-filter,.ccity-camera-delay select{flex:none;font:13px var(--sans,system-ui,sans-serif);color:inherit;background:var(--_cc-bg);border:1px solid var(--_cc-line);border-radius:8px;padding:5px 8px;min-height:30px}.ccity-pick-filter[hidden]{display:none}.ccity-pick-empty{margin:4px;font-size:12px;color:var(--_cc-muted)}
.ccity-crafting .ccity-hud,.ccity-crafting .ccity-foot{visibility:hidden}
.ccity-zen .ccity-hud,.ccity-zen .ccity-foot,.ccity-zen .ccity-tip,.ccity-zen>.ccity-info{display:none}.ccity-zen .ccity-gl{pointer-events:none;cursor:default}
.ccity-camera-views:not(:empty){position:absolute;inset:0;overflow:clip;container-type:size}
.ccity-camera-wall~.ccity-foot,.ccity-camera-wall~.ccity-hud :is(.ccity-head,.ccity-bar>:not(.ccity-cameras,.ccity-exit-mosaic)){display:none}
.ccity-camera-wall~.ccity-hud .ccity-bar{width:fit-content;max-width:100%;align-self:flex-start}
.ccity .ccity-bar .ccity-cameras{order:-2}
.ccity .ccity-camera-views button{position:absolute;background:transparent;box-shadow:none;border:0;border-radius:0;min-width:0;min-height:0;padding:0}
.ccity-camera-views .ccity-camera-half{left:50%;top:calc(50% - max(100cqw,100cqh));width:max(100cqw,100cqh);height:max(200cqw,200cqh);transform-origin:left center}
.ccity .ccity-camera-views button:is(:hover,:focus-visible){box-shadow:inset 0 0 0 3px var(--_cc-accent)}
.ccity-mosaic-controls{position:absolute;top:16px;left:50%;transform:translateX(-50%);display:flex;gap:8px;white-space:nowrap}
.ccity-mosaic-controls button{background:var(--_cc-panel);color:var(--_cc-fg);border:1px solid var(--_cc-accent);border-radius:6px;padding:8px 12px;cursor:pointer}
.ccity-zen-caption{position:absolute;left:max(16px,4cqi);bottom:max(16px,5cqb);max-width:min(560px,calc(100% - 32px));display:grid;gap:2px;padding:10px 14px;border-left:3px solid var(--_cc-accent);border-radius:6px;background:var(--_cc-panel);backdrop-filter:blur(6px);color:var(--_cc-fg);font:500 15px/1.35 var(--sans,system-ui,sans-serif);pointer-events:none}.ccity-zen-caption[hidden]{display:none}.ccity-zen-title{font-size:12px;font-weight:600;color:var(--_cc-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ccity-fs{position:fixed;inset:0;z-index:2147483000;background:var(--city-bg,var(--ui-bg,#0d1117))}
.ccity-live,.ccity-budget{background:var(--_cc-panel)}.ccity-live{color:var(--city-ok,#3fb950);flex:none}.ccity-live.ccity-live-error{color:var(--city-fail,#f85149)}
.ccity-budget{color:var(--city-fail,#f85149);white-space:normal}.ccity-budget:empty{display:none}
.ccity .ccity-bar .ccity-act{border-color:var(--city-warn,#d29922)}.ccity .ccity-bar .ccity-act:disabled{opacity:.6;cursor:progress}
.ccity-real{position:absolute;inset:0;z-index:8;display:grid;place-items:center;background:color-mix(in srgb,#000 45%,transparent)}.ccity-real[hidden]{display:none}
.ccity-real-box{width:min(420px,calc(100% - 20px));padding:18px 20px;border:2px solid var(--city-warn,#d29922);border-radius:14px;background:var(--_cc-bg);box-shadow:0 10px 40px #0008}
.ccity-real h2{margin:0 0 8px;font-size:20px;color:var(--city-warn,#d29922)}.ccity-real p{margin:0 0 14px;line-height:1.45}
.ccity-real-actions{display:flex;justify-content:flex-end;gap:8px}.ccity .ccity-real .ccity-real-yes{border-color:var(--city-warn,#d29922);background:color-mix(in srgb,var(--city-warn,#d29922) 24%,var(--_cc-bg))}
@media(max-width:640px){.ccity-hud .ccity-head{max-width:100%}.ccity-bar{align-self:flex-end}.ccity-hud{flex-direction:column}.ccity-legend{display:none}}
.ccity-back-bar{display:none}
@media(pointer:coarse),(max-width:640px){.ccity :is(input:not([type=checkbox],[type=radio],[type=range],[type=color]),textarea,select){font-size:16px!important}}
@media(max-width:640px){
  .ccity .ccity-details,.ccity .ccity-review dialog,.ccity .ccity-wf.ccity-is{inset:0;transform:none;width:100%;max-width:100%;height:100%;max-height:100%;margin:0;padding:0 16px calc(16px + env(safe-area-inset-bottom));border:0;border-radius:0;box-shadow:none}
  .ccity .ccity-details:is(.ccity-work,.ccity-chat,:has(>.ccity-byte:not([hidden]))){width:100%;height:100%;max-height:100%;padding:0 16px calc(16px + env(safe-area-inset-bottom))}
  .ccity .ccity-details::backdrop{backdrop-filter:none}
  .ccity-back-bar{position:sticky;top:0;z-index:3;display:flex;align-items:center;flex:none;min-height:56px;margin:0 -16px 8px;padding:env(safe-area-inset-top) 8px 0;background:var(--_cc-bg);border-bottom:1px solid var(--_cc-line)}
  .ccity .ccity-back-bar .ccity-back{display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;min-width:44px;padding:0;border:0;border-radius:50%;background:color-mix(in srgb,var(--_cc-fg) 10%,var(--_cc-bg));box-shadow:none;color:var(--_cc-fg)}
  .ccity .ccity-back-bar .ccity-back:active{background:color-mix(in srgb,var(--_cc-fg) 18%,var(--_cc-bg))}
  .ccity .ccity-back-bar .ccity-back .ccity-oct{width:22px;height:22px;margin:0}
  .ccity .ccity-back-bar [data-control="inspector.camera"]{margin-left:auto;width:44px;height:44px}
  /* Keep the header stable until the media query listener moves the camera to the back bar. */
  .ccity .ccity-details-bar [data-control="inspector.camera"]{display:none}
  .ccity :is(.ccity-is .ccity-wf-x,[data-control="inspector.close"],[data-control="inspector.back"],.ccity-chat .ccity-details-bar>button:last-child){display:none}
}
@media(max-width:640px) and (prefers-reduced-motion:no-preference){
  .ccity :is(.ccity-details,.ccity-review dialog)[open],.ccity .ccity-wf.ccity-is:not([hidden]){animation:ccity-push .28s cubic-bezier(.2,.8,.2,1)}
  .ccity :is(.ccity-details,.ccity-review dialog,.ccity-wf.ccity-is).ccity-leaving{animation:ccity-pop .24s cubic-bezier(.4,0,1,1) forwards}
}
@keyframes ccity-push{from{transform:translateX(100%)}}
@keyframes ccity-pop{to{transform:translateX(100%)}}
@media(prefers-reduced-motion:reduce){.ccity *{transition:none!important}}
.ccity-preview{width:min(460px,calc(100% - 24px));max-height:calc(100% - 24px);margin:auto 12px auto auto;padding:16px;border:1px solid var(--_cc-line);border-radius:14px;background:var(--_cc-bg);color:var(--_cc-fg);font:inherit;line-height:1.5;overflow-wrap:anywhere;overscroll-behavior:contain}
.ccity-preview::backdrop{background:color-mix(in srgb,var(--_cc-bg) 20%,transparent)}
.ccity-preview header,.ccity-preview-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.ccity-preview header{justify-content:space-between}
.ccity-preview :is(h2,h3){font-family:var(--display,var(--sans,system-ui,sans-serif));margin:0}.ccity-preview label{font-weight:600}
.ccity-preview textarea,.ccity-preview code{display:block;font:12px/1.5 var(--mono,ui-monospace,monospace)}
.ccity-preview :is(textarea,select){width:100%;padding:10px;margin:6px 0 12px;border-radius:8px;border:1px solid var(--_cc-line);color:inherit;background:var(--_cc-bg)}
.ccity-preview textarea{height:clamp(120px,30vh,300px);resize:vertical}.ccity-preview select{font:inherit}
.ccity-preview textarea[aria-invalid=true]{border-color:var(--city-fail,var(--_cc-fg))}
.ccity-preview-actions button:first-child{border-color:var(--_cc-accent);background:color-mix(in srgb,var(--_cc-accent) 15%,var(--_cc-bg))}
.ccity-preview button:disabled{color:var(--_cc-muted);cursor:default;box-shadow:none}
.ccity :is(.ccity-chip,.ccity-pill,.ccity-minimap,.ccity-legend,.ccity-bar,.ccity-inspector,.ccity-goal,.ccity-ticker){--_cc-panel:var(--_cc-bg)}
.ccity-readings{max-width:24ch;white-space:normal;overflow-wrap:anywhere}
.ccity-dot[data-shape="1"]{border-radius:50%}.ccity-dot[data-shape="2"]{clip-path:polygon(50% 0,100% 100%,0 100%)}.ccity-dot[data-shape="3"]{transform:rotate(45deg)}
.ccity .ccity-minimap,.ccity .ccity-legend,.ccity .ccity-pill,.ccity .ccity-chip:hover{background:var(--_cc-bg)}
.ccity .ccity-chip:hover,.ccity-minimap-layers [aria-pressed=true]{text-decoration:underline}
.ccity-head>.ccity-stats{width:fit-content;max-width:100%;gap:1px;padding:3px;border:1px solid var(--_cc-line);border-radius:12px;background:var(--_cc-panel);backdrop-filter:blur(10px);box-shadow:0 4px 16px color-mix(in srgb,#010409 30%,transparent);pointer-events:auto}
.ccity-head>.ccity-stats:empty{display:none}
.ccity .ccity-stats .ccity-chip{gap:4px;padding:3px 7px;border-color:transparent;border-radius:8px;background:none;backdrop-filter:none;letter-spacing:0}
.ccity .ccity-stats .ccity-chip:hover{background:color-mix(in srgb,var(--_cc-fg) 9%,transparent);text-decoration:none}
.ccity .ccity-stats .ccity-highlight:not(:focus-visible){outline-width:1px;outline-offset:-1px}
.ccity-stats .ccity-chip b{font-size:13px}.ccity-stats .ccity-chip .ccity-oct{margin-right:0}
.ccity-stats .ccity-chip-label{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.ccity .ccity-highlight{outline:2px dashed currentColor;outline-offset:1px}
.ccity .ccity-highlight:focus-visible{outline:3px double currentColor;outline-offset:2px}
.ccity-samples{display:flex;flex-wrap:wrap;gap:8px;padding:10px;border-radius:6px}
.ccity-samples span{display:inline-flex;align-items:center;gap:4px}
.ccity-samples i{width:18px;height:14px}
@media(forced-colors:active){.ccity-activity i{forced-color-adjust:none;background:Canvas!important;box-shadow:inset 0 0 0 1px CanvasText}.ccity-activity i[data-level="1"]{background:color-mix(in srgb,CanvasText 25%,Canvas)!important}.ccity-activity i[data-level="2"]{background:color-mix(in srgb,CanvasText 50%,Canvas)!important}.ccity-activity i[data-level="3"]{background:color-mix(in srgb,CanvasText 75%,Canvas)!important}.ccity-activity i[data-level="4"]{background:CanvasText!important}}
@media(forced-colors:active){.ccity .ccity-ui-chart i,.ccity .ccity-dot,.ccity-samples i{background:CanvasText!important;forced-color-adjust:none}.ccity .ccity-oct{fill:currentColor}.ccity .ccity-highlight{outline-color:Highlight}.ccity-map-scale{forced-color-adjust:none}}
.ccity-preview [role=status]{margin:10px 0}.ccity-preview ul{margin:8px 0;padding:0;list-style:none}.ccity-preview li{padding:8px 0;border-top:1px solid var(--_cc-line)}
.ccity .clover-study-card{--_study-inset:color-mix(in srgb,var(--_cc-fg) 4%,var(--_cc-bg));--_study-muted:color-mix(in srgb,var(--_cc-muted) 85%,var(--_cc-fg));display:grid;gap:8px;margin-top:6px;padding:10px 12px;border:1px solid var(--_cc-line);border-radius:10px;background:var(--_study-inset);color:var(--_cc-fg);font:13px/1.45 var(--sans,system-ui,sans-serif);white-space:normal;font-variant-ligatures:none}
.ccity .clover-study-head{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px 10px}
.ccity .clover-study-title{display:flex;align-items:center;flex-wrap:wrap;gap:6px;min-width:0}
.ccity .clover-study-title .ccity-oct{width:15px;height:15px;margin:0;color:var(--_cc-muted)}
.ccity .clover-study-title code{padding:1px 6px;border:1px solid var(--_cc-line);border-radius:6px;background:var(--_cc-bg);color:var(--_study-muted);font:600 11px/1.4 var(--mono,ui-monospace,monospace)}
.ccity .clover-study-card strong{color:var(--_cc-fg);font:700 13px/1.3 var(--sans,system-ui,sans-serif)}
.ccity .clover-study-badge{--_study-tone:var(--_cc-muted);display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border-radius:999px;border:1px solid color-mix(in srgb,var(--_study-tone) 55%,var(--_cc-line));background:color-mix(in srgb,var(--_study-tone) 12%,var(--_cc-bg));color:color-mix(in srgb,var(--_study-tone) 68%,var(--_cc-fg));font:600 11px/1.4 var(--mono,ui-monospace,monospace);white-space:nowrap}
.ccity .clover-study-badge .ccity-oct{width:13px;height:13px;margin:0}
.ccity .clover-study-badge[data-decision=supported]{--_study-tone:var(--city-ok,#3fb950)}
.ccity .clover-study-badge[data-decision=rejected]{--_study-tone:var(--city-warn,#db6d28)}
.ccity .clover-study-badge[data-decision=inconclusive]{--_study-tone:var(--city-attention,var(--city-run,#d29922))}
.ccity .clover-study-badge[data-decision="insufficient-evidence"]{--_study-tone:var(--city-info,#4493f8)}
.ccity-light .clover-study-badge[data-decision=supported]{--_study-tone:var(--city-ok,#1a7f37)}
.ccity-light .clover-study-badge[data-decision=rejected]{--_study-tone:var(--city-warn,#bc4c00)}
.ccity-light .clover-study-badge[data-decision=inconclusive]{--_study-tone:var(--city-attention,var(--city-run,#9a6700))}
.ccity-light .clover-study-badge[data-decision="insufficient-evidence"]{--_study-tone:var(--city-info,#0969da)}
.ccity .clover-study-question,.ccity .clover-study-rationale{margin:0;color:var(--_cc-fg)}
.ccity .clover-study-rationale{font-size:12px;color:var(--_study-muted)}
.ccity .clover-study-progress-row{display:grid;gap:4px}
.ccity .clover-study-progress{height:6px;border-radius:999px;background:var(--_cc-bg);border:1px solid var(--_cc-line);overflow:hidden}
.ccity .clover-study-progress>span{display:block;height:100%;border-radius:inherit;background:var(--_cc-accent);transition:width .16s ease-out}
.ccity .clover-study-meta{color:var(--_study-muted);font:11px/1.4 var(--mono,ui-monospace,monospace);font-variant-numeric:tabular-nums}
.ccity .clover-study-metrics{display:grid;gap:4px;padding:6px 8px;border:1px solid var(--_cc-line);border-radius:8px;background:var(--_cc-bg)}
.ccity .clover-study-metric{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:4px 10px;font-size:12px;font-variant-numeric:tabular-nums}
.ccity .clover-study-metric-name{font-weight:600;color:var(--_cc-fg)}
.ccity .clover-study-metric-values{color:var(--_study-muted);font:11px/1.4 var(--mono,ui-monospace,monospace)}
.ccity .clover-study-metric-delta{margin-left:auto;color:var(--_cc-fg);font:600 11px/1.4 var(--mono,ui-monospace,monospace)}
.ccity .clover-study-inspect{border-top:1px solid var(--_cc-line);padding-top:6px;font-size:12px;color:var(--_study-muted)}
.ccity .clover-study-inspect summary{cursor:pointer;width:fit-content;font-weight:600;color:var(--_study-muted)}
.ccity .clover-study-inspect summary:hover{color:var(--_cc-fg)}
.ccity .clover-study-inspect-body{display:grid;gap:3px;margin-top:4px;font:11px/1.45 var(--mono,ui-monospace,monospace)}
.ccity .clover-study-actions{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding-top:2px}
.ccity .clover-study-card :is(button.clover-study-btn,a.clover-study-btn){display:inline-flex;align-items:center;gap:4px;min-height:26px;min-width:0;padding:3px 9px;border:1px solid var(--_cc-line);border-radius:6px;background:var(--_cc-bg);color:var(--_cc-fg);font:600 12px/1.4 var(--sans,system-ui,sans-serif);text-decoration:none;cursor:pointer;box-shadow:none}
.ccity .clover-study-card :is(button.clover-study-btn,a.clover-study-btn) .ccity-oct{width:13px;height:13px;margin:0}
.ccity .clover-study-card :is(button.clover-study-btn,a.clover-study-btn):hover{border-color:var(--_cc-accent);background:color-mix(in srgb,var(--_cc-accent) 12%,var(--_cc-bg));text-decoration:none}
.ccity .clover-study-card button.clover-study-btn-primary{border-color:var(--_cc-accent);background:color-mix(in srgb,var(--_cc-accent) 16%,var(--_cc-bg))}
@media(forced-colors:active){.ccity .clover-study-badge,.ccity .clover-study-progress{border-color:CanvasText}.ccity .clover-study-progress>span{forced-color-adjust:none;background:Highlight!important}}
`;

const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const hex = c => `#${c.slice(0, 3).map(v => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, "0")).join("")}`;

// Primer semantic colours: open (green), done (purple: merged, completed), closed/failing (red), attention (amber).
const DARK = { ok: "#3fb950", open: "#3fb950", done: "#ab7df8", run: "#d29922", fail: "#f85149", warn: "#db6d28", info: "#4493f8", agent: "#8957e5", idle: "#9198a1" };
const LIGHT = { ok: "#1a7f37", open: "#1a7f37", done: "#8250df", run: "#9a6700", fail: "#d1242f", warn: "#bc4c00", info: "#0969da", agent: "#8957e5", idle: "#59636e" };

export { CSS, DARK, LIGHT, mix, hex };
