# agent-hook-schemas

[Zod](https://zod.dev) schemas and helpers for **hook stdin/stdout JSON** and **hooks config merging** across AI coding assistants.

Supports Claude Code, OpenAI Codex, GitHub Copilot CLI and cloud agent, Gemini CLI, Cursor / Grok Build Agents Window, and Google Antigravity.
The separate [Agent Plugins 1.1.0 entry](#portable-agent-plugins-hooks) handles the portable protocol used by Antigravity plugins.

## Features

- **Event coverage** — Claude Code has 35 registered CLI events, Codex 14, Copilot 14 native event families, Gemini CLI 11, Cursor 21, and Antigravity 6. Claude's CLI and Agent SDK both support `Interrupt`.
- **Single-Call Input Parsers** — `ParseHookInput()`, `ParseCodexHookInput()`, `ParseCopilotHookInput()`, `ParseGeminiHookInput()`, `ParseCursorHookInput()`, and `ParseAntigravityHookInput()` validate incoming payloads into discriminated TypeScript types in one call.
- **Tool coverage** — The catalog recognizes 56 Claude Code tool names, 16 current Antigravity tools, 20 core Codex tools, and 74 Codex desktop tool names across two dated inventories. It also models Codex V1/V2 collaboration, `update_plan`, and Claude task management.
- **Config Merging & Resolution** — Layered configuration mergers (`mergeClaudeHooksFiles`, `mergeCodexHooksFiles`, `mergeCopilotHooksFiles`, `mergeGeminiHooksFiles`, `mergeAntigravityHooksFiles`) that combine user, workspace, and plugin settings in priority order with regex matchers and `if` guards.
- **Forward-Compatible Design** — Uses `.loose()` on input payloads so future platform versions with new metadata fields pass through without breaking validation.
- **Zero External Runtime Overhead** — Written in pure TypeScript with `zod` v4+ as the sole dependency; outputs dual-published ESM and `.d.ts` type declarations.

## Prerequisites

- **Runtime**: [Node.js](https://nodejs.org/) v18.0.0+ or [Bun](https://bun.sh/) v1.1.0+ (Bun 1.4+ recommended for local development and test coverage)
- **Dependencies**: `zod` v4.0.0+
- **Peer Dependencies**: `typescript` v5.0.0+ (for consumer TypeScript projects)

## Install

```bash
# bun
bun add agent-hook-schemas

# npm
npm install agent-hook-schemas

# pnpm
pnpm add agent-hook-schemas

# yarn
yarn add agent-hook-schemas
```

Requires `zod` v4+ as a dependency and `typescript` v5+ as a peer.

## Quick Start

### Parse hook stdin

Every hook receives JSON on stdin. Parse it into a fully-typed schema in one call:

```ts
import { ParseHookInput } from "agent-hook-schemas";           // Claude Code
import { ParseCodexHookInput } from "agent-hook-schemas/codex"; // OpenAI Codex
import { ParseCopilotHookInput } from "agent-hook-schemas/copilot"; // GitHub Copilot
import { ParseGeminiHookInput } from "agent-hook-schemas/gemini"; // Gemini CLI
import { ParseCursorHookInput } from "agent-hook-schemas/cursor"; // Cursor
import { ParseAntigravityHookInput } from "agent-hook-schemas/antigravity"; // Google Antigravity

// In a hook script:
const raw = JSON.parse(await Bun.stdin.text());
const result = ParseHookInput(raw); // returns z.SafeParseReturnType

if (!result.success) {
  console.error("Invalid hook input:", result.error);
  process.exit(1);
}

const input = result.data;
// input.hook_event_name is narrowed to the specific event
// input.session_id, input.cwd, etc. are typed
```

### Write hook stdout (PreToolUse permission decisions)

```ts
import {
  HookSpecificPreToolUseOutputSchema,
  HookCommandOutputSchema,
} from "agent-hook-schemas";

// Allow a tool call
const allow = HookCommandOutputSchema.parse({
  hookSpecificOutput: {
    hookEventName: "PreToolUse",
    permissionDecision: "allow",
    permissionDecisionReason: "Approved by custom hook",
  },
});
console.log(JSON.stringify(allow));

// Block a tool call
const deny = HookCommandOutputSchema.parse({
  hookSpecificOutput: {
    hookEventName: "PreToolUse",
    permissionDecision: "deny",
    permissionDecisionReason: "Blocked: unsafe command",
  },
});
console.log(JSON.stringify(deny));
```

### Parse specific tool inputs

```ts
import { ParseBashToolInput, ParseEditToolInput } from "agent-hook-schemas";

const result = ParseHookInput(raw);
if (result.success && result.data.hook_event_name === "PreToolUse") {
  const bash = ParseBashToolInput(result.data.tool_input);
  if (bash.success) {
    console.log("Command:", bash.data.command);
  }
}
```

### Merge hooks config from multiple settings layers

Claude Code, Codex, Copilot, and Gemini all support layered hook configs (user, project, local). Merge them in priority order:

```ts
import { mergeClaudeHooksFiles } from "agent-hook-schemas/claude-hooks-integration";

const userSettings = { hooks: { PreToolUse: [{ hooks: [{ type: "command", command: "lint.sh" }] }] } };
const projectSettings = { hooks: { PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "guard.sh" }] }] } };

const merged = mergeClaudeHooksFiles([userSettings, projectSettings]);
if (merged.ok) {
  console.log(merged.config);
  // { PreToolUse: [{ hooks: [...lint.sh] }, { matcher: "Bash", hooks: [...guard.sh] }] }
}
```

Equivalent helpers exist for Codex, Copilot, and Gemini:

```ts
import { mergeCodexHooksFiles } from "agent-hook-schemas/codex";
import { mergeCopilotHooksFiles } from "agent-hook-schemas/copilot";
import { mergeGeminiHooksFiles } from "agent-hook-schemas/gemini-hooks-integration";
```

### Resolve matching handlers for an event

Given a merged config and a hook event, find which handlers would run:

```ts
import {
  resolveMatchingClaudeHandlers,
  resolveMatchingClaudeHandlersFromInput,
} from "agent-hook-schemas/claude-hooks-integration";

// From parsed stdin (automatic subject + matcher resolution):
const handlers = resolveMatchingClaudeHandlersFromInput(merged.config, input);

// Or manually with a resolution context:
const handlers2 = resolveMatchingClaudeHandlers(merged.config, "PreToolUse", {
  subject: "Bash",
  toolName: "Bash",
  toolInput: { command: "git status" },
});

for (const h of handlers2) {
  if (h.type === "command") console.log("Would run:", h.command);
}
```

### Validate hooks config files

Use the exported config schemas to validate `settings.json` or `hooks.json` files:

```ts
import { HooksConfigSchema } from "agent-hook-schemas";
import { CodexHooksFileSchema } from "agent-hook-schemas/codex";
import { CopilotHooksFileSchema } from "agent-hook-schemas/copilot";
import { GeminiHooksConfigSchema } from "agent-hook-schemas/gemini";

// Validate a Claude Code hooks config
const result = HooksConfigSchema.safeParse(config);

// Validate a Codex hooks.json
const codexResult = CodexHooksFileSchema.safeParse(hooksJson);

// Validate a Copilot .github/hooks/*.json file
const copilotResult = CopilotHooksFileSchema.safeParse(hooksJson);
```

## Subpath Exports

| Import | Description |
|--------|-------------|
| `agent-hook-schemas` | Root barrel — re-exports the six provider modules, portable Agent Plugins hooks and integration helpers |
| `agent-hook-schemas/agent-plugins` | Agent Plugins 1.1.0 configuration, event inputs, tool profiles and event-specific replies |
| `agent-hook-schemas/antigravity` | Google Antigravity `hooks.json`, stdin/stdout schemas, 16 current tool argument schemas and parsers for older captures |
| `agent-hook-schemas/antigravity-hooks-integration` | `mergeAntigravityHooksFiles`, `resolveMatchingAntigravityHandlers`, matcher/timeout helpers |
| `agent-hook-schemas/claude` | Claude Code event schemas, tool input parsers, handler types, stdout schemas |
| `agent-hook-schemas/claude-agents` | `Agent` / legacy `Task` inputs and results, plus `ListAgents`, `SendMessage` and `SubagentHandback` inputs |
| `agent-hook-schemas/claude-hooks-integration` | `mergeClaudeHooksFiles`, `resolveMatchingClaudeHandlers`, matcher/if helpers |
| `agent-hook-schemas/claude-tasks` | Claude Code task management tool input/response schemas (`TaskCreate`, `TaskUpdate`, `TaskGet`, `TaskList`, `TaskOutput`, `TaskStop`) |
| `agent-hook-schemas/codex` | Codex event schemas, strict wire-format stdout, `mergeCodexHooksFiles`, resolver |
| `agent-hook-schemas/codex-agents` | Separate Codex collaboration V1 and V2 decoded input and response schemas |
| `agent-hook-schemas/codex-tasks` | Codex `update_plan` argument, function-call, and output schemas |
| `agent-hook-schemas/codex-tools` | Core Codex tool argument schemas, typed dispatch, and declared response schemas |
| `agent-hook-schemas/codex-app-tools` | Codex desktop tool argument schemas, typed dispatch, and shared MCP response envelope |
| `agent-hook-schemas/codex-hooks-integration` | `mergeCodexHooksFiles`, `resolveMatchingCodexHandlers`, matcher/if helpers |
| `agent-hook-schemas/copilot` | GitHub Copilot hook config, stdin/stdout schemas, `mergeCopilotHooksFiles`, resolver |
| `agent-hook-schemas/copilot-hooks-integration` | `mergeCopilotHooksFiles`, `resolveMatchingCopilotHandlers`, matcher helpers |
| `agent-hook-schemas/gemini` | Gemini CLI settings hooks, stdin/stdout schemas, `ParseGeminiHookInput` |
| `agent-hook-schemas/gemini-hooks-integration` | `mergeGeminiHooksFiles`, `resolveMatchingGeminiHandlers`, timeout helpers |
| `agent-hook-schemas/cursor` | Cursor stdin, config and event-specific stdout schemas; `ParseCursorHookInput`, `ParseCursorHooksFile`, `ParseCursorHookOutput` |
| `agent-hook-schemas/common` | Shared shapes where Claude and Codex overlap (import explicitly, not re-exported from root) |

## December 2026 reference updates

The [December 19 audit](docs/hook-docs-audit-2026-12-19.md) links the releases, explains differences between sources and lists compatibility changes.

- **Claude Code** registers `Interrupt` in CLI settings from 2.1.335. It matches `source` and defaults to 30 seconds, even with `async`. `UserPromptSubmit` accepts attachment metadata. Prompt handlers can set `continueOnBlock`. Claude also registers `PreSkillShellCommand`. Its shell hook accepts either the event's own reply tag or `PreToolUse`. Command, HTTP and MCP handlers preserve `onFailure` during parsing and merging. Use `HookEventNameSchema` for CLI settings and `ClaudeSdkHookEventNameSchema` for the 35 SDK callbacks. [Claude hooks](https://code.claude.com/docs/en/hooks#interrupt) · [Agent SDK types](https://code.claude.com/docs/en/agent-sdk/typescript)
- **Codex** supports `includeWorkspaceRoots` on command and MCP handlers. Check for `workspace_roots` on `PreToolUse`, `PostToolUse`, `Stop` and `SubagentStop` before using it. An empty array differs from an omitted field. Codex also registers the diagnostic `PreModelRequest` and `PostModelRequest` events for each attempt, including retries. Command and MCP handlers preserve `onFailure`. Config parsing retains compatibility entries of type `prompt` and `agent`, and the resolver returns the executable siblings. Event-specific replies validate their own nested `hookEventName`. [Codex hooks](https://developers.openai.com/codex/hooks/) · [Released schemas](https://github.com/openai/codex/tree/rust-v0.179.0/codex-rs/hooks/schema/generated)
- **Copilot** now resolves Claude aliases and `*` or `**` for both `PermissionRequest` and `PreToolUse`. Native camelCase registrations use anchored regexes. Copilot accepts `modifiedResponse` on subagent stop, preserves per-platform command overrides, and reports the index of each discarded directory entry. The two notification registration spellings share one wire event. [Copilot hooks](https://docs.github.com/en/copilot/reference/hooks-reference)
- **Cursor / Grok Build Agents Window** requires `version: 1` on the hooks file and accepts recovery guidance in `postToolUseFailure.additional_context`. The shell example includes `continue`. Use `permission` for the decision. The cloud schemas distinguish hosted and self-hosted event availability. [Agents Window hooks](https://docs.grok.com/build/agents-window/hooks)
- **Gemini CLI** accepts tool-defined JSON arguments and typed MCP transport details. The planner keeps the first matching entry for each name/command pair. If any retained entry requests sequential execution, all retained handlers run in order. Pass an event to `ParseGeminiHookOutput(event, json)` for event-specific feedback requirements. [Gemini hook reference](https://geminicli.com/docs/hooks/reference/) · [Released planner](https://github.com/google-gemini/gemini-cli/blob/v0.74.1/packages/core/src/hooks/hookPlanner.ts)
- **Antigravity** uses the normal permission checks when `PreToolUse.decision` is omitted. `PostToolUse` reports `result` and accepts `overwriteResult`, including `""` to clear it. `Stop` reports `continuationActive`. Antigravity merges `SessionStart` handlers across layers and validates their injected steps. Its tool matcher uses the complete tool name. The current file and MCP tools have dedicated argument schemas. [Antigravity hooks](https://antigravity.google/docs/hooks/)

Both `ClaudeSettingsSchema` and `CopilotSettingsSchema` validate managed hook restrictions. `mergeClaudeSettings` combines `allowedHttpHookUrls` and `httpHookAllowedEnvVars`, preserving explicit empty lists. Source eligibility and Codex `hooks.state` trust decisions belong to the host. The merge helpers operate on the supplied layers without inferring their origin.

For Claude SDK callbacks, `ClaudeSdkHookOutputSchema` accepts a synchronous
reply or `{ async: true, asyncTimeout?: number }`. Use `HookCommandOutputSchema`
for command stdout. For `CwdChanged` and `FileChanged`, [SDK callbacks](https://code.claude.com/docs/en/agent-sdk/typescript#synchookjsonoutput)
return `hookSpecificOutput.watchPaths` alongside `hookSpecificOutput.hookEventName`.
[Command hooks](https://code.claude.com/docs/en/hooks#cwdchanged) return `watchPaths` at the top level.
An empty array clears the dynamic watch list.

A prompt model response with `ok: false` needs a `reason`.
It can also set `impossible: true` when a condition can never be satisfied.

## September 2026 reference updates

The [September 21 audit](docs/hook-docs-audit-2026-09-21.md) records that month's
official sources and verification limits. Claude inputs now type MCP provenance,
prompt/session metadata, streaming display fields, and background task summaries.
Outputs accept classifier context, prompt title/suppression fields, context-only
PreToolUse responses, and Stop/SubagentStop feedback. Codex wire schemas retain
their captured contracts.

Copilot now includes `userPromptTransformed` configuration, input inference, and
`CopilotUserPromptTransformedStdoutSchema` for `modifiedTransformedPrompt`.
It rewrites model-facing content without blocking the turn. The separate
`CopilotUserPromptSubmittedStdoutSchema` models `modifiedPrompt`, which the
runtime honors only for SDK programmatic hooks. Empty replacements are rejected.
PascalCase `PreToolUse` resolves Claude tool aliases and `*`/`**` wildcards;
native camelCase events retain anchored regex matching. `postToolUse` now filters
on the tool name as documented.

## Portable Agent Plugins hooks

Use this entry for a plugin-root `hooks.json` with the [Agent Plugins 1.1.0 schema](https://agent-plugins.org/schemas/1.1.0/hooks.schema.json).
Native Antigravity hooks use named groups and camelCase payloads. Portable handlers
receive snake_case fields and accept separate executable and argument strings.

```ts
import {
  ParseAgentPluginsHooksFile, ParseAgentPluginsHookInput, ParseAgentPluginsHookStdout,
} from "agent-hook-schemas/agent-plugins";

const file = ParseAgentPluginsHooksFile({
  $schema: "https://agent-plugins.org/schemas/1.1.0/hooks.schema.json",
  hooks: { PreToolUse: [{ command: "./bin/check", args: ["--quiet"] }] },
});
const input = ParseAgentPluginsHookInput({
  hook_event_name: "PreToolUse", session_id: "root", cwd: "/project",
  tool_use_id: "call-1", tool_name: "read_file", tool_input: { path: "/project/README.md" },
});
const result = ParseAgentPluginsHookStdout("PreToolUse", "  "); // success with undefined data
```

For a process that exited successfully, empty stdout or JSON whitespace means no
opinion. `{}` is invalid. Use `ParseAgentPluginsHookOutput(event, json)` for a
decoded JSON object.

| Event | Accepted JSON reply |
|---|---|
| `SessionStart`, `PostToolUse` | `additional_context` |
| `UserPromptSubmit` | `additional_context` or `decision: "deny"` with a reason |
| `PreToolUse` | `decision: "allow"` or `decision: "deny"` with a reason |
| `Stop` | `decision: "continue"` with a reason |

Context and reasons must be nonempty. Event inputs preserve unfamiliar fields
and profiles. Use `AgentPluginsToolProfileSchema` before a tool call and
`AgentPluginsToolAfterProfileSchema` afterwards to narrow known profiles.
The [specification](https://agent-plugins.org/specification) defines `mcp`, `shell`,
`file.read`, `file.modify`, `web.fetch` and `web.search`.
[Antigravity](https://antigravity.google/docs/build-plugins/#portable-hooks-hooksjson-110)
currently omits profiles. Command validation checks spelling and path segments.
The host must resolve executable paths and symlinks and enforce plugin root containment.

## Tool schemas

### Claude tool results

After parsing a `PostToolUse` event, select the response schema using
`tool_name`. The generic hook parser also accepts MCP calls, future tools and
failure strings. [Claude Agent SDK tool results](https://code.claude.com/docs/en/agent-sdk/typescript#tool-output-types)

| Tool | Schema | What to check |
|---|---|---|
| `Read` | `ReadToolResponseSchema` | Narrow `type` to `text`, `image`, `notebook`, `pdf`, `parts` or legacy `file_unchanged`. Emitted page results may omit image bytes. |
| `Bash`, `Monitor` | `BashToolResponseSchema`, `MonitorToolResponseSchema` | Background task and timeout metadata |
| `Edit`, `Write`, `NotebookEdit` | `EditToolResponseSchema`, `WriteToolResponseSchema`, `NotebookEditToolResponseSchema` | Structured patches and file changes |
| `Glob`, `Grep` | `GlobToolResponseSchema`, `GrepToolResponseSchema` | Counts, truncation and limits |
| `WebFetch`, `WebSearch` | `WebFetchToolResponseSchema`, `WebSearchToolResponseSchema` | HTTP metadata and search counts |
| `AskUserQuestion`, `ExitPlanMode` | `AskUserQuestionToolResponseSchema`, `ExitPlanModeToolResponseSchema` | Unanswered questions and approved plan state |

`MonitorToolInputSchema` requires exactly one of `command` and `ws`. The
[SDK](https://code.claude.com/docs/en/agent-sdk/typescript#monitor) defaults
`timeout_ms` to 300,000 and accepts up to 3,600,000. Claude Code caps the
actual watch at 30 minutes. The parser preserves the requested value.

### Agent tools

`ClaudeCodeBuiltinToolNameSchema` recognizes 56 names from the December 19 tools
reference, including `CodeHost` and `McpEvents`. `SendFeedback` and `TaskOutput`
remain available for older captures. Availability depends on
the session. Generic hook parsing accepts additional tool names. [Claude tools reference](https://code.claude.com/docs/en/tools-reference)

`AgentToolInputSchema` supports optional `subagent_type`, `name`,
`run_in_background`, `isolation`, and `effort`. It preserves deprecated
`team_name` and `mode`, optional descriptions from older payloads, and future
fields and model names. `ClaudeAgentToolInputSchema` also accepts the legacy
`Task` name. [Agent SDK 0.3.353](https://github.com/anthropics/claude-agent-sdk-typescript/releases/tag/v0.3.353)

`ParseAgentToolResponse` distinguishes `completed`, `async_launched` and
`remote_launched`. On completion, `totalTokens` and `usage` describe the final
request. When the subagent uses `SubagentHandback`, read its report from
`tool_input.message` with `ParseSubagentHandbackToolInput`. The Agent result
can contain only an acknowledgement. [Claude Agent hook fields](https://code.claude.com/docs/en/hooks#agent)

```ts
import { ParseClaudeAgentToolInput } from "agent-hook-schemas/claude-agents";

const message = ParseClaudeAgentToolInput({
  tool_name: "SendMessage",
  tool_input: { to: "migration", notify_when_idle: true },
});
// An idle subscription can omit message. A regular send supplies message.
```

Claude's [cross-session messaging docs](https://code.claude.com/docs/en/cross-session-messaging)
describe discovery, text delivery, and idle subscriptions without publishing a
complete JSON contract. `ListAgentsToolInputSchema` therefore preserves an arbitrary
object. `SendMessageToolInputSchema` types `to`, `message`, `summary`, and
`notify_when_idle`; object messages remain opaque JSON. These modules do not model
Claude discovery or messaging responses. Recipient restrictions and availability
remain runtime checks.

The host selects the Codex collaboration interface and whether spawn accepts
`service_tier`. V2 also defines the optional `stop_agent` tool. On hosts exposing
`environment_ids`, omit it to inherit the parent's environments or pass `[]` to
select none. [Codex 0.179.0 collaboration definitions](https://github.com/openai/codex/blob/rust-v0.179.0/codex-rs/core/src/tools/handlers/multi_agents_spec.rs)

| Contract | V1 | V2 |
|---|---|---|
| Spawn | `message` or `items`; optional `fork_context` | Required `task_name` and `message`; optional `fork_turns` |
| Send | `send_input` with optional `interrupt` | `send_message`; `followup_task` can start a turn |
| Discovery | No discovery tool in this group | `list_agents` with optional `path_prefix` |
| Wait | `wait_agent` requires `targets`; returns a status map | `wait_agent` waits on the mailbox; returns a summary |
| Lifecycle | `resume_agent` uses `id`, `close_agent` uses `target` | `interrupt_agent` retains the agent, `stop_agent` stops a worker |

```ts
import {
  ParseCodexCollaborationV2ToolInput,
  ParseCodexCollaborationV2ToolResponse,
} from "agent-hook-schemas/codex-agents";

const call = ParseCodexCollaborationV2ToolInput({
  tool_name: "spawn_agent",
  tool_input: { task_name: "review", message: "Review the parser", fork_turns: "none" },
});
const result = ParseCodexCollaborationV2ToolResponse("spawn_agent", {
  task_name: "/root/review",
  nickname: null,
});
```

These parsers accept decoded payloads with bare tool names. Decode transport JSON
and separate any namespace before calling them. Inputs stay loose and retain
unknown fields without translating them between versions; V1 item fields are
typed without enforcing each item's runtime requirements. The host selects tools,
model overrides, and timeout limits. V2 message handlers return text (empty on
success in the [tagged implementation](https://github.com/openai/codex/blob/rust-v0.174.0/codex-rs/core/src/tools/handlers/multi_agents_v2/message_tool.rs)).
Existing `update_plan` schemas remain in `codex-tasks`.

### Core Codex and desktop app tools

The [September 29 tool audit](docs/codex-tools-audit-2026-09-29.md) records the
session contracts behind these schemas. Both modules are also exported from the
root and `agent-hook-schemas/codex`.

Core coverage includes `exec_command`, `write_stdin`, `apply_patch`, `view_image`,
`exec`, `wait`, goal management, both question tools, `send_message_to_user_async`, MCP resource helpers,
plugin installation requests, `clock.curr_time`, `clock.sleep`,
`image_gen.imagegen`, and `web.run`.
The September 29 desktop host exposed 51 tools and the December 6 host exposed 54.
They share 31 names. `CodexAppToolNameSchema` and its dispatchers cover all 74
names. Use `CodexAppSeptember2026ToolNameSchema` or `CodexAppDecember2026ToolNameSchema`
to check one snapshot. The December additions include worktrees, attachments,
artifacts, and `update_up_next`. Availability depends on the installed host.
Individual connectors and browser automation plugins have separate contracts.

```ts
import {
  ParseCodexBuiltinToolInput,
  ParseCodexBuiltinToolArgs,
  ParseCodexBuiltinToolResponse,
} from "agent-hook-schemas/codex-tools";
import {
  ParseCodexAppToolInput,
  ParseCodexAppToolArgs,
  ParseCodexAppToolResponse,
} from "agent-hook-schemas/codex-app-tools";

const shell = ParseCodexBuiltinToolInput({
  tool_name: "exec_command",
  tool_input: { cmd: "pwd", workdir: "/workspace" },
});
const code = ParseCodexBuiltinToolArgs("exec", "text(1);");
const output = ParseCodexBuiltinToolResponse("exec_command", {
  output: "/workspace\n", wall_time_seconds: 0.01, exit_code: 0,
});
const page = ParseCodexAppToolInput({
  tool_name: "read_page", tool_input: { page_id: "page-id" },
});
const task = ParseCodexAppToolArgs("create_thread", {
  prompt: "Review the parser", target: { type: "projectless" },
});
const result = ParseCodexAppToolResponse({
  content: [{ type: "text", text: "Done" }],
});
```

The `*ToolInputSchema` exports provide direct validation, the `*ToolInputSchemas`
maps expose name-to-schema lookup, and the `*ToolInput` unions narrow arguments
by `tool_name`. Use basenames for `functions.*` and `mcp__codex_app__*` calls;
retain the qualified clock, image-generation, and web names shown above.
Decode JSON arguments before parsing. `exec` and `apply_patch` instead take
raw source and patch strings; these parsers check their type without executing
code or validating the embedded grammar.

Inputs retain unknown fields and do not inject host defaults. Generic hook
parsing remains forward-compatible; call a dedicated tool parser when argument
validation is required. Parsing does not establish tool availability, access,
permission, successful execution, or compliance with host usage rules.

Response schemas cover the declared `exec_command`, `write_stdin`,
`view_image`, and `clock.curr_time` results. Other core responses are unspecified
by the session and have no invented response schema. App responses validate the
shared MCP content envelope; app-specific text and structured results remain
opaque. `automation_update` has typed view/create variants; other modes preserve
opaque object fields. Use `CodexAppKnownAutomationUpdateToolInputSchema` when
only those fully specified variants are acceptable.

### Google Antigravity built-in tool schemas

The Antigravity and root package entries export argument schemas and parse helpers
for all 16 tools in Google's reference. An empty response column means the
reference does not specify a per-tool result shape. [Supported tools](https://antigravity.google/docs/hooks/#supported-tools)

| Tool | Argument Schema & Type | Output / Response Schema |
|---|---|---|
| `run_command` | `AntigravityRunCommandToolInputSchema` (`AntigravityRunCommandArgsSchema`) | `AntigravityRunCommandToolResponseSchema` |
| `read_file` | `AntigravityReadFileToolInputSchema` | — |
| `write_file` | `AntigravityWriteFileToolInputSchema` | — |
| `edit_file` | `AntigravityEditFileToolInputSchema` | — |
| `call_mcp_tool` | `AntigravityCallMcpToolInputSchema` | — |
| `list_resources` | `AntigravityListResourcesToolInputSchema` | — |
| `read_resource` | `AntigravityReadResourceToolInputSchema` | — |
| `manage_task` | `AntigravityManageTaskToolInputSchema` (`list`, `kill`, `status`, `send_input`) | `AntigravityManageTaskToolResponseSchema` |
| `schedule` | `AntigravityScheduleToolInputSchema` (one-shot timers or recurring cron) | `AntigravityScheduleToolResponseSchema` |
| `send_message` | `AntigravitySendMessageToolInputSchema` | `AntigravitySendMessageToolResponseSchema` |
| `invoke_subagent` | `AntigravityInvokeSubagentToolInputSchema` (`Subagents` array) | `AntigravityInvokeSubagentToolResponseSchema` |
| `define_subagent` | `AntigravityDefineSubagentToolInputSchema` | `AntigravityDefineSubagentToolResponseSchema` |
| `manage_subagents` | `AntigravityManageSubagentsToolInputSchema` (`list`, `kill`, `kill_all`) | `AntigravityManageSubagentsToolResponseSchema` |
| `search_web` | `AntigravitySearchWebToolInputSchema` | `AntigravitySearchWebToolResponseSchema` |
| `generate_image` | `AntigravityGenerateImageToolInputSchema` | `AntigravityGenerateImageToolResponseSchema` |
| `ask_question` | `AntigravityAskQuestionToolInputSchema` | `AntigravityAskQuestionToolResponseSchema` |

The dispatcher and named parsers also accept older captures containing
`view_file`, `replace_file_content`, `write_to_file` or `read_url_content`.
`AntigravityLegacyToolNameSchema` identifies those names. Use
`ParseAntigravityToolCall` to narrow a hook's tool arguments by `name`.

```ts
import { ParseAntigravityToolCall } from "agent-hook-schemas/antigravity";

const call = ParseAntigravityToolCall({
  id: "call-1",
  name: "run_command",
  args: {
    CommandLine: "bun test",
    WaitMsBeforeAsync: 5000,
    toolAction: "Running test suite",
    toolSummary: "Run tests",
  },
});

if (call.success && call.data.name === "run_command") {
  console.log(call.data.args?.CommandLine);
}
```

Or validate arguments directly with `ParseAntigravityToolArgs(toolName, args)` or individual helpers like `ParseAntigravityRunCommandArgs(args)`.

## Hook configuration

Cursor now validates configuration and stdout as well as stdin:

```ts
import { ParseCursorHooksFile, ParseCursorHookOutput } from "agent-hook-schemas/cursor";

const hooks = ParseCursorHooksFile({
  version: 1,
  hooks: { stop: [{ command: "bun check.ts", loop_limit: null }] },
});
const result = ParseCursorHookOutput("postToolUse", {
  additional_context: "The generated files passed validation.",
});
```

`CursorHooksFileSchema` requires `version: 1` and supports all 21 desktop events.
`CursorCloudHooksFileSchema` validates the hosted cloud subset.
`CursorSelfHostedHooksFileSchema` also accepts session start/end and the two
MCP-specific events. Both cloud schemas require command handlers and exclude
Tab and workspace hooks. Matchers are regex strings. [Agents Window hook availability](https://docs.grok.com/build/agents-window/hooks#cloud-agent-support)

Copilot's `parseCopilotHooksDirectoryFile` and `mergeCopilotHooksDirectoryFiles` retain
valid siblings and return diagnostics for invalid items. Existing `CopilotHooksFileSchema`,
settings schemas and `mergeCopilotHooksFiles` remain strict validators. Use
`parseCopilotHookStdout` to separate progress lines from the final JSON result, and
`copilotHttpHookUrlAllowed(url, allowLocalhost)` to check runtime transport policy.
The latter does not replace event-specific HTTPS validation or cloud firewall rules.

Claude command, HTTP and MCP handlers and Codex command and MCP handlers preserve
`onFailure: "continue" | "block"`. For Claude, merge ordinary settings with
`mergeClaudeHooksFiles`. Pass each plugin or skill configuration separately in
the resolver's `scopedConfigs` argument to retain independently scoped copies.
Supply the event to timeout helpers for lifecycle
defaults. Claude represents `async: true` command timeouts as `Infinity`; `asyncRewake`
still enforces timeouts. For `SessionEnd`, compute the shared budget with
`effectiveClaudeSessionEndBudgetSec(settingsHandlers)` and pass it as the timeout helper's
third argument. Plugin timeouts do not raise that budget; callers can pass an explicit
environment override in seconds. Bash `if` selection runs hooks when shell syntax is
uncertain; settings permission evaluation keeps its separate matching behavior.
Gemini exports `GeminiLlmRequestSchema` and `GeminiLlmResponseSchema` for the stable model
API, including partial output overrides. Antigravity post-tool inputs type `toolCall`.

References: [Claude](https://code.claude.com/docs/en/hooks),
[Codex](https://developers.openai.com/codex/hooks),
[Copilot](https://docs.github.com/en/copilot/reference/hooks-reference),
[Cursor](https://cursor.com/docs/hooks),
[Gemini](https://geminicli.com/docs/hooks/reference/),
[Antigravity](https://antigravity.google/docs/hooks).

## Key Differences Between Platforms

| | Claude Code | Codex | Copilot | Gemini CLI | Cursor | Google Antigravity |
|---|---|---|---|---|---|---|
| **Registered events** | 35 CLI and SDK | 14 | 14 native families, 13 PascalCase aliases | 11 | 21 | 6 |
| **Stdin style** | Loose (`.loose()`) | Loose (`.loose()`) | Loose; camelCase or `hook_event_name` | Loose (`.loose()`) | Loose (`.loose()`) | Loose (`.loose()`, camelCase) |
| **Handler types** | command, http, mcp_tool, prompt, agent, depending on event | command, mcp_tool. The loader also accepts and skips prompt and agent | command (shell or exec), http, prompt | command | command, prompt (cloud supports command) | command |
| **Matcher** | Event-specific names, lists or regex, including shell Monitor aliases | Regex on subject and tool aliases | Anchored regex. PascalCase PreToolUse and PermissionRequest also accept Claude aliases and wildcards | Trimmed regex for tools with literal fallback, exact for lifecycle subjects, unfiltered without context | Regex string | Full tool-name regex for tool events. Other events take a flat handler list |
| **`if` guard** | `Tool(glob)` on tool input | `Bash(glob)` only | No | No | No | No |
| **Config merge** | Yes (`disableAllHooks` resets) | Yes (concatenate) | Yes (concatenate; disabled file skipped) | Yes (concatenate) | No | Yes (named hook specs merge, handler arrays concatenate) |
| **Stdout strictness** | Broad output loose; selected event outputs strict | Captured wires strict; reference-derived events loose | Strict event-specific outputs | Loose | Strict event-specific outputs | Loose |
| **Permission modes** | 6 (`default`, `acceptEdits`, `plan`, `auto`, `dontAsk`, `bypassPermissions`) | 5 | — | — | — | See PreToolUse decisions below |
| **Settings schema** | `ClaudeSettingsSchema` | `CodexHooksFileSchema` | Hooks file and settings fragment | `GeminiSettingsSchema` includes `hooks` and `hooksConfig` | Desktop, hosted and self-hosted hooks files | `AntigravityHooksFileSchema` |
| **Permission rules** | `allow`, `ask`, and `deny` arrays with `Tool(glob)` syntax | — | `permissionRequest` hook output | — | — | `permissionOverrides` on `PreToolUse` stdout |
| **Default timeout** | Usually 600s, prompt and Interrupt 30s, agent 60s | Usually 600s; SessionEnd/Interrupt 1s, max 3s | 30s (`timeoutSec` takes precedence over `timeout`) | 60,000ms | Platform default; config uses seconds | 30s (`timeout` in seconds) |

### Event Name Comparison

Events across platforms that serve equivalent purposes but use different names or casing:

| Concept | Claude Code | Codex | Copilot | Gemini CLI | Cursor | Google Antigravity |
|---|---|---|---|---|---|---|
| **Session start** | `SessionStart` | `SessionStart` | `sessionStart` / `SessionStart` | `SessionStart` | `sessionStart` | `SessionStart` |
| **Session end** | `SessionEnd` | `SessionEnd` | `sessionEnd` / `SessionEnd` | `SessionEnd` | `sessionEnd` | — |
| **User prompt** | `UserPromptSubmit` | `UserPromptSubmit` | `userPromptSubmitted` / `UserPromptSubmit` | — | `beforeSubmitPrompt` | — |
| **Before tool** | `PreToolUse` | `PreToolUse` | `preToolUse` / `PreToolUse` | `BeforeTool` | `preToolUse` | `PreToolUse` |
| **After tool** | `PostToolUse` | `PostToolUse` | `postToolUse` / `PostToolUse` | `AfterTool` | `postToolUse` | `PostToolUse` |
| **Tool failure** | `PostToolUseFailure` | — | `postToolUseFailure` / `PostToolUseFailure` | — | `postToolUseFailure` | (via `PostToolUse` `error` field) |
| **Permission request** | `PermissionRequest` | `PermissionRequest` | `permissionRequest` / `PermissionRequest` | — | — | (via `PreToolUse` `decision: "ask"`) |
| **Permission denied** | `PermissionDenied` | — | — | — | — | — |
| **Stop / end of turn** | `Stop` | `Stop` | `agentStop` / `Stop` | — | `stop` | `Stop` |
| **Stop failure** | `StopFailure` | — | — | — | — | (via `Stop` `error` field) |
| **Subagent start** | `SubagentStart` | `SubagentStart` | `subagentStart` / `SubagentStart` | — | `subagentStart` | — |
| **Subagent stop** | `SubagentStop` | `SubagentStop` | `subagentStop` / `SubagentStop` | — | `subagentStop` | — |
| **Before agent turn** | — | — | — | `BeforeAgent` | — | — |
| **After agent turn** | — | — | — | `AfterAgent` | `afterAgentResponse` (message completion) | — |
| **Before shell** | — | — | — | — | `beforeShellExecution` | — |
| **Before a skill shell command** | `PreSkillShellCommand` | — | — | — | — | — |
| **After shell** | — | — | — | — | `afterShellExecution` | — |
| **Before model** | — | `PreModelRequest` | — | `BeforeModel` | — | `PreInvocation` |
| **After model** | — | `PostModelRequest` | — | `AfterModel` | — | `PostInvocation` |
| **Tool selection** | — | — | — | `BeforeToolSelection` | — | — |
| **Notification** | `Notification` | — | `notification` / `Notification` | `Notification` | — | — |
| **Compaction** | `PreCompact` / `PostCompact` | `PreCompact` / `PostCompact` | `preCompact` / `PreCompact` | `PreCompress` | `preCompact` | — |
| **Error** | — | — | `errorOccurred` / `ErrorOccurred` | — | — | — |
| **Config change** | `ConfigChange` | — | — | — | — | — |
| **File change** | `FileChanged` | — | — | — | — | — |
| **Worktree** | `WorktreeCreate` / `WorktreeRemove` | — | — | — | — | — |
| **Task lifecycle** | `TaskCreated` / `TaskCompleted` | — | — | — | — | — |
| **Elicitation** | `Elicitation` / `ElicitationResult` | — | — | — | — | — |
| **Instructions** | `InstructionsLoaded` | — | — | — | — | — |
| **Teammate** | `TeammateIdle` | — | — | — | — | — |
| **CWD change** | `CwdChanged` | — | — | — | — | — |
| **Model switch** | `PreModelSwitch` / `PostModelSwitch` | — | — | — | — | — |
| **Interruption** | `Interrupt` | `Interrupt` | — | — | — | — |
| **Workspace open** | — | — | — | — | `workspaceOpen` | — |

### Integration Module Comparison

Each platform with config merge support has a parallel integration module with equivalent functions:

| Function | Claude | Codex | Copilot | Gemini | Google Antigravity |
|---|---|---|---|---|---|
| **Merge config layers** | `mergeClaudeHooksFiles()` | `mergeCodexHooksFiles()` | `mergeCopilotHooksFiles()` | `mergeGeminiHooksFiles()` | `mergeAntigravityHooksFiles()` |
| **Merge full settings** | `mergeClaudeSettings()` | — | — | — | — |
| **Matcher matching** | `claudeMatcherMatches()` | `codexMatcherMatches()` | `copilotMatcherMatches()` | `geminiMatcherMatches()` | `antigravityMatcherMatches()` |
| **`if` guard eval** | `claudeToolIfMatches()` | `codexToolIfMatches()` | — | — | — |
| **Resolve handlers** | `resolveMatchingClaudeHandlers()` | `resolveMatchingCodexHandlers()` | `resolveMatchingCopilotHandlers()` | `resolveMatchingGeminiHandlers()` | `resolveMatchingAntigravityHandlers()` |
| **Resolve from stdin** | `resolveMatchingClaudeHandlersFromInput()` | `resolveMatchingCodexHandlersFromInput()` | `resolveMatchingCopilotHandlersFromInput()` | `resolveMatchingGeminiHandlersFromInput()` | — |
| **Effective timeout** | `effectiveClaudeHandlerTimeoutSec()` → seconds | `effectiveCodexHandlerTimeoutSec()` → seconds | `effectiveCopilotHandlerTimeoutSec()` → seconds | `effectiveGeminiHandlerTimeoutMs()` → milliseconds | `effectiveAntigravityHandlerTimeoutSec()` → seconds |
| **Sequential groups** | — | — | — | `resolveMatchingGeminiHandlerGroups()` | — |
| **Permission rules** | `evaluateSettingsPermissions()` | — | — | — | — |
| **Validate settings** | `parseClaudeSettings()` | `parseCodexHooksFile()` | `parseCopilotHooksFile()` | `parseGeminiSettings()` | `parseAntigravityHooksFile()` |

### Hook Stdin Base Fields

Fields available on hook stdin payloads across platforms:

| Field | Claude | Codex | Copilot | Gemini | Cursor | Google Antigravity |
|---|---|---|---|---|---|---|
| `session_id` | Yes | Yes | VS-compatible format | Yes | Yes | — |
| `sessionId` | — | — | camelCase format | — | — | — |
| `conversationId` / `rootConversationId` | — | — | — | — | — | `string` |
| `transcript_path` | `string` | `string \| null` | VS-compatible format | `string` | `string \| null` | — |
| `transcriptPath` | — | — | camelCase stop/subagent/compact | — | — | `string` |
| `cwd` | Yes | Yes | Yes | Yes | Yes (some events) | Yes |
| `lastUserInput` | — | — | — | — | — | `string` |
| `workspacePaths` | — | — | — | — | — | `string[]` |
| `artifactDirectoryPath` | — | — | — | — | — | `string` |
| `model` | Optional on common SDK input | Yes | — | — | Yes | — |
| `context_window` | Optional SDK object with `context_window_size` | — | — | — | — | — |
| `attachments` | Images and documents on `UserPromptSubmit` | — | — | — | `beforeSubmitPrompt`, `beforeReadFile` | — |
| `modelName` | — | — | — | — | — | `string` |
| `permission_mode` | Yes | Yes | — | — | — | — |
| `hook_event_name` | PascalCase | PascalCase | VS-compatible format | PascalCase | camelCase | — |
| `hookEventName` | — | — | — | — | — | PascalCase |
| `tool_name` | Yes (tool events) | Yes (tool events) | VS-compatible format | Yes (`BeforeTool`/`AfterTool`) | Yes (tool events) | — (via `toolCall.name`) |
| `toolName` | — | — | camelCase tool events | — | — | — |
| `toolCall` | — | — | — | — | — | `{ name, args?, id? }` |
| `stepIdx` | — | — | — | — | — | `number` (tool events) |
| `tool_input` | Object | Tool-defined JSON | VS-compatible format | Tool-defined object | Object | Via `toolCall.args` |
| `toolArgs` | — | — | camelCase tool events | — | — | — |
| `tool_response` | PostToolUse result or managed failure string | Yes (PostToolUse) | — | Yes (`AfterTool`) | — | — |
| `tool_output` | — | — | — | — | `string \| object` (postToolUse) | — |
| `model_id` / `model_params` | — | — | — | — | Typed model ID and parameter list | — |
| `toolResult` / `tool_result` | — | — | success result shape | — | — | — |
| `stop_hook_active` | Yes (Stop) | Yes (Stop) | Root stop retry | Yes (`AfterAgent`) | — | — |
| `timestamp` | — | — | number (camel) / string (VS) | Yes | — | — |
| `turn_id` | — | Yes | — | — | — | — |
| `agent_id` / `agent_type` | Yes | Tool, prompt, compaction and agent events | VS-compatible subagent provenance | — | — | — |
| `agentId` / `agentType` / `parentAgentId` | — | — | Native subagent provenance | — | — | — |
| `conversation_id` | — | — | — | — | Yes | — |
| `generation_id` | — | — | — | — | Yes | — |
| `cursor_version` | — | — | — | — | Yes | — |
| `workspace_roots` | — | Opt-in on tool and stop events | — | — | Yes | — |
| `workspace_cwd` / `parent_tool_use_id` | — | Optional on tool events | — | — | — | — |
| `tool_target_is_remote` | — | Optional on tool events, omitted when unknown | — | — | — | — |
| `review_only` | — | Optional on `PreToolUse` | — | — | — | — |
| `error` | — | — | — | — | — | `PostToolUse`, `Stop` |
| `invocationNum` / `initialNumSteps` | — | — | — | — | — | `PreInvocation`, `PostInvocation` |
| `executionNum` / `terminationReason` | — | — | — | — | — | `Stop` |
| `result` | — | — | — | — | — | `PostToolUse` |
| `continuationActive` / `fullyIdle` | — | — | — | — | — | `Stop` |

### Hook Stdout Comparison

How hook scripts communicate results back to the platform:

| Field | Claude | Codex | Copilot | Gemini | Cursor | Google Antigravity |
|---|---|---|---|---|---|---|
| `continue` | Optional | Default `true` | — | Optional | `beforeSubmitPrompt`, also parsed on `sessionStart` and `beforeShellExecution` | — |
| `decision` | `block`, legacy PreToolUse `approve` | PreToolUse `approve` or `block`, other blocking events `block` | `block` or `allow` on agent stops | `allow`, `deny`, `block`, `ask` | — | PreToolUse defaults to `allow` (`allow`, `auto_approve`, `deny`, `ask`, `force_ask`, `deny_unless_prior_grant`). Stop accepts `continue` |
| `reason` | Optional string | `string \| null` | Required for stop `block` | Required feedback on tool or agent denial | — | Optional string (PreToolUse, Stop) |
| `permissionOverrides` | — | — | — | — | — | `string[]` (PreToolUse) |
| `overwrite` | — | — | — | — | — | `JsonObject` (PreToolUse shallow argument merge) |
| `overwriteResult` | — | — | — | — | — | `string` (PostToolUse) |
| `injectSteps` | — | — | — | — | — | Tool calls, user, ephemeral, system or error messages on SessionStart and Pre/PostInvocation |
| `terminationBehavior` | — | — | — | — | — | `""` or `terminate` on Pre/PostInvocation. PostInvocation also accepts `force_continue` |
| `hookSpecificOutput` | Discriminated on `hookEventName` | Strict wire schemas per event | — | Shared + Gemini extension | — | — |
| `systemMessage` | Optional | `string \| null` | — | Optional | — | — |
| `suppressOutput` | Optional | Default `false` | — | Optional | — | — |
| `stopReason` | Optional | `string \| null` | — | Optional | — | — |
| `permissionDecision` | via `hookSpecificOutput` | via `hookSpecificOutput` | `allow \| deny \| ask` | — | — | via `decision` |
| `permissionDecisionReason` | via `hookSpecificOutput` | via `hookSpecificOutput` | Required for `deny` | — | — | via `reason` |
| `modifiedArgs` | — | — | Optional tool arg replacement | — | — | — |
| `modifiedResult` | — | — | Optional successful post-tool result replacement | — | — | — |
| `modifiedResponse` | — | — | SubagentStop response delivered to the parent | — | — | — |
| `permission` / `updated_input` | — | — | — | — | Event-specific permission decision / tool input replacement | — |
| `additional_context` / `updated_mcp_tool_output` | — | — | — | — | Context on success or failure. MCP output replacement on success | — |
| `followup_message` / `pluginPaths` | — | — | — | — | Stop follow-up / workspace plugin directories | — |
| `behavior` | — | — | `allow \| deny` (`permissionRequest`) | — | — | — |
| `additionalContext` | Top-level or event-specific | via `hookSpecificOutput` | Session/notification/subagent/failure/post-tool | via `hookSpecificOutput` | — | — |
| `hookSpecificOutput.updatedInput` | Optional | `object \| null` | — | — | — | — |
| `hookSpecificOutput.updatedMCPToolOutput` | Optional (PostToolUse) | `object \| null` (PostToolUse) | — | — | — | — |
| `hookSpecificOutput.tool_input` | — | — | — | Optional (Gemini-only) | — | — |
| `hookSpecificOutput.llm_request` | — | — | — | Optional (Gemini-only) | — | — |
| `hookSpecificOutput.toolConfig` | — | — | — | Optional (Gemini-only) | — | — |
| `hookSpecificOutput.tailToolCallRequest` | — | — | — | Optional (Gemini-only) | — | — |
| `watchPaths` | Yes (Claude-only) | — | — | — | — | — |

### Task Schema Comparison

| | Claude Code (`claude-tasks.ts`) | Codex (`codex-tasks.ts`) |
|---|---|---|
| **Mechanism** | Built-in tools (`TaskCreate`, `TaskUpdate`, etc.) | `update_plan` function call |
| **Status values** | `pending`, `in_progress`, `completed`, `deleted` | `pending`, `in_progress`, `completed` |
| **Schema style** | Loose (`.loose()`) | Loose (`.loose()`) |
| **Tool count** | 6 tools (Create, Update, Get, List, Output, Stop) | 1 function (`update_plan`) |
| **Plan structure** | Individual tasks with subject/description | Ordered step array with explanation |
| **Wire format** | Tool input/response JSON | Function call envelope + decoded arguments |

## Development

```bash
bun install
bun run build          # tsup → dist/ (required by the package smoke tests)
bun run test           # all tests, isolated across four workers
bun run test:types     # type-check library, test fixtures and development scripts
bun run test:coverage  # build, type-check, package smoke tests, source coverage and gate
```

`test:coverage` writes a text report and `coverage/lcov.info`. It includes every
root library module, even if no test imports it. Tests, test helpers, development
scripts, build configuration and generated bundles are excluded from source
coverage. Published exports are checked separately by `dist-smoke.test.ts`.

The gate requires **100% function coverage** and rejects every uncovered source
line except the three-line `never` fallback in
`sharedHookSpecificAdditionalContextSchema`. That branch is unreachable for the
declared TypeScript parameter union. It remains visible in the raw report
(currently **99.92% lines**); `common.ts` is included in coverage. The gate also
rejects missing modules. `bunfig.toml` supplies a 98% per-file line floor, and
`scripts/check-coverage.ts` enforces the stricter line-by-line rule.

The coverage entry loads the source suites in one module registry to avoid
[Bun's worker coverage merge bug](https://github.com/oven-sh/bun/issues/39930).
Use `bun run test:coverage` for coverage; ordinary `bun run test` retains file
isolation. The coverage command requires Bun 1.4 or later.

Coverage measures executed lines and functions, not branch coverage or complete
provider protocol conformance. Optional local capture tests may skip when their
`/private/tmp` files are absent; deterministic fixtures always run.

Schema modules do not depend on integration helpers. Codex and Copilot use
internal `codex-schemas.ts` and `copilot-schemas.ts` modules; their public platform
entries continue to export the same schemas and helpers for compatibility.
Integration code imports the internal schemas directly. The dependency test
rejects runtime import cycles, and package smoke tests check root, platform and
integration imports in fresh Node and Bun processes. Keep lazy schema `.options`
## Testing

The project uses [Bun](https://bun.sh) for parallel testing and coverage gating:

```bash
# Run all tests with bounded file-level workers
bun test --parallel=4

# Run specific test suites
bun test antigravity-tools.test.ts antigravity.test.ts dist-smoke.test.ts

# Type-check library, tests, and development scripts
bun run test:types

# Run build, smoke tests, and 100% source coverage gate
bun run test:coverage
```

## Contributing

Contributions are welcome! Please follow these standards:

1. **Verify Before Committing**: Run `bun run build && bun test --parallel=4 && bun run test:types`.
2. **Maintain Full Coverage**: Any new schema or helper must be covered; run `bun run test:coverage` to confirm the 100% function and line coverage gate passes.
3. **Forward Compatibility**: Always use `.loose()` for input schemas to ensure unknown fields from future platform versions pass through.
4. **Commit Conventions**: Use conventional commits (e.g. `feat(antigravity): add tool schemas`, `fix(claude): update event matcher`).

## License

MIT
