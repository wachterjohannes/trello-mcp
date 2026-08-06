import { createInterface, Interface } from "readline";
import {
  API_KEY_URL,
  credentialsPath,
  readStoredCredentials,
  tokenUrl,
  TrelloCredentials,
  verifyCredentials,
  writeStoredCredentials,
} from "./config.js";
import { detectAgentRoots, installSkills, SKILL_NAME } from "./skills.js";

/**
 * `trello setup` — connects the CLI to a Trello account and installs the agent
 * skill into any detected agent root directory.
 */

export interface SetupOptions {
  /** Skip installing the agent skill. */
  skipSkills?: boolean;
  /** Skip the authentication step. */
  skipAuth?: boolean;
  /** Additional agent roots to install into. */
  dirs?: string[];
  /** Re-run authentication even if credentials already work. */
  reauth?: boolean;
  /** Non-interactive credentials. */
  apiKey?: string;
  token?: string;
  dryRun?: boolean;
}

export async function runSetup(options: SetupOptions = {}): Promise<number> {
  let failed = false;

  if (!options.skipAuth) {
    failed = !(await setupAuth(options));
  }

  if (!options.skipSkills) {
    if (!options.skipAuth) console.log("");
    setupSkills(options);
  }

  return failed ? 1 : 0;
}

async function setupAuth(options: SetupOptions): Promise<boolean> {
  console.log("Authentication");

  const fromEnv = envCredentials();
  if (fromEnv && !options.reauth && !options.apiKey && !options.token) {
    const member = await check(fromEnv);
    if (member) {
      console.log(`  ✔ Using TRELLO_API_KEY / TRELLO_TOKEN from the environment (${member}).`);
      return true;
    }
    console.log("  ⚠ TRELLO_API_KEY / TRELLO_TOKEN are set but were rejected by Trello.");
  }

  if (!options.reauth && !options.apiKey && !options.token) {
    const stored = readStoredCredentials();
    if (stored) {
      const member = await check(stored);
      if (member) {
        console.log(`  ✔ Already authenticated as ${member}.`);
        console.log(`    Credentials: ${credentialsPath()} (re-run with --reauth to replace)`);
        return true;
      }
      console.log("  ⚠ Stored credentials were rejected by Trello — let's set them up again.");
    }
  }

  const provided =
    options.apiKey && options.token
      ? { apiKey: options.apiKey, token: options.token }
      : null;

  const credentials = provided ?? (await promptForCredentials(options));
  if (!credentials) return false;

  let member: string | null;
  try {
    const verified = await verifyCredentials(credentials);
    member = `${verified.fullName || verified.username} (@${verified.username})`;
  } catch (error) {
    console.error(`  ✖ ${error instanceof Error ? error.message : String(error)}`);
    console.error("    Nothing was saved. Check the key and token and run 'trello setup' again.");
    return false;
  }

  if (options.dryRun) {
    console.log(`  ✔ Verified as ${member}; skipped writing ${credentialsPath()} (--dry-run).`);
    return true;
  }

  const path = writeStoredCredentials(credentials);
  console.log(`  ✔ Authenticated as ${member}.`);
  console.log(`    Saved to ${path} (readable only by you).`);
  return true;
}

async function promptForCredentials(
  options: SetupOptions
): Promise<TrelloCredentials | null> {
  if (!process.stdin.isTTY) {
    console.error("  ✖ No credentials found and this is not an interactive terminal.");
    console.error(
      "    Pass --api-key and --token, or set TRELLO_API_KEY and TRELLO_TOKEN in the environment."
    );
    return null;
  }

  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  try {
    console.log(`  1. Open ${API_KEY_URL} and copy your API key.`);
    const apiKey = (options.apiKey ?? (await ask(rl, "     API key: "))).trim();
    if (!apiKey) {
      console.error("  ✖ No API key entered.");
      return null;
    }

    console.log("");
    console.log("  2. Open this URL to generate a token with read/write access:");
    console.log(`     ${tokenUrl(apiKey)}`);
    const token = (options.token ?? (await ask(rl, "     Token: ", { mask: true }))).trim();
    if (!token) {
      console.error("  ✖ No token entered.");
      return null;
    }

    return { apiKey, token };
  } finally {
    rl.close();
  }
}

function setupSkills(options: SetupOptions): void {
  console.log("Agent skills");

  const roots = detectAgentRoots(options.dirs ?? []);
  if (roots.length === 0) {
    console.log("  – No agent directories found (looked for ~/.claude and ~/.agents).");
    console.log("    Install somewhere specific with: trello setup --dir <path>");
    return;
  }

  for (const installation of installSkills(roots, { dryRun: options.dryRun })) {
    const verb = {
      installed: "installed",
      updated: "updated",
      unchanged: "up to date",
    }[installation.status];
    const suffix = options.dryRun ? " (dry run)" : "";
    console.log(`  ✔ ${SKILL_NAME} ${verb} — ${installation.path}${suffix}`);
  }

  console.log("    Re-run 'trello setup' after upgrading to refresh the skill.");
}

function envCredentials(): TrelloCredentials | null {
  const apiKey = process.env.TRELLO_API_KEY;
  const token = process.env.TRELLO_TOKEN;
  return apiKey && token ? { apiKey, token } : null;
}

async function check(credentials: TrelloCredentials): Promise<string | null> {
  try {
    const member = await verifyCredentials(credentials);
    return `${member.fullName || member.username} (@${member.username})`;
  } catch {
    return null;
  }
}

/** Reads a line; `mask` hides typing for secrets. */
function ask(rl: Interface, query: string, options: { mask?: boolean } = {}): Promise<string> {
  if (!options.mask) {
    return new Promise((resolve) => rl.question(query, resolve));
  }

  return new Promise((resolve) => {
    const stdout = process.stdout;
    const write = stdout.write.bind(stdout);
    let muted = false;

    (stdout as unknown as { write: typeof write }).write = ((chunk: unknown, ...rest: unknown[]) =>
      muted ? true : write(chunk as string, ...(rest as []))) as typeof write;

    rl.question(query, (answer) => {
      (stdout as unknown as { write: typeof write }).write = write;
      write("\n");
      resolve(answer);
    });
    muted = true;
  });
}

export function setupHelp(): string {
  return [
    "trello setup [options]",
    "",
    "Connect the CLI to a Trello account and install the agent skill.",
    "",
    "Options:",
    "  --reauth               Replace existing credentials",
    "  --api-key <key>        Non-interactive: Trello API key",
    "  --token <token>        Non-interactive: Trello token",
    "  --no-auth              Skip authentication",
    "  --no-agent-skills      Skip installing the agent skill",
    "  --dir <path>           Extra agent root to install the skill into",
    "  --dry-run              Report what would happen without writing anything",
    "",
    `Credentials are stored in ${credentialsPath()}.`,
    "TRELLO_API_KEY / TRELLO_TOKEN (or a .env file) still take precedence.",
  ].join("\n");
}
