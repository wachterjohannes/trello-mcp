import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { promisify } from "node:util";

import { credentialsPath, readStoredCredentials, writeStoredCredentials } from "../build/config.js";
import { bundledSkillDir, detectAgentRoots, installSkill } from "../build/skills.js";

const execFileAsync = promisify(execFile);
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const cli = resolve(root, "build/cli.js");

function sandbox() {
  const dir = mkdtempSync(join(tmpdir(), "trello-cli-test-"));
  test.after?.(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("installs the bundled skill, then reports it unchanged", () => {
  const home = sandbox();

  const first = installSkill(home);
  assert.equal(first.status, "installed");
  assert.equal(first.path, join(home, "skills", "trello-cli"));
  assert.ok(first.files.includes("SKILL.md"));

  const bundled = readFileSync(join(bundledSkillDir(), "SKILL.md"), "utf8");
  assert.equal(readFileSync(join(first.path, "SKILL.md"), "utf8"), bundled);

  assert.equal(installSkill(home).status, "unchanged");
});

test("refreshes a stale skill in place", () => {
  const home = sandbox();
  installSkill(home);
  writeFileSync(join(home, "skills", "trello-cli", "SKILL.md"), "old version");

  assert.equal(installSkill(home).status, "updated");
  assert.match(readFileSync(join(home, "skills", "trello-cli", "SKILL.md"), "utf8"), /trello-cli/);
});

test("a dry run writes nothing", () => {
  const home = sandbox();
  const result = installSkill(home, { dryRun: true });
  assert.equal(result.status, "installed");
  assert.throws(() => statSync(result.path));
});

test("detects only agent roots that exist, plus explicit ones", () => {
  const home = sandbox();
  mkdirSync(join(home, ".claude"));

  const previous = { HOME: process.env.HOME, CLAUDE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR };
  process.env.HOME = home;
  delete process.env.CLAUDE_CONFIG_DIR;
  try {
    const roots = detectAgentRoots();
    assert.ok(roots.includes(join(home, ".claude")));
    assert.ok(!roots.includes(join(home, ".agents")), "must not invent missing roots");

    const explicit = join(home, "custom");
    assert.ok(detectAgentRoots([explicit]).includes(explicit));
  } finally {
    process.env.HOME = previous.HOME;
    if (previous.CLAUDE_CONFIG_DIR) process.env.CLAUDE_CONFIG_DIR = previous.CLAUDE_CONFIG_DIR;
  }
});

test("stores credentials privately and reads them back", () => {
  const config = sandbox();
  const previous = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = config;
  try {
    const path = writeStoredCredentials({ apiKey: "key-1", token: "token-1" });
    assert.equal(path, credentialsPath());
    assert.deepEqual(readStoredCredentials(), { apiKey: "key-1", token: "token-1" });
    assert.equal(statSync(path).mode & 0o777, 0o600, "credentials must not be world-readable");

    writeFileSync(path, "not json");
    assert.equal(readStoredCredentials(), null, "a corrupt file must not throw");
  } finally {
    if (previous) process.env.XDG_CONFIG_HOME = previous;
    else delete process.env.XDG_CONFIG_HOME;
  }
});

test("setup installs skills without touching credentials", async () => {
  const home = sandbox();
  mkdirSync(join(home, ".claude"));

  const { stdout } = await execFileAsync(
    process.execPath,
    [cli, "setup", "--no-auth", "--dir", join(home, ".claude")],
    { cwd: root, env: { ...process.env, HOME: home, CLAUDE_CONFIG_DIR: "" } }
  );

  assert.match(stdout, /trello-cli installed/);
  assert.ok(statSync(join(home, ".claude", "skills", "trello-cli", "SKILL.md")).isFile());
});

test("setup rejects half-specified credentials", async () => {
  await assert.rejects(
    () => execFileAsync(process.execPath, [cli, "setup", "--api-key", "only"], { cwd: root }),
    (error) => {
      assert.equal(error.code, 2);
      assert.match(error.stderr, /must be given together/);
      return true;
    }
  );
});
