import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { formatControls, play } from "../scripts/playtest.mjs";
import { findChrome, launch, serve } from "../src/runtime/browser.mjs";
import { cityQuery, parseCLI, parseRecordCLI, inspectCity, startSession } from "../src/runtime/diagnose.mjs";
import { extractOpus, muxWebM, parseCaptions } from "../src/runtime/record.mjs";
import { onNewDocument, pageEvaluator } from "./city-browser.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const chrome = findChrome();

test("compact player output keeps groups, duplicate rows, state changes and messages", () => {
  const slot = { role: "button", name: "Slot", groups: ["Grid"], pressed: false };
  assert.equal(formatControls({
    removed: [slot, slot],
    added: [{ ...slot, pressed: true, focused: true }, { role: "alert", name: "Check\nrule" }],
  }), `-group ["Grid"]
-button "Slot" pressed:false
-button "Slot" pressed:false
+group ["Grid"]
+button "Slot" pressed:true focused:true
+group []
+alert "Check\\nrule"`);
});

test("diagnose CLI parses commands, arity and options without a browser", () => {
  assert.deepEqual(parseCLI(["--help"]), { help: true });
  const city = (...args) => {
    const parsed = parseCLI(["http://x/", "city", ...args]);
    assert.ok("args" in parsed);
    return parsed;
  };
  assert.deepEqual(city().args, []);
  assert.deepEqual(city("town", "fit", "bug", "#2").query, { what: "fit", fit: ["bug", "#2"] });
  assert.deepEqual(city("town", "screenshot", "fit=bug,#2").query.fit, ["bug", "#2"]);
  const sample = city("town", "tile", "kind=issue", "state=open", "--tile", "draft.json");
  assert.deepEqual([sample.query, sample.tileFile, sample.out], [{ what: "tile", kind: "issue", state: "open", limit: 40 }, "draft.json", "tile.png"]);
  assert.throws(() => city("town", "screenshot", "--tile", "draft.json"), /--tile/);
  const timed = city("town", "screenshot", "--game", "1.25");
  assert.deepEqual(timed.advance, { game: 1.25 });
  assert.ok(new URL(timed.url).searchParams.has("cityTime"));
  assert.ok(!new URL(timed.url).searchParams.has("diagnose"));
  assert.deepEqual(city("town", "state", "--wall", "0").advance, { wall: 0 });
  assert.throws(() => parseCLI(["http://x/", "city", "town", "state", "--wall", "1", "--game", "1"]), /either/);
  assert.throws(() => parseCLI(["http://x/", "city", "town", "state", "--game", "Infinity"]), /seconds/);
  assert.deepEqual(cityQuery(["town"], 40), { target: "town", query: null });
  assert.deepEqual(cityQuery(["town", "npc", "mona"], 40), { target: "town", query: { what: "npc", limit: 40, ref: "mona" } });
  assert.deepEqual(cityQuery(["town", "entities", "kind=pull", "state=open", "match=flaky test"], 5),
    { target: "town", query: { what: "entities", limit: 5, kind: "pull", state: "open", match: "flaky test" } });
  assert.deepEqual(city("town", "ui", "customOnly=true", "offset=50", "--limit", "25").query,
    { what: "ui", customOnly: true, offset: 50, limit: 25 });
  assert.throws(() => city("town", "ui", "customOnly=yes"), /customOnly/);
  assert.deepEqual(city("town", "repairs", "#2", "hidden=true").query, { what: "repairs", ref: "#2", hidden: true, limit: 40 });
  assert.throws(() => city("town", "repairs", "hidden=1"), /hidden/);
  assert.deepEqual(city("town", "ui", "#4", "action=team:plan").query,
    { what: "ui", ref: "#4", action: "team:plan", limit: 40 });
  assert.throws(() => city("town", "ui", "offset="), /offset/);
  assert.deepEqual(city("town", "navigation", "after=7", "offset=1").query, { what: "navigation", limit: 40, after: 7, offset: 1 });
  assert.throws(() => city("town", "navigation", "after=-1"), /after/);
  assert.throws(() => parseCLI(["http://x/", "city", "town", "npcs", "colour=red"]), /unknown filter colour=/);
  assert.throws(() => parseCLI(["http://x/", "city", "town", "kind=pull"]), /name the query/);
  assert.throws(() => parseCLI(["http://x/", "city", "town", "npc", "a", "b"]), /unexpected argument "b"/);
  const movie = parseRecordCLI(["http://x/?config=%7B%7D", "record", "town", "--seconds", "2.5", "--speed", "30", "--fit", "bug, #2", "--size", "640x360", "--captions", "commentary.json"]);
  assert.partialDeepStrictEqual(movie, { city: "town", seconds: 2.5, speed: 30, fps: 24, fit: ["bug", "#2"], size: { width: 640, height: 360 }, out: "repotown.webm", captionsFile: "commentary.json" });
  assert.ok(new URL(movie.url).searchParams.has("cityTime"));
  assert.throws(() => parseRecordCLI(["http://x/", "record", "--seconds", "0"]), /--seconds/);
  assert.throws(() => parseRecordCLI(["http://x/", "record", "--fps", "2.5"]), /--fps/);
  assert.throws(() => parseRecordCLI(["http://x/", "record", "--size", "640"]), /--size/);
  assert.throws(() => parseRecordCLI(["http://x/", "record", "--game", "1"]), /--game/);
});

test("closed captions reject invalid cues and mux timed, literal text separately from video", () => {
  const cue = { start: 0.25, end: 1.5, text: "Open <Issues> & review\r\nCheck the result" };
  assert.throws(() => parseCaptions(null), /array of caption cues/);
  assert.throws(() => parseCaptions([{ ...cue, start: "0.25" }]), /Caption 1/);
  assert.throws(() => parseCaptions([{ ...cue, end: 0.2501 }]), /1 ms/);
  assert.throws(() => parseCaptions([cue], 1), /end <= 1/);
  assert.throws(() => parseCaptions([{ ...cue, text: "One\n\nTwo" }]), /blank lines/);
  const frames = [{ t: 0, key: true, data: Buffer.from([0]) }];
  const options = { width: 320, height: 200, duration: 1000 };
  assert.ok(!muxWebM(frames, options).includes("D_WEBVTT/CAPTIONS"));
  const movie = muxWebM(frames, { ...options, captions: parseCaptions([cue]) });
  assert.ok(movie.includes("D_WEBVTT/CAPTIONS"));
  const payload = Buffer.from("\n\nOpen &lt;Issues&gt; &amp; review\nCheck the result");
  // Block on track 3 at +250 ms; BlockDuration is 750 ms after trimming to the movie.
  assert.ok(movie.includes(Buffer.concat([
    Buffer.from([0xa1, 0x80 | (4 + payload.length), 0x83, 0x00, 0xfa, 0x00]), payload,
    Buffer.from([0x9b, 0x82, 0x02, 0xee]),
  ])));
});

const browserOptions = { skip: !chrome && "Chrome/Chromium is not installed", timeout: 120000 };

