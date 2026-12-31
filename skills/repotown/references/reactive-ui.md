# Reactive UI

Adapted from the [gh-cao reactive UI skill](https://github.com/githubnext/gh-cao/blob/64d7eb4b668789dc76717f04f957d404b6086715/.github/skills/reactive-ui/SKILL.md)
and its [runtime](https://github.com/githubnext/gh-cao/blob/64d7eb4b668789dc76717f04f957d404b6086715/dashboard/site/src/reactive.js)
(MIT, Copyright GitHub, Inc.).

Prefer [declarative contributions](contributes.md) for HUD widgets, commands
and dashboards. The existing worker already updates bindings when their inputs
change. Use `src/engine/ui/reactive.js` for local interaction and presentation
in trusted JavaScript. It needs no packages, build plugin or other UI framework.
Keep queries, simulation rules and player actions out of render functions.

## Migrate one component at a time

Give the component an empty root and a lifetime. Replace its manual redraw
calls with state writes. Do not let the old renderer update the same children.
For example, from a module in `src/engine/ui/`:

```js
import { render, state } from "./reactive.js";

export function mountCounter(root, signal) {
  const count = state(0);
  return render(root, h => h("button", {
    type: "button",
    onclick: () => count.set(n => n + 1),
  }, "Count: ", count.get()), { signal });
}
```

`render` runs immediately and tracks synchronous reads. It builds a detached
shadow tree, then updates compatible nodes in place. Return fresh nodes, text,
arrays, or `null`/`false` for empty output. Do not return nodes already mounted
in the live tree. The root itself stays under the caller's control.

In a source checkout, see `public/study-catalog.js` for keyed attempt rows
and filters scoped to a single run. See `public/printables.js` for filtering
cards without rebuilding their canvases. Both pages keep static HTML and
stop page-owned effects on `pagehide` unless the browser caches the page.

## Reactive state

- `state(initial)` owns mutable local state. Use `.get()` to read and `.set(value)`
  or `.set(previous => next)` to write. Replace changed objects and arrays;
  `Object.is`-equal writes do not notify. `subscribe(listener)` returns an
  unsubscribe function for explicit subscriptions.
- `derived(compute, { signal })` exposes a read-only `.get()`. Keep the
  computation pure. Dispose it with `.dispose()` or abort its owner.
- `batch(fn)` groups related writes so computed values settle before consumers
  see the final state. `untracked(fn)` reads incidental values without adding
  dependencies. Do not use it to hide inputs needed for updates.
- Use `effect(fn, { signal })` for small imperative updates, not to rebuild a
  whole subtree. Call `onCleanup(fn)` inside the effect to release listeners,
  timers or observers before the next run and on disposal.
- Stop `effect` and `render` with the returned handle's `.stop()` or pass the
  owner's `AbortSignal` and abort it on teardown. Detaching the root alone
  does not stop updates. Abort or ignore stale asynchronous work.

## DOM ownership

- Use the `h` passed to `render`. It wraps RepoTown's `elements(doc)` and
  tracks lowercase event properties such as `onclick` and explicit form
  properties on retained elements. Listeners added directly to a temporary
  node do not transfer. Delegate events on the stable root when appropriate.
- Give changing list items a unique, stable `"data-key"` or `id`, not their
  position. Omit `value` and `checked` for uncontrolled inputs so edits survive
  unrelated updates. Keep selectors and events scoped to the component.
- Use semantic controls, accessible names and visible focus. Render untrusted
  text as text children, never markup. Use existing styles and follow the
  [branding guide](branding.md).

Exercise transitions, batching and cleanup with `node --test`. Use `cityTest`
in a `.browser.test.mjs` file to check identity, focus, form state and event
handling in a real browser after a [source build](design.md#modify-the-engine).
