const make = (tag, text, className) => {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
};

const milestones = {
  signal: ["bell", "Incident began"],
  observation: ["eye", "Evidence observed"],
  report: ["comment", "Report submitted"],
  sufficient: ["comment-discussion", "Independent reports received"],
  "desk-handoff": ["arrow-right", "Investigation handed off"],
  triage: ["check-circle", "Report acknowledged"],
  recognized: ["search", "Evidence corroborated"],
  inspection: ["search", "Inspection completed"],
  reopen: ["sync", "Investigation reopened"],
  "containment-request": ["shield-lock", "Authorization requested"],
  "security-decision": ["person", "Review decision"],
  "authorization-decision": ["shield-check", "Authorization granted"],
  contain: ["shield", "Incident contained"],
  approve: ["check-circle", "Repair approved"],
  "repair-deployed": ["rocket", "Repair deployed"],
  "verified-recovery": ["shield-check", "Recovery verified"],
};

// Spans may be recorded only when they end, but their elapsed portion is
// observable before then. Never expose the recorded future endpoint.
export function timelineAt(events, cutoff) {
  return events.filter(event => event.at <= cutoff || event.temporal?.start < cutoff)
    .sort((a, b) => Math.min(a.at, cutoff) - Math.min(b.at, cutoff) || a.id - b.id)
    .map(event => {
      const temporal = event.temporal;
      const end = temporal && Math.min(temporal.end, cutoff);
      return {
        type: event.type, actor: event.actor, stage: event.stage,
        ...(event.from && { from: event.from }),
        at: Math.min(event.at, cutoff), clipped: event.at > cutoff,
        temporal: temporal && { start: temporal.start, end, category: temporal.category,
          duration: end - temporal.start, ongoing: temporal.end > cutoff },
      };
    });
}

export function createIncidentTimeline({ events = [], cutoff, title, clock, icon, selectHour }) {
  const visible = timelineAt(events, cutoff);
  if (!visible.some(event => event.type === "signal")) {
    return make("p", "This incident has not started at this cutoff.", "timeline-empty");
  }

  const scroll = make("div", undefined, "timeline");
  scroll.tabIndex = 0;
  scroll.setAttribute("role", "region");
  scroll.setAttribute("aria-label", `${title} incident events`);
  const list = make("ol", undefined, "timeline-list");
  for (const event of visible) {
    const [glyph, label] = milestones[event.type] ??
      [event.type.endsWith("-wait") ? "clock" : "git-commit", event.type.replaceAll("-", " ")];
    const item = make("li", undefined, "timeline-event");
    const badge = make("span", undefined, "timeline-badge");
    badge.append(icon(glyph));
    if (event.type.endsWith("-wait")) badge.classList.add("waiting");
    if (["contain", "repair-deployed", "verified-recovery"].includes(event.type)) badge.classList.add("resolved");
    const card = make("div", undefined, "timeline-card");
    const header = make("div", undefined, "timeline-header");
    const heading = make("strong", label, "timeline-type");
    heading.title = event.type;
    header.append(heading);
    const time = make("button", undefined, "timeline-time link");
    time.type = "button";
    time.append(make("time", clock(event.at)));
    time.setAttribute("aria-label", `Show both calendars at the hour ending at or after ${clock(event.at)}`);
    time.onclick = () => selectHour(Math.max(1, Math.ceil(event.at / 60)));
    header.append(time);
    if (event.clipped) header.append(make("span", "At cutoff", "timeline-cutoff"));
    card.append(header);

    const metadata = make("div", undefined, "timeline-meta");
    if (event.actor) metadata.append(make("span", event.from ? `${event.from} → ${event.actor}` : `Actor: ${event.actor}`));
    if (event.stage) metadata.append(make("span", `Stage: ${event.stage}`));
    if (event.temporal) {
      const span = event.temporal;
      metadata.append(make("span", `${span.category} (${span.duration} min${span.ongoing ? ", ongoing" : ""})`,
        "timeline-category"));
    }
    if (metadata.childElementCount) card.append(metadata);
    if (event.temporal) {
      const span = event.temporal;
      const details = make("details", undefined, "timeline-details");
      details.append(make("summary", "Time details"));
      details.append(make("p", `Started ${clock(span.start)} · ${span.ongoing ? "Observed through" : "Ended"} ${clock(span.end)}`));
      card.append(details);
    }
    item.append(badge, card);
    list.append(item);
  }
  scroll.append(list);
  return scroll;
}
