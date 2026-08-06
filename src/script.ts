import { readFile } from "fs/promises";
import { TrelloClient } from "./trello-client.js";
import { getTool, tools } from "./tools.js";

/**
 * Script runner: executes a list of tool calls from a JSON file, top to bottom.
 *
 * Steps may reference the output of earlier steps (and the environment) through
 * `{{...}}` placeholders:
 *
 *   { "id": "sprint", "tool": "create_list", "args": { "name": "Sprint 42", "idBoard": "{{env.BOARD_ID}}" } },
 *   { "tool": "create_card", "args": { "idList": "{{sprint.id}}", "name": "First task" } }
 *
 * A placeholder that makes up the whole string resolves to the raw value
 * (keeping numbers, booleans and arrays intact); an embedded one is
 * interpolated as text.
 */

export interface ScriptStep {
  /** Optional name so later steps can reference this step's result. */
  id?: string;
  tool: string;
  args?: Record<string, unknown>;
  /** Optional human-readable label shown in the progress output. */
  description?: string;
}

export interface Script {
  name?: string;
  steps: ScriptStep[];
}

export interface StepResult {
  index: number;
  id?: string;
  tool: string;
  args: Record<string, unknown>;
  result?: unknown;
  error?: string;
}

export interface RunScriptOptions {
  dryRun?: boolean;
  continueOnError?: boolean;
  onStepStart?: (step: ScriptStep, index: number, args: Record<string, unknown>) => void;
  onStepFinish?: (result: StepResult) => void;
}

export class ScriptError extends Error {}

export async function loadScript(filePath: string): Promise<Script> {
  let raw: string;
  try {
    raw = filePath === "-" ? await readStdin() : await readFile(filePath, "utf8");
  } catch (error) {
    throw new ScriptError(`Cannot read script file '${filePath}': ${errorMessage(error)}`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new ScriptError(`Script '${filePath}' is not valid JSON: ${errorMessage(error)}`);
  }

  return validateScript(parsed, filePath);
}

export function validateScript(parsed: unknown, source = "script"): Script {
  const steps = Array.isArray(parsed)
    ? parsed
    : (parsed as Script | null)?.steps;

  if (!Array.isArray(steps)) {
    throw new ScriptError(
      `Script '${source}' must be a JSON array of steps, or an object with a "steps" array.`
    );
  }

  const seenIds = new Set<string>();
  steps.forEach((step: ScriptStep, index: number) => {
    const label = `Step ${index + 1}`;
    if (!step || typeof step !== "object") {
      throw new ScriptError(`${label} of '${source}' must be an object.`);
    }
    if (typeof step.tool !== "string" || step.tool.length === 0) {
      throw new ScriptError(`${label} of '${source}' is missing a "tool" name.`);
    }
    if (!getTool(step.tool)) {
      throw new ScriptError(
        `${label} of '${source}' refers to unknown tool '${step.tool}'.\nAvailable tools: ${tools
          .map((tool) => tool.name)
          .join(", ")}`
      );
    }
    if (step.args !== undefined && (typeof step.args !== "object" || Array.isArray(step.args))) {
      throw new ScriptError(`${label} of '${source}' has non-object "args".`);
    }
    // Placeholders can only point at steps that already ran (or the environment),
    // so typos and forward references are caught before anything hits the API.
    for (const path of collectPlaceholders(step.args ?? {})) {
      const segments = path.split(".").filter((segment) => segment.length > 0);
      if (segments[0] === "env") continue;
      const stepId = segments[0] === "steps" ? segments[1] : segments[0];
      if (!stepId || !seenIds.has(stepId)) {
        throw new ScriptError(
          `${label} of '${source}' references '{{${path}}}', but no earlier step has id '${stepId}'.`
        );
      }
    }

    if (step.id !== undefined) {
      if (typeof step.id !== "string" || step.id.length === 0) {
        throw new ScriptError(`${label} of '${source}' has an invalid "id".`);
      }
      if (seenIds.has(step.id)) {
        throw new ScriptError(`Duplicate step id '${step.id}' in '${source}'.`);
      }
      seenIds.add(step.id);
    }
  });

  const name = Array.isArray(parsed) ? undefined : (parsed as Script).name;
  return { name, steps: steps as ScriptStep[] };
}

export async function runScript(
  client: TrelloClient | null,
  script: Script,
  options: RunScriptOptions = {}
): Promise<StepResult[]> {
  const results: StepResult[] = [];
  const context: Record<string, unknown> = {};

  for (const [index, step] of script.steps.entries()) {
    // A dry run has no step results to substitute, so unresolved references are
    // left in place rather than failing the run.
    const args = resolvePlaceholders(step.args ?? {}, context, {
      lenient: options.dryRun === true,
    }) as Record<string, unknown>;

    options.onStepStart?.(step, index, args);

    if (options.dryRun) {
      const dryResult: StepResult = { index, id: step.id, tool: step.tool, args };
      results.push(dryResult);
      options.onStepFinish?.(dryResult);
      continue;
    }

    const tool = getTool(step.tool)!;
    try {
      const result = await tool.run(client!, args);
      if (step.id) {
        context[step.id] = result;
      }
      const stepResult: StepResult = { index, id: step.id, tool: step.tool, args, result };
      results.push(stepResult);
      options.onStepFinish?.(stepResult);
    } catch (error) {
      const stepResult: StepResult = {
        index,
        id: step.id,
        tool: step.tool,
        args,
        error: errorMessage(error),
      };
      results.push(stepResult);
      options.onStepFinish?.(stepResult);

      if (!options.continueOnError) {
        throw new ScriptError(
          `Step ${index + 1} (${step.tool}) failed: ${errorMessage(error)}`
        );
      }
    }
  }

  return results;
}

const PLACEHOLDER = /\{\{\s*([^}]+?)\s*\}\}/g;

