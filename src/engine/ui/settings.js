import { elements } from "../dom.js";

const storageKey = "repotown-language";

export function createSettings(dialog, game, apply) {
  const h = elements(dialog.ownerDocument);
  let preference = "";
  try { preference = localStorage.getItem(storageKey) || ""; }
  catch { console.warn("Language preference unavailable in this browser."); }

  const general = h("div", { class: "setting-list" });
  const creative = h("div", { class: "setting-list" });
  const title = h("h3", { id: "preferences-title" });
  const heading = h("h3", { id: "features-title" });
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
  dialog.append(
    h("section", { "aria-labelledby": title.id }, title, general),
    h("section", { id: "feature-settings", "aria-labelledby": heading.id, hidden: !game }, heading, restart, creative, form),
    h("form", { class: "actions", method: "dialog" }, done),
  );

  const language = h("select", { id: "language" });
  const toggle = () => h("button", { type: "button", class: "switch" }, h("span"), h("i"));
  const soundToggle = toggle();
  soundToggle.id = "sound-toggle";
  const rows = new Map();
  function row(key, input, volume = false) {
    const label = h("strong"), hint = h("small");
    const el = h(input.tagName === "BUTTON" ? "div" : "label",
      { class: volume ? "setting volume" : "setting", "data-setting": key }, h("span", {}, label, hint));
    if (volume) el.append(h("output"), h("span", { class: "blocks", "aria-hidden": "true" },
      Array.from({ length: 10 }, (_, i) => h("i", { "--level": `${40 + i * 6.5}%` }))));
    el.append(input);
    rows.set(key, { el, input, label, hint });
  }
  row("language", language);
  row("sound", soundToggle);
  for (const name of ["music", "effects"]) {
    row(name, h("input", { type: "range", name, min: 0, max: 100, step: 10, value: 100 }), true);
  }
  row("townHall", hall);
  for (const key of Object.keys(features)) {
    const button = toggle();
    button.dataset.feature = key;
    row(`feature.${key}`, button);
    button.onclick = () => { features[key] = !features[key]; render(); };
  }

  let viewer;
  const defaults = new WeakMap();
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
    title.textContent = t("settings.general");
    done.textContent = t("settings.done");
    submit.textContent = t("settings.apply");
    for (const option of hall.options) option.textContent = t(`settings.${option.value || "auto"}`);
    const index = new Map([[general, 0], [creative, 0]]);
    function place(parent, key, text, note, pressed = null) {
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
      const i = index.get(parent);
      if (parent.children[i] !== el) parent.insertBefore(el, parent.children[i] ?? null);
      index.set(parent, i + 1);
    }
    const focused = dialog.ownerDocument.activeElement;
    soundToggle.disabled = !sound;
    for (const { control, label, hint } of ui.settings(facts)) {
      if (control === "features") {
        heading.textContent = label;
        restart.textContent = [hint, t("settings.restart")].filter(Boolean).join(". ");
        for (const [key, on] of Object.entries(features)) place(creative, `feature.${key}`, t(`settings.feature.${key}`), null, on);
      } else if (control === "townHall") {
        place(creative, control, label, hint);
      } else {
        place(general, control, label, hint, control === "sound" ? facts.soundEnabled : null);
      }
    }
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
    if (!defaults.has(town)) defaults.set(town, town.ui.locale);
    town.ui.setLocale(town.ui.locales.includes(preference) ? preference : defaults.get(town));
    viewer = town;
    town.setCommand("settings", {
      run() { viewer = town; refresh(); dialog.showModal(); },
      refresh() { if (viewer === town && dialog.open) refresh(); },
    });
    refresh();
  };
}
