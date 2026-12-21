import { elements } from "../dom.js";
import { OCTICONS, octiconSvg } from "../octicons.js";
import { gamePdf } from "./game-pdf.js";
import { gameModels } from "./game-models.js";

const storageKey = "repotown-language";
const lightingKey = "repotown-lighting";
const issueLabelsKey = "repotown-issue-labels";
const economyCoinsKey = "repotown-economy-coins";
const keyboardHintsKey = "repotown-keyboard-hints";
const keyboardCursorKey = "repotown-keyboard-cursor";
const featureGroups = [
  { id: "town", icon: OCTICONS.globe, keys: ["minimap", "islands", "motion", "sound"] },
  { id: "work", icon: OCTICONS["git-pull-request"], keys: ["issues", "pulls", "features", "queues", "people", "npcEditor", "links"] },
  { id: "delivery", icon: OCTICONS.rocket, keys: ["runs", "editor", "dependencies", "codeScanning", "advisories", "secrets", "deployments", "releases"] },
  { id: "agents", icon: OCTICONS.cpu, keys: ["agents", "sessions", "memories", "clover", "economy"] },
];

/**
 * @param {{ keyboardHints?: (shown: boolean) => void }} [options] Pages that phrase instructions
 *   with keyboard shortcuts pass `keyboardHints` to offer the off-by-default switch.
 */
