import C from "../engine/city.js";

const $ = id => document.getElementById(id);
const body = document.querySelector("textarea");
if (!body) throw new Error("Missing issue editor");
const server = C.createServer({
  name: "example/decision-intelligence", host: false,
  issues: [{ id: "issue", title: "Improve checkout", body: body.value }],
  people: [{ id: "ducky", avatar: "ducky", script: "idle" }],
}, { simulation: { meetings: [] } }, {
  playbooks: true,
  assessments: {
    decisionIds: ["issue.agent-suitability"], timeoutMs: 2000, budget: 50, concurrency: 1,
    provider: { id: "rules", async evaluate({ evidence }, { signal }) {
      signal.throwIfAborted();
      const outcome = /\b(show|display)\b/i.test(evidence.body);
      const verification = /\b(test|verify)\b/i.test(evidence.body);
      return { status: "answered", answer: outcome && verification ? "SUITABLE" : "REQUIRES_SUPERVISION" };
    } },
  },
});
const book = structuredClone(C.playbooks.find(item => item.id === "town.delegate"));
book.id = "example.decision-intelligence";
book.contributes.find(row => row.rule).rule.townbyte = `offer = event_issue_agent_suitability == 1
priority = event_priority`;
server.world.playbooks.enable(book, ["ducky"]);
const channel = new MessageChannel();
server.serve(channel.port2);
const client = C.connect(channel.port1, { id: "player" });
await client.ready;
const viewer = C.view($("city"), null, { world: client });
server.start();
let saveError = null;
$("inspect-issue").addEventListener("click", () => viewer.inspect("issue"));
$("inspect-resident").addEventListener("click", () => viewer.inspect("ducky"));
$("issue").addEventListener("submit", async event => {
  event.preventDefault();
  const button = $("issue").querySelector("button");
  button.disabled = true;
  try {
    await client.transact([{ op: "merge", key: "issues/issue", value: { body: body.value } }]);
    saveError = null;
    $("status").textContent = "Issue saved. The assessment will refresh asynchronously.";
  } catch (error) {
    saveError = `Issue was not saved: ${error.message}`;
    $("status").textContent = saveError;
  } finally {
    button.disabled = false;
  }
});
function update() {
  if (saveError) { $("status").textContent = saveError; return; }
  const claim = server.world.playbooks.snapshot()?.trace.find(event => event.type === "claimed" && event.action === "delegate");
  const pull = server.model.entities.find(entity => entity.kind === "pull" && entity.closes === "issue");
  if (pull) $("status").textContent = `The simulation opened ${pull.label}. Inspect it to review the result.`;
  else if (claim) $("status").textContent = "Ducky claimed delegation. The simulation is working on the issue.";
  else $("status").textContent = "Waiting for an eligible delegation offer.";
}
const timer = setInterval(update, 1000);
update();
window.addEventListener("pagehide", () => {
  clearInterval(timer);
  viewer.destroy();
  client.close();
  server.close();
  channel.port1.close();
  channel.port2.close();
}, { once: true });
