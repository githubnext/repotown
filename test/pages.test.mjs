import assert from "node:assert/strict";
import { test } from "node:test";
import { visitorCounter as workshop } from "../scripts/pages/visitor-counter.js";

const stage = evidence => workshop.challenges.findIndex(challenge => !challenge.validate(evidence));

test("neither a clean diagnostic report nor publishing empty files satisfies the first challenge", () => {
  const files = { ...workshop.initialFiles };
  assert.deepEqual(files, { "index.html": "", "style.css": "", "main.js": "" });
  const preview = workshop.begin(files, {});
  workshop.observe(preview, { evidence: { standards: false } });
  assert.equal(stage({ files, preview, checked: true, dirty: false, head: "empty", published: "empty" }), 0);
});

test("browser repairs, comments and fragments are not evidence of an authored document", () => {
  for (const source of [
    "<!doctype html><title>Test</title><h1>Hello</h1>",
    "<!doctype html><html><head><h1>Oops</h1></head><body></body></html>",
    "<!doctype html><html><head></head><body><!-- </body></html> -->",
    "<!doctype html><html><head></head><body><body></body></html>",
    "<!doctype html><ht<!-- not a tag -->ml><head></head><body></body></html>",
    "<!doctype html><html><head></head><body><script>const text = '</body></html>';</script>",
  ]) {
    const files = { "index.html": source };
    const preview = workshop.begin(files, {});
    workshop.observe(preview, { evidence: { standards: true } });
    assert.equal(stage({ files, preview }), 0, source);
  }
});

test("comments, quoted attributes and raw text do not change the document structure", () => {
  const files = { "index.html": `<!doctype html><!-- intro --><html><head>
    <title>Example: <body></title><script type="module" src="./main.js"></script>
    </head><body><p title="</body>">Example</p><!-- </html> --></body></html>` };
  const preview = workshop.begin(files, {});
  workshop.observe(preview, { evidence: { standards: true } });
  assert.equal(stage({ files, preview }), 1);
});

test("a second visit must advance the same count, not just end on the expected number", () => {
  const files = { "index.html": "<!DOCTYPE html><HTML lang='en'><head></head><body></body></HTML>" };
  const preview = workshop.begin(files, {});
  workshop.observe(preview, { evidence: {
    standards: true, title: true, heading: true, button: true, zero: true, styled: true, module: true, counted: true, retesting: true,
  } });
  workshop.observe(preview, { visit: { before: 0, after: 1 } });
  workshop.observe(preview, { visit: { before: 0, after: 2 } });
  assert.equal(stage({ files, preview, checked: true }), 4);
});
