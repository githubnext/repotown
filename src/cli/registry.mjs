// Declarative command registry, argument parser, help renderer, and structured error/exit-code contract.
import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";

export const EXIT_CODES = Object.freeze({
  OK: 0,
  ERROR: 1,
  USAGE: 2,
  VALIDATION: 3,
  NOT_FOUND: 4,
  CONFLICT: 5,
  BUDGET: 6,
  CONFIG: 78,
  SIGINT: 130,
  SIGTERM: 143,
});

export class CliError extends Error {
  /**
   * @param {string} message
   * @param {{ code?: string, exitCode?: number, hint?: string, details?: unknown }} [options]
   */
  constructor(message, { code = "ERR_CLI", exitCode = EXIT_CODES.ERROR, hint, details } = {}) {
    super(message);
    this.name = "CliError";
    this.code = code;
    this.exitCode = exitCode;
    if (hint) this.hint = hint;
    if (details !== undefined) this.details = details;
  }
}

export const usageError = (message, hint) =>
  new CliError(message, { code: "ERR_USAGE", exitCode: EXIT_CODES.USAGE, hint });
export const validationError = (message, details) =>
  new CliError(message, { code: "ERR_VALIDATION", exitCode: EXIT_CODES.VALIDATION, details });
export const notFoundError = (message, hint) =>
  new CliError(message, { code: "ERR_NOT_FOUND", exitCode: EXIT_CODES.NOT_FOUND, hint });
export const conflictError = (message, hint) =>
  new CliError(message, { code: "ERR_CONFLICT", exitCode: EXIT_CODES.CONFLICT, hint });
export const budgetError = (message, details) =>
  new CliError(message, { code: "ERR_BUDGET", exitCode: EXIT_CODES.BUDGET, details });

/**
 * @typedef {{
 *   type: "boolean" | "string",
 *   short?: string,
 *   multiple?: boolean,
 *   default?: unknown,
 *   description: string,
 *   valueName?: string,
 *   enum?: readonly string[]
 * }} OptionSpec
 *
 * @typedef {{
 *   name: string,
 *   required?: boolean,
 *   variadic?: boolean,
 *   description: string
 * }} PositionalSpec
 *
 * @typedef {{
 *   name: string,
 *   summary: string,
 *   description?: string,
 *   category?: string,
 *   aliases?: readonly string[],
 *   positionals?: readonly PositionalSpec[],
 *   options?: Record<string, OptionSpec>,
 *   examples?: readonly string[],
 *   passthrough?: boolean,
 *   subcommands?: readonly CommandSpec[],
 *   run?: (ctx: {
 *     positionals: string[],
 *     values: Record<string, any>,
 *     rawArgs: string[],
 *     cwd: string,
 *     repoRoot: string,
 *     stdout: { write: (chunk: string) => unknown },
 *     stderr: { write: (chunk: string) => unknown },
 *     signal?: AbortSignal
 *   }) => Promise<unknown> | unknown
 * }} CommandSpec
 */

const GLOBAL_OPTIONS = {
  help: { type: "boolean", short: "h", description: "Show contextual help and usage" },
  json: { type: "boolean", description: "Emit structured JSON on stdout" },
  jsonl: { type: "boolean", description: "Emit newline-delimited JSON records on stdout" },
  out: { type: "string", valueName: "FILE", description: "Write machine-readable output to FILE" },
};

function formatPositional(pos) {
  const token = pos.variadic ? `${pos.name}...` : pos.name;
  return pos.required ? `<${token}>` : `[${token}]`;
}

