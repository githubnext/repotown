import hud from "./hud.json" with { type: "json" };
import { shortcuts } from "./shortcuts.js";
import { FEATURES } from "../features.js";

const controls = {
  "delivery.title": "Delivery",
  "delivery.hint": "Pick a waiting PR; follow its last decision.",
  "delivery.unavailable": "No recorded delivery sample.",
  "delivery.view": "Show",
  "delivery.items": "Pull requests",
  "delivery.runs": "CI runs",
  "delivery.groups": "Merge groups",
  "delivery.rows": "Rule timeline",
  "delivery.debrief": "Episode summary",
  "delivery.sort": "Sort order",
  "delivery.oldest": "Oldest first",
  "delivery.newest": "Newest first",
  "delivery.target": "PR ID ascending",
  "delivery.position": "Queue position",
  "delivery.stage": "Stage",
  "delivery.actor": "Actor",
  "delivery.pr": "PR",
  "delivery.route": "Route",
  "delivery.reason": "Reason",
  "delivery.head": "Head",
  "delivery.checks": "Checks",
  "delivery.votes": "Votes / goal",
  "delivery.age": "Age",
  "delivery.start": "Start",
  "delivery.due": "Due",
  "delivery.waits": "Also waiting on",
  "delivery.last": "Last decision",
  "delivery.rule": "Rule",
  "delivery.cause": "Cause",
  "delivery.earlier": "Earlier than retained history",
  "delivery.omitted": "Partial sample · omitted",
  "delivery.gap": "Decision gap",
  "delivery.evicted": "Earlier decisions evicted",
  "delivery.historical": "Historical target",
  "delivery.before": "Before",
  "delivery.change": "Change",
  "delivery.unchanged": "No change in stock",
  "delivery.fill": "Remaining fill time",
  "delivery.after": "After",
  "delivery.opening": "Opening",
  "delivery.first": "First observed",
  "delivery.final": "At cut",
  "delivery.longest": "Longest observed waits",
  "delivery.counter": "Counter-metrics",
  "delivery.limits": "Capacity and limits",
  "delivery.capacity": "Town totals",
  "delivery.trend": "Queued runs and outstanding reviews",
  "delivery.blocked": "Blocked PRs",
  "delivery.mapHint": "Waiting pull requests in the public sample. See Delivery for omitted rows.",
  "delivery.mapEmpty": "No blocked PRs in this sample",
  "delivery.slots": "Slots",
  "delivery.open": "Open PRs",
  "delivery.agentDrafts": "Agent drafts",
  "delivery.agentUnreviewed": "Unreviewed agent PRs",
  "delivery.humanSeats": "Reviews needed",
  "delivery.humanClaims": "Reviewers busy",
  "delivery.ciQueued": "Queued runs",
  "delivery.ciRunning": "Running CI jobs",
  "delivery.requests": "Queue requests",
  "delivery.entries": "Admitted PRs",
  "delivery.building": "Outstanding builds",
  "delivery.green": "Passed prefixes",
  "delivery.batches": "Landing batches",
  "delivery.deployBatches": "Deploy batches",
  "delivery.deployRequests": "Deploy requests",
  "delivery.emergency": "Emergency requests",
  "delivery.available": "Available coins",
  "delivery.reserved": "Reserved coins",
  "delivery.paid": "Paid coins",
  "delivery.expired": "Expired coins",
  "review.label": "Review pull request",
  "review.open": "Review changes",
  "review.heading": "Finish your review",
  "review.body": "Review comment",
  "review.placeholder": "Leave a comment…",
  "review.mention": "Leave a comment… Mention @{agent} to ask it for changes.",
  "review.approve": "Approve",
  "review.approveHint": "Approve these changes for merging. A comment is optional.",
  "review.requestChanges": "Request changes",
  "review.requestChangesHint": "Explain what needs to change before merging.",
  "review.comment": "Comment",
  "review.commentHint": "Leave feedback without changing the review status.",
  "review.draft": "You can only comment on a draft pull request.",
  "review.cancel": "Cancel",
  "review.submit": "Submit review",
  "review.required": "Write a comment before submitting.",
  "review.unavailable": "This action is unavailable for this pull request.",
  "merge.button": "Merge pull request",
  "merge.close": "Close pull request",
  "merge.add": "Add to merge queue",
  "merge.remove": "Remove from queue",
  "merge.assignment": "Waiting for playbook assignment",
  "merge.queued": "In merge queue",
  "merge.missing": "Waiting for merge_group checks: workflow coverage missing",
  "merge.eligible": "Ready to join the merge queue",
  "merge.ready": "Ready to merge",
  "merge.review": "Review required",
  "merge.changes": "Changes requested",
  "merge.checks": "Required checks haven't finished",
  "merge.failing": "Required checks are failing",
  "merge.conflict": "Merge conflict",
  "merge.unavailable": "Merging is blocked",
  "airport.name": "airport",
  "airport.health": "Production",
  "airport.weather": "Weather",
  "airport.stress": "{weather} · {stress} service stress",
  "airport.traffic": "Throughput",
  "airport.backlog": "Request backlog",
  "airport.budget": "Error budget spent",
  "airport.incident": "Incident",
  "airport.freeze": "Release freeze",
  "airport.pending": "Pending deploys",
  "airport.emergency": "emergency",
  "airport.owner": "On call",
  "airport.activity": "Activity",
  "airport.interrupted": "Interrupted",
  "airport.fatigue": "Fatigue",
  "airport.rest": "Rest remaining",
  "airport.pages": "Night pages",
  "airport.efficiency": "Efficiency",
  "airport.forecast": "Forecast",
  "airport.forecastSpan": "{weather} {hours} h",
  "airport.hold": "Freeze deploys",
  "airport.canary": "The Canary",
  "airport.advance": "Approve promotion",
  "airport.observe": "Observe again",
  "airport.abort": "Abort rollout",
  "airport.rollback": "Roll back",
  "airport.candidate": "Candidate",
  "airport.observed": "Observed errors",
  "airport.release": "Lift deploy freeze",
  "airport.page": "Put on call",
  "picker.filter": "Filter",
  "picker.filterLabel": "Filter the list",
  "picker.empty": "No matches",
  "picker.hint": "Choose one to centre the view on it",
  "picker.view": "View",
  "picker.viewLabel": "View {value}",
  "map.list": "View list",
  "map.dataLabel": "{heading} data",
  "map.unknown": "Unknown",
  "layers.mining": "Mining recent runs…",
  "layers.mineFailed": "Episodes may be out of date. Check gh-aw and Actions read access.",
  "layers.workGroup": "Work group {number}",
  "layers.workSample": "Work groups: {groups}. Factory runs sampled: {count}.",
  "layers.sample": "Runs sampled: {count}. Coverage may be partial.",
  "layers.noEdges": "No connections in this sample.",
  "layers.allEpisodes": "All episodes",
  "layers.episode": "Episode {number}",
  "map.listLabel": "View list: {heading}",
  "map.emptyIds": "No matching IDs",
  "map.shown": "Minimap shown.",
  "map.hidden": "Minimap hidden.",
  "navigation.buildings": "Buildings",
  "navigation.details": "{shortcut} for details",
  "navigation.bar": "Bar: {percent}%",
  "navigation.camera": "City camera",
  "navigation.stats": "Repository vital signs",
  "economy.last": "Last run: {value} AIC",
  "economy.month": "{value} AIC this month",
  "economy.session": "{value} AIC spent",
  "economy.build": "{value} AIC",
  "economy.value": "{value} Value",
  "economy.delivery": "{delivered} delivered · {adopted} adopted ({acceptedHuman} by people, {acceptedFallback} by rule) · {pending} pending · {rejected} rejected · {unknown} unknown",
  "economy.credits": "AI Credits",
  "economy.calendar": "Month {month}, day {day} of {days}; the AI Credits budget refills each month",
  "economy.adopted": "Operational Value earned from adopted outputs",
  "settings.close": "Close settings",
  "settings.done": "Done",
  "settings.general": "Preferences",
  "settings.audio": "Audio",
  "settings.physical": "Physical game",
  "settings.board": "Print the world",
  "settings.boardHint": "Board PDF for every loaded town. Print at 100% and join the numbered sheets.",
  "settings.cards": "Print cards",
  "settings.cardsHint": "Cut out nine cards per PDF page. Match each building and NPC to its piece number.",
  "settings.models": "Download 3D models",
  "settings.modelsHint": "STL files for tiles, NPCs and reusable terrain. Print in millimeters on a 15 mm grid.",
  "settings.preparing": "Preparing download…",
  "settings.snapshot": "Reopen Settings to capture a new snapshot.",
  "settings.exportFailed": "Export failed.",
  "physical.overview": "Assembly guide",
  "physical.join": "Print at 100%. Trim to the borders and join sheets by number.",
  "physical.match": "Match the raised numbers to the cards. Place NPCs beside the tiles on their cards.",
  "physical.cut": "Cut along the lines. Use the blank space to track changes.",
  "physical.start": "Start",
  "settings.town": "Town",
  "settings.work": "Work",
  "settings.delivery": "Delivery",
  "settings.agents": "Agents",
  "settings.search": "Search settings",
  "settings.empty": "No matching settings.",
  "settings.default": "Default",
  "settings.lighting.solar": "Solar cycles",
  "settings.lighting.day": "Day",
  "settings.lighting.night": "Night",
  "weather.clear": "Clear",
  "weather.rain": "Rain",
  "weather.storm": "Storm",
  "settings.on": "On",
  "settings.off": "Off",
  "settings.unavailable": "Unavailable",
  "settings.restart": "Applying features restarts the town.",
  "settings.apply": "Apply features",
  "settings.auto": "Auto (by features)",
  "settings.village": "Village Hall (1×1)",
  "settings.city": "City Hall (2×1)",
  "settings.capital": "Capital (2×2)",
};
for (const [key, label] of Object.entries(FEATURES)) controls[`settings.feature.${key}`] = label;
for (const [command, { description }] of Object.entries(shortcuts)) {
  if (command.startsWith("camera.") || command === "fullscreen") {
    controls[command] = description[0].toUpperCase() + description.slice(1);
  }
}

