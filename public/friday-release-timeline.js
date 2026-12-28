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

export function incidentTimelineEntries(h, events, cutoff, clock, selectHour) {
  const visible = timelineAt(events, cutoff);
  if (!visible.some(event => event.type === "signal")) return [];
  return visible.map(event => {
    const [icon, label] = milestones[event.type] ??
      [event.type.endsWith("-wait") ? "clock" : "git-commit", event.type.replaceAll("-", " ")];
    const span = event.temporal;
    const time = clock(event.at);
    return {
      icon,
      text: [
        h("strong", { class: "timeline-type", title: event.type }, label),
        h("button", { class: "timeline-time link", type: "button",
          "aria-label": `Show both calendars at the hour ending at or after ${time}`,
          onclick: () => selectHour(Math.max(1, Math.ceil(event.at / 60))) }, h("time", {}, time)),
        event.clipped ? h("span", { class: "timeline-cutoff" }, "At cutoff") : null,
      ],
      content: [
        h("div", { class: "timeline-meta" },
          event.actor ? h("span", {}, event.from ? `${event.from} → ${event.actor}` : `Actor: ${event.actor}`) : null,
          event.stage ? h("span", {}, `Stage: ${event.stage}`) : null,
          span ? h("strong", { class: "timeline-category" },
            `${span.category} (${span.duration} min${span.ongoing ? ", ongoing" : ""})`) : null),
        span ? h("details", { class: "timeline-details" }, h("summary", {}, "Time details"),
          h("p", {}, `Started ${clock(span.start)} · ${span.ongoing ? "Observed through" : "Ended"} ${clock(span.end)}`)) : null,
      ],
    };
  });
}
