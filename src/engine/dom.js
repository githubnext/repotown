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

function appleKeyboard(win) {
  return /mac|iphone|ipad|ipod/i.test(win.navigator?.userAgentData?.platform || win.navigator?.platform || "");
}

export { appleKeyboard, elements };
