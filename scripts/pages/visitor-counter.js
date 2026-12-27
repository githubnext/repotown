// Browsers synthesize missing document elements. Check the authored shell as
// well as the rendered evidence from the opaque preview.
function documentShell(source) {
  const required = ["!doctype", "html", "head", "/head", "body", "/body", "/html"];
  const rawText = { title: /<\/title\s*>/ig, script: /<\/script\s*>/ig, style: /<\/style\s*>/ig, textarea: /<\/textarea\s*>/ig };
  // Consume the original source in order. Never splice across comments or
  // interpret document tags inside quoted attributes or raw text.
  const token = /<!--[\s\S]*?-->|<(!doctype)\s+html\s*>|<([a-z][\w:-]*)(?:\s(?:[^"<>']|"[^"]*"|'[^']*')*)?\/?>|<(\/[a-z][\w:-]*)\s*>|[^<]+|<(?![!/a-z])/iy;
  let next = 0;
  while (token.lastIndex < source.length) {
    const match = token.exec(source);
    if (!match) return false;
    if (match[0].startsWith("<!--") || !match[0].trim()) continue;
    const name = (match[1] ?? match[2] ?? match[3] ?? "").toLowerCase();
    if (required.includes(name)) {
      if (name !== required[next] || match[0].endsWith("/>")) return false;
      next++;
      continue;
    }
    if (required[next] === "/head") {
      if (!["title", "meta", "link", "style", "base", "script"].includes(name)) return false;
    } else if (required[next] !== "/body") return false;
    if (Object.hasOwn(rawText, name)) {
      const close = rawText[name];
      close.lastIndex = token.lastIndex;
      if (!close.test(source)) return false;
      token.lastIndex = close.lastIndex;
    }
  }
  return next === required.length;
}

export const visitorCounter = {
  id: "visitor-counter",
  repository: "repotown-pages",
  title: "Build a town visitor counter",
  initialFiles: { "index.html": "", "style.css": "", "main.js": "" },
  begin(files, previous) {
    // Rerunning an unchanged, verified site is not a new assignment. Contrary
    // evidence (including a runtime error) still invalidates the result.
    const retesting = !previous.error && (previous.counted || previous.retesting);
    return { document: documentShell(files["index.html"]), retesting, counted: retesting && previous.retesting && previous.counted };
  },
  // Only accept flags and bounded numbers from the sandbox, never progression
  // decisions, diagnostic results or repository state.
  /** @param {{ evidence?: Record<string, boolean>, visit?: { before: number | null, after: number | null }, error?: boolean }} observation */
  observe(preview, observation) {
    const { evidence, visit, error } = observation;
    if (error) preview.error = true;
    if (evidence) {
      for (const key of ["standards", "title", "heading", "button", "zero", "styled", "module"]) preview[key] = evidence[key] === true;
      preview.visits = 0;
    }
    if (visit && !preview.wrong) {
      if (visit.before === preview.visits && visit.after === preview.visits + 1) {
        preview.visits++;
        if (preview.visits >= 2) preview.counted = true;
      } else {
        preview.wrong = true;
        preview.counted = false;
        preview.retesting = false;
        const value = visit.before === preview.visits ? visit.after : visit.before;
        preview.expected = visit.before === preview.visits ? preview.visits + 1 : preview.visits;
        preview.actual = Number.isSafeInteger(value) ? value : null;
      }
    }
  },
  feedback(preview) {
    if (preview.error) return "Runtime error. Review the preview and run again.";
    if (preview.visits == null) return "Run draft to check your work. Ask Clover for a hint if you need one.";
    if (!preview.standards || !preview.document) return "The document structure is incomplete or out of order.";
    if (!preview.title) return "No document title found.";
    if (!preview.heading) return "No visible main heading found.";
    if (!preview.button) return "No enabled button with a visible label found.";
    if (!preview.zero) return "The count is missing or does not start at zero.";
    if (!preview.styled) return "No change in appearance detected from style.css.";
    if (!preview.module) return "No linked, nonempty main.js module found.";
    if (preview.wrong) return `Expected ${preview.expected} ${preview.expected === preview.visits ? "before" : "after"} the visit. Saw ${preview.actual ?? "no numeric count"}. Run again to retry.`;
    if (preview.visits === 1) return "First visit passed. One more to check.";
    if (preview.counted) return preview.retesting ? "Both visits passed. Check the JavaScript diagnostics." : "Both visits passed. Ready for a fresh run.";
    return "Waiting for visits in the draft preview.";
  },
  challenges: [
    {
      title: "Create an HTML document",
      criteria: "index.html needs an HTML5 doctype and explicit, complete html, head and body sections in document order.",
      validate: ({ preview }) => preview.standards && preview.document,
      hints: [
        "What tells the browser which kind of document it received?",
        "Separate information about the page from what visitors will see.",
        "Check the doctype first, then the opening and closing tags. The head and body are siblings inside html.",
      ],
    },
    {
      title: "Introduce your town",
      criteria: "Give the document a nonempty title and visitors a visible main heading (h1).",
      validate: ({ preview }) => preview.title && preview.heading,
      hints: [
        "Where would you see the page name if the tab were in the background?",
        "A tab title and a heading are two different pieces of text.",
        "Look for title in the head and a visible h1 in the body. Neither can be blank.",
      ],
    },
    {
      title: "Build the counter interface",
      criteria: "Show a labeled, enabled button and a separate visible numeric count starting at 0.",
      validate: ({ preview }) => preview.button && preview.zero,
      hints: [
        "What should a first-time visitor see before interacting?",
        "Give the action a name and the number a place of its own.",
        "A button can describe the action. An output element can hold just the number, separate from any label.",
      ],
    },
    {
      title: "Style the page",
      criteria: "The linked style.css must change the appearance of the page, heading, button or count.",
      validate: ({ preview }) => preview.styled,
      hints: [
        "Compare the page with the browser’s default appearance.",
        "Does the document reference your stylesheet? Does a rule match a visible element?",
        "Check the link’s rel and href, then try a contrasting text color on the heading.",
      ],
    },
    {
      title: "Count visits with JavaScript",
      criteria: "The linked main.js module must add one per visit. Activate the preview button twice: expect 0 → 1 → 2.",
      validate: ({ preview, stale }) => !stale && preview.module && (preview.counted || preview.retesting),
      hints: [
        "What should change on each visit, and what must stay the same?",
        "Check that the module loads and that the button responds to a click.",
        "Check the script’s module type and src. Follow the click listener from reading the count as a number to displaying its new value.",
      ],
    },
    {
      title: "Debug and retest",
      criteria: "On a fresh Run draft, verify 0 → 1 → 2 again with no runtime, TypeScript or ESLint errors.",
      validate: ({ preview, checked }) => preview.retesting && preview.counted && !preview.error && checked,
      hints: [
        "Does a new run work without relying on state left by your last test?",
        "Compare the first unexpected result with the first reported problem.",
        "Select a diagnostic to inspect its location. After a repair, repeat both visits on two clean runs.",
      ],
    },
    {
      action: "commit",
      title: "Commit your implementation",
      criteria: "The verified files must match a local commit on main with a nonempty message.",
      validate: ({ head, dirty }) => !!head && !dirty,
      hints: [
        "What milestone would you want to find again in the project history?",
        "Describe what now works in the commit message.",
        "Commit to main saves a snapshot. Check the revision and whether there are still changes.",
      ],
    },
    {
      action: "deploy",
      title: "Publish with GitHub Pages",
      criteria: "The simulated Pages workflow must successfully publish this commit.",
      validate: ({ published, head }) => published === head,
      hints: [
        "A saved revision is not necessarily the one visitors see.",
        "Compare the main revision with the one on View Pages.",
        "Run the Pages workflow and inspect the Actions factory. A failed run needs a retry.",
      ],
    },
  ],
};