// Only enumerate presentation strings, never commands, prompts, predicates or data fields.
const fields = new Map([
  ["hud.widgets", ["label", "title", "value"]],
  ["city.layers", ["name"]],
  ["legend.items", ["value"]],
  ["inspector.sections", ["label"]],
  ["picker.views", ["heading", "headingWithLab"]],
  ["navigation.groups", ["heading"]],
  ["crafting.tabs", ["title", "tab", "hint", "empty"]],
  ["settings.controls", ["label", "hint"]],
]);

function visit(manifest, apply) {
  for (const { id, point, widget, item, view, layer } of manifest.contributes) {
    const target = widget ?? item ?? view ?? layer;
    for (const field of fields.get(point) ?? []) {
      const value = target[field];
      if (typeof value === "string") apply(`${id}.${field}`, target, field);
      else for (const part of ["template", "then", "else"]) {
        if (value?.[part]) apply(`${id}.${field}.${part}`, value, part);
      }
    }
  }
}

visit(hud, (key, target, field) => { controls[key] = target[field]; });
export const messages = Object.freeze(controls);

export function canonicalLocale(tag) {
  if (typeof tag !== "string" || tag.length > 64) throw new TypeError("Expected a locale tag of at most 64 characters");
  return new Intl.Locale(tag).baseName;
}

export function translate(manifest, extensions, locale) {
  const translated = new Map();
  let language = "en";
  const parts = locale.split("-");
  for (let i = 1; i <= parts.length; i++) {
    const tag = parts.slice(0, i).join("-");
    for (const ext of extensions) {
      const pack = ext.locales.get(tag);
      if (!pack) continue;
      language = tag;
      for (const [key, value] of Object.entries(pack)) translated.set(key, value);
    }
  }
  const message = key => translated.get(key) ?? messages[key];
  // Validation cloned the built-in manifest for this viewer. Keep its mounted controls
  // and binding references intact when switching languages or removing a pack.
  visit(manifest, (key, target, field) => { target[field] = message(key); });
  return { message, language };
}
