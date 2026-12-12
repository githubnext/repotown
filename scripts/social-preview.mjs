// Capture screenshots/social-preview.html as the repository's 1280x640 social preview.
// Upload the result in Settings → General → Social preview.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { findChrome, launch, serve } from "../src/runtime/browser.mjs";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const OUT = fileURLToPath(new URL("../screenshots/social-preview.png", import.meta.url));
const WIDTH = 1280, HEIGHT = 640, SCALE = 2;

const chrome = findChrome();
if (!chrome) throw new Error("No Chrome/Chromium found (set CHROME_PATH)");
const server = await serve(ROOT);
const browser = launch(chrome, []);
try {
  const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params) => browser.send(method, params, sessionId);
  const evaluate = async expression => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
    return result.value;
  };
  await send("Page.enable");
  await send("Network.enable");
  await send("Network.setBlockedURLs", { urls: ["https://avatars.githubusercontent.com/*"] });
  await send("Emulation.setDeviceMetricsOverride", { width: WIDTH, height: HEIGHT, deviceScaleFactor: SCALE, mobile: false });
  await send("Page.navigate", { url: `http://127.0.0.1:${server.address().port}/screenshots/social-preview.html` });
  const ready = await evaluate(`new Promise((done, fail) => {
    const start = Date.now();
    (function poll() {
      if (document.body?.dataset.ready) return done(document.body.dataset.ready);
      if (Date.now() - start > 30000) return fail(new Error("social-preview.html did not become ready"));
      setTimeout(poll, 200);
    })();
  })`);
  if (ready !== "mona-sans") console.warn("Mona Sans is not installed; the title uses a fallback font.");
  await new Promise(r => setTimeout(r, 500));
  const { data } = await send("Page.captureScreenshot", { format: "png" });
  // Supersample at SCALE, then downscale to GitHub's recommended size.
  const png = await evaluate(`(async () => {
    const img = new Image();
    img.src = "data:image/png;base64,${data}";
    await img.decode();
    const canvas = Object.assign(document.createElement("canvas"), { width: ${WIDTH}, height: ${HEIGHT} });
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, ${WIDTH}, ${HEIGHT});
    return canvas.toDataURL("image/png").split(",")[1];
  })()`);
  writeFileSync(OUT, Buffer.from(png, "base64"));
  console.log(`Wrote ${OUT}`);
} finally {
  browser.close();
  server.close();
}
