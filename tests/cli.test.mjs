import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { promisify } from "node:util";

import { runScript, validateScript } from "../build/script.js";
import { getTool, tools } from "../build/tools.js";

const execFileAsync = promisify(execFile);
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const cli = resolve(root, "build/cli.js");

/** Runs the CLI and returns its output; dry runs never touch the Trello API. */
async function run(args, options = {}) {
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [cli, ...args], {
      cwd: root,
      env: { ...process.env, ...options.env },
    });
    return { code: 0, stdout, stderr };
  } catch (error) {
    return { code: error.code, stdout: error.stdout ?? "", stderr: error.stderr ?? "" };
  }
}

async function dryRun(args) {
  const { code, stdout, stderr } = await run([...args, "--dry-run", "--compact"]);
  assert.equal(code, 0, `expected success, got: ${stderr}`);
  return JSON.parse(stdout);
}

test("lists every tool the MCP server exposes", async () => {
  const { code, stdout } = await run(["list"]);
  assert.equal(code, 0);
  for (const tool of tools) {
    assert.ok(stdout.includes(tool.name), `missing ${tool.name} in list output`);
  }
});

test("required arguments can be passed positionally", async () => {
  const { args } = await dryRun(["add_card_comment", "card1", "Looks good"]);
  assert.deepEqual(args, { cardId: "card1", comment: "Looks good" });
});

test("coerces flag values according to the tool schema", async () => {
  const { args } = await dryRun([
    "create_card",
    "--idList",
    "list1",
    "--name",
    "Fix login",
    "--pos",
    "3",
    "--dueComplete",
    "--idLabels",
    "a,b",
    "--idLabels",
    "c",
  ]);
  assert.deepEqual(args, {
    idList: "list1",
    name: "Fix login",
    pos: 3,
    dueComplete: true,
    idLabels: ["a", "b", "c"],
  });
});

test("accepts kebab-case flags, --no- booleans and null literals", async () => {
  const { args } = await dryRun([
    "update_card",
    "card1",
    "--due",
    "null",
    "--no-closed",
    "--due-complete=false",
  ]);
  assert.deepEqual(args, { cardId: "card1", due: null, closed: false, dueComplete: false });
});

test("keeps commas in free-text arrays", async () => {
  const { args } = await dryRun([
    "create_checklist",
    "card1",
    "QA",
    "--items",
    "Check a, b and c",
    "--items",
    "Ship it",
  ]);
  assert.deepEqual(args.items, ["Check a, b and c", "Ship it"]);
});

test("rejects a JSON array string as a single array flag value", async () => {
  const { stderr, code } = await run([
    "update_card",
    "--cardId",
    "card1",
    "--idLabels",
    '["a","b"]',
    "--dry-run",
  ]);
  assert.equal(code, 2);
  assert.match(stderr, /--idLabels/);
  assert.match(stderr, /comma-separated/);
});

test("merges --json with individual flags", async () => {
  const { args } = await dryRun([
    "update_card",
    "--json",
    '{"cardId":"abc","pos":"top"}',
    "--name",
    "Renamed",
  ]);
  assert.deepEqual(args, { cardId: "abc", pos: "top", name: "Renamed" });
});

test("rejects unknown tools, unknown flags and bad values", async () => {
  const unknownTool = await run(["not_a_tool"]);
  assert.equal(unknownTool.code, 2);
  assert.match(unknownTool.stderr, /Unknown tool/);

  const unknownFlag = await run(["create_card", "--nope", "x", "--dry-run"]);
  assert.equal(unknownFlag.code, 2);
  assert.match(unknownFlag.stderr, /Unknown option/);

  const badEnum = await run(["create_label", "n", "b", "--color", "mauve", "--dry-run"]);
  assert.equal(badEnum.code, 2);
  assert.match(badEnum.stderr, /expects one of/);

  const missing = await run(["create_card", "--name", "only", "--dry-run"]);
  assert.equal(missing.code, 2);
  assert.match(missing.stderr, /Missing required argument/);
});

test("reports missing credentials instead of crashing", async () => {
  // Point at an empty config dir so a real `trello setup` on this machine
  // cannot satisfy the credential lookup and turn this into a live API call.
  const emptyConfig = mkdtempSync(join(tmpdir(), "trello-cli-noconfig-"));
  try {
    const { code, stderr } = await run(["get_board_lists", "board1"], {
      env: { TRELLO_API_KEY: "", TRELLO_TOKEN: "", XDG_CONFIG_HOME: emptyConfig },
    });
    assert.equal(code, 1);
    assert.match(stderr, /TRELLO_API_KEY/);
    assert.match(stderr, /trello setup/);
  } finally {
    rmSync(emptyConfig, { recursive: true, force: true });
  }
});

test("dry-runs a script without credentials", async () => {
  const { code, stdout } = await run([
    "run",
    "examples/sprint-setup.json",
    "--dry-run",
    "--compact",
    "--quiet",
  ], { env: { TRELLO_BOARD_ID: "board123" } });

  assert.equal(code, 0);
  const steps = JSON.parse(stdout);
  assert.equal(steps.length, 5);
  assert.equal(steps[0].args.idBoard, "board123");
});

