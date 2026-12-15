import { fileContents } from "../townbyte/highlight.js";

function localContents(files, path) {
  const file = files.find(f => f.path === path);
  if (file) return { content: file.content };
  const prefix = path ? `${path}/` : "", children = new Map();
  for (const f of files) {
    if (!f.path.startsWith(prefix)) continue;
    const [name, child] = f.path.slice(prefix.length).split("/");
    children.set(name, { name, type: child == null ? "file" : "dir" });
  }
  return { entries: [...children.values()], limited: false };
}

export function sourceBrowser(h, octicon, branch, browse) {
  const pane = h("div", { class: "ccity-source", role: "region", "aria-label": `Source on ${branch.label}` });
  const button = (label, run, icon) => {
    const b = h("button", { type: "button" }, octicon(icon, "currentColor"), label);
    b.addEventListener("click", run);
    return b;
  };
  async function open(path, from = null, previous = pane.firstElementChild) {
    const heading = h("div", { class: "ccity-source-path" }, path || "Source");
    const body = h("div", { "aria-live": "polite" }, "Loading source...");
    if (path) heading.prepend(button("Back", () => {
      pane.replaceChildren(previous);
      from.focus();
    }, "arrow-right"));
    pane.replaceChildren(h("div", {}, heading, body));
    if (from && pane.isConnected) { heading.tabIndex = -1; heading.focus(); }
    try {
      const result = browse ? await browse(path) : localContents(branch.files ?? [], path);
      if (result.entries) {
        const entries = result.entries.sort((a, b) => Number(b.type === "dir") - Number(a.type === "dir") || a.name.localeCompare(b.name));
        body.replaceChildren(...entries.map(({ name, type }) => button(type === "dir" ? `${name}/` : name,
          event => open(path ? `${path}/${name}` : name, event.currentTarget), type === "dir" ? "arrow-right" : "file-code")));
        if (!entries.length) body.append("No source files available.");
        if (result.limited) body.append("Showing the first 1,000 entries.");
        if (!path && !browse) {
          const preview = entries.find(e => e.type === "file" && e.name === "main.tb") ??
            entries.find(e => e.type === "file" && e.name.toLowerCase() === "readme.md");
          if (preview) open(preview.name, body.children[entries.indexOf(preview)]);
        }
      } else {
        body.replaceChildren(result.message ?? h("pre", { tabIndex: 0 },
          result.content ? fileContents(h, path, result.content) : "(empty file)"));
      }
    } catch (error) {
      body.replaceChildren(`Could not load source: ${error.message}`, button("Retry", () => open(path, from, previous), "sync"));
    }
  }
  if (browse) pane.append(button("Browse source", event => open("", event.currentTarget), "code"));
  else open("");
  return pane;
}
