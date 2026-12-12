import RepoTown from "../../public/engine/city.js";

window.RepoTown = RepoTown;
(() => {
  const data = step => ({
    name: "octo-org/fixture-city",
    issues: [{ id: "issue-1", number: 1, title: "Flaky test", state: step ? "closed" : "open" }],
    pulls: [{ id: "pull-2", number: 2, title: "Fix the flaky test", state: step ? "merged" : "open", closes: "issue-1", checks: "success", review: step ? "approved" : "pending" }],
    people: [{ id: "mona", avatar: "mona", visits: ["pull-2"] }, { id: "ducky", avatar: "ducky", visits: ["issue-1"], script: "clumsy" }],
  });
  const town = RepoTown.mount(document.querySelector("main"), {
    id: "town", data: data(0), game: { game: "fixture", seed: "fixture" }, sound: false,
  });
  document.querySelector("button").onclick = () => town.viewer.update(data(1));
})();
