import assert from "node:assert/strict";
import { test } from "node:test";
import { parseCloverMessage } from "../src/engine/clover.js";

const repo = "https://github.com/octo/demo";
const pages = "https://octo.github.io/demo/";
const pull = `${repo}/pull/41`;
const smile = { icon: "smiley", label: "smile" };

function parts(text) {
  const lines = parseCloverMessage(text);
  assert.equal(lines.length, 1);
  return lines[0].parts;
}

for (const [name, href, id] of [
  ["repository", repo, ""],
  ["issue with comment", `${repo}/issues/36#issuecomment-200`, "#36"],
  ["pull request with query and fragment", `${pull}?diff=split#discussion_r123`, "#41"],
  ["Actions run", `${repo}/actions/runs/12345678901`, "#12345678901"],
  ["Dependabot alert", `${repo}/security/dependabot/17`, "#17"],
  ["mixed case and trailing slash", "HTTPS://GitHub.com/Octo/Demo/Pull/8/", "#8"],
  ["release tag", `${repo}/releases/tag/v1.2.3`, ""],
  ["source line", `${repo}/blob/main/app.js#L123`, ""],
  ["numeric file name", `${repo}/blob/main/41`, ""],
  ["item-like Pages path", `${pages}docs/issues/10`, ""],
  ["zero item number", `${repo}/issues/0`, ""],
  ["number outside safe integer range", `${repo}/pull/9007199254740993`, ""],
]) {
  test(`Clover preserves the destination and derives the item ID: ${name}`, () => {
    assert.deepEqual(parts(`[Read more](${href})`), [{ href, label: "Read more", title: "Read more", id }]);
  });
}

for (const [label, title] of [
  ["#41", ""], ["PR #41", "PR"], ["#41 Fix the clock", "Fix the clock"],
  ["Fix the clock (#41)", "Fix the clock"], ["PR #41 (#41)", "PR"],
  ["Fix #4 and #410", "Fix #4 and #410"], ["Compare #12 with #41", "Compare #12 with"],
  ["Café & 日本語 <b>release</b>", "Café & 日本語 <b>release</b>"],
]) {
  test(`Clover keeps the full label and separates only the matching ID: ${label}`, () => {
    assert.deepEqual(parts(`[ ${label} ](${pull})`), [{ href: pull, label, title, id: "#41" }]);
  });
}

test("Clover parses multiple adjacent references and preserves the prose around them", () => {
  assert.deepEqual(parts(`See ([PR #41](${pull}), [#36](${repo}/pull/36)) and [play](${pages}):smile:!`), [
    "See (", { href: pull, label: "PR #41", title: "PR", id: "#41" }, ", ",
    { href: `${repo}/pull/36`, label: "#36", title: "", id: "#36" }, ") and ",
    { href: pages, label: "play", title: "play", id: "" }, smile, "!",
  ]);
});

test("GitHub shorthand works in Clover, player and resident messages", () => {
  for (const format of [true, false]) {
    assert.deepEqual(parseCloverMessage("See (#41, octo/demo#36) and GH-7.", format), [{ parts: [
      "See (", { ref: "#41" }, ", ", { ref: "octo/demo#36" }, ") and ", { ref: "GH-7" }, ".",
    ] }]);
    const text = "C#12 #0 #123abc #1234567890123456 `see #42` \\#4 https://example.org/a#12 octo/..#9";
    assert.deepEqual(parseCloverMessage(text, format), [{ parts: [text] }]);
  }
});

test("Clover leaves sentence punctuation outside bare URLs without losing query strings or anchors", () => {
  const search = `${repo}/issues?q=is%3Aopen&sort=created#results`;
  assert.deepEqual(parts(`(${pull}), ${search}; ${pages}...`), [
    "(", { href: pull }, "), ", { href: search }, "; ", { href: pages }, "...",
  ]);
});

test("Clover does not tokenize shortcodes inside URLs or reference labels", () => {
  const href = `${repo}/issues?q=:rocket:`;
  assert.deepEqual(parts(`${href} [:smile:](${href})`), [
    { href }, " ", { href, label: ":smile:", title: ":smile:", id: "" },
  ]);
});

test("Clover still autolinks a bare GitHub URL inside incomplete Markdown", () => {
  assert.deepEqual(parts(`Try [PR](${pull}`), ["Try [PR](", { href: pull }]);
  assert.deepEqual(parts(`[   ](${repo})`), [{ href: repo }]);
  assert.deepEqual(parseCloverMessage(`[PR]\n(${pull})`), [
    { parts: ["[PR]"] }, { parts: ["(", { href: pull }, ")"] },
  ]);
});

