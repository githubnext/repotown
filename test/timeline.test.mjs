import assert from "node:assert/strict";
import { test } from "node:test";
import { elements } from "../src/engine/dom.js";
import { createTimeline } from "../src/engine/ui/timeline.js";

class Element {
  constructor(doc, tag) {
    this.ownerDocument = doc;
    this.tag = tag;
    this.children = [];
    this.attributes = {};
  }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  append(...children) { this.children.push(...children); }
  appendChild(child) { this.children.push(child); return child; }
  replaceChildren(...children) { this.children = children; }
}

function setup(options) {
  const doc = {
    createElement(tag) { return new Element(doc, tag); },
    createElementNS(_ns, tag) { return new Element(doc, tag); },
  };
  const h = elements(doc);
  return { h, timeline: createTimeline(h, options) };
}

test("timeline renders safe rich events with semantic time and decorative icons", () => {
  const { h, timeline } = setup({ label: "Trace", empty: "No events." });
  const detail = h("button", {}, "Inspect");
  timeline.render([
    { text: "<event>", time: "Week 1", dateTime: "2026-01-01", icon: "workflow", content: detail },
    { text: "Commented", time: "Day 1", body: "literal <script> text" },
  ]);
  assert.equal(timeline.el.attributes["aria-label"], "Trace");
  const [first, second] = timeline.el.children[0].children;
  assert.equal(first.children[0].attributes["aria-hidden"], "true");
  assert.equal(first.children[0].children[0].tag, "svg");
  const [heading, body] = first.children[1].children;
  assert.equal(heading.children[0], "<event>");
  assert.equal(heading.children[1], " \u00b7 ");
  assert.equal(heading.children[2].tag, "time");
  assert.equal(heading.children[2].attributes.dateTime, "2026-01-01");
  assert.equal(body.children[0], detail);
  assert.equal(second.children[1].children[0].children[2].tag, "span");
  assert.equal(second.children[1].children[1].children[0], "literal <script> text");
});

test("timeline handles empty, loading, errors, replacement and bounded appends", () => {
  const { timeline } = setup({ empty: "No events." });
  timeline.render([]);
  assert.equal(timeline.el.children[0].children[0], "No events.");
  timeline.render([], { loading: true });
  assert.equal(timeline.el.children[0].attributes.role, "status");
  timeline.render([], { error: "failed" });
  assert.equal(timeline.el.children[0].attributes.role, "alert");
  timeline.render([{ text: "One" }]);
  timeline.append({ text: "Two", icon: "not-an-icon" });
  assert.equal(timeline.el.children[0].children.length, 2);
  timeline.append({ text: "Three" }, 2);
  assert.deepEqual(timeline.el.children[0].children.map(li => li.children[1].children[0].children[0]), ["Two", "Three"]);
  timeline.append({ text: "Four" }, 0);
  assert.equal(timeline.el.children[0].children[0], "No events.");
});
