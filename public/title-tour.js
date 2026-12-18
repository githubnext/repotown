const shots = [
  { target: "branch", title: "Welcome to RepoTown", text: "A GitHub repository comes to life around Town Hall." },
  { target: "$issue", title: "Start with an issue", text: "Create an issue to describe what your town needs." },
  { target: "$pull", title: "Build and review", text: "Direct Copilot or residents, and assign pull requests for review." },
  { target: "aw-triage", title: "Make Actions work", text: "Events and your configured workflows trigger GitHub Actions." },
  { target: "meeting:room", title: "Plan together", text: "Organize the backlog, coordinate residents and run agile workflows." },
  { target: "deployment-github-pages", title: "Ship your work", text: "Follow deployments as changes reach their environments." },
  { target: "dep-axios", title: "Watch your dependencies", text: "Keep an eye on packages, updates and security alerts." },
  { target: "branch", title: "Your town, your decisions", text: "Explore, assign work and grow a town of repositories." },
];

const secondsPerShot = 8;
export const titleTour = {
  version: 1, id: "title-tour",
  contributes: [{
    id: "visit", point: "city.cutScenes",
    view: { title: "A tour of RepoTown", scenes: shots.map(({ target }, index) => ({ at: index * secondsPerShot, target })) },
  }],
};

// The edit is presentation only: it follows the synthetic town without changing it.
export function startTitleTour(viewer, root) {
  const positioned = kind => viewer.model.entities.find(item => item.kind === kind && viewer.layout.lots.has(item.id))?.id;
  const issue = positioned("issue"), pull = positioned("pull");
  if (!issue || !pull) throw new Error("Title tour requires a positioned issue and pull request");
  const caption = root.querySelector(".landing-tour");
  const number = caption.querySelector("[data-tour-number]");
  const title = caption.querySelector("[data-tour-title]");
  const text = caption.querySelector("[data-tour-text]");
  const button = caption.querySelector("button");
  const total = shots.length * secondsPerShot;
  let elapsed = 0, started = performance.now(), paused = false, current = -1;
  viewer.cutScenes.play("title-tour:visit", { issue, pull });
  caption.hidden = false;
  function update() {
    const time = paused ? elapsed : elapsed + (performance.now() - started) / 1000;
    if (time >= total) {
      elapsed = time % total;
      started = performance.now();
      viewer.mosaic.seek(elapsed);
      viewer.mosaic.play();
    }
    const index = Math.floor((time % total) / secondsPerShot);
    if (index !== current) {
      current = index;
      number.textContent = `${String(index + 1).padStart(2, "0")} / ${String(shots.length).padStart(2, "0")}`;
      title.textContent = shots[index].title;
      text.textContent = shots[index].text;
    }
  }
  button.addEventListener("click", toggle);
  function toggle() {
    if (paused) {
      started = performance.now();
      viewer.mosaic.play();
    } else {
      elapsed = (elapsed + (performance.now() - started) / 1000) % total;
      viewer.mosaic.seek(elapsed);
    }
    paused = !paused;
    button.textContent = paused ? "Resume tour" : "Pause tour";
    button.setAttribute("aria-pressed", String(paused));
  }
  update();
  const timer = setInterval(update, 200);
  return () => {
    clearInterval(timer);
    button.removeEventListener("click", toggle);
    caption.hidden = true;
    viewer.cutScenes.stop();
  };
}
