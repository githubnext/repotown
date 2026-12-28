const make = (tag, text, className) => {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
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
        at: Math.min(event.at, cutoff), clipped: event.at > cutoff,
        temporal: temporal && { start: temporal.start, end, category: temporal.category,
          duration: end - temporal.start, ongoing: temporal.end > cutoff },
      };
    });
}

export function createIncidentTimeline({ events = [], cutoff, title, clock }) {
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
    const item = make("li", undefined, "timeline-event");
    const card = make("div", undefined, "timeline-card");
    const header = make("div", undefined, "timeline-header");
    header.append(make("strong", event.type, "timeline-type"));
    const time = make("time", clock(event.at), "timeline-time");
    header.append(time);
    if (event.clipped) header.append(make("span", "At cutoff", "timeline-cutoff"));
    card.append(header);

    const metadata = make("div", undefined, "timeline-meta");
    if (event.actor) metadata.append(make("span", `Actor: ${event.actor}`));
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
    item.append(card);
    list.append(item);
  }
  scroll.append(list);
  return scroll;
}
