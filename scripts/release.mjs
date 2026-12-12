import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isMain } from "../src/is-main.mjs";

const CANONICAL_REPO = "githubnext/repotown";
export const RELEASE_NOTES_FILE = fileURLToPath(new URL("../release-notes.md", import.meta.url));
export const RELEASE_TAG = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const MARKER = /\(null\); \/\/ repotown-release$/m;
// Only the packaged engine is stamped; the local build stays unversioned.
export const stampRuntime = (source, tag) => {
  if (!RELEASE_TAG.test(tag)) throw new Error(`Expected a vMAJOR.MINOR.PATCH tag, got "${tag}"`);
  if (!MARKER.test(source)) throw new Error("public/engine/city.js has no unstamped repotown-release marker");
  return source.replace(MARKER, `(${JSON.stringify({ repo: CANONICAL_REPO, tag })}); // repotown-release`);
};

// The stamped release of public/engine/city.js, or null when unversioned.
export const runtimeRelease = source => {
  const m = /\((\{[^\n]*\}|null)\); \/\/ repotown-release$/m.exec(source);
  return m ? JSON.parse(m[1]) : null;
};

// release-notes.md with its `## Unreleased` entries filed under `## <tag>` and a fresh empty `## Unreleased` above
// them, as the Release workflow does when it cuts a tag. An empty Unreleased section is left as is.
export const cutReleaseNotes = (text, tag) => {
  if (!RELEASE_TAG.test(tag)) throw new Error(`Expected a vMAJOR.MINOR.PATCH tag, got "${tag}"`);
  const headings = [...text.matchAll(/^## (.+?)[ \t]*$/gm)];
  const unreleased = headings.filter(m => m[1] === "Unreleased");
  if (unreleased.length !== 1) throw new Error(`release notes need exactly one "## Unreleased" section, found ${unreleased.length}`);
  if (headings.some(m => m[1] === tag)) throw new Error(`release notes already have a "## ${tag}" section`);
  const start = unreleased[0].index;
  const next = headings.find(m => m.index > start);
  const body = text.slice(start + unreleased[0][0].length, next?.index ?? text.length);
  if (!body.trim()) return text;
  return `${text.slice(0, start)}## Unreleased\n\n## ${tag}${text.slice(start + unreleased[0][0].length)}`;
};

if (isMain(import.meta.url)) {
  const [command, tag, file = RELEASE_NOTES_FILE] = process.argv.slice(2);
  if (command !== "notes" || !tag) {
    console.error("usage: node scripts/release.mjs notes <vMAJOR.MINOR.PATCH> [release-notes.md]");
    process.exit(2);
  }
  try {
    const text = readFileSync(file, "utf8");
    const cut = cutReleaseNotes(text, tag);
    if (cut === text) console.log(`release notes: no Unreleased entries to file under ${tag}`);
    else {
      writeFileSync(file, cut);
      console.log(`release notes: filed Unreleased entries under ${tag}`);
    }
  } catch (error) {
    console.error(`release notes: ${error.message}`);
    process.exit(1);
  }
}
