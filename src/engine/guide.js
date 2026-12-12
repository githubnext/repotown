import { localModels } from "./dictation/models.js";
import { commandCandidates, commandMessages, parseChoice } from "./commands.js";

const INSTRUCTIONS = "After download, type /clover and a request to search pull requests, factories and islands. Press Esc to cancel.";

/**
 * The /clover skill's local model, on the same service, cache and download dialog as dictation and text cleanup.
 * @param {HTMLElement} host
 * @param {(text: string) => void} [onStatus] loading progress while the dialog is closed
 */
export function townGuide(host, onStatus = () => {}) {
  const models = localModels(host.ownerDocument);
  /** Resolves true once Qwen is on this device; false when the player cancels the download. */
  function prepare() {
    return new Promise((resolve, reject) => models.setup("commands", {
      container: () => host.closest(".ccity-fs") || host,
      instructions: INSTRUCTIONS,
      status: onStatus,
      error: message => reject(new Error(message)),
      ready: () => resolve(true),
      cancelled: () => resolve(false),
    }));
  }
  /** The action the model chose for request, null for no match, or undefined when the download was cancelled. */
  async function choose(request, actions) {
    // No candidates means no supported action: answer "no match" without downloading or running the model.
    const candidates = commandCandidates(request, actions);
    if (!candidates.length) return null;
    if (!await prepare()) return undefined;
    const data = await new Promise(resolve => models.post({ action: "run", model: "commands", messages: commandMessages(request, candidates) },
      resolve, { onStatus }));
    if (data.cancelled) return undefined;
    if (data.error) throw new Error(data.error);
    return parseChoice(data.choice, candidates);
  }
  return { prepare, choose };
}
