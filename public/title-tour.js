const shots = ["branch", "$issue", "$pull", "aw-triage", "meeting:room", "deployment-github-pages", "dep-axios", "branch"];

const secondsPerShot = 8;
export const titleTour = {
  version: 1, id: "title-tour",
  contributes: [{
    id: "visit", point: "city.cutScenes",
    view: { title: "A tour of RepoTown", scenes: shots.map((target, index) => ({ at: index * secondsPerShot, target })) },
  }],
};

// The edit is presentation only: it follows the synthetic town without changing it.
export function startTitleTour(viewer, root) {
  const positioned = kind => viewer.model.entities.find(item => item.kind === kind && viewer.layout.lots.has(item.id))?.id;
  const issue = positioned("issue"), pull = positioned("pull");
  if (!issue || !pull) throw new Error("Title tour requires a positioned issue and pull request");
  const button = root.querySelector(".landing-tour");
  const total = shots.length * secondsPerShot;
  let elapsed = 0, started = performance.now(), paused = false;
  viewer.cutScenes.play("title-tour:visit", { issue, pull });
  button.hidden = false;
  function update() {
    const time = paused ? elapsed : elapsed + (performance.now() - started) / 1000;
    if (time >= total) {
      elapsed = time % total;
      started = performance.now();
      viewer.mosaic.seek(elapsed);
      viewer.mosaic.play();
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
  }
  const timer = setInterval(update, 200);
  return () => {
    clearInterval(timer);
    button.removeEventListener("click", toggle);
    button.hidden = true;
    viewer.cutScenes.stop();
  };
}