async function sessionClient(t, size = { width: 640, height: 400 }) {
  const server = await serve(ROOT);
  t.after(() => new Promise(resolve => server.close(resolve)));
  const session = await startSession({ preview: `http://127.0.0.1:${server.address().port}/public/`, size });
  t.after(session.close);
  const request = (verb, args = {}, headers = {}) => fetch(`${session.url}/${verb}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(args),
  });
  const call = async (verb, args) => {
    const res = await request(verb, args);
    const result = await res.json();
    assert.ok(res.ok, `${verb}: ${JSON.stringify(result)}`);
    return result;
  };
  return { session, request, call };
}

test("diagnose snapshots include the tutorial guide's message log", browserOptions, async t => {
  const { call } = await sessionClient(t, { width: 1200, height: 800 });
  for (const id of ["poem-generator", "pages-action", "poem-workflow", "agent-scope",
    "agent-context", "agent-review", "agent-manual-triage", "agent-scheduled-audit"]) {
    await call("nav", { url: `?practice&level=${id}&cityTime` });
    await call("wait-game", { city: "town", game: 10 });
    await call("focus", { name: "Professor Tusk (Professor Tusk)", role: "button" });
    const expanded = await call("press", { key: "Enter", controls: "snapshot" });
    const lesson = await call("query", { args: ["town", "level"] });
    assert.ok(expanded.controls.rows.some(row =>
      row.role === "log" && row.name.includes(lesson.level.brief)),
    `${id}: expanded tutorial instructions are missing from the accessible snapshot`);
    assert.ok(!expanded.controls.rows.some(row => ["Show less", "Choose nearest tile"].includes(row.name)),
      `${id}: removed tutorial actions remain in the accessible snapshot`);
  }
});

test("diagnose session replays player input and time on the same loopback tab", browserOptions, async t => {
  const { session, request, call } = await sessionClient(t);
  assert.equal((await request("query", {}, { origin: "http://example.test" })).status, 403);
  assert.equal((await request("nav", { url: "http://127.0.0.1:1/" })).status, 400);
  assert.equal((await request("eval")).status, 404);
  const initial = await call("nav", { url: "?config=%7B%7D&cityTime" });
  assert.partialDeepStrictEqual(initial.cities[0], { id: "town", live: false, frame: 0 });

  // Clover loads asynchronously; include it before taking the first diff baseline.
  await t.waitFor(async () => {
    const controls = await call("controls");
    assert.ok(controls.some(control => control.name === "Chat with Clover"), "Clover did not finish loading");
    assert.ok(controls.some(control => control.name === "1 OPEN ISSUES" && !control.disabled));
  }, { timeout: 15000 });
  const snapshot = await call("controls", { mode: "changes" });
  assert.ok(snapshot.rows.some(row => row.name === "1 OPEN ISSUES"));
  assert.deepEqual(await call("controls", { mode: "changes" }), { added: [], removed: [] });
  assert.deepEqual(await call("trace-start"), { tracing: true });
  assert.equal((await request("record-start", { playtest: true })).status, 400);
  assert.equal((await request("trace-start")).status, 400);
  assert.equal((await request("nav")).status, 400);
  await call("press", { key: "Shift+Tab" });
  assert.equal((await request("press", { key: "Enter", controls: "invalid" })).status, 400);
  assert.equal((await request("press", { key: "Enter", holdMs: -1 })).status, 400);
  const focus = await call("focus", { name: "1 OPEN ISSUES", role: "button", controls: "changes" });
  assert.ok(focus.controls.added.some(row => row.name === "1 OPEN ISSUES" && row.focused));
  await call("press", { key: "Enter" });
  const navigation = after => call("query", { args: ["town", "navigation", `after=${after}`] });
  const opened = await navigation(initial.cities[0].navigationStep);
  assert.equal(opened.picker, "issues");
  assert.ok(opened.items.some(step => step.type === "picker"));
  const typed = await call("type", { text: "private search", controls: "snapshot" });
  assert.ok(!JSON.stringify(typed.controls).includes("private search"));
  const started = performance.now();
  await call("press", { key: "Escape", holdMs: 60 });
  assert.ok(performance.now() - started >= 55);
  const closed = await navigation(opened.navigationStep);
  assert.partialDeepStrictEqual(closed, { picker: null, focused: { id: "issues" } });
  assert.ok(closed.items.some(step => step.type === "closePicker"));

  const stepped = await call("wait-game", { city: "town", game: 2 });
  const state = await call("query", { args: ["town", "state"] });
  assert.equal(state.time, 2);
  assert.equal(state.frame, stepped.frame);
  const trace = await call("trace-stop");
  assert.equal(trace.complete, true);
  assert.partialDeepStrictEqual(trace.inputs[0].before, { selected: null, camera: initial.cities[0].camera });
  assert.equal(trace.inputs[2].before.focus.name, "1 OPEN ISSUES");
  assert.deepEqual(trace.rejected.map(item => item.reason), ["Expected holdMs from 0 to 2000"]);
  assert.deepEqual(trace.inputs.map(({ ms, before, ...input }) => input), [
    { key: "Shift+Tab" }, { focused: trace.inputs[2].before.focus }, { key: "Enter" }, { typed: true }, { key: "Escape", holdMs: 60 },
  ]);
  assert.ok(trace.navigation.items.some(step => step.type === "closePicker"));
  assert.equal(trace.replay.frames.at(-1).frame, stepped.frame);
  assert.ok(trace.replay.frames[0].model.byId.$map.length);
  assert.equal(JSON.stringify(trace).includes("private search"), false);
  assert.equal((await request("trace-stop")).status, 400);
  const shot = await request("shot");
  assert.equal(shot.headers.get("content-type"), "image/png");
  const png = Buffer.from(await shot.arrayBuffer());
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [640, 400]);
  assert.ok(Array.isArray(await call("logs")));
  await call("nav", { url: "?config=%7B%7D" });
  const town = await call("controls", { mode: "changes" });
  await call("focus", { name: town.rows.find(row => row.name?.includes("repository city")).name });
  await call("press", { key: "]" });
  const enter = async name => {
    if (name) await call("focus", { name });
    return (await call("press", { key: "Enter", controls: "changes" })).controls;
  };
  await enter(null);
  const code = await enter("Code");
  assert.ok(code.added.some(row => row.name === "Code" && row.selected));
  const editor = await enter("Create TownByte game");
  assert.equal(editor.scope.name, "PromptByte crafting table");
  assert.ok(!editor.rows.some(row => row.name === "1 OPEN ISSUES"));
  const waitForControl = async name => {
    for (let i = 0; i < 50; i++) {
      const { rows } = await call("controls", { mode: "snapshot" });
      if (rows.some(row => row.name === name)) return rows;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.fail(`Missing control: ${name}`);
  };
  const blank = await waitForControl("Clear 15");
  assert.ok(blank.some(row => row.groups?.includes("D-pad")));
  await enter("Clear 15");
  const held = await enter("When · Hold A");
  assert.ok(held.added.some(row => row.role === "status" && row.name.includes("Place the block")));
  const placed = await enter("Empty rule slot 5: place When · Hold A");
  assert.ok(placed.added.some(row => row.name.includes("Hold A, slot 5")));
  assert.ok(placed.added.some(row => row.name === "Empty rule slot 1"));
  assert.ok(placed.added.some(row => row.name === "When · Hold A" && row.pressed));
  const restored = await enter("Clear 15");
  assert.ok(restored.removed.some(row => row.name.includes("Hold A, slot 5")));
  assert.ok(restored.added.some(row => row.name === "Empty rule slot 5"));
  await call("trace-start");
  await enter("Color: 15 · Value, slot 3: pick up");
  const expression = "probe_1 + (2.5*3/4%2)";
  const typedKeys = await call("type", { mode: "keys", text: expression, controls: "snapshot" });
  const heldValue = typedKeys.controls.rows.find(row => row.name.includes(`${expression} · Value, slot 3`));
  assert.ok(heldValue);
  await call("focus", { name: heldValue.name });
  for (const key of ["+", "<", ">", "!", "="]) await call("press", { key });
  assert.equal((await request("press", { key: "private-key" })).status, 400);
  assert.equal((await request("press", { key: "private-modifier+a" })).status, 400);
  assert.equal((await request("type", { mode: "keys", text: "private#input" })).status, 400);
  const editTrace = await call("trace-stop");
  assert.equal(editTrace.inputs[4].before.focus.name, "Slot 3");
  assert.equal(editTrace.inputs[5].before.focus.name, "Done");
  assert.deepEqual(editTrace.rejected.map(item => item.reason), ["Unknown key", "Unknown modifier", "Expected 1-256 expression characters"]);
  assert.doesNotMatch(JSON.stringify(editTrace), /probe_1|private[-#]/);
  assert.deepEqual(await call("close"), { closed: true });
  await session.finished;
  await assert.rejects(() => request("query"));
});

test("diagnose session records stepped time and live input as a seekable WebM", browserOptions, async t => {
  const { request, call } = await sessionClient(t, { width: 320, height: 200 });
  await call("nav", { url: "?config=%7B%7D&cityTime" });
  assert.match((await (await request("play", { seconds: 1 })).json()).error, /record-start/);
  await enableTownSound(call);
  assert.deepEqual(await call("record-start", { fps: 10 }), { recording: true, fps: 10 });
  assert.equal((await request("record-start")).status, 400);
  const stepped = await call("play", { seconds: 1, speed: 20, city: "town" });
  assert.ok(stepped.frames >= 10 && stepped.seconds >= 1, JSON.stringify(stepped));
  assert.equal((await call("query", { args: ["town", "state"] })).wallTime, 20);
  await call("press", { key: "Tab" });
  assert.equal((await request("record-stop", { captions: [{ start: 60, end: 61, text: "Too late" }] })).status, 400);
  const res = await request("record-stop", { captions: [{ start: 0, end: 1, text: "The town advances twenty seconds." }] });
  assert.equal(res.headers.get("content-type"), "video/webm");
  const webm = Buffer.from(await res.arrayBuffer());
  assert.equal(webm.readUInt32BE(0), 0x1A45DFA3);
  assert.ok(webm.includes("The town advances twenty seconds."));
  const sound = extractOpus(webm);
  assert.ok(sound.packets.length > 0, "the movie contains recorded RepoTown audio");
  assert.ok(new Set(sound.packets.map(packet => packet.data.toString("hex"))).size > 1, "the audio track contains changing sound");
  assert.equal((await request("record-stop")).status, 400);

  const video = await decodeMovie(t, webm);
  assert.partialDeepStrictEqual(video, { width: 320, height: 200, seekable: 1 });
  assert.ok(video.duration >= 1, JSON.stringify(video));
});

async function enableTownSound(call) {
  const controls = await call("controls");
  await call("focus", { name: controls.find(control => control.name?.includes("repository city")).name });
  await call("press", { key: "m" });
}

test("session recording follows the town mute setting without changing it", browserOptions, async t => {
  const { request, call } = await sessionClient(t, { width: 320, height: 200 });
  await call("nav", { url: "?config=%7B%7D" });
  await call("record-start", { fps: 10 });
  await call("play", { seconds: 0.7 });
  await enableTownSound(call);
  // Input and rendering can take longer on a busy runner; recording continues between commands.
  await new Promise(resolve => setTimeout(resolve, 700));
  await call("play", { seconds: 0.8 });
  await call("press", { key: "m" });
  await call("play", { seconds: 0.7 });
  const res = await request("record-stop");
  assert.equal(res.headers.get("content-type"), "video/webm");
  const webm = Buffer.from(await res.arrayBuffer());
  const { js } = await page(t);
  const peaks = await js(async ({ OfflineAudioContext, atob }, data) => {
    const audio = await new OfflineAudioContext(1, 1, 48000)
      .decodeAudioData(Uint8Array.from(atob(data), c => c.charCodeAt(0)).buffer);
    const samples = audio.getChannelData(0);
    const peak = (start, end) => samples.subarray(start * 48000, end * 48000).reduce((max, x) => Math.max(max, Math.abs(x)), 0);
    return [peak(0.1, 0.5), peak(0.5, audio.duration - 0.4), peak(audio.duration - 0.3, audio.duration - 0.1)];
  }, webm.toString("base64"));
  assert.ok(peaks[0] < 0.001 && peaks[1] > 0.01 && peaks[2] < 0.001, JSON.stringify(peaks));
});

test("the movie-generation CLI records sound and closed captions across the time-lapse", browserOptions, async t => {
  const server = await serve(ROOT);
  t.after(() => new Promise(resolve => server.close(resolve)));
  const dir = await mkdtemp(join(tmpdir(), "repotown-record-audio-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const output = join(dir, "record.webm");
  const captionsFile = join(dir, "commentary.json");
  await writeFile(captionsFile, JSON.stringify([{ start: 0.25, end: 1, text: "Watch the town speed up." }]));
  const url = `http://127.0.0.1:${server.address().port}/public/?config=%7B%7D`;
  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [
      join(ROOT, "src/runtime/diagnose.mjs"), url, "record", "town", "--seconds", "1", "--speed", "5", "--sound", "--captions", captionsFile, "--out", output,
    ], { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.setEncoding("utf8").on("data", text => { stderr += text; });
    child.on("error", reject);
    child.on("exit", code => code === 0 ? resolve() : reject(new Error(`record command exited ${code}: ${stderr}`)));
  });
  const movie = await readFile(output);
  const sound = extractOpus(movie);
  assert.ok(sound.packets.length > 0, "the generated movie contains RepoTown audio");
  assert.ok(sound.packets.at(-1).t >= 700, "audio spans the movie instead of ending at the start");
  assert.ok(movie.includes("D_WEBVTT/CAPTIONS"));
  assert.ok(movie.includes("\n\nWatch the town speed up."));
});