test("Clover keeps GitHub image captions, references and surrounding text separate", () => {
  const src = "https://github.com/user-attachments/assets/1234";
  assert.deepEqual(parts(`See ![Screen](${src} "Chat")![](${repo}/blob/main/a.png) ${pull}`), [
    "See ", { src, alt: "Screen", caption: "Chat" },
    { src: "https://raw.githubusercontent.com/octo/demo/main/a.png", alt: "", caption: "Image" },
    " ", { href: pull },
  ]);
});

test("Clover leaves unsupported destinations as plain text", () => {
  for (const url of [
    "http://github.com/octo/demo", "//github.com/octo/demo", "https://example.org",
    "https://github.com.example.org/octo/demo", "https://github.com@other.example/demo",
    "https://octo.github.io.example.org/demo", "https://github.io/demo", "/issues/4",
    "javascript:alert(1)", "data:text/html,hello", "mailto:octo@example.org",
  ]) {
    const text = `[read](${url}) ${url}`;
    assert.deepEqual(parts(text), [text], url);
  }
});

test("Clover renders adjacent known Octicons and keeps unknown or incomplete codes literal", () => {
  assert.deepEqual(parts(":smile::smiley::git-pull-request::check-circle:"), [
    smile, { icon: "smiley", label: "smiley" }, { icon: "git-pull-request", label: "git pull request" },
    { icon: "check-circle", label: "check circle" },
  ]);
  for (const code of [":unknown:", ":constructor:", ":toString:", ":__proto__:", ":smile", "smile:", "::", ":bad name:"])
    assert.deepEqual(parts(code), [code], code);
});

test("Clover keeps line breaks and blank lines between paragraphs and mixed lists", () => {
  assert.deepEqual(parseCloverMessage("Status:\r\n- First\n* Second\r\n+ Third\n\n3. Check\n4) Ship\nEnd\n"), [
    { parts: ["Status:"] },
    { list: "ul", start: undefined, parts: ["First"] },
    { list: "ul", start: undefined, parts: ["Second"] },
    { list: "ul", start: undefined, parts: ["Third"] },
    { parts: [] },
    { list: "ol", start: 3, parts: ["Check"] },
    { list: "ol", start: 4, parts: ["Ship"] },
    { parts: ["End"] }, { parts: [] },
  ]);
});

test("Clover handles indented markers, tabs, zero-based numbering and inline content", () => {
  assert.deepEqual(parseCloverMessage(`   -\t:smile: [PR](${pull})\n  0. ${repo}`), [
    { list: "ul", start: undefined, parts: [smile, " ", { href: pull, label: "PR", title: "PR", id: "#41" }] },
    { list: "ol", start: 0, parts: [{ href: repo }] },
  ]);
});

test("Clover renders bold text around nested references, icons and links", () => {
  assert.deepEqual(parts(`**Ready:** **#41 :smile:** and **[PR](${pull})**.`), [
    { bold: ["Ready:"] }, " ", { bold: [{ ref: "#41" }, " ", smile] }, " and ",
    { bold: [{ href: pull, label: "PR", title: "PR", id: "#41" }] }, ".",
  ]);
  assert.deepEqual(parts("**a*b** `**code**` 2**3**4 is **"), [{ bold: ["a*b"] }, " `**code**` 2", { bold: ["3"] }, "4 is **"]);
  for (const text of ["** spaced**", "**spaced **", "****", "**open", "*emphasis*"])
    assert.deepEqual(parts(text), [text], text);
});

test("Clover does not treat ordinary punctuation, empty items or other markup as lists", () => {
  for (const line of [
    "Use - for bullets", "-1", "*emphasis*", "+42", "v1. release", "3.14", "1.No space", "1.  ",
    "- ", "    - code", "1234567890. not a marker", "## Heading", "> quote", "`code`", "<ul><li>literal</li></ul>",
  ]) assert.deepEqual(parseCloverMessage(line), [{ parts: [line] }], line);
});

test("Player messages keep list markers, icon codes, bold and Markdown labels literal but preserve bare links", () => {
  assert.deepEqual(parseCloverMessage(`- :smile: **[PR](${pull})**\n1. See ${repo}`, false), [
    { parts: ["- :smile: **[PR](", { href: pull }, ")**"] },
    { parts: ["1. See ", { href: repo }] },
  ]);
});