interface ResolveOptions {
  lenient?: boolean;
}

function collectPlaceholders(value: unknown, found: string[] = []): string[] {
  if (typeof value === "string") {
    for (const match of value.matchAll(PLACEHOLDER)) {
      found.push(match[1]);
    }
  } else if (Array.isArray(value)) {
    value.forEach((entry) => collectPlaceholders(entry, found));
  } else if (value && typeof value === "object") {
    Object.values(value as Record<string, unknown>).forEach((entry) =>
      collectPlaceholders(entry, found)
    );
  }
  return found;
}

function resolvePlaceholders(
  value: unknown,
  context: Record<string, unknown>,
  options: ResolveOptions = {}
): unknown {
  if (typeof value === "string") {
    return resolveString(value, context, options);
  }
  if (Array.isArray(value)) {
    return value.map((entry) => resolvePlaceholders(entry, context, options));
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, entry]) => [
        key,
        resolvePlaceholders(entry, context, options),
      ])
    );
  }
  return value;
}

function resolveString(
  value: string,
  context: Record<string, unknown>,
  options: ResolveOptions
): unknown {
  const whole = value.match(/^\{\{\s*([^}]+?)\s*\}\}$/);
  if (whole) {
    return lookup(whole[1], context, options);
  }

  return value.replace(PLACEHOLDER, (match, path: string) => {
    const resolved = lookup(path, context, options);
    if (resolved === match) return match;
    return typeof resolved === "string" ? resolved : JSON.stringify(resolved);
  });
}

function lookup(
  path: string,
  context: Record<string, unknown>,
  options: ResolveOptions = {}
): unknown {
  const segments = path.split(".").filter((segment) => segment.length > 0);
  if (segments.length === 0) {
    throw new ScriptError(`Empty placeholder '{{${path}}}'.`);
  }

  if (segments[0] === "env") {
    const name = segments[1];
    const value = name ? process.env[name] : undefined;
    if (value === undefined) {
      throw new ScriptError(`Placeholder '{{${path}}}' refers to unset env var '${name}'.`);
    }
    return value;
  }

  // Both `{{steps.<id>...}}` and the shorter `{{<id>...}}` are accepted.
  const rest = segments[0] === "steps" ? segments.slice(1) : segments;
  const [stepId, ...propertyPath] = rest;

  if (!(stepId in context)) {
    if (options.lenient) return `{{${path}}}`;
    throw new ScriptError(
      `Placeholder '{{${path}}}' refers to step '${stepId}', which has no result yet. ` +
        `Give the earlier step an "id" and make sure it runs first.`
    );
  }

  let current: unknown = context[stepId];
  for (const segment of propertyPath) {
    if (current === null || current === undefined) {
      throw new ScriptError(`Placeholder '{{${path}}}' resolved to a missing value.`);
    }
    current = (current as Record<string, unknown>)[segment];
  }

  if (current === undefined) {
    throw new ScriptError(`Placeholder '{{${path}}}' resolved to undefined.`);
  }

  return current;
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8");
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