export function renderHelp(chain, command) {
  const path = chain.map(c => c.name).join(" ");
  const lines = [`${path} — ${command.summary}`];
  if (command.description) lines.push("", command.description);
  const posUsage = (command.positionals ?? []).map(formatPositional).join(" ");
  const subUsage = command.subcommands?.length ? "<command>" : "";
  const optUsage = "[options]";
  lines.push("", `Usage: ${[path, subUsage, posUsage, optUsage].filter(Boolean).join(" ")}`);

  if (command.subcommands?.length) {
    const groups = new Map();
    for (const sub of command.subcommands) {
      const group = sub.category ?? "Commands";
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push(sub);
    }
    const width = Math.max(14, ...command.subcommands.map(s => s.name.length + 2));
    for (const [group, items] of groups) {
      lines.push("", `${group}:`);
      for (const sub of items) {
        lines.push(`  ${sub.name.padEnd(width)}${sub.summary}`);
      }
    }
  }

  if (command.positionals?.length) {
    lines.push("", "Arguments:");
    const width = Math.max(14, ...command.positionals.map(p => formatPositional(p).length + 2));
    for (const pos of command.positionals) {
      lines.push(`  ${formatPositional(pos).padEnd(width)}${pos.description}`);
    }
  }

  const allOptions = { ...(command.options ?? {}), ...GLOBAL_OPTIONS };
  const optionEntries = Object.entries(allOptions);
  if (optionEntries.length) {
    lines.push("", "Options:");
    const formatted = optionEntries.map(([name, spec]) => {
      const short = spec.short ? `-${spec.short}, ` : "    ";
      const val = spec.type === "string" ? ` <${spec.valueName ?? "VALUE"}>` : "";
      return [`${short}--${name}${val}`, spec.description];
    });
    const width = Math.max(20, ...formatted.map(([flag]) => flag.length + 2));
    for (const [flag, desc] of formatted) lines.push(`  ${flag.padEnd(width)}${desc}`);
  }

  if (command.examples?.length) {
    lines.push("", "Examples:");
    for (const example of command.examples) lines.push(`  ${example}`);
  }

  return `${lines.join("\n")}\n`;
}

export function commandSchema(command, prefix = []) {
  const fullPath = [...prefix, command.name];
  const properties = {};
  for (const [key, opt] of Object.entries({ ...(command.options ?? {}), ...GLOBAL_OPTIONS })) {
    const base = opt.type === "boolean" ? { type: "boolean" } : {
      type: "string",
      ...(opt.enum ? { enum: [...opt.enum] } : {}),
    };
    properties[key] = {
      ...(opt.multiple ? { type: "array", items: base } : base),
      description: opt.description,
      ...(opt.default !== undefined ? { default: opt.default } : {}),
    };
  }
  return {
    command: fullPath.join(" "),
    name: command.name,
    category: command.category ?? null,
    summary: command.summary,
    description: command.description ?? null,
    aliases: command.aliases ? [...command.aliases] : [],
    positionals: (command.positionals ?? []).map(p => ({
      name: p.name,
      required: Boolean(p.required),
      variadic: Boolean(p.variadic),
      description: p.description,
    })),
    optionsSchema: {
      type: "object",
      additionalProperties: Boolean(command.passthrough),
      properties,
    },
    examples: command.examples ? [...command.examples] : [],
    ...(command.subcommands?.length
      ? { subcommands: command.subcommands.map(sub => commandSchema(sub, fullPath)) }
      : {}),
  };
}

function matchSubcommand(command, token) {
  if (!command.subcommands || !token || token.startsWith("-")) return null;
  return command.subcommands.find(sub => sub.name === token || sub.aliases?.includes(token)) ?? null;
}

/**
 * @param {unknown} payload
 * @param {{ values: Record<string, any>, stdout?: { write: (chunk: string) => unknown }, formatText?: (payload: any) => string }} options
 */
export async function emitOutput(payload, { values, stdout = process.stdout, formatText }) {
  if (payload === undefined) return;
  if (values.jsonl) {
    const items = Array.isArray(payload) ? payload : [payload];
    const text = items.map(item => JSON.stringify(item)).join("\n") + (items.length ? "\n" : "");
    if (values.out) await writeFile(values.out, text, "utf8");
    else stdout.write(text);
    return;
  }
  if (values.json || values.out) {
    const text = `${JSON.stringify(payload, null, 2)}\n`;
    if (values.out) await writeFile(values.out, text, "utf8");
    if (values.json || !formatText) {
      if (!values.out) stdout.write(text);
      return;
    }
  }
  if (formatText) {
    const rendered = formatText(payload);
    if (rendered) stdout.write(rendered.endsWith("\n") ? rendered : `${rendered}\n`);
  } else if (typeof payload === "string") {
    stdout.write(payload.endsWith("\n") ? payload : `${payload}\n`);
  } else {
    stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  }
}

