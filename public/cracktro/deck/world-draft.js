window.CracktroDeck.slide({
  id: "world-draft",
  build: ({ cast }) => cast({
    title: "Who takes the first issue?",
    lede: "The last train is missing from the timetable. Pick a portrait to find the planner, contributor or first draft.",
    name: "demo/timetable",
    issues: [{ id: "train", number: 1, title: "Show the last train home", state: "open" }],
    pulls: [{ id: "draft", number: 2, title: "Show the last train on one route", state: "draft", author: "pip" }],
    members: [
      { id: "waypoint", name: "Waypoint", role: "Elephant · Program manager", visit: "branch",
        text: "Plans the work and gives a backlog issue a place in town." },
      { id: "ducky", name: "Ducky", role: "Duck · Contributor", visit: "train",
        text: "Picks up an issue and opens a pull request with a change." },
      { id: "pip", name: "Pip", role: "Mouse · New contributor", visit: "draft",
        text: "Shares a draft early. Can we try just one route before adding the rest?" },
    ],
    notes: "What: This synthetic town pairs a missing train with a draft for one route.\nWhy: Placing an issue makes it visible without assigning it.\nWhen: Pick each portrait to locate the resident. These are examples, not a running playbook.",
  }),
});
