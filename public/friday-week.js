import { FRIDAY_START } from "./cracktro/studies/friday-release-model.js";

const start = Date.parse(FRIDAY_START), HOUR = 3600000, DAY = 24 * HOUR;
const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const node = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });

// Each cell summarizes observed slots only. Future slots remain inaccessible
// until the shared replay cutoff advances.
export function fridayWeek(frames, hour, select) {
  const date = new Date(start + (hour - 1) * HOUR);
  const firstDay = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - 6 * DAY;
  const table = document.createElement("table");
  table.className = "friday-week";
  table.append(node("caption", "Last seven days · desk / operator hours, deployments, queued fixes and exposed customer-minutes"));
  const head = document.createElement("thead"), headings = document.createElement("tr");
  headings.append(node("th", "UTC"));
  for (let day = 0; day < 7; day++) {
    const date = new Date(firstDay + day * DAY);
    const label = `${days[(date.getUTCDay() + 6) % 7]} ${date.getUTCDate()}/${date.getUTCMonth() + 1}`;
    headings.append(node("th", label));
  }
  head.append(headings);
  table.append(head);
  const body = document.createElement("tbody");
  for (let block = 0; block < 4; block++) {
    const row = document.createElement("tr");
    const hourLabel = `${String(block * 6).padStart(2, "0")}–${String((block + 1) * 6).padStart(2, "0")}`;
    const heading = node("th", hourLabel);
    heading.scope = "row";
    row.append(heading);
    for (let day = 0; day < 7; day++) {
      const first = (firstDay + day * DAY + block * 6 * HOUR - start) / HOUR + 1;
      const last = Math.min(first + 5, hour, frames.length);
      const cell = document.createElement("td");
      if (last < Math.max(first, 1)) {
        cell.append(node("span", "—"));
      } else {
        const observed = frames.slice(Math.max(first, 1) - 1, last);
        const desk = observed.reduce((n, frame) => n + frame.deskMinutes, 0) / 60;
        const operators = observed.reduce((n, frame) => n + frame.operators.filter(person => person.scheduled).length, 0);
        const releases = observed.reduce((n, frame) => n + frame.deployments, 0);
        const exposure = observed.reduce((n, frame) => n + frame.customerMinutes, 0);
        const fixes = observed.at(-1).deferredFixes;
        const button = node("button", `${desk}h / ${operators}h\n${releases} shipped\n${fixes} queued\n`);
        const loss = node("span", exposure.toLocaleString("en"));
        if (exposure) loss.className = "exposure";
        button.append(loss);
        button.type = "button";
        button.setAttribute("aria-label", `${headings.children[day + 1].textContent} ${hourLabel} UTC: ${desk} scheduled desk hours, ${operators} scheduled operator hours, ${releases} deployments, ${fixes} queued fixes, ${exposure} exposed customer-minutes. Show hour ${last}.`);
        if (hour >= first && hour <= first + 5) button.setAttribute("aria-current", "time");
        button.addEventListener("click", () => select(last));
        cell.append(button);
      }
      row.append(cell);
    }
    body.append(row);
  }
  table.append(body);
  const scroll = document.createElement("div");
  scroll.className = "week-scroll";
  scroll.tabIndex = 0;
  scroll.setAttribute("aria-label", "Weekly security calendar");
  scroll.append(table);
  requestAnimationFrame(() => { scroll.scrollLeft = scroll.scrollWidth; });
  return scroll;
}