export async function executeCli(rootCommand, argv, env = {}) {
  const cwd = env.cwd ?? process.cwd();
  const repoRoot = env.repoRoot ?? process.env.REPOTOWN_ROOT ?? cwd;
  const stdout = env.stdout ?? process.stdout;
  const stderr = env.stderr ?? process.stderr;
  const chain = [rootCommand];
  let current = rootCommand;
  let index = 0;

  while (index < argv.length) {
    const token = argv[index];
    const next = matchSubcommand(current, token);
    if (!next) break;
    chain.push(next);
    current = next;
    index++;
    if (current.passthrough) break;
  }

  const remaining = argv.slice(index);
  const wantJsonError = argv.includes("--json") || argv.includes("--jsonl");

  try {
    if (current.passthrough) {
      if (remaining.length === 1 && (remaining[0] === "--help" || remaining[0] === "-h")) {
        stdout.write(renderHelp(chain, current));
        return EXIT_CODES.OK;
      }
      await current.run({
        positionals: remaining,
        values: {},
        rawArgs: remaining,
        cwd,
        repoRoot,
        stdout,
        stderr,
        signal: env.signal,
      });
      return EXIT_CODES.OK;
    }

    /** @type {import("node:util").ParseArgsOptionsConfig} */
    const parseOptions = {};
    for (const [name, spec] of Object.entries({ ...GLOBAL_OPTIONS, ...(current.options ?? {}) })) {
      parseOptions[name] = {
        type: spec.type,
        ...(spec.short ? { short: spec.short } : {}),
        ...(spec.multiple ? { multiple: true } : {}),
        ...(spec.default !== undefined ? { default: spec.default } : {}),
      };
    }

    let parsed;
    try {
      parsed = parseArgs({ args: remaining, options: parseOptions, allowPositionals: true, strict: true });
    } catch (err) {
      throw usageError(err.message, `Run '${chain.map(c => c.name).join(" ")} --help' for usage.`);
    }

    const { values, positionals } = parsed;
    if (values.help) {
      if (values.json) {
        stdout.write(`${JSON.stringify(commandSchema(current, chain.slice(0, -1).map(c => c.name)), null, 2)}\n`);
      } else {
        stdout.write(renderHelp(chain, current));
      }
      return EXIT_CODES.OK;
    }

    if (current.subcommands?.length && !current.run) {
      if (positionals.length > 0) {
        throw usageError(
          `Unknown ${chain.map(c => c.name).join(" ")} command: ${positionals[0]}`,
          `Run '${chain.map(c => c.name).join(" ")} --help' to list available commands.`,
        );
      }
      stdout.write(renderHelp(chain, current));
      return EXIT_CODES.OK;
    }

    const specs = current.positionals ?? [];
    const minArgs = specs.filter(p => p.required).length;
    const maxArgs = specs.some(p => p.variadic) ? Infinity : specs.length;
    if (positionals.length < minArgs || positionals.length > maxArgs) {
      const usage = `${chain.map(c => c.name).join(" ")}${specs.length ? " " + specs.map(formatPositional).join(" ") : ""}`;
      throw usageError(
        `Expected ${minArgs === maxArgs ? minArgs : `${minArgs}..${maxArgs === Infinity ? "N" : maxArgs}`} positional argument(s), got ${positionals.length}.`,
        `Usage: ${usage}`,
      );
    }

    for (const [key, opt] of Object.entries(current.options ?? {})) {
      if (opt.enum && values[key] !== undefined) {
        const list = Array.isArray(values[key]) ? values[key] : [values[key]];
        for (const item of list) {
          if (!opt.enum.includes(item)) {
            throw usageError(`Invalid --${key} "${item}". Expected one of: ${opt.enum.join(", ")}`);
          }
        }
      }
    }

    await current.run({
      positionals,
      values,
      rawArgs: remaining,
      cwd,
      repoRoot,
      stdout,
      stderr,
      signal: env.signal,
    });
    return EXIT_CODES.OK;
  } catch (error) {
    const cliErr = error instanceof CliError
      ? error
      : new CliError(error?.message || String(error), {
        code: error?.code && typeof error.code === "string" ? error.code : "ERR_EXECUTION",
        exitCode: EXIT_CODES.ERROR,
      });
    const payload = {
      ok: false,
      error: {
        code: cliErr.code,
        message: cliErr.message,
        exitCode: cliErr.exitCode,
        ...(cliErr.hint ? { hint: cliErr.hint } : {}),
        ...(cliErr.details !== undefined ? { details: cliErr.details } : {}),
      },
    };
    if (wantJsonError) {
      stderr.write(`${JSON.stringify(payload)}\n`);
    } else {
      stderr.write(`repotown: ${cliErr.message}\n`);
      if (cliErr.hint) stderr.write(`  Hint: ${cliErr.hint}\n`);
    }
    return cliErr.exitCode;
  }
}
