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
export function startTitleTour(viewer) {
  const positioned = kind => viewer.model.entities.find(item => item.kind === kind && viewer.layout.lots.has(item.id))?.id;
  const issue = positioned("issue"), pull = positioned("pull");
  if (!issue || !pull) throw new Error("Title tour requires a positioned issue and pull request");
  const total = shots.length * secondsPerShot;
  let elapsed = 0, started = performance.now();
  viewer.cutScenes.play("title-tour:visit", { issue, pull });
  function update() {
    const time = elapsed + (performance.now() - started) / 1000;
    if (time >= total) {
      elapsed = time % total;
      started = performance.now();
      viewer.mosaic.seek(elapsed);
      viewer.mosaic.play();
    }
  }
  const timer = setInterval(update, 200);
  return () => {
    clearInterval(timer);
    viewer.cutScenes.stop();
  };
}
