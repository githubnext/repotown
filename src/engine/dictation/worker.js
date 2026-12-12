import { modelCache } from "./cache.js";
import { messages, correction } from "./correct.js";

const vocabulary = "" /* DICTATION.md */;
const runtime = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js";
const speech = "onnx-community/whisper-base", vocabularyModel = "onnx-community/Qwen2.5-0.5B-Instruct";
const whisper = "27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c", qwen = "22942cb7d7ba4cc81bb4673549ca4d4614469b5e";
let previousStatus;
function status(message) {
  if (message !== previousStatus) self.postMessage({ status: message });
  previousStatus = message;
}
let transcriber, generator, cache, device, precision;

async function cachedModels() {
  const keys = await cache.keys();
  const cached = (model, revision, files) => files.every(file => keys.has(`https://huggingface.co/${model}/resolve/${revision}/${file}`));
  const common = ["config.json", "tokenizer.json", "tokenizer_config.json", "generation_config.json"];
  const encoder = device === "webgpu" ? "encoder_model" : "encoder_model_quantized";
  const decoder = device === "webgpu" ? "decoder_model_merged_q4" : "decoder_model_merged_quantized";
  return cached(speech, whisper, [...common, "preprocessor_config.json", `onnx/${encoder}.onnx`, `onnx/${decoder}.onnx`])
    && cached(vocabularyModel, qwen, [...common, `onnx/model_${precision}.onnx`]);
}

async function load(download) {
  const { pipeline, env } = await import(runtime);
  // Only the explicit Download action may fetch model files, even if the
  // browser evicts the cache between the initial check and transcription.
  env.allowRemoteModels = download;
  env.allowLocalModels = !download;
  env.useBrowserCache = false;
  env.useCustomCache = true;
  env.customCache = cache;
  env.backends.onnx.wasm.numThreads = 1;
  const progress = label => ({ status: phase, loaded, total }) => {
    if (phase === "progress" && total > 1024 * 1024) status(`Loading ${label} model · ${Math.round(100 * loaded / total)}%`);
  };
  status("Loading speech model…");
  const dtype = device === "webgpu" ? { encoder_model: "fp32", decoder_model_merged: "q4" } : "q8";
  transcriber = await pipeline("automatic-speech-recognition", speech, {
    device, dtype, revision: whisper, progress_callback: progress("speech"),
  });
  status("Loading vocabulary model…");
  generator = await pipeline("text-generation", vocabularyModel, {
    device, dtype: precision, revision: qwen, progress_callback: progress("vocabulary"),
  });
}

self.onmessage = async ({ data }) => {
  let raw = "";
  try {
    if (data === "check") {
      const adapter = await navigator["gpu"]?.requestAdapter();
      device = adapter ? "webgpu" : "wasm";
      precision = adapter?.features.has("shader-f16") ? "q4f16" : "q4";
      cache = await modelCache();
      return self.postMessage({ cached: await cachedModels() });
    }
    if (!generator) await load(data === "download");
    if (data === "download") {
      if (!await cachedModels()) return self.postMessage({ error: "Could not save all models. Free up browser storage and try again." });
      return self.postMessage({ ready: true });
    }
    status("Transcribing…");
    raw = (await transcriber(data, { language: "english", task: "transcribe" })).text.trim();
    if (!raw) throw new Error("No speech detected. Hold to try again.");
    status("Checking vocabulary…");
    const [out] = await generator(messages(raw, vocabulary), { do_sample: false, max_new_tokens: 192 });
    self.postMessage({ text: correction(raw, out.generated_text.at(-1).content) });
  } catch (error) {
    console.warn("RepoTown: local dictation failed", error);
    if (raw) self.postMessage({ text: raw, warning: "Vocabulary unavailable. Inserted original speech." });
    else if (data === "check") self.postMessage({ error: "Cannot open dictation storage. Allow site data and retry." });
    else if (!generator) self.postMessage({ error: "Could not load dictation models. Check your connection and available storage, then retry." });
    else self.postMessage({ error: "No speech recognized. Try again." });
  }
};
