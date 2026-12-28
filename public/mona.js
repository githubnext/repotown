// Mona's tutorial guide: a draggable speech bubble that floats above the town and any open dialog.
// She speaks on the town's clock, so time travel (?cityTime) and paused stages pause her too.

const RATE = 48; // characters per second
const PAUSE = 0.45; // seconds of typing dots before each message
const IDLE = 10, READING = 40; // seconds before the open or expanded bubble collapses to Mona
const PER_CHAR = 0.04; // extra reading time per character
const CORNERS = ["top-left", "top-right", "bottom-left", "bottom-right"];
const GAP = 10;
const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * @typedef {{slot: number, label: string, caption: string}} TilePreview
 * @typedef {{p: string} | {strong: string} | {item: string} | {small: string} | {tile: TilePreview}} Block
 * @typedef {{
 *   key: string, progress: string, heading: string, say: string, complete?: boolean,
 *   at?: "top-left" | "top-right" | "bottom-left" | "bottom-right",
 *   more?: string, details?: {title?: string, text: string, directions: string, criteria?: string[], tilePreview?: TilePreview},
 *   link?: {href: string, label: string},
 *   chooseTile?: () => void,
 * }} MonaStep
 */

/**
 * @param {HTMLElement} el The `#mona` popover.
 * @param {{guide: {label: string, avatar: string}, inset?: () => {top: number, bottom: number}}} options Guide identity and viewport space reserved by the HUD.
 */
