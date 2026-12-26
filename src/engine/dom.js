function elements(doc) {
  return (tag, attrs = {}, ...children) => {
    const el = doc.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (key === "innerHTML" || key === "outerHTML") throw new TypeError("Pass DOM children instead of markup");
      if (key === "style" && typeof value === "object") {
        for (const [name, v] of Object.entries(value)) {
          if (name.startsWith("--")) el.style.setProperty(name, v);
          else el.style[name] = v;
        }
      } else if (key.startsWith("--")) el.style.setProperty(key, value);
      else if (key !== "class" && key in el) el[key] = value;
      else el.setAttribute(key, value);
    }
    el.append(...children.flat(Infinity).filter(child => child != null));
    return el;
  };
}

export function svgElements(doc) {
  return (tag, attributes = {}) => {
    const node = doc.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
    return node;
  };
}

function appleKeyboard(win) {
  return /mac|iphone|ipad|ipod/i.test(win.navigator?.userAgentData?.platform || win.navigator?.platform || "");
}

// Display names only. Keyboard events and aria-keyshortcuts use the standard key names.
function keyLabel(key, win = globalThis) {
  if (!appleKeyboard(win)) return key;
  return key.replace("Alt", "Option").replace("Enter", "Return").replace("Page Up/Down", "Fn+↑/Fn+↓");
}

export { appleKeyboard, elements, keyLabel };