test("playtest broadcasts caption the 5x movie without becoming gameplay inputs", browserOptions, async t => {
  const { session, request, call } = await sessionClient(t);
  const player = (...args) => play(new URL(session.url).port, ...args);
  await call("nav", { url: "?config=%7B%7D" });
  await enableTownSound(call);
  assert.equal((await request("broadcast", { text: "Inspect" })).status, 400);
  const traceStartBefore = performance.now();
  await call("trace-start");
  const traceStartAfter = performance.now();
  await call("record-start", { fps: 10, playtest: true });
  await assert.rejects(player("goal", " ", "press", "Tab"), /broadcast:/);
  const { ms } = await call("broadcast", { text: "Inspect" });
  assert.match(await player("press", "Tab", "100"), /^Inputs: 1, trace: \d+s\n.*focused:true/s);
  await assert.rejects(player("activate", "Missing"), /focus: Expected one focusable match/);
  assert.match(await player("activate", "1 OPEN ISSUES", "button"), /^Inputs: 3, trace: \d+s\n/);
  assert.doesNotMatch(await player("type", "private search"), /private search/);
  const { ms: next } = await call("broadcast", { text: "Check focus" });
  const { inputs, movie } = await call("trace-stop");
  assert.equal(movie.rate, 5);
  assert.deepEqual(movie.broadcasts, [{ ms, text: "Inspect" }, { ms: next, text: "Check focus" }]);
  assert.ok(next - ms >= 10000);
  assert.ok(movie.offsetMs + movie.elapsedMs - next >= 10000);
  assert.equal(inputs.length, 4);
  assert.equal(inputs[1].focused.name, "1 OPEN ISSUES");
  assert.equal(inputs[2].key, "Enter");
  assert.equal(inputs[3].typed, true);
  assert.ok(!JSON.stringify(inputs).includes("private search"));
  assert.equal(inputs[0].holdMs, 100);
  assert.ok(!Object.hasOwn(inputs[0], "controls"));
  assert.ok(inputs[0].ms >= ms && ms >= movie.offsetMs);
  // The trace has stopped, but the recorder is still running while the client handles the export.
  await new Promise(resolve => setTimeout(resolve, 750));
  const recordStopRequested = performance.now();
  const res = await request("record-stop");
  assert.equal(res.headers.get("content-type"), "video/webm");
  const webm = Buffer.from(await res.arrayBuffer());
  const sound = extractOpus(webm);
  assert.ok(sound.packets.length > 0, "the playtest movie contains recorded RepoTown audio");
  assert.ok(new Set(sound.packets.map(packet => packet.data.toString("hex"))).size > 1, "the audio track contains changing sound");
  const msPerMovieSecond = movie.rate * 1000;
  const captionStart = (next - movie.offsetMs) / msPerMovieSecond;
  const traceDuration = movie.elapsedMs / msPerMovieSecond;
  const video = await decodeMovie(t, webm, { viewportHeight: 400, captionStart, captionEnd: traceDuration });
  assert.partialDeepStrictEqual(video, { width: 640, height: 488, seekable: 1, caption: true });
  assert.ok(video.mediaTime >= captionStart && video.mediaTime < traceDuration, JSON.stringify(video));
  // The trace-start request brackets its server-side timestamp on this same monotonic clock.
  const minDuration = (recordStopRequested - traceStartAfter - movie.offsetMs) / msPerMovieSecond;
  const maxDuration = (recordStopRequested - traceStartBefore - movie.offsetMs) / msPerMovieSecond;
  assert.ok(video.duration > minDuration - 0.1 && video.duration < maxDuration + 0.1,
    JSON.stringify({ traceDuration, minDuration, maxDuration, ...video }));
});

