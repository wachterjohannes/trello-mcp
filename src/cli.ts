#!/usr/bin/env node

import { readFile } from "fs/promises";
import { dirname, resolve as resolvePath } from "path";
import { fileURLToPath } from "url";
import { TrelloClient } from "./trello-client.js";
import { getTool, JsonSchemaProperty, ToolDefinition, tools } from "./tools.js";
import { errorMessage, loadScript, runScript, ScriptError, StepResult } from "./script.js";
import { runSetup, setupHelp, SetupOptions } from "./setup.js";

/**
 * Command line interface for the Trello tools.
 *
 * Every tool exposed over MCP is callable here with the same name and the same
 * arguments, either as a single call or as a JSON script of chained calls.
 */

class UsageError extends Error {}

async function main(argv: string[]): Promise<number> {
  const args = [...argv];

  if (args.length === 0 || args[0] === "--help" || args[0] === "-h" || args[0] === "help") {
    if (args[0] === "help" && args[1]) {
      const tool = requireTool(args[1]);
      console.log(toolHelp(tool));
      return 0;
    }
    console.log(generalHelp());
    return 0;
  }

  if (args[0] === "--version" || args[0] === "-v") {
    console.log(await readVersion());
    return 0;
  }

  const command = args.shift() as string;

  if (command === "list" || command === "tools") {
    console.log(toolList());
    return 0;
  }

  if (command === "run") {
    return await runScriptCommand(args);
  }

  if (command === "setup") {
    return await setupCommand(args);
  }

  if (command.startsWith("-")) {
    throw new UsageError(`Unknown option '${command}'. Run 'trello --help'.`);
  }

  return await runToolCommand(command, args);
}

async function runToolCommand(name: string, argv: string[]): Promise<number> {
  const tool = requireTool(name);

  if (argv.includes("--help") || argv.includes("-h")) {
    console.log(toolHelp(tool));
    return 0;
  }

  const { flags, toolArgs } = parseToolArgs(tool, argv);
  validateRequired(tool, toolArgs);

  if (flags.dryRun) {
    console.log(stringify({ tool: tool.name, args: toolArgs }, flags.compact));
    return 0;
  }

  const client = createClient();
  const result = await tool.run(client, toolArgs);
  console.log(stringify(result, flags.compact));
  return 0;
}

async function runScriptCommand(argv: string[]): Promise<number> {
  const flags = { compact: false, dryRun: false, quiet: false, continueOnError: false };
  let file: string | undefined;

  for (const arg of argv) {
    switch (arg) {
      case "--compact":
        flags.compact = true;
        break;
      case "--dry-run":
        flags.dryRun = true;
        break;
      case "--quiet":
      case "-q":
        flags.quiet = true;
        break;
      case "--continue-on-error":
        flags.continueOnError = true;
        break;
      case "--help":
      case "-h":
        console.log(runHelp());
        return 0;
      default:
        if (arg.startsWith("-") && arg !== "-") {
          throw new UsageError(`Unknown option '${arg}' for 'run'. See 'trello run --help'.`);
        }
        if (file !== undefined) {
          throw new UsageError("Only one script file can be given.");
        }
        file = arg;
    }
  }

  if (!file) {
    throw new UsageError("Missing script file. Usage: trello run <script.json>");
  }

  const script = await loadScript(file === "-" ? "-" : resolvePath(file));
  const client = flags.dryRun ? null : createClient();

  const log = (message: string) => {
    if (!flags.quiet) console.error(message);
  };

  if (script.name) log(`▶ ${script.name}`);

  let results: StepResult[];
  try {
    results = await runScript(client, script, {
      dryRun: flags.dryRun,
      continueOnError: flags.continueOnError,
      onStepStart: (step, index) => {
        const total = script.steps.length;
        const label = step.description ?? step.tool;
        log(`[${index + 1}/${total}] ${label}${flags.dryRun ? " (dry run)" : ""}`);
      },
      onStepFinish: (result) => {
        if (result.error) log(`    ✖ ${result.error}`);
      },
    });
  } catch (error) {
    if (error instanceof ScriptError) {
      throw error;
    }
    throw new Error(errorMessage(error));
  }

  console.log(stringify(results, flags.compact));
  return results.some((step) => step.error) ? 1 : 0;
}

