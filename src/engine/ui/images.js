import { OCTICONS, octiconSvg } from "../octicons.js";
import { clamp } from "../util.js";

// Repository text must not initiate requests to arbitrary hosts or local API routes.
function imageSource(url) {
  if (/^\/engine\/assets\/(?:[\w-]+\/)*[\w-]+\.(?:png|jpe?g|webp|gif)$/i.test(url)) return url;
  if (/^https:\/\/(?:github\.com\/user-attachments\/assets\/|(?:raw|user-images|private-user-images)\.githubusercontent\.com\/)/i.test(url)) return url;
  const blob = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/blob\/(.+)$/i.exec(url);
  return blob && `https://raw.githubusercontent.com/${blob[1]}/${blob[2]}`;
}

export function imageParts(text, plain = value => value) {
  const parts = [];
  let offset = 0;
  for (const match of text.matchAll(/`[^`\n]+`|!\[([^\]\n]*)\]\(([^\s<>()\\]+)(?:[ \t]+"([^"\n]*)")?\)/g)) {
    const [source, alt, url, title] = match;
    if (!url) continue;
    const src = imageSource(url);
    if (!src) continue;
    if (offset < match.index) parts.push(plain(text.slice(offset, match.index)));
    parts.push({ src, alt: alt.trim(), caption: title?.trim() || alt.trim() || "Image" });
    offset = match.index + source.length;
  }
  if (offset < text.length) parts.push(plain(text.slice(offset)));
  return parts.flat();
}

export function imagePreview(h, { src, alt, caption }) {
  const attrs = { alt, referrerPolicy: "no-referrer", src };
  const image = h("img", { loading: "lazy", ...attrs });
  const card = h("button", { type: "button", class: "ccity-image", "aria-haspopup": "dialog",
    "aria-label": `View full image: ${caption}` }, image, h("span", {}, caption));
  image.onerror = () => card.replaceWith(`${caption} (image unavailable)`);
  card.onclick = () => openImage(h, card, h("img", attrs), caption);
  return card;
}

async function png(h, image) {
  // Keep display independent of whether the remote host allows reading pixels.
  const source = image.getAttribute("src").startsWith("/") ? image :
    h("img", { crossOrigin: "anonymous", referrerPolicy: "no-referrer", src: image.src });
  await source.decode();
  const canvas = h("canvas", { width: source.naturalWidth, height: source.naturalHeight });
  canvas.getContext("2d").drawImage(source, 0, 0);
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Image conversion failed"))));
}

function openImage(h, card, image, caption) {
  const doc = card.ownerDocument, win = doc.defaultView, nav = win.navigator;
  const status = h("span", { role: "status" });
  const stage = h("div", { class: "ccity-image-stage", tabIndex: 0 }, image);
  const button = (label, content, onclick) => h("button", { type: "button", title: label, "aria-label": label, onclick }, content);
  const icon = paths => octiconSvg(doc, paths, "currentColor");
  const action = (label, paths, run) => button(label, icon(paths), async () => {
    status.textContent = "";
    try {
      status.textContent = await run();
    } catch (error) {
      if (error.name !== "AbortError") status.textContent = `${label} failed. ${error.message}`;
    }
  });
  const copy = action("Copy image", OCTICONS.copy, async () => {
    if (!nav.clipboard?.write || !win.ClipboardItem) return "Image copying is unavailable in this browser.";
    await nav.clipboard.write([new win.ClipboardItem({ "image/png": png(h, image) })]);
    return "Image copied";
  });
  const share = action("Share image", ["M11 16V5.8L7.7 9.1 6.3 7.7 12 2l5.7 5.7-1.4 1.4L13 5.8V16ZM3 12h2v8h14v-8h2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"], async () => {
    if (nav.share) {
      const data = { title: caption, url: image.src };
      if (nav.canShare) {
        try {
          const files = [new win.File([await png(h, image)], "image.png", { type: "image/png" })];
          if (nav.canShare({ files })) {
            await nav.share({ title: caption, files });
            return "";
          }
        } catch (error) {
          if (error.name !== "EncodingError") throw error;
          status.textContent = "Could not read image data. Sharing the link instead.";
        }
      }
      await nav.share(data);
      return "";
    }
    if (!nav.clipboard?.writeText) return "Sharing is unavailable in this browser.";
    await nav.clipboard.writeText(image.src);
    return "Image link copied";
  });
  const download = action("Download image", ["M11 2h2v10.2l3.3-3.3 1.4 1.4L12 16l-5.7-5.7 1.4-1.4 3.3 3.3ZM3 15h2v5h14v-5h2v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"], async () => {
    const href = URL.createObjectURL(await png(h, image));
    h("a", { href, download: "image.png" }).click();
    win.setTimeout(() => URL.revokeObjectURL(href), 1000);
    return "Download started";
  });
  const close = button("Close", icon(OCTICONS.x), () => dialog.close());
  const out = button("Zoom out", "\u2212", () => zoom(scale / 1.25));
  const reset = button("Fit image", "100%", () => zoom());
  const plus = button("Zoom in", icon(OCTICONS.plus), () => zoom(scale * 1.25));
  const dialog = h("dialog", { class: "ccity-image-view", "aria-label": caption },
    h("div", { class: "ccity-image-actions" }, copy, share, download, close), stage,
    h("div", { class: "ccity-image-zoom" }, out, reset, plus), status);
  let scale = 1, fitting = true;
  function zoom(value = null, pointer = null) {
    if (!image.naturalWidth) return;
    const fit = Math.min(1, stage.clientWidth / image.naturalWidth, stage.clientHeight / image.naturalHeight);
    const min = Math.min(fit, 0.1);
    fitting = value === null;
    scale = fitting ? fit : clamp(value, min, 8);
    const bounds = stage.getBoundingClientRect(), before = image.getBoundingClientRect();
    const x = pointer?.clientX ?? bounds.left + stage.clientWidth / 2;
    const y = pointer?.clientY ?? bounds.top + stage.clientHeight / 2;
    const u = clamp((x - before.left) / before.width, 0, 1);
    const v = clamp((y - before.top) / before.height, 0, 1);
    image.style.width = `${image.naturalWidth * scale}px`;
    const after = image.getBoundingClientRect();
    stage.scrollLeft += after.left + u * after.width - x;
    stage.scrollTop += after.top + v * after.height - y;
    image.classList.toggle("pannable", stage.scrollWidth > stage.clientWidth || stage.scrollHeight > stage.clientHeight);
    reset.textContent = `${Math.round(scale * 100)}%`;
    out.disabled = scale <= min;
    plus.disabled = scale >= 8;
  }
  image.onload = () => zoom();
  stage.addEventListener("wheel", event => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    zoom(scale * Math.exp(-clamp(event.deltaY, -120, 120) * 0.0025), event);
  }, { passive: false });
  image.draggable = false;
  image.onpointerdown = event => {
    if (event.pointerType !== "mouse" || event.button !== 0 || !image.classList.contains("pannable")) return;
    image.setPointerCapture(event.pointerId);
    const x = stage.scrollLeft + event.clientX, y = stage.scrollTop + event.clientY;
    image.onpointermove = move => {
      stage.scrollLeft = x - move.clientX;
      stage.scrollTop = y - move.clientY;
    };
  };
  image.onlostpointercapture = () => { image.onpointermove = null; };
  stage.onclick = event => { if (event.target === stage) dialog.close(); };
  dialog.onkeydown = event => {
    event.stopPropagation();
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === "+" || event.key === "=") plus.click();
    if (event.key === "-") out.click();
    if (event.key === "0") reset.click();
  };
  const resize = new win.ResizeObserver(() => zoom(fitting ? null : scale));
  dialog.onclose = () => { resize.disconnect(); dialog.remove(); };
  card.closest(".ccity").append(dialog);
  dialog.showModal();
  close.focus();
  resize.observe(stage);
}

export function withImages(h, text) {
  return imageParts(text).map(part => typeof part === "string" ? part : imagePreview(h, part));
}