export function createSettings(dialog, game, apply, options = {}) {
  const { keyboardHints } = options;
  const h = elements(dialog.ownerDocument);
  let preference = "";
  try { preference = localStorage.getItem(storageKey) || ""; }
  catch { console.warn("Language preference unavailable in this browser."); }

  const search = h("input", { type: "search" });
  const tabs = h("div", { class: "ccity-wf-tabs", role: "tablist", "aria-labelledby": "settings-title" });
  const list = h("div", { class: "setting-list" });
  const empty = h("p", { role: "status" });
  const panel = h("section", { id: "settings-panel" }, list, empty);
  let active = "general";
  function category(id, icon) {
    const tab = h("button", { type: "button", role: "tab", id: `settings-tab-${id}`, "data-tab": id,
      "aria-controls": panel.id }, octiconSvg(dialog.ownerDocument, icon, "currentColor"), h("span"));
    tab.onclick = () => { active = id; panel.scrollTop = 0; filter(); };
    tabs.append(tab);
    return tab;
  }
  tabs.onkeydown = event => {
    const buttons = [...tabs.children], i = buttons.indexOf(event.target);
    const last = buttons.length - 1;
    const next = { ArrowLeft: (i + last) % buttons.length, ArrowRight: (i + 1) % buttons.length,
      Home: 0, End: last }[event.key];
    if (next == null) return;
    event.preventDefault();
    buttons[next].click();
    buttons[next].focus();
  };
  const restart = h("p");
  const submit = h("button", { type: "submit" });
  const done = h("button");
  const features = { ...game?.features };
  const hall = h("select", { id: "town-hall" }, ["", "village", "city", "capital"].map(value => h("option", { value })));
  hall.value = game?.map?.townHall ?? "";
  const form = h("form", { class: "actions" }, submit);
  form.onsubmit = event => {
    event.preventDefault();
    if (game) apply(features, hall.value);
  };
  const heading = h("strong");
  const actions = h("div", { id: "feature-settings" }, h("div", {}, heading, restart), form);
  panel.append(actions);
  dialog.append(
    search, tabs, panel,
    h("form", { class: "actions", method: "dialog" }, done),
  );

  const language = h("select", { id: "language" });
  const lighting = h("div", { id: "lighting", role: "radiogroup", "aria-labelledby": "lighting-label" });
  const icons = { day: OCTICONS.sun, solar: OCTICONS.sync, night: OCTICONS.moon };
  let lightingMode = "solar";
  try {
    const saved = localStorage.getItem(lightingKey);
    if (saved && Object.hasOwn(icons, saved)) lightingMode = saved;
  }
  catch { console.warn("Lighting preference unavailable in this browser."); }
  const modeLabels = new Map();
  for (const [value, icon] of Object.entries(icons)) {
    const mode = h("input", { type: "radio", name: "lighting", value, checked: value === lightingMode });
    const text = h("span");
    modeLabels.set(value, text);
    const iconBox = h("span", { class: "lighting-icon-box", "aria-hidden": "true" },
      octiconSvg(dialog.ownerDocument, icon, "currentColor"));
    lighting.append(h("label", {}, mode, iconBox, text));
  }
  const toggle = () => h("button", { type: "button", class: "switch" }, h("span"), h("i"));
  const issueLabelsToggle = toggle();
  const economyCoinsToggle = toggle();
  let showEconomyCoins = false;
  try { showEconomyCoins = localStorage.getItem(economyCoinsKey) === "shown"; }
  catch { console.warn("Economy coin preference unavailable in this browser."); }
  let showIssueLabels = true;
  try { showIssueLabels = localStorage.getItem(issueLabelsKey) !== "hidden"; }
  catch { console.warn("Issue label preference unavailable in this browser."); }
  const keyboardHintsToggle = toggle();
  let showKeyboardHints = false;
  try { showKeyboardHints = localStorage.getItem(keyboardHintsKey) === "shown"; }
  catch { console.warn("Keyboard hint preference unavailable in this browser."); }
  keyboardHints?.(showKeyboardHints);
  const keyboardCursorToggle = toggle();
  let keyboardCursor = false;
  try { keyboardCursor = localStorage.getItem(keyboardCursorKey) === "shown"; }
  catch { console.warn("Keyboard cursor preference unavailable in this browser."); }
  const soundToggle = toggle();
  soundToggle.id = "sound-toggle";
  const rows = new Map();
  function row(tab, key, input, volume = false) {
    const label = h("strong"), hint = h("small");
    const el = h(input.matches("button, [role=radiogroup]") ? "div" : "label",
      { class: volume ? "setting volume" : "setting", "data-setting": key, "data-category": tab.dataset.tab }, h("span", {}, label, hint));
    if (volume) el.append(h("output"), h("span", { class: "blocks", "aria-hidden": "true" },
      Array.from({ length: 10 }, (_, i) => h("i", { "--level": `${40 + i * 6.5}%` }))));
    el.append(input);
    rows.set(key, { tab, el, input, label, hint });
  }
  const general = category("general", OCTICONS.gear);
  row(general, "language", language);
  const polling = h("select", { id: "polling" });
  const pollingError = h("small", { role: "alert" });
  row(general, "polling", polling);
  rows.get("polling").el.firstChild.append(pollingError);
  let unsubscribePolling;
  dialog.addEventListener("close", () => unsubscribePolling?.());
  polling.onchange = async () => {
    const live = viewer.live, value = Number(polling.value);
    polling.disabled = true;
    pollingError.textContent = "";
    try { await live.setPolling(value !== 0, value || live.polling.interval); }
    catch (e) { pollingError.textContent = e.message; }
    finally { polling.disabled = false; render(); }
  };
  row(general, "lighting", lighting);
  rows.get("lighting").label.id = "lighting-label";
  row(general, "issueLabels", issueLabelsToggle);
  row(general, "economyCoins", economyCoinsToggle);
  if (keyboardHints) row(general, "keyboardHints", keyboardHintsToggle);
  row(general, "keyboardCursor", keyboardCursorToggle);
  const audio = category("audio", OCTICONS.unmute);
  row(audio, "sound", soundToggle);
  for (const name of ["music", "effects"]) {
    row(audio, name, h("input", { type: "range", name, min: 0, max: 100, step: 10, value: 100 }), true);
  }
  if (game) for (const { id, icon, keys } of featureGroups) {
    const tab = category(id, icon);
    if (id === "town") row(tab, "townHall", hall);
    for (const key of keys) {
      const button = toggle();
      button.dataset.feature = key;
      row(tab, `feature.${key}`, button);
      button.onclick = () => { features[key] = !features[key]; render(); };
    }
  }

  const physical = category("physical", OCTICONS.package);
  const downloads = ["board", "cards", "models"];
  const status = h("small", { role: "status" });
  panel.append(status);
  let snapshot, busy = false;
  dialog.addEventListener("close", () => { snapshot = null; });
  for (const key of downloads) {
    const button = h("button", { type: "button" });
    row(physical, key, button);
    button.onclick = async () => {
      if (busy) return;
      busy = true;
      for (const id of downloads) rows.get(id).input.disabled = true;
      const t = viewer.ui.message;
      status.textContent = t("settings.preparing");
      try {
        snapshot ??= viewer.physicalGame();
        const file = key === "models" ? await gameModels(snapshot) : await gamePdf(dialog.ownerDocument, snapshot, key, t);
        const href = URL.createObjectURL(file);
        const download = `repotown-${key}.${key === "models" ? "zip" : "pdf"}`;
        h("a", { href, download }).click();
        setTimeout(() => URL.revokeObjectURL(href), 30000);
        status.textContent = `${download} · ${t("settings.snapshot")}`;
      } catch (error) {
        status.textContent = `${t("settings.exportFailed")} ${error.message}`;
      } finally {
        busy = false;
        for (const id of downloads) rows.get(id).input.disabled = false;
      }
    };
  }

  let viewer;
  const defaults = new WeakMap();
  function filter() {
    const query = search.value.trim().toLowerCase();
    tabs.hidden = !!query;
    panel.setAttribute("role", query ? "region" : "tabpanel");
    panel.setAttribute("aria-labelledby", query ? "settings-title" : `settings-tab-${active}`);
    let matches = 0;
    actions.hidden = true;
    for (const tab of tabs.children) {
      const selected = tab.dataset.tab === active;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
    }
    for (const { tab, el, label, hint, input } of rows.values()) {
      if (!el.parentNode) continue;
      const creative = input === hall || input.hasAttribute("data-feature");
      el.hidden = query ? ![tab.textContent, label.textContent, hint.textContent, creative ? heading.textContent : "",
        tab === physical ? input.textContent : ""]
        .some(text => text.toLowerCase().includes(query)) : tab.dataset.tab !== active;
      if (!el.hidden) {
        matches++;
        if (creative) actions.hidden = false;
      }
    }
    list.hidden = !matches;
    empty.hidden = !!matches;
    status.hidden = downloads.every(key => rows.get(key).el.hidden);
  }
  search.oninput = () => { panel.scrollTop = 0; filter(); };
  function render() {
    const { sound, ui } = viewer, t = ui.message;
    const facts = {
      language: ui.locale, soundAvailable: !!sound, soundEnabled: !!sound && !sound.muted,
      musicVolume: Math.round((sound?.volume.music ?? 1) * 100),
      effectsVolume: Math.round((sound?.volume.effects ?? 1) * 100),
      townHall: hall.value || "auto", enabledFeatures: Object.values(features).filter(Boolean).length,
    };
    dialog.lang = viewer.el.lang;
    dialog.querySelector("h2").textContent = t("settings.title");
    dialog.querySelector(".close").setAttribute("aria-label", t("settings.close"));
    search.placeholder = t("settings.search");
    search.setAttribute("aria-label", search.placeholder);
    empty.textContent = t("settings.empty");
    for (const tab of tabs.children) tab.lastChild.textContent = t(`settings.${tab.dataset.tab}`);
    done.textContent = t("settings.done");
    submit.textContent = t("settings.apply");
    for (const option of hall.options) option.textContent = t(`settings.${option.value || "auto"}`);
    for (const [value, text] of modeLabels) text.textContent = t(`settings.lighting.${value}`);
    let index = 0;
    function place(key, text, note, pressed = null) {
      const { el, input, label, hint } = rows.get(key);
      label.textContent = text;
      hint.textContent = note ?? "";
      hint.hidden = note == null || note === "";
      hint.id = `settings-hint-${key}`;
      if (hint.hidden) input.removeAttribute("aria-describedby");
      else input.setAttribute("aria-describedby", hint.id);
      input.setAttribute("aria-label", text);
      if (pressed !== null) {
        input.setAttribute("aria-pressed", String(pressed));
        input.firstChild.textContent = t(input.disabled ? "settings.unavailable" : pressed ? "settings.on" : "settings.off");
      }
      if (list.children[index] !== el) list.insertBefore(el, list.children[index] ?? null);
      index++;
    }
    const focused = dialog.ownerDocument.activeElement;
    soundToggle.disabled = !sound;
    for (const { control, label, hint } of ui.settings(facts)) {
      if (control === "features") {
        if (!game) continue;
        heading.textContent = label;
        restart.textContent = [hint, t("settings.restart")].filter(Boolean).join(". ");
        for (const { keys } of featureGroups) {
          for (const key of keys) place(`feature.${key}`, t(`settings.feature.${key}`), null, features[key]);
        }
      } else if (control === "townHall") {
        if (game) place(control, label, hint);
      } else if (control === "economyCoins") {
        place(control, label, hint, showEconomyCoins);
      } else if (control === "issueLabels") {
        place(control, label, hint, showIssueLabels);
      } else if (control === "polling") {
        const settings = viewer.live?.polling;
        if (!settings) { rows.get(control).el.remove(); continue; }
        const intervals = new Set([5000, 15000, 30000, 60000, 120000, 300000, 600000, 1800000, 3600000, settings.interval]);
        const seconds = new Intl.NumberFormat(ui.locale, { style: "unit", unit: "second" });
        const minutes = new Intl.NumberFormat(ui.locale, { style: "unit", unit: "minute" });
        polling.replaceChildren(h("option", { value: "0" }, t("settings.off")),
          ...[...intervals].sort((a, b) => a - b).map(value => h("option", { value },
            value % 60000 ? seconds.format(value / 1000) : minutes.format(value / 60000))));
        polling.value = String(settings.enabled ? settings.interval : 0);
        place(control, label, hint);
      } else if (control === "keyboardHints") {
        if (keyboardHints) place(control, label, hint, showKeyboardHints);
      } else if (control === "keyboardCursor") {
        place(control, label, hint, keyboardCursor);
      } else {
        place(control, label, hint, control === "sound" ? facts.soundEnabled : null);
      }
    }
    for (const key of downloads) {
      const { input } = rows.get(key);
      const label = t(`settings.${key}`);
      input.textContent = key === "models" ? "ZIP" : "PDF";
      place(key, label, t(`settings.${key}Hint`));
      input.setAttribute("aria-label", `${label} (${input.textContent})`);
    }
    filter();
    if (dialog.contains(focused) && focused !== dialog.ownerDocument.activeElement) focused.focus({ preventScroll: true });
    for (const name of ["music", "effects"]) {
      const { input, el } = rows.get(name), value = facts[`${name}Volume`];
      input.disabled = !sound;
      input.value = String(value);
      const text = value ? `${value}%` : t("settings.off");
      el.querySelector("output").textContent = text;
      input.setAttribute("aria-valuetext", text);
      el.querySelectorAll(".blocks i").forEach((block, i) => block.classList.toggle("on", value >= (i + 1) * 10));
    }
  }
  function refresh() {
    const { ui } = viewer;
    const locales = ui.locales;
    const fallback = defaults.get(viewer);
    const name = tag => new Intl.DisplayNames([tag], { type: "language" }).of(tag);
    const automatic = locales.filter(tag => fallback === tag || fallback.startsWith(`${tag}-`))
      .sort((a, b) => b.length - a.length)[0] ?? "en";
    language.replaceChildren(h("option", { value: "" }, `${ui.message("settings.default")} (${name(automatic)})`),
      ...locales.map(tag => h("option", { value: tag, lang: tag }, name(tag))));
    language.value = locales.includes(ui.locale) && (ui.locale === preference || ui.locale !== fallback) ? ui.locale : "";
    render();
  }
  language.onchange = () => {
    preference = language.value;
    try {
      if (preference) localStorage.setItem(storageKey, preference);
      else localStorage.removeItem(storageKey);
    } catch { console.warn("Language preference cannot be saved in this browser."); }
    const next = preference || defaults.get(viewer);
    if (next !== viewer.ui.locale) viewer.ui.setLocale(next);
    else refresh();
  };
  hall.onchange = render;
  lighting.onchange = event => {
    lightingMode = event.target.value;
    viewer.setLighting(lightingMode);
    try { localStorage.setItem(lightingKey, lightingMode); }
    catch { console.warn("Lighting preference cannot be saved in this browser."); }
  };
  economyCoinsToggle.onclick = () => {
    showEconomyCoins = !showEconomyCoins;
    viewer.setEconomyCoins(showEconomyCoins);
    try {
      if (showEconomyCoins) localStorage.setItem(economyCoinsKey, "shown");
      else localStorage.removeItem(economyCoinsKey);
    } catch { console.warn("Economy coin preference cannot be saved in this browser."); }
    render();
  };
  issueLabelsToggle.onclick = () => {
    showIssueLabels = !showIssueLabels;
    viewer.setIssueLabelsVisible(showIssueLabels);
    try {
      if (showIssueLabels) localStorage.removeItem(issueLabelsKey);
      else localStorage.setItem(issueLabelsKey, "hidden");
    } catch { console.warn("Issue label preference cannot be saved in this browser."); }
    render();
  };
  keyboardHintsToggle.onclick = () => {
    showKeyboardHints = !showKeyboardHints;
    try {
      if (showKeyboardHints) localStorage.setItem(keyboardHintsKey, "shown");
      else localStorage.removeItem(keyboardHintsKey);
    } catch { console.warn("Keyboard hint preference cannot be saved in this browser."); }
    keyboardHints(showKeyboardHints);
    render();
  };
  keyboardCursorToggle.onclick = () => {
    keyboardCursor = !keyboardCursor;
    viewer.setKeyboardCursor(keyboardCursor);
    try {
      if (keyboardCursor) localStorage.setItem(keyboardCursorKey, "shown");
      else localStorage.removeItem(keyboardCursorKey);
    } catch { console.warn("Keyboard cursor preference cannot be saved in this browser."); }
    render();
  };
  soundToggle.onclick = () => viewer.setSound(viewer.sound.muted);
  for (const name of ["music", "effects"]) {
    const { input } = rows.get(name);
    input.oninput = () => {
      const value = Number(input.value) / 100;
      viewer.sound.setVolume({ [name]: value });
      if (value > 0 && viewer.sound.muted) viewer.setSound(true);
      else {
        if (name === "effects") viewer.sound.ui("select");
        render();
      }
    };
  }
  return town => {
    town.setLighting(lightingMode);
    town.setIssueLabelsVisible(showIssueLabels);
    town.setKeyboardCursor(keyboardCursor);
    town.setEconomyCoins(showEconomyCoins);
    if (!defaults.has(town)) defaults.set(town, town.ui.locale);
    town.ui.setLocale(town.ui.locales.includes(preference) ? preference : defaults.get(town));
    viewer = town;
    town.setCommand("settings", {
      run() {
        viewer = town;
        if (!busy) status.textContent = "";
        search.value = "";
        refresh();
        dialog.showModal();
        unsubscribePolling?.();
        if (town.live?.polling) unsubscribePolling = town.live.on(({ polling: settings }) => {
          if (!polling.disabled && polling.value !== String(settings.enabled ? settings.interval : 0)) render();
        });
      },
      refresh() { if (viewer === town && dialog.open) refresh(); },
    });
    refresh();
  };
}
