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
let transcriber, cache, device, precision;
// Qwen pipelines by dtype. Clover commands always use q4: q4f16 replies are often malformed on Apple GPUs.
const generators = {};
const dtypeOf = model => model === "commands" ? "q4" : precision;

async function cachedModel(model) {
  const keys = await cache.keys();
  const cached = (name, revision, files) => files.every(file => keys.has(`https://huggingface.co/${name}/resolve/${revision}/${file}`));
  const common = ["config.json", "tokenizer.json", "tokenizer_config.json", "generation_config.json"];
  if (model !== "speech") return cached(vocabularyModel, qwen, [...common, `onnx/model_${dtypeOf(model)}.onnx`]);
  const encoder = device === "webgpu" ? "encoder_model" : "encoder_model_quantized";
  const decoder = device === "webgpu" ? "decoder_model_merged_q4" : "decoder_model_merged_quantized";
  return cached(speech, whisper, [...common, "preprocessor_config.json", `onnx/${encoder}.onnx`, `onnx/${decoder}.onnx`]);
}

async function load(model, download) {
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
  if (model !== "speech") {
    status(model === "commands" ? "Loading Clover model…" : "Loading cleanup model…");
    generators[dtypeOf(model)] = await pipeline("text-generation", vocabularyModel, {
      device, dtype: dtypeOf(model), revision: qwen, progress_callback: progress(model === "commands" ? "Clover" : "cleanup"),
    });
  } else {
    status("Loading speech model…");
    const dtype = device === "webgpu" ? { encoder_model: "fp32", decoder_model_merged: "q4" } : "q8";
    transcriber = await pipeline("automatic-speech-recognition", speech, {
      device, dtype, revision: whisper, progress_callback: progress("speech"),
    });
  }
}

self.onmessage = async ({ data }) => {
  const { action, model } = data;
  const loaded = () => model === "speech" ? transcriber : generators[dtypeOf(model)];
  const generator = () => generators[dtypeOf(model)];
  try {
    if (action === "check") {
      if (!cache) {
        const adapter = await navigator["gpu"]?.requestAdapter();
        device = adapter ? "webgpu" : "wasm";
        precision = adapter?.features.has("shader-f16") ? "q4f16" : "q4";
        cache = await modelCache();
      }
      return self.postMessage({ cached: await cachedModel(model) });
    }
    if (!loaded()) await load(model, action === "download");
    if (action === "download") {
      if (!await cachedModel(model)) return self.postMessage({ error: "Could not save the model. Free up browser storage and try again." });
      return self.postMessage({ ready: true });
    }
    if (model === "commands") {
      // Clover commands: pick one action id from a fixed list; the page validates the choice.
      const [out] = await generator()(data.messages, { do_sample: false, max_new_tokens: 6 });
      return self.postMessage({ choice: out.generated_text.at(-1).content });
    }
    if (model === "cleanup") {
      status("Cleaning up text…");
      const lines = data.text.split("\n");
      for (const [i, line] of lines.entries()) {
        const raw = line.trim();
        if (!raw) continue;
        const [out] = await generator()(messages(raw, vocabulary), { do_sample: false, max_new_tokens: Math.max(192, raw.length) });
        const text = correction(raw, out.generated_text.at(-1).content);
        lines[i] = line.replace(raw, () => text);
      }
      return self.postMessage({ text: lines.join("\n") });
    }
    status("Transcribing…");
    const text = (await transcriber(data.audio, { language: "english", task: "transcribe" })).text.trim();
    self.postMessage(text ? { text } : { error: "No speech recognized. Try again." });
  } catch (error) {
    console.warn("RepoTown: local dictation failed", error);
    if (action === "check") self.postMessage({ error: "Cannot open dictation storage. Allow site data and retry." });
    else if (!loaded()) self.postMessage({ error: `Could not load the ${model === "commands" ? "Clover" : model} model. Check your connection and storage, then retry.` });
    else self.postMessage({ error: model === "commands" ? "Clover couldn’t finish. Try again." : model === "cleanup" ? "Cleanup failed. Your text is unchanged." : "Transcription failed. Try again." });
  }
};