export function monaGuide(el, { guide, inset = () => ({ top: GAP, bottom: GAP }) }) {
  const doc = el.ownerDocument, win = doc.defaultView;
  const face = /** @type {HTMLButtonElement} */ (el.querySelector(".mona-face"));
  const head = /** @type {HTMLElement} */ (el.querySelector(".mona-head"));
  const progress = el.querySelector(".mona-progress"), heading = el.querySelector(".mona-heading");
  const log = el.querySelector(".mona-log"), actions = /** @type {HTMLElement} */ (el.querySelector(".mona-actions"));
  const hideButton = /** @type {HTMLButtonElement} */ (el.querySelector(".mona-hide"));
  const image = face.querySelector("img");
  image.src = `engine/assets/avatars/${guide.avatar}.jpg`;
  image.alt = guide.label;
  face.title = `Hide ${guide.label}'s message`;
  hideButton.setAttribute("aria-label", `Collapse to ${guide.label}`);
  hideButton.title = `Collapse to ${guide.label}`;
  log.setAttribute("aria-label", `${guide.label}'s messages`);
  const mobile = win.matchMedia("(max-width: 600px)");
  const reduced = win.matchMedia("(prefers-reduced-motion: reduce)");
  const modals = [];
  /** @type {{blocks: Block[], li: HTMLLIElement, parts: {node: HTMLElement, text: string}[], start: number}[]} */
  const queue = [];
  let world = null, offStep = null, visible = false, state = "open", idleAt = Infinity;
  let anchor = null, frame = 0, onTown = null;
  /** @type {MonaStep | null} */
  let step = null;
  let lastSaid = "", told = "", lastAt, requested = null, place = null, drag = null, suppressClick = false;

  const h = (tag, attrs = {}, ...children) => {
    const node = doc.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    node.append(...children);
    return node;
  };
  const svg = (tag, attrs) => {
    const node = doc.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    return node;
  };
  function tileImage(preview) {
    const slot = Number.isInteger(preview.slot) && preview.slot >= 0 && preview.slot < 4 ? preview.slot : 0;
    const cells = [
      "M36 4 52 14 36 24 20 14Z",
      "M52 14 68 24 52 34 36 24Z",
      "M20 14 36 24 20 34 4 24Z",
      "M36 24 52 34 36 44 20 34Z",
    ];
    const image = svg("svg", { viewBox: "0 0 72 48", "aria-hidden": "true", focusable: "false" });
    for (let i = 0; i < cells.length; i++) {
      image.append(svg("path", { d: cells[i], class: `mona-tile-cell${i === slot ? " mona-tile-site" : ""}` }));
    }
    return h("figure", { class: "mona-tile-preview", role: "img", "aria-label": preview.label, "data-slot": slot },
      image, h("figcaption", { class: "mona-tile-caption" }, preview.caption));
  }
  const now = () => world?.time ?? win.performance.now() / 1000;

  function setState(next) {
    if (state === next) return;
    state = next;
    el.dataset.state = next;
    face.setAttribute("aria-expanded", String(next !== "collapsed"));
    face.title = `${next === "collapsed" ? "Show" : "Hide"} ${guide.label}'s message`;
    if (next === "expanded") tell();
    renderActions();
    rest();
    layout();
  }

  // Wait until Mona has finished speaking, then give the player time to read before she tucks the bubble away.
  function rest() {
    if (queue.length || state === "collapsed") { idleAt = Infinity; return; }
    const chars = log.lastElementChild?.querySelector(".mona-sr")?.textContent.length ?? 0;
    idleAt = now() + (state === "expanded" ? READING : IDLE) + chars * PER_CHAR;
  }
  const held = () => !!drag || el.matches(":hover") || el.contains(doc.activeElement);

  /** @param {Block[]} blocks */
  function say(blocks, kind = "") {
    const li = h("li", { class: `mona-msg ${kind}`.trim() });
    const shown = h("div", { "aria-hidden": "true" });
    const parts = [];
    let list = null;
    for (const block of blocks) {
      if ("tile" in block) {
        list = null;
        shown.append(tileImage(block.tile));
        parts.push({ node: h("span"), text: block.tile.label });
        continue;
      }
      const [tag, text] = Object.entries(block)[0];
      const node = h(tag === "item" ? "li" : tag);
      if (tag === "item") {
        list ??= shown.appendChild(h("ul"));
        list.append(node);
      } else {
        list = null;
        shown.append(node);
      }
      parts.push({ node, text });
    }
    li.append(h("span", { class: "mona-sr" }, parts.map(part => part.text).join(" ")), shown);
    queue.push({ blocks, li, parts, start: NaN });
    el.toggleAttribute("data-speaking", true);
    if (state === "collapsed") setState("open");
    idleAt = Infinity;
    tick();
  }

  function tick() {
    if (!visible) return;
    attach();
    const t = now();
    while (queue.length) {
      const current = queue[0];
      if (!current.li.isConnected) {
        if (Number.isNaN(current.start)) current.start = t;
        current.li.classList.add("mona-typing");
        log.append(current.li);
        scroll();
      }
      const instant = reduced.matches;
      let chars = instant ? Infinity : Math.floor((t - current.start - PAUSE) * RATE);
      if (chars < 0) return;
      current.li.classList.remove("mona-typing");
      for (const { node, text } of current.parts) {
        const shown = Math.max(0, Math.min(text.length, chars));
        if (node.textContent.length !== shown) node.textContent = text.slice(0, shown);
        node.classList.toggle("mona-cursor", chars >= 0 && chars < text.length);
        chars -= text.length;
      }
      scroll();
      if (chars < 0) return;
      queue.shift();
      if (!queue.length) {
        el.toggleAttribute("data-speaking", false);
        rest();
      }
    }
    if (t >= idleAt) {
      if (held()) rest();
      else setState("collapsed");
    }
  }
  const scroll = () => { log.scrollTop = log.scrollHeight; };

  // Explain the current step once per expansion of new instructions, as part of the conversation.
  function tell() {
    const details = step?.details;
    if (!details) return;
    const key = JSON.stringify(details);
    if (told === key) return;
    told = key;
    say(details.title && details.title !== step.heading ? [{ strong: details.title }, { p: details.text }] : [{ p: details.text }]);
    if (details.tilePreview) say([{ tile: details.tilePreview }], "mona-tile-msg");
    say([{ p: details.directions }]);
    if (details.criteria?.length) say([{ strong: "Before you approve" }, ...details.criteria.map(item => ({ item }))], "mona-criteria");
    say([{ small: "Simulation only. Nothing is sent to GitHub." }], "mona-note");
  }

  // Update the controls in place so keyboard focus survives refreshes and toggles.
  const more = h("button", { type: "button", class: "mona-more" });
  more.addEventListener("click", () => setState(state === "expanded" ? "open" : "expanded"));
  const tile = h("button", { type: "button", class: "mona-tile" });
  tile.textContent = "Choose nearest tile";
  tile.addEventListener("click", () => step?.chooseTile?.());
  const next = h("a", { class: "mona-next" });
  const town = h("button", { type: "button", class: "mona-town" }, "View town");
  town.addEventListener("click", () => onTown?.());
  actions.replaceChildren(more, tile, town, next);
  function renderActions() {
    tile.hidden = !step?.chooseTile;
    more.hidden = !step?.details;
    more.setAttribute("aria-expanded", String(state === "expanded"));
    more.textContent = state === "expanded" ? "Show less" : step?.more ?? "Show instructions";
    next.hidden = !step?.link;
    town.hidden = !onTown;
    if (step?.link) {
      next.href = step.link.href;
      next.textContent = step.link.label;
    }
    actions.hidden = more.hidden && tile.hidden && town.hidden && next.hidden;
  }

  function corner() {
    if (place) return place.corner;
    const wanted = requested ?? (mobile.matches ? "bottom-left" : "top-left");
    // Phones keep Mona at the bottom, clear of the navigation along the top.
    return mobile.matches ? wanted.replace("top", "bottom") : wanted;
  }

  function layout() {
    if (!visible || drag?.moved) return;
    const target = el.parentElement, dialogFlow = target?.matches(".ccity-is[role=dialog]");
    el.toggleAttribute("data-dialog-flow", dialogFlow);
    if (dialogFlow) {
      for (const property of ["left", "right", "top", "bottom"]) el.style.removeProperty(property);
      return;
    }
    const point = target === doc.body && anchor?.();
    el.toggleAttribute("data-anchored", !!point);
    if (point) {
      const { width, height } = el.getBoundingClientRect(), space = inset();
      const right = point.x + 20 + width > win.innerWidth - GAP;
      const bottom = point.y + height - 20 > win.innerHeight - space.bottom;
      el.dataset.corner = `${bottom ? "bottom" : "top"}-${right ? "right" : "left"}`;
      const left = Math.max(GAP, Math.min(right ? point.x - width - 20 : point.x + 20, win.innerWidth - width - GAP));
      const top = Math.max(space.top, Math.min(bottom ? point.y - height + 24 : point.y - 24, win.innerHeight - height - space.bottom));
      Object.assign(el.style, { left: `${left}px`, top: `${top}px`, right: "auto", bottom: "auto" });
      return;
    }
    const c = corner(), [v, side] = c.split("-");
    el.dataset.corner = c;
    const space = inset();
    let x = place?.x ?? GAP, y = place?.y ?? (v === "top" ? space.top : space.bottom);
    const { width, height } = el.getBoundingClientRect();
    x = Math.max(0, Math.min(x, win.innerWidth - width));
    y = Math.max(0, Math.min(y, win.innerHeight - height));
    Object.assign(el.style, { left: "auto", right: "auto", top: "auto", bottom: "auto", [side]: `${x}px`, [v]: `${y}px` });
  }

  function moveTo(at) {
    if (!CORNERS.includes(at)) throw new Error(`Unknown Mona position: ${at}`);
    const before = el.getBoundingClientRect();
    place = null;
    requested = at;
    layout();
    const after = el.getBoundingClientRect();
    if (el.hasAttribute("data-anchored") || reduced.matches || !el.matches(":popover-open")) return;
    const dx = before.left - after.left, dy = before.top - after.top;
    if (dx || dy) el.animate([{ translate: `${dx}px ${dy}px` }, { translate: "0 0" }], { duration: 650, easing: "cubic-bezier(.2,.8,.2,1)" });
  }

  // Keep the guide inside native modals and place it in the issue permit's flow instead of over its fields.
  function host() {
    const form = doc.querySelector(".ccity-is[role=dialog][aria-modal=true]:not([hidden])");
    const activeModal = doc.activeElement?.closest?.("dialog[open]:modal");
    if (activeModal) return activeModal;
    if (form?.contains(doc.activeElement)) return form;
    for (let i = modals.length; i--;) {
      const dialog = modals[i];
      if (dialog.isConnected && dialog.open) return dialog;
      modals.splice(i, 1);
    }
    return form ?? doc.body;
  }
  function attach() {
    if (!visible) return;
    const target = host();
    const dialogFlow = target.matches(".ccity-is[role=dialog]");
    if (dialogFlow) {
      if (el.matches(":popover-open")) el.hidePopover();
      el.removeAttribute("popover");
    } else if (!el.hasAttribute("popover")) el.setAttribute("popover", "manual");
    if (el.parentElement !== target) {
      const focused = el.contains(doc.activeElement) ? /** @type {HTMLElement} */ (doc.activeElement) : null;
      const form = target.matches(".ccity-is[role=dialog]") && target.querySelector(".ccity-is-form");
      target.insertBefore(el, form || null);
      focused?.focus({ preventScroll: true });
    }
    layout();
    if (!dialogFlow && !el.matches(":popover-open")) {
      el.showPopover();
      layout();
    }
  }
  const observer = new win.MutationObserver(records => {
    for (const { target } of records) {
      if (!(target instanceof win.HTMLDialogElement)) continue;
      const at = modals.indexOf(target);
      if (at >= 0) modals.splice(at, 1);
      if (target.open && target.matches(":modal")) modals.push(target);
    }
    // Re-showing the popover lifts Mona above a dialog that opened after her.
    if (visible) {
      if (el.parentElement !== host() && el.matches(":popover-open")) el.hidePopover();
      attach();
    }
  });
  observer.observe(doc.documentElement, { attributes: true, attributeFilter: ["open", "hidden"], subtree: true });

  function startDrag(e) {
    if (el.hasAttribute("data-anchored")) return;
    if (drag || e.button !== 0 || !e.isPrimary) return;
    if (e.target.closest("button,a") && !face.contains(e.target)) return;
    suppressClick = false;
    const rect = el.getBoundingClientRect();
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, left: e.clientX - rect.left, top: e.clientY - rect.top, moved: false,
      face: face.contains(e.target) };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function moveDrag(e) {
    if (drag?.id !== e.pointerId) return;
    if (!drag.moved) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
      drag.moved = true;
      el.classList.add("mona-dragging");
    }
    const { width, height } = el.getBoundingClientRect();
    const left = Math.max(0, Math.min(e.clientX - drag.left, win.innerWidth - width));
    const top = Math.max(0, Math.min(e.clientY - drag.top, win.innerHeight - height));
    Object.assign(el.style, { left: `${left}px`, top: `${top}px`, right: "auto", bottom: "auto" });
    el.dataset.corner = `${top + height / 2 < win.innerHeight / 2 ? "top" : "bottom"}-${left + width / 2 < win.innerWidth / 2 ? "left" : "right"}`;
  }
  // Remember the drop as an offset from the nearest corner, so the bubble grows away from that corner.
  function endDrag(e) {
    if (drag?.id !== e.pointerId) return;
    const ended = drag;
    drag = null;
    el.classList.remove("mona-dragging");
    if (!ended.moved) return;
    suppressClick = ended.face;
    const rect = el.getBoundingClientRect(), c = el.dataset.corner, [v, side] = c.split("-");
    place = {
      corner: c,
      x: side === "left" ? rect.left : win.innerWidth - rect.right,
      y: v === "top" ? rect.top : win.innerHeight - rect.bottom,
    };
    layout();
    rest();
  }
  for (const handle of [face, head]) {
    handle.addEventListener("pointerdown", startDrag);
    handle.addEventListener("pointermove", moveDrag);
    handle.addEventListener("pointerup", endDrag);
    handle.addEventListener("lostpointercapture", endDrag);
  }
  face.addEventListener("click", () => {
    if (suppressClick) { suppressClick = false; return; }
    setState(state === "collapsed" ? "open" : "collapsed");
  });
  hideButton.addEventListener("click", () => setState("collapsed"));
  // Tapping the conversation finishes what Mona is saying, for players who read faster than she talks.
  log.addEventListener("click", () => {
    for (const item of queue) item.start = -Infinity;
    tick();
  });
  for (const type of ["pointerenter", "pointerdown", "focusin", "keydown"]) el.addEventListener(type, () => { if (!queue.length) rest(); });
  win.addEventListener("resize", layout);
  mobile.addEventListener("change", layout);
  new win.ResizeObserver(layout).observe(el);

  return {
    el,
    get state() { return state; },
    /** Start a lesson attempt in a new world. The player's chosen position survives between lessons. */
    start(next, position = null) {
      offStep?.();
      win.cancelAnimationFrame(frame);
      world = next;
      anchor = position;
      onTown = null;
      offStep = world.onStep(tick);
      queue.length = 0;
      el.toggleAttribute("data-speaking", false);
      log.replaceChildren();
      step = null;
      lastSaid = told = "";
      lastAt = requested = null;
      visible = true;
      state = "";
      setState("open");
      attach();
      const updatePosition = () => {
        if (!visible) return;
        layout();
        frame = win.requestAnimationFrame(updatePosition);
      };
      if (anchor) frame = win.requestAnimationFrame(updatePosition);
    },
    stop() {
      offStep?.();
      win.cancelAnimationFrame(frame);
      offStep = world = null;
      anchor = onTown = null;
      visible = false;
      el.removeAttribute("data-anchored");
      el.removeAttribute("data-dialog-flow");
      if (el.matches(":popover-open")) el.hidePopover();
      el.setAttribute("popover", "manual");
      doc.body.append(el);
    },
    /** @param {MonaStep} next */
    show(next) {
      const changed = next.key !== step?.key;
      step = next;
      progress.textContent = next.progress;
      heading.textContent = next.heading;
      el.classList.toggle("complete", !!next.complete);
      // A step moves Mona only when it asks for a new spot, so a player's drag survives the steps in between.
      if (changed && next.at && next.at !== lastAt) moveTo(next.at);
      if (changed) lastAt = next.at;
      if (next.say && next.say !== lastSaid) {
        lastSaid = next.say;
        say([{ p: next.say }]);
      }
      if (changed && state === "expanded") setState("open");
      else if (state === "expanded") tell();
      renderActions();
      layout();
    },
    /** Open the bubble with the current step's full instructions. */
    expand() {
      if (!step?.details) return false;
      if (state === "expanded") tell();
      else setState("expanded");
      return true;
    },
    collapse() {
      if (state !== "collapsed") setState("collapsed");
    },
    viewTown(callback) {
      onTown = callback;
      renderActions();
      layout();
    },
    tick,
  };
}
