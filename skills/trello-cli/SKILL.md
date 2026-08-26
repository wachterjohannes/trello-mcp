---
name: trello-cli
description: Read and manage Trello boards from the command line with the trello CLI — cards, lists, labels, checklists, attachments, custom fields, and multi-step scripts. Use when the user asks to look at a Trello board, create or update cards, triage a backlog, or automate a board workflow, and no Trello MCP server is connected.
---

# Trello from the command line

Drive Trello through the `trello` CLI. Every tool the Trello MCP server
exposes is available here under the same name, so this works without an MCP
server connected.

**Prerequisites.** The `trello` binary (`npm install -g @asapo/trello-mcp-server`),
or run it ad hoc with `npx -p @asapo/trello-mcp-server trello <tool>`.

Credentials come from `TRELLO_API_KEY` / `TRELLO_TOKEN` (environment or a `.env`
file in the working directory), falling back to the credentials stored by
`trello setup`. If a command reports them missing, tell the user to run
`trello setup` — it is interactive and asks for the key and token itself. Never
run `trello setup --api-key ... --token ...` with values the user pasted into
chat, and never print credential values back.

## Key principles

- **Discover, don't guess.** `trello list` shows every tool;
  `trello help <tool>` shows its arguments, types and which are required.
  Read the help before calling a tool you have not used in this session.
- **Everything is IDs.** Cards, lists, labels and custom fields are addressed by
  ID. Resolve names to IDs first (`get_board_lists`, `get_board_labels`,
  `search_cards`) rather than assuming one.
- **A board URL contains the board ID.** For `https://trello.com/b/tUk3ml8z/name`,
  pass `tUk3ml8z` as `boardId`; the API accepts the short link. Same for cards:
  `https://trello.com/c/<shortLink>`.
- **Output is JSON on stdout.** Pipe it through `jq` and keep responses small —
  boards return a lot of fields.
- **Dry-run before writing.** `--dry-run` prints the resolved call without
  touching Trello. Use it to check argument parsing on anything destructive.
- **Confirm destructive work.** `delete_checklist`, archiving via
  `update_card --closed`, and label/custom-field overwrites are not easily
  undone — confirm with the user first.
- **Exit codes:** `0` success, `1` runtime or API failure, `2` usage error
  (unknown tool, bad flag, missing required argument). Read stderr on failure;
  the message names the option or tool at fault.

## Calling a tool

Required arguments may be positional, in the order shown by `help`; everything
else is a flag.

```bash
trello get_board_lists tUk3ml8z --compact | jq '.[] | {id, name}'

trello search_cards "login bug" --boardId tUk3ml8z --compact \
  | jq '.[] | {id, name, shortUrl}'

trello create_card \
  --idList 507f191e810c19729de860ea \
  --name "Fix login redirect" \
  --desc "Reported by support. Steps to reproduce: ..." \
  --pos top \
  --idLabels labelId1,labelId2
```

Argument shapes:

| Type | How to pass it |
|------|----------------|
| string | `--name "Fix login"` |
| number | `--pos 3` |
| boolean | `--dueComplete`, `--dueComplete=false`, `--no-closed` |
| ID list | `--idLabels a,b` or repeat the flag |
| text list | repeat the flag: `--items "Step one" --items "Step two"` |
| clear a value | `--due null` |
| whole object | `--json '{"cardId":"abc","pos":"top"}'` |

Use `--json` when a value is awkward to quote (multi-line Markdown
descriptions, text containing quotes) — build it with a heredoc rather than
fighting shell escaping.

## Multi-step work: use a script

For anything that creates several linked objects, write one JSON script instead
of chaining shell commands — later steps can reference earlier results, and the
whole thing is validated before the first API call.

```json
{
  "name": "Sprint setup",
  "steps": [
    {
      "id": "list",
      "tool": "create_list",
      "args": { "name": "Sprint 42", "idBoard": "{{env.TRELLO_BOARD_ID}}", "pos": "top" }
    },
    {
      "id": "card",
      "tool": "create_card",
      "args": { "idList": "{{list.id}}", "name": "Sprint 42 kickoff" }
    },
    {
      "tool": "create_checklist",
      "args": {
        "idCard": "{{card.id}}",
        "name": "Preparation",
        "items": ["Groom the backlog", "Confirm capacity"]
      }
    }
  ]
}
```

```bash
trello run sprint-setup.json --dry-run   # validate + preview, no API calls
trello run sprint-setup.json             # execute
```

- `{{stepId.path.to.value}}` reads an earlier step's result (that step needs an
  `"id"`); `{{env.NAME}}` reads the environment.
- A placeholder filling a whole string keeps the value's type; embedded ones are
  interpolated as text.
- The run stops at the first failure unless `--continue-on-error` is passed.
  Progress goes to stderr, the array of step results to stdout.
- **Always `--dry-run` a generated script first.** It catches unknown tools,
  duplicate ids and forward references before anything is created.

## Tools by task

| Task | Tools |
|------|-------|
| Explore a board | `get_board_lists`, `get_board_cards`, `get_board_labels` |
| Find cards | `search_cards` (add `--boardId` to scope it) |
| Read a card | `get_card_details`, `get_card_comments`, `get_card_checklists`, `get_card_attachments` |
| Create / change cards | `create_card`, `copy_card` (from a template card), `update_card` (move lists, due dates, labels, archive) |
| Discuss | `add_card_comment` |
| Lists & labels | `create_list`, `create_label`, `update_label` |
| Checklists | `create_checklist` (can seed items), `add_checklist_item`, `update_checklist_item`, `delete_checklist` |
| Attachments | `attach_card_link` (cross-link cards by URL), `attach_card_file` |
| Custom fields | `get_board_custom_fields`, `get_card_custom_fields`, `set_card_custom_field` |

Notes worth knowing:

- **A template card is copied, never transcribed.** `copy_card <sourceCardId> <idList>`
  lets Trello carry description, labels, checklists and custom field values
  over; rebuilding them by hand loses whatever you forgot, silently.
  `--keepFromSource` narrows what comes along (default `all`), `--name` titles
  the copy, and cards report `isTemplate` so a board's templates are findable:
  ```bash
  trello get_board_cards <boardId> --compact | jq '.[] | select(.isTemplate) | {id, name}'
  trello copy_card <templateId> <listId> --name "New ticket" \
    --keep-from-source checklists,customFields,labels
  ```
  `--desc` fills the description in the same call, so a finished card is one
  write rather than a create plus an update. Read the copy back afterwards — a
  copy that dropped a field is worth catching here.
- `update_card --idMembers` and `--idLabels` **replace** the existing set — read
  the card first and pass the full list if you mean to add one.
- `create_checklist --items` seeds items in one call; prefer it over a
  `create_checklist` plus several `add_checklist_item` calls.
- `attach_card_link` with a `https://trello.com/c/<shortLink>` URL renders as a
  card-preview chip — the way to cross-link related cards.
- Custom fields need the Custom Fields Power-Up. Read
  `get_board_custom_fields` first to get the field ID and, for dropdowns, the
  option ID that `set_card_custom_field --idValue` expects.
