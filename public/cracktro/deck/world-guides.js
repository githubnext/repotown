window.CracktroDeck.slide({
  id: "world-guides",
  build: ({ cast }) => cast({
    title: "Who can help, approve or merge?",
    lede: "The timetable passes its checks. Pick Clover to open chat, then find the maintainer and lesson guide in town.",
    name: "demo/last-stop",
    pulls: [{ id: "ready", number: 2, title: "Show the last train", state: "open", checks: "success", review: "pending", author: "pip" }],
    members: [
      { id: "clover", name: "Clover", role: "Calf · Chat assistant",
        text: "Answers questions and suggests Copilot sessions. You decide whether to start one." },
      { id: "mona", name: "Mona", role: "Octocat · Maintainer", visit: "ready",
        text: "Reviews the pull request and can approve the change." },
      { id: "tusk", name: "Professor Tusk", role: "Walrus · Lesson guide", visit: "branch",
        text: "In lessons, merges the pull request after you approve it." },
    ],
    notes: "What: A synthetic town shows a green pull request awaiting review.\nWhy: Chat advice, approval and merging are different decisions.\nWhen: Open Clover without sending anything. Find Mona and Professor Tusk. This tour is not a lesson and does not merge the change.",
  }),
});
