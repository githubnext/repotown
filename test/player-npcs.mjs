export const players = {
  gamer: { key: "Space", scout: "map", retries: 2 },
  "old-dev": { key: "Enter", scout: "details", retries: 1 },
  pm: { key: "Enter", scout: "backlog", retries: 2 },
  "12yo-noob": { key: "Space", scout: "trial", retries: 3 },
  "extension-maniac": { key: "Enter", scout: "radar", retries: 2 },
};

// The player gets a brief and the accessibility tree, never the observer's state.
export function player({ goal, number, pullNumber, title, linked }, persona) {
  const policy = players[persona];
  const issue = `Issue #${number} `;
  const pull = `Pull request #${pullNumber} `;
  const actions = [];
  const visits = new Map();
  let scouted = false, traced = false, saved = false, submitted = false, checkedInspector = false;
  const used = name => actions.some(a => a.name === name);
  function decide(controls) {
    const find = prefix => controls.find(c => c.name.startsWith(prefix));
    const exact = name => controls.find(c => c.name === name);
    const key = "Escape";
    const escape = { name: key, key };
    const stop = reason => ({ reason });
    const activate = (control, shortcut = policy.key) => {
      if (!control) return stop("missing action");
      if (control.disabled) return stop(`disabled: ${control.name}`);
      return { name: control.name, id: control.id, key: control.role === "radio" ? "Space" : shortcut };
    };
    if (saved) return stop("saved");
    if (exact("Finish your review")) {
      const approve = exact("Approve");
      if (!approve?.checked) return activate(approve);
      submitted = true;
      return activate(exact("Submit review"));
    }
    if (find("Issue details:")) {
      if (exact("Back to PR")) {
        traced = true;
        return activate(exact("Back to PR"));
      }
      if (linked && find(`PR #${pullNumber} `)) return activate(find(`PR #${pullNumber} `));
      return activate(exact("Close"));
    }
    if (find("Pull request details:")) {
      if (!traced) return activate(exact(`Inspect issue: ${title}`) ?? find(`Issue #${number} ·`));
      if (goal === "merge" && !submitted) {
        checkedInspector = true;
        const merge = exact(`Merge #${pullNumber}`) ?? exact("Merge pull request");
        if (merge) {
          submitted = true;
          return activate(merge);
        }
      }
      if (goal.startsWith("approve") && !submitted) return activate(exact("Review changes"));
      return activate(exact("Close"));
    }
    if (find("Edit issue:")) {
      if (linked && (!traced || goal !== "trace-assign")) return activate(exact("Cancel"));
      if (goal === "close" || goal === "reopen") {
        saved = true;
        return activate(exact(goal === "close" ? "Close issue" : "Reopen issue"));
      }
      const fields = goal === "triage" ? (persona === "pm" ? ["Mona", "bug"] : ["bug", "Mona"])
        : goal === "label" ? ["help wanted"] : ["Mona"];
      const next = fields.find(name => !used(name));
      if (next) return activate(exact(next));
      saved = true;
      return activate(exact("Save issue"));
    }
    if (submitted || (traced && goal === "trace-failure")) return stop("returned");
    if (checkedInspector) {
      const merge = exact(`Merge #${pullNumber}`);
      if (!merge) return stop("no merge control in pull details or town");
      submitted = true;
      return activate(merge);
    }
    if (!scouted) {
      scouted = true;
      switch (policy.scout) {
        case "map": return { name: "Map", key: "n" };
        case "details": return activate(find(issue), "Alt+Enter");
        case "backlog": return activate(controls.find(c => / OPEN ISSUES$/i.test(c.name)));
        case "trial": return activate(find(issue));
        case "radar": return activate(controls.find(c => c.name.toLowerCase().endsWith(`${linked ? "pull" : "issue"} radar`)));
      }
    }
    if (actions.length === 1 && policy.scout === "map") return { name: "Map", key: "n" };
    if (actions.length === 1 && ["backlog", "radar"].includes(policy.scout)) {
      const option = controls.find(c => c.name.includes(title) && !c.name.startsWith(issue) && !c.name.startsWith(pull));
      return option ? activate(option) : escape;
    }
    const target = find(linked && !traced ? pull : issue);
    return target ? activate(target) : escape;
  }
  return { actions, next(controls) {
    const choice = decide(controls);
    if (choice.reason) return choice;
    if (actions.length >= 25) return { reason: "budget" };
    const signature = JSON.stringify([controls.map(c => [c.name, c.disabled, c.checked]), choice.name, choice.key]);
    const count = (visits.get(signature) ?? 0) + 1;
    visits.set(signature, count);
    if (count > policy.retries) return { reason: "repeated state and action" };
    actions.push({ name: choice.name, key: choice.key });
    return choice;
  } };
}

export function verdict(goal, { issue, pull, steps, errors, gap }, reason) {
  if (errors.length) return "error";
  if (gap) return "observer-gap";
  const linked = steps.some(s => s.type === "inspect" && s.id === "target") &&
    steps.some(s => s.type === "inspect" && s.id === "proposal");
  const assigned = issue.assignee === "mona";
  const solved = {
    label: issue.labels.includes("help wanted"), assign: assigned, triage: assigned && issue.labels.includes("bug"),
    close: issue.state === "closed", reopen: issue.state === "open",
    "trace-assign": linked && assigned, "trace-failure": linked && pull?.checks === "failure",
    approve: linked && pull?.review === "approved", "approve-draft": linked && pull?.review === "approved",
    merge: linked && pull?.state === "merged" && issue.state === "closed",
  }[goal];
  if (solved) return "solved";
  if (goal === "approve-draft" && pull?.state === "draft" && reason === "disabled: Approve") return "impossible";
  if (reason === "repeated state and action") return "possible-deadlock";
  return "blocked";
}
