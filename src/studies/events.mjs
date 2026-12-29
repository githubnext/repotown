// Structured study lifecycle observability, JSONL event & log streams, and cursor pagination.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const STUDY_EVENT_TYPES = Object.freeze([
  "study.planned",
  "study.started",
  "arm.started",
  "trial.started",
  "trial.progress",
  "trial.completed",
  "trial.failed",
  "checkpoint.saved",
  "budget.updated",
  "convergence.updated",
  "validation.failed",
  "artifact.created",
  "study.completed",
  "study.failed",
  "study.cancelled",
]);

const VALID_TYPES = new Set(STUDY_EVENT_TYPES);

/**
 * @typedef {{
 *   seq: number,
 *   timestamp: string,
 *   runId: string,
 *   studyId: string,
 *   correlationId: string,
 *   type: string,
 *   phase: string,
 *   arm?: string,
 *   seed?: number,
 *   trialId?: string,
 *   progress?: Record<string, any>,
 *   budget?: Record<string, any>,
 *   data: Record<string, any>
 * }} StudyEvent
 */

/**
 * Parse a JSONL file safely, skipping trailing empty lines or torn partial lines.
 * @param {string} filePath
 * @returns {any[]}
 */
function readJsonlRecords(filePath) {
  if (!existsSync(filePath)) return [];
  const raw = readFileSync(filePath, "utf8");
  if (!raw.trim()) return [];
  const records = [];
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      records.push(JSON.parse(trimmed));
    } catch {
      // Ignore torn partial line from an abrupt process crash
    }
  }
  return records;
}

/**
 * Create a monotonic event and log writer for a run directory.
 * Resumes sequence numbering cleanly when appending to an existing run.
 * @param {{
 *   runDir: string,
 *   runId: string,
 *   studyId: string,
 *   correlationId: string,
 *   otelExporter?: { exportEvent: (event: StudyEvent) => Promise<boolean> | unknown } | null,
 *   onEvent?: ((event: StudyEvent) => void) | null
 * }} options
 */
export function createRunObserver({
  runDir,
  runId,
  studyId,
  correlationId,
  otelExporter = null,
  onEvent = null,
}) {
  const eventsPath = join(runDir, "events.jsonl");
  const logsPath = join(runDir, "logs.jsonl");

  const existingEvents = readJsonlRecords(eventsPath);
  const existingLogs = readJsonlRecords(logsPath);
  let eventSeq = existingEvents.reduce((max, e) => Math.max(max, Number(e?.seq) || 0), 0);
  let logSeq = existingLogs.reduce((max, l) => Math.max(max, Number(l?.seq) || 0), 0);

  /**
   * Append a diagnostic log line to logs.jsonl.
   * @param {"debug" | "info" | "warn" | "error"} level
   * @param {string} message
   * @param {{ source?: string, details?: unknown }} [meta]
   */
  function log(level, message, meta = {}) {
    const entry = {
      seq: ++logSeq,
      timestamp: new Date().toISOString(),
      runId,
      studyId,
      level,
      source: meta.source ?? "studies-runner",
      message,
      ...(meta.details !== undefined ? { details: meta.details } : {}),
    };
    appendFileSync(logsPath, `${JSON.stringify(entry)}\n`, "utf8");
    return entry;
  }

  /**
   * Emit a structured lifecycle event to events.jsonl, optional callback, and optional OTel exporter.
   * @param {string} type
   * @param {{
   *   phase: string,
   *   arm?: string,
   *   seed?: number,
   *   trialId?: string,
   *   progress?: Record<string, any>,
   *   budget?: Record<string, any>,
   *   data?: Record<string, any>
   * }} payload
   * @returns {StudyEvent}
   */
  function emit(type, payload) {
    if (!VALID_TYPES.has(type)) {
      throw new Error(`Invalid study event type: ${type}`);
    }
    /** @type {StudyEvent} */
    const event = {
      seq: ++eventSeq,
      timestamp: new Date().toISOString(),
      runId,
      studyId,
      correlationId,
      type,
      phase: payload.phase,
      ...(payload.arm !== undefined ? { arm: payload.arm } : {}),
      ...(payload.seed !== undefined ? { seed: payload.seed } : {}),
      ...(payload.trialId !== undefined ? { trialId: payload.trialId } : {}),
      ...(payload.progress !== undefined ? { progress: payload.progress } : {}),
      ...(payload.budget !== undefined ? { budget: payload.budget } : {}),
      data: payload.data ?? {},
    };
    appendFileSync(eventsPath, `${JSON.stringify(event)}\n`, "utf8");
    if (onEvent) {
      try {
        onEvent(event);
      } catch (err) {
        log("warn", `onEvent listener threw: ${err?.message || err}`, { source: "observer" });
      }
    }
    if (otelExporter) {
      Promise.resolve(otelExporter.exportEvent(event)).catch(err => {
        log("warn", `OTel export failed: ${err?.message || err}`, { source: "otel" });
      });
    }
    return event;
  }

  return {
    emit,
    log,
    get currentSeq() {
      return eventSeq;
    },
  };
}

/**
 * Read incremental events from `<runDir>/events.jsonl` after `cursor`.
 * @param {string} runDir
 * @param {{ cursor?: number, limit?: number, types?: string[] | string }} [options]
 */
export function readRunEvents(runDir, options = {}) {
  const cursor = Math.max(0, Number(options.cursor ?? 0) || 0);
  const limit = Math.max(1, Math.min(500, Number(options.limit ?? 100) || 100));
  const typeFilter = options.types
    ? new Set((Array.isArray(options.types) ? options.types : String(options.types).split(",")).map(s => s.trim()).filter(Boolean))
    : null;

  const all = readJsonlRecords(join(runDir, "events.jsonl"));
  const afterCursor = all.filter(e => Number(e.seq) > cursor && (!typeFilter || typeFilter.has(e.type)));
  const page = afterCursor.slice(0, limit);
  const hasMore = afterCursor.length > page.length;
  const nextCursor = page.length > 0 ? Number(page[page.length - 1].seq) : cursor;

  return {
    events: page,
    nextCursor,
    hasMore,
    totalCount: all.length,
  };
}

/**
 * Read incremental diagnostic logs from `<runDir>/logs.jsonl` after `cursor`.
 * @param {string} runDir
 * @param {{ cursor?: number, limit?: number }} [options]
 */
export function readRunLogs(runDir, options = {}) {
  const cursor = Math.max(0, Number(options.cursor ?? 0) || 0);
  const limit = Math.max(1, Math.min(500, Number(options.limit ?? 100) || 100));

  const all = readJsonlRecords(join(runDir, "logs.jsonl"));
  const afterCursor = all.filter(l => Number(l.seq) > cursor);
  const page = afterCursor.slice(0, limit);
  const hasMore = afterCursor.length > page.length;
  const nextCursor = page.length > 0 ? Number(page[page.length - 1].seq) : cursor;

  return {
    logs: page,
    nextCursor,
    hasMore,
    totalCount: all.length,
  };
}