async function setupCommand(argv: string[]): Promise<number> {
  const options: SetupOptions = {};

  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    switch (arg) {
      case "--help":
      case "-h":
        console.log(setupHelp());
        return 0;
      case "--reauth":
        options.reauth = true;
        break;
      case "--no-auth":
        options.skipAuth = true;
        break;
      case "--no-agent-skills":
        options.skipSkills = true;
        break;
      case "--dry-run":
        options.dryRun = true;
        break;
      case "--api-key":
      case "--token":
      case "--dir": {
        const value = argv[++index];
        if (value === undefined) {
          throw new UsageError(`Option '${arg}' requires a value.`);
        }
        if (arg === "--api-key") options.apiKey = value;
        else if (arg === "--token") options.token = value;
        else options.dirs = [...(options.dirs ?? []), value];
        break;
      }
      default:
        throw new UsageError(
          `Unknown option '${arg}' for 'setup'. See 'trello setup --help'.`
        );
    }
  }

  if ((options.apiKey && !options.token) || (options.token && !options.apiKey)) {
    throw new UsageError("--api-key and --token must be given together.");
  }

  return await runSetup(options);
}

interface GlobalFlags {
  compact: boolean;
  dryRun: boolean;
}

function parseToolArgs(
  tool: ToolDefinition,
  argv: string[]
): { flags: GlobalFlags; toolArgs: Record<string, unknown> } {
  const flags: GlobalFlags = { compact: false, dryRun: false };
  const properties = tool.inputSchema.properties;
  const toolArgs: Record<string, unknown> = {};
  const positionals: string[] = [];

  for (let index = 0; index < argv.length; index++) {
    const token = argv[index];

    if (token === "--compact") {
      flags.compact = true;
      continue;
    }
    if (token === "--dry-run") {
      flags.dryRun = true;
      continue;
    }
    if (token === "--json" || token.startsWith("--json=")) {
      const raw = token.startsWith("--json=") ? token.slice("--json=".length) : argv[++index];
      if (raw === undefined) {
        throw new UsageError("--json requires a JSON object argument.");
      }
      Object.assign(toolArgs, parseJsonArgs(raw));
      continue;
    }

    if (!token.startsWith("--")) {
      positionals.push(token);
      continue;
    }

    const equals = token.indexOf("=");
    const rawName = equals === -1 ? token.slice(2) : token.slice(2, equals);
    const inlineValue = equals === -1 ? undefined : token.slice(equals + 1);

    // `--no-<flag>` sets a boolean property to false.
    if (rawName.startsWith("no-") && inlineValue === undefined) {
      const key = resolveKey(rawName.slice(3), properties);
      if (key && properties[key].type === "boolean") {
        toolArgs[key] = false;
        continue;
      }
    }

    const key = resolveKey(rawName, properties);
    if (!key) {
      throw new UsageError(unknownOptionMessage(tool, token));
    }

    const property = properties[key];

    if (property.type === "boolean" && inlineValue === undefined) {
      toolArgs[key] = true;
      continue;
    }

    let value = inlineValue;
    if (value === undefined) {
      value = argv[++index];
      if (value === undefined) {
        throw new UsageError(`Option '--${rawName}' requires a value.`);
      }
    }

    if (property.type === "array") {
      const existing = (toolArgs[key] as unknown[] | undefined) ?? [];
      toolArgs[key] = [...existing, ...splitArrayValue(key, value, property)];
      continue;
    }

    toolArgs[key] = coerce(value, property, rawName);
  }

  assignPositionals(tool, positionals, toolArgs);

  return { flags, toolArgs };
}

/**
 * Required arguments may also be passed positionally, in schema order:
 *   trello add_card_comment <cardId> "<comment>"
 */
function assignPositionals(
  tool: ToolDefinition,
  positionals: string[],
  toolArgs: Record<string, unknown>
): void {
  if (positionals.length === 0) return;

  const open = (tool.inputSchema.required ?? []).filter((key) => !(key in toolArgs));

  if (positionals.length > open.length) {
    throw new UsageError(
      `Too many positional arguments for '${tool.name}'. ` +
        `Expected at most ${open.length} (${open.join(", ") || "none"}), got ${positionals.length}. ` +
        `Optional arguments must be passed as --flags.`
    );
  }

  positionals.forEach((value, index) => {
    const key = open[index];
    const property = tool.inputSchema.properties[key];
    toolArgs[key] =
      property.type === "array"
        ? splitArrayValue(key, value, property)
        : coerce(value, property, key);
  });
}

function validateRequired(tool: ToolDefinition, toolArgs: Record<string, unknown>): void {
  const missing = (tool.inputSchema.required ?? []).filter((key) => !(key in toolArgs));
  if (missing.length > 0) {
    throw new UsageError(
      `Missing required argument${missing.length > 1 ? "s" : ""} for '${tool.name}': ` +
        `${missing.map((key) => `--${key}`).join(", ")}\n\n${toolHelp(tool)}`
    );
  }
}

function parseJsonArgs(raw: string): Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new UsageError(`--json value is not valid JSON: ${errorMessage(error)}`);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new UsageError("--json value must be a JSON object.");
  }
  return parsed as Record<string, unknown>;
}