test("rejects scripts with forward references or unknown tools", () => {
  assert.throws(
    () => validateScript([{ tool: "create_card", args: { idList: "{{later.id}}", name: "x" } }]),
    /no earlier step has id 'later'/
  );
  assert.throws(() => validateScript([{ tool: "nope" }]), /unknown tool/);
  assert.throws(
    () => validateScript([{ id: "a", tool: "get_board_lists" }, { id: "a", tool: "get_board_lists" }]),
    /Duplicate step id/
  );
});

test("passes results between script steps", async () => {
  const calls = [];
  const client = {
    createList: async (params) => {
      calls.push(["createList", params]);
      return { id: "list-1", name: params.name };
    },
    createCard: async (params) => {
      calls.push(["createCard", params]);
      return { id: "card-1" };
    },
    addCardComment: async (cardId, comment) => {
      calls.push(["addCardComment", { cardId, comment }]);
      return { id: "comment-1" };
    },
  };

  const script = validateScript([
    { id: "list", tool: "create_list", args: { name: "Sprint 42", idBoard: "b1" } },
    { id: "card", tool: "create_card", args: { idList: "{{list.id}}", name: "Kickoff" } },
    {
      tool: "add_card_comment",
      args: { cardId: "{{card.id}}", comment: "Added to {{list.name}}" },
    },
  ]);

  const results = await runScript(client, script);

  assert.deepEqual(calls[1][1], { idList: "list-1", name: "Kickoff" });
  assert.deepEqual(calls[2][1], { cardId: "card-1", comment: "Added to Sprint 42" });
  assert.equal(results.length, 3);
  assert.equal(results[1].result.id, "card-1");
});

test("stops on a failing step unless --continue-on-error is set", async () => {
  const client = {
    getBoardLists: async () => {
      throw new Error("boom");
    },
    getBoardLabels: async () => [{ id: "label-1" }],
  };

  const script = validateScript([
    { tool: "get_board_lists", args: { boardId: "b1" } },
    { tool: "get_board_labels", args: { boardId: "b1" } },
  ]);

  await assert.rejects(() => runScript(client, script), /Step 1 \(get_board_lists\) failed/);

  const results = await runScript(client, script, { continueOnError: true });
  assert.match(results[0].error, /boom/);
  assert.deepEqual(results[1].result, [{ id: "label-1" }]);
});

/** A TrelloClient whose HTTP calls are recorded instead of sent. */
async function fakeClient(responses = {}) {
  const { TrelloClient } = await import("../build/trello-client.js");
  const calls = [];
  const instance = Object.create(TrelloClient.prototype);
  instance.client = {
    get: async (path, config) => {
      calls.push({ method: "get", path, params: config?.params ?? {} });
      return { data: responses.get ?? {} };
    },
    post: async (path, body) => {
      calls.push({ method: "post", path, body });
      return { data: responses.post ?? {} };
    },
  };
  return { instance, calls };
}

test("copies a card with everything Trello can carry over by default", async () => {
  const source = "0123456789abcdef01234567";
  const { instance, calls } = await fakeClient({ post: { id: "copy-1" } });

  await instance.copyCard({
    idCardSource: source,
    idList: "list1",
    name: "From template",
    desc: "## Description\nfilled in",
  });
  assert.deepEqual(calls[0].body, {
    idList: "list1",
    idCardSource: source,
    keepFromSource: "all",
    name: "From template",
    desc: "## Description\nfilled in",
  });

  await instance.copyCard({
    idCardSource: source,
    idList: "list1",
    keepFromSource: " checklists , customFields ",
  });
  assert.equal(calls[1].body.keepFromSource, "checklists,customFields");
  assert.equal("name" in calls[1].body, false);

  await assert.rejects(
    () => instance.copyCard({ idCardSource: source, idList: "l", keepFromSource: "checklists,labelz" }),
    /Unknown keepFromSource value: labelz/
  );
  assert.equal(calls.length, 2, "an invalid keepFromSource must not reach the API");
});

test("copies from a card short link, which idCardSource itself rejects", async () => {
  const { instance, calls } = await fakeClient({
    get: { id: "0123456789abcdef01234567" },
    post: { id: "copy-1" },
  });

  await instance.copyCard({ idCardSource: "ChOIrGsh", idList: "list1" });

  assert.deepEqual(calls[0], {
    method: "get",
    path: "/cards/ChOIrGsh",
    params: { fields: "id" },
  });
  assert.equal(calls[1].body.idCardSource, "0123456789abcdef01234567");
});

test("copy_card takes source and target list positionally", async () => {
  const { args } = await dryRun(["copy_card", "tpl123", "list456", "--name", "Ticket"]);
  assert.deepEqual(args, { idCardSource: "tpl123", idList: "list456", name: "Ticket" });
});

test("template cards are recognisable in card reads", async () => {
  const { instance, calls } = await fakeClient();

  for (const method of ["getBoardCards", "getCardDetails", "searchCards"]) {
    await instance[method]("x");
  }

  for (const call of calls) {
    const fields = call.params.fields ?? call.params.card_fields;
    assert.match(fields, /isTemplate/, `${call.path} does not request isTemplate`);
  }
});

test("every tool is reachable by name and has a schema", () => {
  for (const tool of tools) {
    assert.equal(getTool(tool.name), tool);
    assert.equal(tool.inputSchema.type, "object");
    assert.ok(Object.keys(tool.inputSchema.properties).length > 0);
    for (const key of tool.inputSchema.required ?? []) {
      assert.ok(tool.inputSchema.properties[key], `${tool.name}: required '${key}' has no schema`);
    }
  }
});
