import { FRIDAY_START } from "./cracktro/studies/friday-release-model.js";

const start = Date.parse(FRIDAY_START), HOUR = 3600000, DAY = 24 * HOUR;
const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const node = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });

// Each cell summarizes observed slots only. Future slots remain inaccessible
// until the shared replay cutoff advances.
export function fridayWeek(frames, hour, select) {
  const date = new Date(start + (hour - 1) * HOUR);
  const monday = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) -
    (date.getUTCDay() + 6) % 7 * DAY;
  const table = document.createElement("table");
  table.className = "friday-week";
  table.append(node("caption", "UTC week · six-hour blocks · desk and operator hours are scheduled, not reserved"));
  const head = document.createElement("thead"), headings = document.createElement("tr");
  headings.append(node("th", "UTC"));
  for (let day = 0; day < 7; day++) {
    const date = new Date(monday + day * DAY);
    const label = `${days[day]} ${date.getUTCDate()}/${date.getUTCMonth() + 1}`;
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
      const first = (monday + day * DAY + block * 6 * HOUR - start) / HOUR + 1;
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
        const button = node("button", `Desk ${desk}h · ops ${operators}h\n${releases} deployments · ${exposure} customer-min`);
        button.type = "button";
        button.setAttribute("aria-label", `${days[day]} ${hourLabel} UTC: ${desk} scheduled desk hours, ${operators} scheduled operator hours, ${releases} deployments, ${exposure} exposed customer-minutes. Show hour ${last}.`);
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
  return scroll;
}
