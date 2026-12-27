import assert from "node:assert/strict";
import { cityTest } from "./city-browser.mjs";

cityTest("changing the selected island and relationship layer leaves every migration slot unchanged", async ({ evaluate, send, waitForNavigation }) => {
  const url = await evaluate(({ location }) => new URL("portfolio.html", location.href).href);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url });
  await loaded;
  const result = await evaluate(async ({ document }) => {
    const read = id => document.getElementById(id);
    for (let i = 0; i < 100 && !read("time").textContent; i++) await new Promise(resolve => setTimeout(resolve, 20));
    const run = travel => {
      const records = [];
      for (let i = 0; i < 4; i++) {
        if (travel) {
          read("portal").selectedIndex = (i + 1) % 3;
          read("portal").dispatchEvent(new Event("change"));
          for (const option of read("layer").options) {
            option.selected = true;
            read("layer").dispatchEvent(new Event("change"));
          }
        }
        read("advance").click();
        records.push([read("time").textContent, read("totals").textContent, read("activity").textContent]);
      }
      return records;
    };
    const first = run(false);
    read("reset").click();
    return { first, second: run(true) };
  });
  assert.match(result.first.at(-1)[1], /3\/3 objectives · 125 value/);
  assert.deepEqual(result.second, result.first);
});
