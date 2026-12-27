import assert from "node:assert/strict";
import { cityTest } from "./city-browser.mjs";

cityTest("local discussion inspector respects actor views, evidence delivery and decision authority", async ({ evaluate, send, waitForNavigation }) => {
  const url = await evaluate(({ town, location }) => {
    town.viewer.inspect(town.viewer.model.entities.find(e => e.kind === "issue").id);
    if (town.viewer.el.querySelector('[data-control="discussion.open"]')) throw Error("Unexpected discussion");
    return `${location.origin}/examples/deliberation.html`;
  });
  const loaded = waitForNavigation();
  await send("Page.navigate", { url });
  await loaded;
  const result = await evaluate(async ({ document }) => {
    const control = name => document.querySelector(`[data-control="discussion.${name}"]`);
    const wait = async fn => {
      for (let i = 0; i < 250; i++) {
        if (fn()) return;
        await new Promise(requestAnimationFrame);
      }
      throw Error(document.body.innerText.slice(-1500));
    };
    await wait(() => control("open"));
    const opener = control("open");
    opener.focus();
    opener.click();
    const dialog = document.querySelector(".ccity-disc-dialog[open]");
    const select = (name, value) => {
      const el = dialog.querySelector(`[aria-label="${name}"]`);
      el.value = value;
      el.dispatchEvent(new Event("change"));
    };
    const tab = name => [...dialog.querySelectorAll('[role="tab"]')].find(el => el.textContent.startsWith(name)).click();
    await wait(() => dialog.innerText.includes("mobile-call-graph"));
    const thread = dialog.innerText;
    tab("Map");
    const map = dialog.querySelector('[aria-label="Argument map"]').textContent;
    tab("Open");
    const open = dialog.innerText;
    select("Discussion perspective", "");
    tab("Thread");
    const all = dialog.innerText;
    tab("People");
    const people = dialog.innerText;
    tab("Beliefs");
    const privileged = dialog.innerText;
    select("Discussion perspective", "ada");
    const actor = dialog.innerText;
    const clean = !dialog.textContent.includes("offline-client-test") && !dialog.querySelector('[data-belief="cam"]');
    tab("Thread");
    select("Claim", "ready");
    control("experiment").click();
    await wait(() => dialog.innerText.includes("probe-"));
    control("record").click();
    const blocked = dialog.innerText;
    await wait(() => [...dialog.querySelector('[aria-label="Proposal"]').options].some(option => option.value === "bridge"));
    select("Proposal", "bridge");
    control("vote").click();
    await wait(() => dialog.innerText.includes("Commitment") && !dialog.innerText.includes("Due "));
    control("record").click();
    tab("Proposals");
    const decision = dialog.innerText;
    control("reopen").click();
    const reopened = dialog.innerText;
    return { thread, map, open, all, people, privileged, actor, clean, blocked, decision, reopened };
  });
  assert.match(result.thread, /Contradicts m4 by dev/);
  assert.match(result.map, /Unverified/);
  assert.match(result.map, /Contradicts m4/);
  assert.doesNotMatch(result.thread, /offline-client-test/);
  assert.match(result.open, /Question/);
  assert.match(result.all, /offline-client-test/);
  assert.match(result.people, /Network density/);
  assert.match(result.privileged, /Shared understanding/);
  assert.match(result.actor, /Uncertainty/);
  assert.doesNotMatch(result.actor, /Shared understanding/);
  assert.ok(result.clean);
  assert.match(result.blocked, /Blocked/);
  assert.match(result.decision, /Decision · bridge · accepted/);
  assert.match(result.reopened, /Challenged/);
  for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key: "Escape", windowsVirtualKeyCode: 27 });
  assert.equal(await evaluate(({ document }) => document.activeElement.dataset.control), "discussion.open");
});
