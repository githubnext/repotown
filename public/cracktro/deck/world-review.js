window.CracktroDeck.slide({
  id: "world-review",
  build: ({ cast }) => cast({
    title: "Who gets a red pull request moving?",
    lede: "The midnight test failed. Pick a portrait to see who investigates, who can change the code and who checks the revision.",
    name: "demo/midnight",
    issues: [{ id: "midnight", number: 1, title: "Handle trains after midnight", state: "open" }],
    pulls: [
      { id: "red", number: 2, title: "Show the last train", state: "open", checks: "failure", author: "pip" },
      { id: "revised", number: 3, title: "Update the weekend timetable", state: "open", checks: "success", review: "pending", author: "ducky" },
    ],
    members: [
      { id: "beacon", name: "Beacon", role: "Meerkat · On-call engineer", visit: "red",
        text: "Investigates the failed check. Finding the cause doesn’t fix the code." },
      { id: "patch", name: "Patch", role: "Beaver · Tech lead", visit: "midnight",
        text: "Writes code or supervises one Copilot session at a time." },
      { id: "howl", name: "Howl", role: "Owl · Senior reviewer", visit: "revised",
        text: "Asks a precise question, then comes back to review the revised code." },
    ],
    notes: "What: Explore three roles in a synthetic timetable town.\nWhy: Investigation, implementation and review are separate jobs. A diagnosis leaves the check red.\nWhen: Compare Beacon at #2 with Howl at a different pull request, #3. Selecting a portrait changes no checks.",
  }),
});