/** Matches a flag name against the schema, accepting kebab-case spellings. */
function resolveKey(
  rawName: string,
  properties: Record<string, JsonSchemaProperty>
): string | undefined {
  if (rawName in properties) return rawName;

  const camel = rawName.replace(/-([a-z])/g, (_match, char: string) => char.toUpperCase());
  if (camel in properties) return camel;

  const lowered = rawName.toLowerCase().replace(/-/g, "");
  return Object.keys(properties).find((key) => key.toLowerCase() === lowered);
}

/**
 * ID lists are comma-separated for convenience (IDs never contain commas);
 * free-text arrays such as checklist items keep commas and are repeated instead.
 */
function splitArrayValue(
  key: string,
  value: string,
  property: JsonSchemaProperty
): unknown[] {
  if (looksLikeJsonArray(value)) {
    throw new UsageError(
      `Option '--${key}' takes a comma-separated list, a repeated flag, or ` +
        `--json '{"${key}":[...]}' — not a JSON array as one flag value ('${value}').`
    );
  }

  const items = key.startsWith("id") ? value.split(",").map((entry) => entry.trim()) : [value];
  const itemSchema = property.items ?? { type: "string" };
  return items.filter((item) => item.length > 0).map((item) => coerce(item, itemSchema, key));
}

function looksLikeJsonArray(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed.startsWith("[")) return false;
  try {
    return Array.isArray(JSON.parse(trimmed));
  } catch {
    return false;
  }
}

function coerce(value: string, property: JsonSchemaProperty, flagName: string): unknown {
  if (property.oneOf) {
    return coerceOneOf(value, property.oneOf, flagName);
  }

  const types = Array.isArray(property.type) ? property.type : [property.type ?? "string"];

  if (types.includes("null") && (value === "null" || value === "")) {
    return null;
  }

  if (types.includes("boolean") && !types.includes("string")) {
    return parseBoolean(value, flagName);
  }

  if (types.includes("number") && !types.includes("string")) {
    const parsed = Number(value);
    if (Number.isNaN(parsed)) {
      throw new UsageError(`Option '--${flagName}' expects a number, got '${value}'.`);
    }
    return parsed;
  }

  if (property.enum && !property.enum.includes(value)) {
    throw new UsageError(
      `Option '--${flagName}' expects one of: ${property.enum.join(", ")} (got '${value}').`
    );
  }

  return value;
}

function coerceOneOf(
  value: string,
  branches: JsonSchemaProperty[],
  flagName: string
): unknown {
  const numeric = branches.some((branch) => branch.type === "number");
  if (numeric && value.trim() !== "" && !Number.isNaN(Number(value))) {
    return Number(value);
  }

  const enums = branches.flatMap((branch) => branch.enum ?? []);
  const hasFreeString = branches.some((branch) => branch.type === "string" && !branch.enum);

  if (enums.length > 0 && !hasFreeString && !enums.includes(value)) {
    throw new UsageError(
      `Option '--${flagName}' expects a number or one of: ${enums.join(", ")} (got '${value}').`
    );
  }

  return value;
}

function parseBoolean(value: string, flagName: string): boolean {
  const normalized = value.toLowerCase();
  if (["true", "1", "yes", "y"].includes(normalized)) return true;
  if (["false", "0", "no", "n"].includes(normalized)) return false;
  throw new UsageError(`Option '--${flagName}' expects true or false, got '${value}'.`);
}

function requireTool(name: string): ToolDefinition {
  const tool = getTool(name);
  if (!tool) {
    const suggestions = tools
      .map((candidate) => candidate.name)
      .filter((candidate) => candidate.includes(name) || name.includes(candidate));
    const hint = suggestions.length > 0 ? `\n\nDid you mean: ${suggestions.join(", ")}?` : "";
    throw new UsageError(
      `Unknown tool '${name}'.${hint}\n\nRun 'trello list' to see all ${tools.length} tools.`
    );
  }
  return tool;
}

function unknownOptionMessage(tool: ToolDefinition, token: string): string {
  const known = Object.keys(tool.inputSchema.properties)
    .map((key) => `--${key}`)
    .join(", ");
  return `Unknown option '${token}' for '${tool.name}'.\nKnown options: ${known}`;
}

function createClient(): TrelloClient {
  try {
    return new TrelloClient();
  } catch (error) {
    throw new Error(
      `${errorMessage(error)}\n\n` +
        "Run 'trello setup' to authenticate, or set TRELLO_API_KEY and\n" +
        "TRELLO_TOKEN in the environment or a .env file in this directory."
    );
  }
}

function stringify(value: unknown, compact: boolean): string {
  return compact ? JSON.stringify(value) : JSON.stringify(value, null, 2);
}