async function decodeMovie(t, webm, broadcast = null) {
  const { js } = await page(t);
  return js(async ({ document, URL, Blob, atob }, data, broadcast) => {
    const el = document.createElement("video");
    const wait = event => new Promise(resolve => el.addEventListener(event, resolve, { once: true }));
    const failed = new Promise((_, reject) => {
      el.addEventListener("error", () => reject(new Error(el.error?.message)), { once: true });
    });
    const loaded = wait("loadedmetadata");
    el.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))], { type: "video/webm" }));
    await Promise.race([loaded, failed]);
    const seeked = wait("seeked");
    const captionFrame = broadcast && new Promise(resolve => {
      // A completed seek can precede the compositor publishing the new frame.
      document.body.append(el);
      function presented(_, { mediaTime }) {
        if (mediaTime < broadcast.captionStart) el.requestVideoFrameCallback(presented);
        else resolve(mediaTime);
      }
      el.requestVideoFrameCallback(presented);
    });
    el.currentTime = broadcast ? (broadcast.captionStart + broadcast.captionEnd) / 2 : el.duration - 0.05;
    const [, mediaTime] = await Promise.race([Promise.all([seeked, captionFrame]), failed]);
    const info = { width: el.videoWidth, height: el.videoHeight, duration: el.duration, seekable: el.seekable.length };
    if (!broadcast) return info;
    const canvas = document.createElement("canvas");
    canvas.width = el.videoWidth;
    canvas.height = el.videoHeight - broadcast.viewportHeight;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(el, 0, -broadcast.viewportHeight);
    const caption = ctx.getImageData(0, 0, canvas.width, canvas.height).data.some((v, i) => i % 4 === 0 && v > 200);
    return { ...info, caption, mediaTime };
  }, webm.toString("base64"), broadcast);
}

async function page(t, flags = []) {
  const server = await serve(ROOT);
  t.after(() => new Promise(resolve => server.close(resolve)));
  const browser = launch(chrome, ["--force-prefers-no-reduced-motion", ...flags]);
  t.after(() => browser.close());
  const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params) => browser.send(method, params, sessionId);
  const js = pageEvaluator(send);
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  const navigate = async path => {
    const loaded = new Promise(done => browser.on(e => { if (e.sessionId === sessionId && e.method === "Page.loadEventFired") done(); }));
    await send("Page.navigate", { url: `http://127.0.0.1:${server.address().port}${path}` });
    await loaded;
  };
  return { send, js, navigate };
}

test("native WebMCP discovers the ordinary standalone game without diagnostic flags", browserOptions, async t => {
  const { js, navigate } = await page(t, ["--enable-features=WebMCP"]);
  await navigate("/public/");
  if (!await js(({ document }) => typeof document.modelContext?.getTools === 'function')) return t.skip("Chrome does not support native WebMCP");
  const result = await js(async ({ document, town }) => {
    const context = document.modelContext, tools = await context.getTools();
    async function call(name, input) {
      const output = await context.executeTool(tools.find(tool => tool.name === name), input);
      return typeof output === "string" ? JSON.parse(output) : output;
    }
    const { cities } = await call("repotown_city_state", {});
    const { items } = await call("repotown_city_query", { city: cities[0].id, what: "entities", kind: "pull", limit: 1 });
    const tile = await call("repotown_city_query", { what: "tile", tile: { kind: "water", draws: [{
      mode: "LINES", tone: "info", vertices: [-0.5, 0, 0, 0, 1, 0, 1, 1, 1, 1, 0, 0.5, 0, 0, 0, 1, 0, 1, 1, 1, 1, 0],
    }] } });
    const image = tile.content.find(block => block.type === "image");
    const framed = await call("repotown_city_fit", { city: cities[0].id, refs: [items[0].id] });
    const inspection = await call("repotown_city_inspect", { city: cities[0].id, ref: items[0].id });
    town.destroy();
    return [cities[0].id, items.map(e => e.kind), image.mimeType, image.data.startsWith("iVBORw0KGgo"),
      framed.ids[0] === items[0].id, inspection.inspected === items[0].id,
      (await context.getTools()).filter(t => t.name.startsWith("repotown_city_")).length];
  });
  assert.deepEqual(result, ["town", ["pull"], "image/png", true, true, true, 0]);
});

async function mockWebMcp(send) {
  await onNewDocument(send, window => {
    window.webMcpTools = new Map();
    Object.defineProperty(window.document, "modelContext", { value: {
      registerTool(tool, { signal }) {
        if (window.webMcpTools.has(tool.name)) throw new Error("duplicate tool");
        window.webMcpTools.set(tool.name, tool);
        signal.addEventListener("abort", () => window.webMcpTools.delete(tool.name));
      },
      waitForToolsUntil(ready) { window.ready = ready; }
    } });
  });
}

test("WebMCP and diagnostics read Clover's conversation, not the draft", browserOptions, async t => {
  const { send, js, navigate } = await page(t);
  await mockWebMcp(send);
  await navigate("/public/?config=%7B%7D&cityTime");
  const state = await js(({ webMcpTools }) => webMcpTools.get("repotown_city_state").execute({}));
  assert.partialDeepStrictEqual(state.cities[0], { id: "town", live: false, frame: 0, navigationStep: 0 });
  const key = key => send("Input.dispatchKeyEvent", { type: "keyDown", key, text: key === "Enter" ? "\r" : "" });
  await js(({ town, document }) => town.viewer.planetariums.ready.then(() => document.querySelector('[aria-label="Chat with Clover"]').focus()));
  await key("t");
  await send("Input.insertText", { text: "/help" });
  await key("Enter");
  assert.equal(await js(({ document }) => document.activeElement.matches(".clover-line input")), true);
  await send("Input.insertText", { text: "unsent draft" });
  assert.match(await js(({ document }) => document.querySelector('[role="log"][aria-label="Clover conversation"]').textContent), /Tab to complete/);
  assert.ok(state.queries.includes("chat"));
  const read = args => js(({ webMcpTools }, args) => webMcpTools.get("repotown_city_query").execute({what:"chat", ...args}), args);
  const chat = await read({ limit: 1 });
  assert.partialDeepStrictEqual(chat, { city: "town", available: true, open: true, busy: false, total: 2, more: 1 });
  assert.equal(chat.items[0].who, "Clover");
  assert.match(chat.items[0].text, /Tab to complete/);
  assert.doesNotMatch(JSON.stringify(await read({})), /unsent draft/);
  assert.deepEqual(await js(({ RepoTown }) => RepoTown.query("town", {what:"chat", match:"TAB TO COMPLETE"})), await read({ match: "tab to complete" }));
  await key("Escape");
  const older = await read({ offset: 1 });
  assert.equal(older.open, false);
  assert.match(older.items[0].text, /^Hi!/);
});

