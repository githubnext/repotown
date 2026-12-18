import assert from "node:assert/strict";
import { test } from "node:test";
import { compileMosaic } from "../src/engine/mosaic.js";
import { validate } from "../src/engine/ui/manifest.js";
import { candidates, titleArea } from "../src/engine/render/broadcast.js";

const twenty = Array(20).fill("word").join(" ");
const caption = { template: "lower-third", headline: twenty };
const compile = (graphics, options = {}) => compileMosaic({ scenes: [{ at: 0, target: "lead", graphics }], ...options }).analysis[0].graphics;

test("budget all visible text, technical tokens, orientation, observation and language", () => {
  const [g] = compile([caption]);
  assert.deepEqual([g.words, g.read, g.required, g.available], [20, 8, 10, 10]);
  const [slower] = compile([{ ...caption, eyebrow: "API", secondary: "fix_id 42" }],
    { reading: { wpm: 120, observation: 2, technicalWeight: 2 } });
  assert.equal(slower.required, 17);
  assert.ok(compile([{ ...caption, headline: "今日は晴れです" }], { reading: { locale: "ja" } })[0].words > 1);
  assert.throws(() => compile([caption], { reading: { wpm: 0 } }), /wpm/);
  assert.throws(() => compile([caption], { reading: { locale: "??" } }), /locale/);
});

test("parallel captions share reading time; only auto pacing shifts cuts, including after a wipe", () => {
  const scenes = [{ at: 0, targets: ["a", "b"], graphics: [1, 2].map(n => ({
    ...caption, pane: `subject-${n}`, duration: 1,
  })) }, { at: 3, target: "b", transition: { type: "wipe", duration: 1 }, graphics: [caption] },
  { at: 5, target: "a" }];
  const manual = compileMosaic({ scenes }).analysis;
  assert.equal(manual[1].at, 3);
  assert.match(manual[0].graphics[0].warnings.join(" "), /Reveal.*Simultaneous.*Need.*have/);
  assert.match(manual[1].graphics[0].warnings[0], /Truncated/);
  const auto = compileMosaic({ scenes, pacing: "auto" });
  const [pair, wipe, last] = auto.analysis;
  assert.equal(pair.graphics[0].required, 19.4);
  assert.equal(pair.graphics[1].available, 19.4);
  assert.equal(wipe.at, 19.4);
  assert.equal(wipe.graphics[0].start, 20.4);
  assert.equal(last.at, 30.9);
  assert.equal(auto(19.9, false, 1, () => ({ x: 0, z: 0 })).at(-1).right, 0.5);
  assert.equal(scenes[1].at, 3);
});

test("same-manifest templates bind text and subjects without executing markup or leaking to other films", () => {
  const film = { id: "story", point: "city.cutScenes", view: { title: "Film", scenes: [
    { at: 0, target: "branch", graphics: [{ template: "title", subject: "$actor", headline: "$name" }] },
  ] } };
  const check = (...contributes) => validate({ version: 1, id: "test", contributes }, new Set()).cutScenes[0];
  const template = { id: "title", point: "city.cutSceneGraphics", view: { fields: ["headline"], minimumHold: 5, enter: "stagger" } };
  const scene = check(film, template);
  const edit = scene.bind({ actor: "dev", name: twenty }, { wpm: 100 });
  assert.equal(edit.analysis[0].graphics[0].required, 14);
  assert.deepEqual([...edit.targets], ["branch", "dev"]);
  const [title] = scene.bind({ actor: "lead", name: "<b>Jo</b>" }).analysis[0].graphics;
  assert.equal(title.item.headline, "<b>Jo</b>");
  assert.equal(title.required, 6);
  assert.throws(() => check(film), /unknown graphic/);
  for (const invalid of [{ css: "display:none" }, { fields: ["body"] }, { enter: "script" }, { size: 4 }])
    assert.throws(() => check({ ...template, view: { ...template.view, ...invalid } }));
  assert.throws(() => compile([{ ...caption, pane: "missing" }]), /subject-1/);
  assert.throws(() => compile([{ ...caption, body: "not supported" }]), /not supported/);
});

test("title-safe scores resist small movement, clear subjects and occupied graphics and honor diagonal masks", () => {
  const frame = titleArea("a", 0, 0, 900, 600, null, 0);
  const box = { w: 210, h: 92 };
  const choose = (subjects, occupied, previous) => candidates(frame, box, "bottom-left", subjects, occupied, previous)[0];
  const first = choose([], [], null);
  assert.equal(first.name, "bottom-left");
  const blocked = choose([first], [], first);
  assert.equal(blocked.subject, 0);
  assert.equal(choose([{ ...first, x: first.x - 209 }], [], blocked).name, blocked.name);
  assert.equal(choose([], [blocked], blocked).graphic, 0);
  const pane = titleArea("a", 0, 0, 900, 600, { side: 1, angle: 45, amount: 1 }, 6);
  const options = candidates(pane, box, "top-left", [], [], null);
  assert.ok(options.length && options.every(c => c.x + c.y > 750));
  assert.deepEqual(candidates(frame, { w: 1000, h: 100 }, "top", [], [], null), []);
});