function describeType(property: JsonSchemaProperty): string {
  if (property.oneOf) {
    return property.oneOf.map((branch) => describeType(branch)).join("|");
  }
  if (property.enum) {
    return property.enum.join("|");
  }
  if (property.type === "array") {
    return `${describeType(property.items ?? { type: "string" })}[]`;
  }
  return Array.isArray(property.type) ? property.type.join("|") : property.type ?? "string";
}

function toolList(): string {
  const width = Math.max(...tools.map((tool) => tool.name.length));
  const lines = tools.map(
    (tool) => `  ${tool.name.padEnd(width)}  ${firstSentence(tool.description)}`
  );
  return `Available tools (${tools.length}):\n\n${lines.join("\n")}`;
}

function firstSentence(description: string): string {
  const sentence = description.split(/\.\s/)[0];
  return sentence.length > 100 ? `${sentence.slice(0, 97)}...` : sentence;
}

function toolHelp(tool: ToolDefinition): string {
  const { properties, required = [] } = tool.inputSchema;
  const keys = Object.keys(properties);
  const width = Math.max(...keys.map((key) => key.length + describeType(properties[key]).length)) + 4;

  const lines = keys.map((key) => {
    const signature = `  --${key} <${describeType(properties[key])}>`;
    const marker = required.includes(key) ? "[required] " : "";
    return `${signature.padEnd(width + 6)}  ${marker}${properties[key].description ?? ""}`.trimEnd();
  });

  const positional = required.length > 0 ? ` <${required.join("> <")}>` : "";

  return [
    `trello ${tool.name}${positional} [options]`,
    "",
    tool.description,
    "",
    "Arguments:",
    ...lines,
    "",
    "Required arguments may be passed positionally, in the order shown above.",
    "Array options take a comma-separated list, or repeat the flag.",
    "Other options: --json '<object>', --dry-run, --compact",
  ].join("\n");
}

function runHelp(): string {
  return [
    "trello run <script.json> [options]",
    "",
    "Run a JSON script of tool calls, top to bottom. Use '-' to read from stdin.",
    "",
    "Options:",
    "  --dry-run              Resolve and print the steps without calling Trello",
    "  --continue-on-error    Keep going after a failing step",
    "  --quiet, -q            Suppress progress output on stderr",
    "  --compact              Print the result JSON on a single line",
    "",
    "Script format:",
    "  {",
    '    "name": "Sprint setup",',
    '    "steps": [',
    '      { "id": "list", "tool": "create_list", "args": { "name": "Sprint 42", "idBoard": "{{env.BOARD_ID}}" } },',
    '      { "tool": "create_card", "args": { "idList": "{{list.id}}", "name": "Kickoff" } }',
    "    ]",
    "  }",
    "",
    "A step with an \"id\" can be referenced by later steps as {{id.path.to.value}}.",
    "Environment variables are available as {{env.NAME}}.",
  ].join("\n");
}

function generalHelp(): string {
  return [
    "trello — run Trello tools from the command line",
    "",
    "Usage:",
    "  trello setup                 Authenticate and install the agent skill",
    "  trello <tool> [args...]      Run a single tool",
    "  trello run <script.json>     Run a script of tool calls",
    "  trello list                  List all available tools",
    "  trello help <tool>           Show a tool's arguments",
    "",
    "Without a global install, run any of these through",
    "npx -p @asapo/trello-mcp-server trello <...>.",
    "",
    "Examples:",
    "  trello get_board_lists <boardId>",
    "  trello create_card --idList <listId> --name 'Fix login' --desc 'Steps...'",
    "  trello search_cards 'login bug' --boardId <boardId> --compact",
    "  trello update_card --json '{\"cardId\":\"abc\",\"pos\":\"top\"}'",
    "  trello run sprint-setup.json",
    "",
    "Options:",
    "  --json '<object>'      Pass arguments as a JSON object (merged with flags)",
    "  --dry-run              Print the resolved call instead of executing it",
    "  --compact              Print result JSON on a single line",
    "  --help, -h             Show this help (or a tool's help)",
    "  --version, -v          Print the package version",
    "",
    "Credentials come from 'trello setup', or from TRELLO_API_KEY and",
    "TRELLO_TOKEN in the environment or a .env file (which take precedence).",
    "",
    `Run 'trello list' to see all ${tools.length} tools.`,
  ].join("\n");
}

async function readVersion(): Promise<string> {
  const here = dirname(fileURLToPath(import.meta.url));
  const raw = await readFile(resolvePath(here, "../package.json"), "utf8");
  return JSON.parse(raw).version as string;
}

main(process.argv.slice(2))
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error) => {
    if (error instanceof UsageError) {
      console.error(error.message);
      process.exitCode = 2;
      return;
    }
    console.error(errorMessage(error));
    process.exitCode = 1;
  });
