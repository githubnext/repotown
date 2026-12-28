import { relative } from "node:path";
import { spec } from "node:test/reporters";

/**
 * Spec output with a header per test file and a slowest-files summary.
 * @param {AsyncIterable<{ type: string, data?: any }>} source
 */
export default async function* fileSpecReporter(source) {
  const inner = new spec();
  /** @type {string[]} */
  const output = [];
  inner.on("data", (chunk) => output.push(String(chunk)));
  /** @type {Map<string, number>} */
  const durations = new Map();
  let current = "";
  for await (const event of source) {
    const data = event.data;
    const path = data?.entryFile ?? data?.file;
    if ((event.type === "test:pass" || event.type === "test:fail") && data.nesting === 0 && path) {
      const file = relative(process.cwd(), path);
      if (file !== current) {
        current = file;
        yield `\n\u25a0 ${file}\n`;
      }
    } else if (event.type === "test:summary" && path) {
      durations.set(relative(process.cwd(), path), data.duration_ms);
    }
    inner.write(event);
    await new Promise(setImmediate);
    yield* output.splice(0);
  }
  if (durations.size > 1) {
    yield "\n\u2139 test files by duration\n";
    for (const [file, ms] of [...durations].sort((a, b) => b[1] - a[1])) {
      yield `\u2139   ${(ms / 1000).toFixed(1).padStart(7)}s  ${file}\n`;
    }
  }
  inner.end();
  await new Promise((resolve) => inner.once("end", resolve).resume());
  yield* output.splice(0);
}