test("Clover explains local merge evidence and shares inspection with WebMCP", browserOptions, async t => {
  const { send, js, navigate } = await page(t);
  await mockWebMcp(send);
  await navigate("/public/?config=%7B%7D&cityTime");
  assert.equal(await js(({ webMcpTools }) => webMcpTools.get("repotown_city_inspect").annotations.readOnlyHint), false);
  const ask = async text => {
    await js(({ town, document }) => town.viewer.planetariums.ready.then(() => document.querySelector(".clover-toggle").click()));
    await send("Input.insertText", { text });
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", text: "\r" });
    return js(({ RepoTown }) => RepoTown.query("town","chat"));
  };
  await js(window => {
    window.v = window.town.viewer; window.v.browseActions();
    window.inspectPull = args => window.webMcpTools.get("repotown_city_inspect").execute(args);
  });
  assert.ok(await js(({ RepoTown }) => RepoTown.query("town","navigation").controls.some(c => c.id === "pulls" && c.enabled)));
  await js(({ v }) => {
    v.el.querySelector('[data-search="pulls"]').click(); v.el.querySelector('.ccity-pick [data-id="fix"]').click();
  });
  assert.deepEqual(await js(({ RepoTown }) => RepoTown.query("town","navigation").items.reverse().map(s => s.type)),
    ["browse", "closeBrowse", "picker", "closePicker", "select"]);
  const reply = await ask("Why is this blocked?");
  assert.equal(reply.open, true);
  assert.equal(await js(({ document }) => document.activeElement.matches(".clover-line input")), true);
  assert.match(reply.items[0].text, /#2.*ready to merge.*success.*approved/i);
  await js(({ v }) => v.el.querySelector('.clover-log [data-control="relatedIssue"]').click());
  assert.partialDeepStrictEqual(await js(({ RepoTown }) => RepoTown.query("town","navigation")), { inspected: "bug", selected: "fix", editingIssue: null });
  await js(({ v }) => v.el.querySelector('[data-control="inspector.back"]').click());
  assert.equal(await js(({ RepoTown }) => RepoTown.query("town","navigation").inspected), "fix");
  await js(({ v }) => v.closeInspector());
  await assert.rejects(js(({ inspectPull }) => inspectPull({ref:"bug"})), /pull request/);
  await assert.rejects(js(({ inspectPull }) => inspectPull({ref:"fix", action:"merge"})), /unknown argument/);
  assert.partialDeepStrictEqual(await js(({ inspectPull }) => inspectPull({ref:"#2", relatedIssue:true})), { inspected: "bug" });
  assert.partialDeepStrictEqual(await js(({ inspectPull }) => inspectPull({ref:"fix"})), { inspected: "fix" });
  assert.deepEqual(await js(({ RepoTown }) => RepoTown.query("town","navigation").items.filter(s => s.type==="inspect").map(s=>s.id)), ["fix", "bug", "fix", "bug"]);
  const data = { name: "sample/blocked", pulls: [{ id: "waiting", number: 3, title: "Waiting", checks: "failure", review: "approved" }] };
  await navigate(`/public/?config=${encodeURIComponent(JSON.stringify({ data }))}&cityTime`);
  assert.match((await ask("/clover what is blocking #3?")).items[0].text, /blocked.*required checks.*failure/i);
  assert.equal(await js(({ document }) => document.querySelector('.clover-log [data-control="relatedIssue"]')), null);
  await js(({ document }) => document.querySelector('.clover-log [data-control="inspectPull"]').click());
  assert.partialDeepStrictEqual(await js(({ RepoTown }) => RepoTown.query("town","navigation")), { inspected: "waiting", selected: null });
});

test("a read-only observer can replay keyboard and guide navigation between polls", browserOptions, async t => {
  const { send, js, navigate } = await page(t);
  await mockWebMcp(send);
  await navigate("/public/?config=%7B%7D&cityTime");
  await js(window => {
    window.readCity = input => window.webMcpTools.get("repotown_city_query").execute(input);
    window.v = window.town.viewer;
  });
  const start = await js(({ readCity }) => readCity({what:"navigation"}));
  const pull = await js(({ readCity }) => readCity({what:"entities", kind:"pull", limit:1}).then(page => page.items[0]));
  const action = await js(({ readCity }, match) => readCity({what:"actions", match:match}), `entity:${pull.id}`);
  assert.equal(action.items[0].id, `entity:${pull.id}`);
  await js(({ v }, id) => { v.guide(id); v.guide("list:issues"); }, action.items[0].id);
  assert.equal((await js(({ readCity }) => readCity({what:"state"}))).picker, "issues");
  const issue = await js(window => {
    window.v.closeVital();
    window.issue = window.v.el.querySelector('[aria-label="Buildings"] button[aria-keyshortcuts="Alt+Enter"][data-id="' +
      window.RepoTown.query("town", {what:"entities",kind:"issue"}).items[0].id + '"]');
    window.issue.focus(); window.issue.dispatchEvent(new KeyboardEvent("keydown", {key:"Enter",altKey:true,bubbles:true}));
    return window.issue.dataset.id;
  });
  const nav = await js(({ readCity }, after) => readCity({what:"navigation",after:after}), start.navigationStep);
  assert.partialDeepStrictEqual(nav, { selected: pull.id, inspected: issue, editingIssue: null, picker: null, focused: { label: "Close" } });
  assert.deepEqual(nav.items.map(row => row.type), ["inspect", "closePicker", "picker", "select"]);
  assert.ok(nav.controls.some(b => b.enabled && b.id === nav.focused.id && b.label === "Close"));
  assert.match(await js(({ v }) => v.el.querySelector("dialog[open] h2").ariaLabel), /^Issue details: .*#1$/);
  assert.equal(nav.frame, start.frame);
  assert.deepEqual((await js(({ readCity }, after) => readCity({what:"navigation",after:after}), nav.navigationStep)).items, []);
  await assert.rejects(js(({ readCity }) => readCity({what:"state", after:1})), /after/);
  assert.equal(await js(({ v }) => v.inspect("not-a-building")), false);
  assert.equal(await js(({ v }, id) => v.inspect(id), pull.id), true);
  const related = await js(({ v, readCity }) => {
    v.el.querySelector('dialog[open] [data-relation="closes"]').focus();
    return readCity({what:"navigation"});
  });
  assert.equal(related.focused.id, "closes");
  assert.ok(related.controls.some(b => b.id === related.focused.id && b.enabled));
  await js(({ v }) => new Promise(resolve => {
    v.el.querySelector("dialog[open]").addEventListener("close", () => resolve(true), {once:true});
    v.closeInspector();
  }));
  const closed = await js(({ readCity }, after) => readCity({what:"navigation",after:after}), nav.navigationStep);
  assert.equal(closed.inspected, null);
  assert.deepEqual(closed.items.map(row => [row.type, row.id]), [["closeInspector", pull.id], ["inspect", pull.id]]);
  const edit = await js(({ issue, readCity }) => { issue.click(); return readCity({what:"navigation"}); });
  assert.equal(edit.editingIssue, issue);
  assert.ok(edit.controls.some(b => b.id === "issue.cancel" && b.label === "Cancel"));
  assert.ok(edit.controls.some(b => b.id === "issue.submit" && b.label === "Save issue"));
  assert.match(await js(({ v }) => v.el.querySelector(".ccity-is h2").ariaLabel), /^Edit issue: .*#1$/);
  assert.partialDeepStrictEqual(await js(({ v, RepoTown }) => { v.closeIssue(); return RepoTown.query("town", "navigation").items[0]; }), { type: "closeIssue", id: issue });
  await js(({ v, issue }) => { for (let i = 0; i < 102; ++i) v.select(i % 2 ? issue.dataset.id : null); });
  const tail = await js(({ readCity }) => readCity({what:"navigation",limit:1,offset:1}));
  assert.equal(tail.total, 100);
  assert.equal(tail.oldest, tail.navigationStep - 99);
  assert.equal(tail.items[0].seq, tail.navigationStep - 1);
});

test("tile diagnostics preview drafts without installation and follow scoped overrides, reload and disposal", browserOptions, async t => {
  const { send, js, navigate } = await page(t);
  await mockWebMcp(send);
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await navigate("/public/?demo&cityTime");
  const options = parseCLI(["http://localhost/", "city", "town", "tile", "kind=deployment"]);
  assert.ok("args" in options);
  const sample = await inspectCity(send, options);
  assert.equal(sample.contribution, "repotown.tiles:deployment");
  assert.match(sample.dataUrl, /^data:image\/png;base64,/);
  const scoped = await js(({ town, RepoTown }) => {
    const pull = town.viewer.model.entities.find(e => e.kind === "pull" && e.state === "merged");
    const tile = { kind: "pull", prefab: "pull", ref: pull.id };
    const draft = RepoTown.query("town", { what: "tile", tile });
    const target = RepoTown.query("town", { what: "tile", ref: pull.id, tile });
    return [draft.ref === pull.id, draft.state, draft.dimensions.height === target.dimensions.height, draft.dataUrl === target.dataUrl];
  });
  assert.deepEqual(scoped, [true, "merged", true, true]);
  const result = await js(async ({ webMcpTools, town, RepoTown, document }) => {
    const v = town.viewer;
    await v.ui.ready;
    await document.fonts.ready;
    // Let the initial resize settle before framing the lot for pixel comparisons.
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const item = v.model.entities.find(e => e.kind === "issue" && e.state === "open");
    v.fitEntities([item.id]);
    const render = args => webMcpTools.get("repotown_city_query").execute({ what: "tile", ...args });
    const read = async args => {
      const { structuredContent, content } = await render(args);
      const image = content.find(block => block.type === "image");
      return { ...structuredContent, dataUrl: `data:${image.mimeType};base64,${image.data}` };
    };
    const ref = item.id, original = await read({ ref }), before = v.snapshot(), camera = v.camera(), frame = v.world.frame;
    const view = { kind: "issue", ref, state: "open", draws: [{ mode: "TRIANGLES", tone: "accent", vertices: [
      -0.4, 0, 0, 0, 0, 1, 1, 1, 1, 1, 0,
       0.4, 0, 0, 0, 0, 1, 1, 1, 1, 1, 0,
       0, 1, 0, 0, 0, 1, 1, 1, 1, 1, 1,
    ] }] };
    const preview = await read({ ref, tile: view });
    const pair = await render({ ref, tile: view, compare: true });
    const images = pair.content.filter(block => block.type === "image");
    const comparison = RepoTown.query("town", { what: "tile", ref, tile: view, compare: true });
    const matches = images.length === 2 && images.every(({ data, mimeType }, i) =>
      mimeType === "image/png" && data.startsWith("iVBORw0KGgo") &&
      `data:image/png;base64,${data}` === [comparison.currentDataUrl, comparison.dataUrl][i]);
    const isolated = before === v.snapshot() && frame === v.world.frame && JSON.stringify(camera) === JSON.stringify(v.camera()) &&
      !RepoTown.query("town", { what: "ui", customOnly: true, match: "city.tiles" }).contributions.total;
    const manifest = (id, view) => ({ version: 1, id, contributes: [{ point: "city.tiles", id: "plot", view }] });
    const first = v.ui.install(manifest("first", view));
    const changed = v.snapshot(), installed = await read({ ref });
    const unscoped = await read({ kind: "issue", state: "open" });
    const second = v.ui.install(manifest("second", { ...view, draws: [{ ...view.draws[0], tone: "info" }] }));
    const override = await read({ ref });
    let rejected = false;
    try { second.reload(manifest("second", { ...view, draws: [] })); } catch (err) { rejected = err instanceof TypeError; }
    const retained = (await read({ ref })).dataUrl === override.dataUrl;
    second.reload(manifest("second", { ...view, state: "closed" }));
    const revealed = (await read({ ref })).contribution;
    second.dispose(); first.dispose();
    return { isolated, matches, dimensions: pair.structuredContent.dimensions,
      changed: before !== changed, sample: preview.triangles === 1 && preview.dataUrl === installed.dataUrl &&
      preview.dataUrl !== original.dataUrl && override.dataUrl !== preview.dataUrl, unscoped: unscoped.contribution,
      rejected, retained, revealed, restored: v.snapshot() === before && (await read({ ref })).dataUrl === original.dataUrl };
  });
  assert.deepEqual(result, { isolated: true, matches: true, dimensions: { width: 1, depth: 1, height: 0.2 },
    changed: true, sample: true, unscoped: "repotown.tiles:issue",
    rejected: true, retained: true, revealed: "first:plot", restored: true });
  await assert.rejects(js(({ RepoTown }) => RepoTown.query("town", { what: "tile", tile: { kind: "issue", draws: [] } })), /draws/);
  await assert.rejects(js(({ webMcpTools }) => webMcpTools.get("repotown_city_query").execute({
    what: "tile", kind: "trees", compare: true,
  })), /requires a draft/);
});

test("UI queries discover custom owners and page each filtered list without known IDs", browserOptions, async t => {
  const { send, js, navigate } = await page(t);
  await mockWebMcp(send);
  await navigate("/public/?cityTime");
  await js(window => {
    window.query = window.webMcpTools.get("repotown_city_query");
    const ui = window.town.viewer.ui;
    const manifest = { version: 1, id: "repotown.example", contributes: [
      { id: "custom-list", point: "picker.views", view: { heading: "Private heading", filter: { kind: "pull" } } },
      ...["one", "two", "three"].map(id => ({ id, point: "hud.widgets", widget: { type: "badge", value: "Private text" } }))
    ] };
    ui.install(manifest);
    try { ui.install({ ...manifest, id: "repotown.hud" }); } catch (e) { if (!(e instanceof TypeError)) throw e; }
    return ui.ready;
  });
  const first = await js(({ RepoTown }) => RepoTown.query("town", "ui"));
  assert.equal(first.contributions.items.length, 50);
  const custom = await js(({ query }) => query.execute({ what: "ui", customOnly: true }));
  assert.deepEqual(custom.extensions.items, ["repotown.example"]);
  assert.deepEqual(custom.pickers.items.map(p => p.id), ["custom-list"]);
  assert.deepEqual(custom.diagnostics.items.map(d => d.reason), ["duplicate"]);
  assert.doesNotMatch(JSON.stringify(custom), /Private/);
  assert.deepEqual(custom.contributions.items.map(c => c.id), ["custom-list", "one", "two", "three"]);
  const tail = await js(({ RepoTown }) => RepoTown.query("town", { what: "ui", customOnly: true, offset: 2, limit: 2 }));
  assert.deepEqual(tail.contributions, { total: custom.contributions.total, items: custom.contributions.items.slice(2) });
  const filtered = await js(({ query }) => query.execute({ what: "ui", customOnly: true, match: "HUD.WIDGETS", offset: 1, limit: 1 }));
  assert.deepEqual(filtered.contributions, { total: 3, more: 1, items: custom.contributions.items.slice(2, 3) });
  assert.deepEqual(filtered.minimap, custom.minimap);
  assert.deepEqual(tail.extensions, { total: custom.extensions.total, items: [] });
  await assert.rejects(js(({ query }) => query.execute({ what: "ui", customOnly: "false" })), /customOnly/);
  await assert.rejects(js(({ query }) => query.execute({ what: "ui", offset: -1 })), /offset/);
  await assert.rejects(js(({ RepoTown }) => RepoTown.query("town", { what: "ui", offset: 0.5 })), /offset/);
});

test("WebMCP resolves session drafts and tooltip IDs without selecting an item or revealing text", browserOptions, async t => {
  const { send, js, navigate } = await page(t);
  await mockWebMcp(send);
  await navigate("/public/?demo&cityTime");
  await js(window => {
    window.v = window.town.viewer;
    window.v.update({ name: "sample/clock", issues: [{ id: "clock", number: 4, title: "Private issue" }] });
    window.v.select(null);
    window.readUI = args => window.webMcpTools.get("repotown_city_query").execute({ what: "ui", ...args });
    const action = { title: "Private plan", command: "session.create", placements: ["inspector"] };
    const view = { kind: "issue", template: "Private draft" };
    window.ext = window.v.ui.install({ version: 1, id: "team", contributes: [
      { id: "plan", point: "actions", action },
      { id: "closed", point: "actions", action: { ...action, enablement: { field: "itemState", equals: "closed" } } },
      { id: "general", point: "session.prompts", view },
      { id: "specific", point: "session.prompts", view: { ...view, forAction: "plan" } },
      { id: "tip", point: "tooltip.fields", widget: { type: "field", label: "Private fact", value: { field: "itemLabel" } } }
    ] }); return window.v.ui.ready;
  });
  assert.equal((await js(({ readUI }) => readUI({}))).resolution, null);
  const data = await js(({ readUI }) => readUI({ ref: "#4", action: "team:plan" }));
  assert.doesNotMatch(JSON.stringify(data), /Private/);
  const general = { extension: "team", id: "general" };
  assert.deepEqual(data.resolution, { item: "clock", action: "team:plan", actions: { total: 1, items: ["team:plan"] },
    winner: { extension: "team", id: "specific" }, overridden: { total: 1, items: [general] },
    tooltipFields: [{ extension: "team", id: "tip" }] });
  await assert.rejects(js(({ readUI }) => readUI({ ref: "clock", action: "team:closed" })), /unavailable session action/);
  await assert.rejects(js(({ readUI }) => readUI({ ref: "missing" })), /no building or person/);
  assert.deepEqual(await js(({ RepoTown, v }) => [RepoTown.query("town","state").selected, v.el.querySelector(".ccity-chat").open]), [null, false]);
  assert.deepEqual(await js(({ v, RepoTown }) => { v.select("clock"); return RepoTown.query("town","ui").resolution.winner; }), general);
  assert.deepEqual(await js(({ ext, RepoTown }) => { ext.dispose(); return RepoTown.query("town","ui").resolution; }), {
    item: "clock", action: null, actions: { total: 0, items: [] }, winner: null, overridden: { total: 0, items: [] }, tooltipFields: [] });
});

test("WebMCP shares tools across viewers, respects opt-outs and retires tools on destroy", browserOptions, async t => {
  const { send, js, navigate } = await page(t);
  await mockWebMcp(send);
  await navigate("/public/");
  await js(window => {
    window.town.destroy();
    window.mount = (id, options) => window.RepoTown.mount(window.document.body, { id, data: { name: id }, renderer: "none", ...options });
    window.privateGame = window.mount("private", { webMcp: false });
  });
  assert.equal(await js(({ webMcpTools }) => webMcpTools.size), 0);
  await js(window => { window.first = window.mount("first"); window.second = window.mount("second"); return window.ready; });
  const state = ({ webMcpTools }) => webMcpTools.get('repotown_city_state').execute({});
  await js(window => { window.query = window.webMcpTools.get('repotown_city_query'); });
  assert.deepEqual((await js(state)).cities.map(c => c.id), ["first", "second"]);
  assert.ok((await js(state)).queries.includes("ui"));
  assert.ok(await js(({ query }) => query.inputSchema.properties.what.enum.includes('ui')));
  const [ui, directUI] = await js(({ query, RepoTown }) => Promise.all([
    query.execute({ city: "first", what: "ui", limit: 1 }),
    RepoTown.query("first", { what: "ui", limit: 1 }),
  ]));
  assert.deepEqual(ui, directUI);
  assert.equal(ui.contributions.items.length, 1);
  assert.equal(ui.contributions.more, ui.contributions.total - 1);
  await assert.rejects(js(({ query }) => query.execute({ city: "private", what: "ui" })), /unknown city private/);
  await assert.rejects(js(({ webMcpTools }) => webMcpTools.get("repotown_city_fit").execute({city:"private", refs:["branch"]})), /unknown city private/);
  await assert.rejects(js(({ webMcpTools }) => webMcpTools.get("repotown_city_inspect").execute({city:"private", ref:"fix"})), /unknown city private/);
  await assert.rejects(js(({ query }) => query.execute({ what: "state" })), /2 cities are live/);
  await assert.rejects(js(({ query }) => query.execute({ city: "private", what: "state" })), /unknown city private/);
  await assert.rejects(js(({ query }) => query.execute({ what: "state" }, { signal: AbortSignal.abort() })), /AbortError/);
  await js(({ first }) => first.destroy());
  assert.equal((await js(({ query }) => query.execute({ what: "state" }))).id, "second");
  await js(({ second }) => second.destroy());
  assert.equal(await js(({ webMcpTools }) => webMcpTools.size), 0);
  await js(window => { window.third = window.mount("third"); return window.ready; });
  await assert.rejects(js(({ query }) => query.execute({ what: "state" })), /AbortError/);
  assert.deepEqual((await js(state)).cities.map(c => c.id), ["third"]);
});

test("entity framing fits the projected lots immediately without selecting or stepping", browserOptions, async t => {
  const { send, js, navigate } = await page(t);
  await mockWebMcp(send);
  await send("Emulation.setDeviceMetricsOverride", { width: 820, height: 720, deviceScaleFactor: 1, mobile: false });
  const url = "/public/?config=%7B%7D&cityTime";
  await navigate(url);
  const state = () => js(({ RepoTown }) => RepoTown.query("town", "state"));
  const before = await state();
  const fit = refs => js(({ webMcpTools }, refs) => webMcpTools.get("repotown_city_fit").execute({refs:refs}), refs);
  const result = await fit(["triage", "#2", "fix"]);
  assert.deepEqual(result.ids, ["triage", "fix"]);
  assert.equal(result.city, "town");
  const after = await state();
  assert.deepEqual(after.camera, result.camera);
  assert.ok(after.camera.zoom > before.camera.zoom);
  assert.deepEqual([after.live, after.frame, after.navigationStep, after.selected], [false, 0, 0, null]);
  const [a, b] = await js(({ town }) => ["triage", "fix"].map(id => town.viewer.locate(id)));
  // The triage workflow is a 2x1 building (0.92 by 0.42 lot units); the fix PR is 1x1 (0.42 by 0.42).
  const ra = (0.92 + 0.42) / Math.SQRT2 * after.camera.zoom, rb = 0.42 * Math.SQRT2 * after.camera.zoom;
  const left = Math.min(a.x - ra, b.x - rb), right = Math.max(a.x + ra, b.x + rb);
  assert.ok(left >= 82 - 0.01 && right <= 738 + 0.01);
  assert.ok(Math.abs(left + right - 820) < 0.01);
  await assert.rejects(fit(["bug", "unknown"]), /no position/);
  await assert.rejects(fit([]), /refs/);
  await assert.rejects(fit([2]), /refs/);
  assert.deepEqual((await state()).camera, after.camera);
  const options = parseCLI(["http://localhost/", "city", "town", "screenshot", "fit=bug,fix"]);
  assert.ok("args" in options);
  const shot = await inspectCity(send, options);
  assert.match(shot.dataUrl, /^data:image\/png;base64,/);
  const focused = (await state()).camera;
  assert.notDeepEqual(focused, after.camera);
  await navigate(`${url}&cityFit=bug&cityFit=%232`);
  const initial = (await state()).camera;
  for (const key of ["x", "z", "zoom"]) assert.ok(Math.abs(initial[key] - focused[key]) < 1e-8);
  const person = await js(({ RepoTown }) => RepoTown.query("town", "npcs").items[0].id);
  const mixed = await fit([person, "playbook:+"]);
  assert.deepEqual(mixed.ids, [person, "playbook:+"]);
  await js(({ town }) => town.viewer.fit());
  await js(({ RepoTown }) => RepoTown.advanceTime("town", {wall:1}));
  const overview = (await state()).camera;
  for (const key of ["x", "z", "zoom"]) assert.ok(Math.abs(overview[key] - before.camera[key]) < 1e-8);
});

test("diagnose city and the city WebMCP tools read a standalone city game's state", browserOptions, async t => {
  const { send, js, navigate } = await page(t);
  await mockWebMcp(send);
  await navigate("/test/fixtures/diagnose.html?cityTime");
  const d = (_, target, query, advance) => inspectCity(send, { target, query, advance });
  const tool = (name, input = {}) => js(({ webMcpTools }, name, input) => webMcpTools.get(name).execute(input, { signal: new AbortController().signal }), name, input);
  const tools = () => js(({ webMcpTools }) => [...webMcpTools.keys()].filter(n => n.startsWith('repotown_city_')));
  const shot = await d("city", "town", { what: "screenshot" }, { wall: 0 });
  assert.deepEqual([shot.wallTime, shot.time, shot.frame], [0, 0, 0]);
  assert.equal(shot.city, "town");
  assert.match(shot.dataUrl, /^data:image\/png;base64,iVBORw0KGgo/);
  assert.ok(await js(({ webMcpTools }) => webMcpTools.get('repotown_city_query').inputSchema.properties.what.enum.includes('screenshot')));
  const live = await tool("repotown_city_query", { what: "screenshot", city: "town" });
  assert.equal(live.frame, 0);
  assert.match(live.dataUrl, /^data:image\/png;base64,iVBORw0KGgo/);
  const catalog = await tool("repotown_city_query", { what: "levels", city: "town", match: "agent-context" });
  assert.equal(catalog.total, 1);
  assert.equal(catalog.attempt, null);
  const lesson = await tool("repotown_city_query", { what: "level", city: "town", ref: catalog.items[0].id });
  assert.match(lesson.sources.head, /held\(RIGHT\)/);
  assert.doesNotMatch(lesson.sources.base, /held\(RIGHT\)/);
  assert.equal(lesson.progress, null);
  const town = await d("city", "town");
  const workbenches = await js(({ RepoTown }) => RepoTown.playbooks.length + 1);
  assert.deepEqual(town.cities.map(c => [c.id, c.repo, c.game, c.npcs, c.entities]), [["town", "octo-org/fixture-city", "fixture", 2, 5 + workbenches]]);
  const tables = await d("city", "town", { what: "entities", kind: "playbook" });
  assert.equal(tables.total, workbenches);
  const room = await d("city", "town", { what: "entities", kind: "meeting" });
  assert.deepEqual(room.items.map(e => [e.id, e.state]).sort(), [["meeting:cafeteria", "idle"], ["meeting:room", "idle"]]);
  const empty = tables.items.find(e => e.state === "empty");
  assert.deepEqual((await tool("repotown_city_query", { what: "entity", ref: empty.id })).lot, empty.lot);
  assert.equal(town.cities[0].vitals.openPulls, 1);
  assert.deepEqual(await tools(), ["repotown_city_state", "repotown_city_query", "repotown_city_fit", "repotown_city_inspect"]);
  assert.ok(await js(({ webMcpTools }) => [...webMcpTools.values()].every(t => t.annotations.readOnlyHint === ['repotown_city_state','repotown_city_query'].includes(t.name) && t.annotations.untrustedContentHint)));
  await assert.rejects(tool("repotown_city_state", { game: 2 }), /unknown argument game/);
  await assert.rejects(tool("repotown_city_query", {}), /missing what/);
  await assert.rejects(tool("repotown_city_query", { what: "entities", limit: 501 }), /limit/);
  await assert.rejects(tool("repotown_city_query", { what: "events", type: 1 }), /type must be a string/);
  await js(({ document }) => document.querySelector('button').click());
  const merged = await d("city", "town", { what: "entity", ref: "#2" });
  assert.deepEqual([merged.city, merged.id, merged.kind, merged.state, merged.closes, merged.stack.feature], ["town", "pull-2", "pull", "merged", "issue-1", ""]);
  assert.deepEqual((await d("city", "town", { what: "entities", kind: "issue" })).items.map(e => [e.id, e.ref, e.state]), [["issue-1", "#1", "closed"]]);

  // The planted script error reaches errors, the NPC and the event log, through WebMCP as well.
  assert.equal((await tool("repotown_city_query", { what: "errors" })).total, 0);
  await assert.rejects(d("city", null, null, { wall: 1, game: 2 }), /exactly one/);
  await assert.rejects(d("city", null, null, { game: -1 }), /seconds/);
  const partial = await d("city", null, { what: "state" }, { wall: 0.01 });
  assert.deepEqual([partial.wallTime, partial.frame], [0.01, 0]);
  const early = await d("city", null, { what: "state" }, { wall: 0.09 });
  assert.deepEqual([early.wallTime, early.frame, early.errors], [0.1, 1, 0]);
  const later = await d("city", null, { what: "screenshot" }, { game: 2 });
  assert.deepEqual([later.wallTime, later.time, later.frame], [4.1, 2.033, 61]);
  assert.ok(await js(({ RepoTown }) => {
    const shot = () => RepoTown.query("town", "screenshot").dataUrl;
    const first = shot();
    return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(first === shot()))));
  }));
  const errors = await tool("repotown_city_query", { what: "errors" });
  assert.deepEqual(errors.items.map(e => [e.id, e.script, e.message]), [["ducky", "clumsy", "dropped the build"]]);
  const ducky = await tool("repotown_city_query", { what: "npc", ref: "ducky", city: "town" });
  assert.deepEqual([ducky.script, ducky.avatar, ducky.error, ducky.visits], ["clumsy", "ducky", "dropped the build", ["issue-1"]]);
  assert.deepEqual((await tool("repotown_city_query", { what: "npcs", state: "error" })).items.map(n => n.id), ["ducky"]);
  const events = await tool("repotown_city_query", { what: "events", type: "npc:" });
  assert.ok(events.items.some(e => e.type === "npc:error" && e.id === "ducky" && e.message === "dropped the build"), JSON.stringify(events.items));
  const state = await tool("repotown_city_state");
  assert.deepEqual(state.cities.map(c => [c.id, c.errors]), [["town", 1]]);
  assert.ok(state.queries.includes("events"));
  await assert.rejects(tool("repotown_city_query", { what: "nothing" }), /what must be one of/);
  await assert.rejects(tool("repotown_city_query", { what: "entity", ref: "#99" }), /no building or person #99/);
  assert.deepEqual(await js(window => {
    const C = window.RepoTown, box = window.document.createElement("div"), url = window.location.href;
    window.document.body.append(box);
    const check = (search, options = {}) => {
      window.history.replaceState(null, "", search);
      const v = C.view(box, { name: "test" }, { id: "probe", motion: false, ...options });
      try {
        const wall = C.advanceTime("probe", { wall: 2 });
        const game = C.advanceTime("probe", { game: 1 });
        return [wall.wallTime, wall.frame, game.frame];
      } catch (e) {
        if (!e.message.includes("time travel requires")) throw e;
        return false;
      } finally { v.destroy(); }
    };
    const results = [check("?cityTime"), check("?diagnose"), check("?debug&cityTime"),
      check("?cityTime&room"), check("?cityTime", { playlist: {} })];
    const room = window.RepoTownRoom;
    window.RepoTownRoom = { status: () => "connecting" };
    results.push(check("?cityTime"));
    window.RepoTownRoom = room;
    window.history.replaceState(null, "", url);
    box.remove();
    return results;
  }), [[2, 30, 60], false, [2, 30, 60], false, false, false]);
  await assert.rejects(d("city", "missing", { what: "npcs" }), /missing/);
});
