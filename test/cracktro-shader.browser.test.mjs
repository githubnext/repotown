import assert from "node:assert/strict";
import { cityTest } from "./city-browser.mjs";

cityTest("slide shaders draw a capturable frame and leave the fallback in place", async ({ evaluate }) => {
  const result = await evaluate(async w => {
    const { loadShaderLayer } = await import(`${w.location.origin}/cracktro/shaders.js`);
    const host = w.document.createElement("div"), fallback = w.document.createElement("p");
    fallback.textContent = "The queue is full";
    host.style.cssText = "position:relative;width:2048px;height:128px";
    host.append(fallback);
    w.document.body.append(host);
    const fragment = `
      precision mediump float;
      uniform vec2 u_resolution;
      uniform float u_time;
      uniform vec2 u_tint;
      void main() {
        if (u_time > 0.75) discard;
        gl_FragColor = vec4(u_tint.x, u_time, u_resolution.x / 1024.0, u_tint.y);
      }
    `;
    const fetch = w.fetch;
    const getContext = w.HTMLCanvasElement.prototype.getContext;
    const shaderUrl = "/cracktro/test.frag";
    let layer;
    try {
      w.fetch = async () => new Response(fragment);
      layer = await loadShaderLayer(host, shaderUrl);
      if (!layer) throw new Error("Chrome did not provide WebGL");
      layer.draw(0.5, { u_tint: [0.25, 1] });
      const canvas = host.querySelector("canvas");
      const bitmap = await w.createImageBitmap(await new Promise(resolve => canvas.toBlob(resolve)));
      const snapshot = w.document.createElement("canvas").getContext("2d");
      snapshot.drawImage(bitmap, 0, 0);
      const color = [...snapshot.getImageData(0, 0, 1, 1).data];
      bitmap.close();
      const size = [canvas.width, canvas.height];
      layer.draw(1);
      snapshot.clearRect(0, 0, 1, 1);
      snapshot.drawImage(canvas, 0, 0);
      const cleared = [...snapshot.getImageData(0, 0, 1, 1).data];
      layer.dispose();

      w.fetch = async () => new Response("not a shader");
      let compileError;
      try { await loadShaderLayer(host, shaderUrl); }
      catch (error) { compileError = error.message; }

      w.fetch = async () => new Response(fragment);
      w.HTMLCanvasElement.prototype.getContext = function (type, options) {
        return type === "webgl" ? null : getContext.call(this, type, options);
      };
      return {
        color, cleared, size, compileError,
        unavailable: await loadShaderLayer(host, shaderUrl) === null,
        children: [...host.children].map(element => element.textContent),
      };
    } finally {
      layer?.dispose();
      w.fetch = fetch;
      w.HTMLCanvasElement.prototype.getContext = getContext;
      host.remove();
    }
  });
  assert.deepEqual(result.color, [64, 128, 255, 255]);
  assert.deepEqual(result.cleared, [0, 0, 0, 0]);
  assert.deepEqual(result.size, [1024, 64]);
  assert.match(result.compileError, /Slide shader \/cracktro\/test\.frag/);
  assert.equal(result.unavailable, true);
  assert.deepEqual(result.children, ["The queue is full"]);
});
