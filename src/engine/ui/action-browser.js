export function matchesSearch(search, query) {
  return [search.heading, ...(search.aliases ?? [])].some(text => {
    const name = text.trim().toLowerCase();
    return name.startsWith(query) || name.includes(` ${query}`);
  });
}

export function actionBrowser(h, host, selection, buttons, searches, openSearch, navigate, openTiles) {
  const filter = h("input", { type: "search", class: "ccity-pick-filter", placeholder: "Filter actions and saved searches", "aria-label": "Filter actions and saved searches" });
  const close = h("button", { type: "button", onclick: dismiss }, "Close");
  const results = h("div", { class: "ccity-catalog-results" });
  const dialog = h("dialog", { class: "ccity-details ccity-catalog", "aria-label": "Actions and saved searches" },
    h("div", { class: "ccity-details-bar" }, "Actions and saved searches", close), filter, results);
  dialog.addEventListener("keydown", event => {
    event.stopPropagation();
    if (event.isComposing) return;
    const rows = [filter, ...results.querySelectorAll("button:enabled")];
    const index = rows.indexOf(event.target);
    if (index < 0) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      rows[(index + (event.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length].focus();
    }
  });
  let onChoose;
  dialog.addEventListener("cancel", () => navigate("closeBrowse", null));
  function dismiss() {
    dialog.close();
    navigate("closeBrowse", null);
  }
  function choose() {
    dismiss();
    onChoose?.();
  }
  function refresh() {
    if (!dialog.open) return;
    const focused = host.ownerDocument.activeElement;
    const query = filter.value.trim().toLowerCase();
    const item = selection();
    const actions = buttons(item, choose, query);
    const all = searches();
    const views = all.filter(({ search }) => matchesSearch(search, query)).map(({ search, count }) => {
      const duplicate = all.some(other => other.search !== search && other.search.heading.toLowerCase() === search.heading.toLowerCase());
      return h("button", { type: "button", disabled: !count, "data-search": search.id, onclick() {
        if (!dialog.open || !this.isConnected || !searches().some(row => row.search === search && row.count)) { refresh(); return; }
        choose();
        openSearch(search.id);
      } }, duplicate ? `${search.heading} (${search.id})` : search.heading,
      h("small", {}, `${count} ${count === 1 ? "match" : "matches"}`));
    });
    const tiles = "tile explorer".includes(query) ? [h("button", { type: "button", "data-control": "tileExplorer", onclick() {
      choose();
      openTiles();
    } }, "Tile explorer")] : [];
    results.replaceChildren(
      ...(tiles.length ? [h("h3", {}, "Explore"), ...tiles] : []),
      ...(item || !query ? [h("h3", {}, item ? `Actions for ${item.ref || item.label}` : "Select a town item to see actions")] : []),
      ...actions, ...(item && !actions.length ? [h("p", {}, "No matching actions")] : []),
      h("h3", {}, "Saved searches"), ...(views.length ? views : [h("p", {}, "No matching searches")]));
    if (focused?.dataset.action || focused?.dataset.search) {
      const next = [...actions, ...views].find(b => !b.disabled && b.dataset.action === focused.dataset.action && b.dataset.search === focused.dataset.search);
      (next ?? filter).focus({ preventScroll: true });
    }
  }
  filter.oninput = refresh;
  return {
    dialog,
    refresh,
    open(callback = null) {
      onChoose = callback;
      if (!dialog.isConnected) host.append(dialog);
      filter.value = "";
      dialog.showModal();
      navigate("browse", selection()?.id ?? null);
      refresh();
      filter.focus();
    },
  };
}
