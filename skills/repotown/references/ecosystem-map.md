# Trace a package through the islands

## The Security Marketplace

From the [enterprise](https://githubnext.github.io/repotown/portfolio.html?enterprise),
open **Security marketplace**. Try Hybrid, step a day and inspect a private
report. Who is waiting for whom? Finish, then reveal the evaluation. Apply
**Harbor + Port** to rerun the same workload with pooled upstream funding.
Compare the cost centers, verified recoveries and benefits for Market, which
did not contribute. Follow **Study → Attempts → Explore** for a specific
seed. **Forecast** compares the next hire without changing the program.
This is an isolated synthetic budget, not a purchase or an assessment of
any repository.

## The Blind Investigator

Open [seed 6](https://githubnext.github.io/repotown/studies.html?cityTime&arm=Complete&seed=6#blind-investigator)
or run `/studies run blind-investigator` and **Explore** an attempt.
Choose +1400 minutes and **Start fresh at cutoff**. Query the next
batch. Select a hypothesis, compare its origin with the build references
and use **Layers → Episodes** in the investigation timeline to trace
linked receipts. Select a town queue to inspect its latest evidence.
An empty result can mean loss, expiry or insufficient access.

Set your confidence and **Attribute**. A disputed join is not a confirmed
route. Record or reject a link, ask another team, or inspect an item.
**Contain** holds only the nominated item; **Remediate** requests a
replacement on a working shift. Move the slider forward and choose
**Advance to cutoff** to preserve your notes. Starting fresh discards
them. **Commit conclusions** locks this notebook. **Reveal ground truth**
then compares your graph and the downstream outcome with what happened.
Try **Audit only** on the same seed: did you get the name or the route?

## The Friday Release

In the [security calendar](https://githubnext.github.io/repotown/friday-release.html),
choose **Run replay** with seed 42, week 4 shared infrastructure, continuous
release versus on-call. Rewind to hour 674 (Friday 18:00 UTC). The first
witness has reported, but neither a report nor a staffed desk grants write
access. Compare the two timelines. At hour 680 the on-call desk has contained
the incident. At hour 744 open **Critical path to containment** in both
columns. Which queue waited through the weekend? Did either policy finish
the repair? Rerun for 2,352 hours to distinguish deployment from verification.

In **Episodes**, choose the authorization decision, trace its parents back
to both witnesses and the employee's grant, then change the evidence source
to a participant. Missing records are not evidence of inactivity. The
calendar's **Earliest** column reruns the case in isolation, not with
unlimited staff or an emergency exemption. Compare a different seed using
**Explore** in the [registered study](https://githubnext.github.io/repotown/studies.html?cityTime#friday-release)
or **Inspect paths** in the [forecast](https://githubnext.github.io/repotown/studies.html?cityTime&preset=friday#forecast).

Choose [After the cutoff](https://githubnext.github.io/repotown/friday-release.html?extension=1&base=desk)
or run `/studies run friday-followup` for the separately registered hourly
extension. With the staffed desk, enable **After-hours authority** and
**Replay both**. Step from week 4 to 5. Expand **Critical path** and
**Episodes**: why does containment advance more than verified repair?
At weeks 12, 14 and 26 compare the closed group with continuing arrivals.
Check displaced delivery hours even when both teams ship the same number.
Tail estimates here are exploratory reruns, not the held-out forecast.

## Navigate the islands

In the synthetic [example](https://githubnext.github.io/repotown/ecosystem-example.json), **G**
toggles the island overview. **N** opens Map; choose **Ecosystem**. Use a
viewer at least 560 × 420 px. To open both directly in a local preview,
pass the example to `RepoTown.mount` on a fresh page with an empty, sized
container:

```js
const example = await (await fetch("/ecosystem-example.json")).json();
const city = RepoTown.mount(container, {
  ...example, islands: "map", minimap: { open: true, layer: "ecosystem" }
});
await city.viewer.ui.ready;
```

The map requires `game.simulation.ecosystem`. Set `host: false` on each
synthetic repository, including `neighbors[].data`. Only mounted islands
have physical docks; the layer includes simulated repositories without
towns. **Visit** takes you to a mounted repository. **Apply layer to town**
highlights current dependency docks, not past buildings.

To trace a direct import inside a town, add a [software component](architecture-view.md)
with `kind:"package"` and `package` set to the exact package name. Its version
and capabilities come from the root lockfile's resolved direct release.
A dependency PR proposes a change; opening it does not update the component.
Internal structural arrows point **consumer to provider**, opposite the
harbor's direction of shipment. A transitive release is not a substitute
for a missing direct import.

## Investigate The Silent Dependency

In a built local preview open `/?demo&incident=ordinary`. **Layers → Episodes**
includes an incident replay beneath the factory runs. From a Tickets detection
follow **Causes** back through a release, its review and its authority. Select
the `available` event for `anchor@1.0.1`, then **Impact → Materials only**.
Which services and customers consumed that release? Move the minute slider
to 600, before Tickets deployed it. **Latest** restores the cutoff without
rerunning the town. The event selector lists the last 512 visible events;
move the cutoff earlier to reach older ones.

Switch between **Investigator**, **Enterprise telemetry**, **Public disclosure**
and **Participant** (`pip`, `ducky` or `mona`). A missing link isn't proof
something didn't happen. The **Incident evidence** TownSignal dashboard shows
investigator records, event IDs, visible parents and observation times.
Compare `incident=partial`, `delayed`, `held` or `attestation` on the same
`port-1` workload. The demo mounts the completed two-day graph; the city is
not a historical reconstruction of every island's board.

For paired seeds, a private truth comparison and the formal invariants, see
`spec/empirical/silent-dependency.md` in a source checkout.

## The Phishing Epidemic

Run the [study](https://githubnext.github.io/repotown/studies.html#phishing-epidemic)
and choose **Attempts → Shared desk → seed 7 → Explore**. Select `case-12`.
Slide the cutoff back to day 6, 15:00. Has the organization seen enough?
Advance to 17:00 and compare the warning station with the containment
tile. Choose **All events** to see who received, understood and acted on
the warning. Follow the desk's two triage links to compare original witnesses.
The inbox tile counts reports awaiting triage for this case, not every job
in the enterprise. Use **Find resident or tile** to select a responder,
reporter or employee by ID. The Champions arm also assigns local champions.
At 18:15 select `npc-5.0` to see a warning recipient who had no encounter.
The summary counts people, not repeat actions. Follow the team lesson from
`npc-11.0` to switch to its original case at the same cutoff. In `case-23`,
compare what `npc-15.0` told `npc-19.10` with how the recipient interpreted it,
then inspect the encounter for a suspicious cue.

**Reveal truth** adds the offline incident label and customer exposures.
Switch to **Benign twin** for the same contact schedule with benign signals.
The replay is a read-only projection, not live GitHub activity. For the
model and its limits see `spec/empirical/phishing-epidemic.md` in a checkout.
Studies reusing the desk can opt into per-responder work calendars; this does
not change the Phishing Epidemic's existing schedule. Handoffs are separately
opt-in and charge the receiving responder. Hosts can also require a separate
authorized containment decision; staffing the desk is not that authorization.

## The Trusted Maintainer

Open `/?demo&cityTime&incident=trusted` for the Evidence gate arm, seed 7,
day 14. In **Layers → Episodes** select `security-decision · anchor@1.0.9`.
Follow **Causes** to the endorsement, private objection, prior contributions,
fatigue and competing work. Switch to **Impact** to follow the decision to
customers. Compare **Participant** `mona` with `pip` and **Public disclosure**.
For material propagation alone, start at `available`, not the decision.

Run `/studies run trusted-maintainer`. Compare **Evidence gate** with
**Protected review** and **Independent review**. Check clean merges, excluded
contributors and unfinished work before treating fewer incidents as a win.
**Explore** opens the incident twin; clean comparisons and synthetic grades
belong to the research dashboard, not participants' evidence. See
`spec/empirical/trusted-maintainer.md` in a source checkout for the policies.

## Read the graph

- Numbers correspond to entries in **Repository**. Click a node or press
  Enter on the map to reach that selector. The white ring marks the selected
  repository. Squares flag alerts, blocks or incidents. Arrows go from
  publisher to consumer; the selected **Package route** is highlighted on
  the graph and underlined on matching cargo. Cargo names a package, version
  and observed stage. Movement is illustrative; it does not install anything.
  With reduced motion, ships hold position.
- Search by repository, maintainer, package or `package@version`. Compare
  **Declared** ranges, **Installed** lockfiles and **Deployed** runtime
  versions. Filter resolved edges by direct, transitive, runtime or non-runtime.
  **Upstream** and **Downstream** trace reachability from the selected repository
  in the chosen graph, including the starting point. Return to **All routes**
  to clear the starting point. Reachability does not prove an incident.
- **Reverse dependencies** ranks publishers by distinct direct consumers;
  **Criticality** shows the highest declared criticality touching each node
  and the selected route's weight (default 100%). **Shared maintainers**
  connects repositories with a common maintainer, without implying a dependency.
  **Maintainers** shows capacity. Other layers show users, update lag, open
  update PRs, blocks, unsupported packages, disclosed alerts on installed or
  deployed versions, and observed incidents.
- Scroll over the graph to zoom around the selection, from 18 repositories
  down to four with labels. Use **‹** and **›** to page through the results. Up to 60
  routes are drawn per page; filter to narrow a crowded list. The overview
  limits shipping to 48 dock routes and drops labels at distant zoom.

## Replay evidence

Drag **Ecosystem event**, or focus it and use the arrow keys, to freeze
the retained public event log and show activity through that event. Read
the simulated minute, repository, action, package changes and actor.
**Cause** steps to the recorded parent if it is still retained. **Live**
resumes the current observation. This replays recorded events, not hidden
defects or a reconstruction of old lockfiles. The town continues running.

In the example, publish the configured `v1.0.1` release in `port/anchor`.
Watch the registry delay, inspect `anchor` in `port/ferry` and compare
the installed version with the candidate. Open the dock's details and choose
**Trace anchor in the ecosystem** to follow its routes. Check the timeline
for a failed check or downstream report before attributing an incident
to the release.
