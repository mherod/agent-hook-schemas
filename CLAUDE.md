# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Build & Test Commands

```bash
bun install                # install dependencies
bun run build              # tsup → dist/ (ESM + .d.ts)
bun test --parallel=4       # run all tests with bounded file-level workers
bun test --parallel=4 codex-tasks.test.ts index.test.ts codex-hooks-integration.test.ts  # run specific test files
bun test hook-docs-update.test.ts  # a single test file needs no parallel flag
bun run test:types          # type-check library, tests and development scripts
bun run test:coverage       # build, type-check, smoke tests, complete source coverage and gate
bun test --parallel=4 -t "pattern"  # run tests matching a name pattern
```

Always verify with `bun run build && bun test --parallel=4` before committing schema changes. Avoid `--concurrent`, which makes individual tests concurrent and is blocked by the test-runner hook.

Use `bun run test:coverage` for reliable coverage on Bun 1.4.0: its explicit entry
loads all source tests in one module registry to avoid the worker merge bug.
The gate includes every root library module, requires all functions and executable
lines covered, and permits only the existing three-line compile-time `never`
fallback in `common.ts`. Keep the raw LCOV report honest; do not add exclusions
for uncovered production behavior. See the Development section of README.md.

## npm Publish

```bash
bunx npm publish --otp=$(op item get "Npmjs" --otp)
```

- `bun publish` ignores `.npmrc` auth tokens and falls back to browser WebAuthn flow
- `pnpm publish` fails with `ERR_PNPM_OTP_NON_INTERACTIVE` in non-interactive terminals
- `bunx npm publish` reads `.npmrc` correctly and accepts `--otp`
- The `.npmrc.tpl` uses 1Password `op://` syntax for the auth token

## Architecture

This is a Zod v4 schema library for AI coding assistant hook stdin/stdout JSON across six platforms: **Claude Code**, **OpenAI Codex**, **GitHub Copilot**, **Gemini CLI**, **Cursor**, and **Google Antigravity**.

### Module layout (public entries are listed in `package.json` exports and `tsup.config.ts`)

- `agent-plugins.ts` — portable Agent Plugins 1.1.0 hooks, five snake_case payloads and six optional tool profiles. Keep configuration and results closed, and handler inputs loose recursively. Native Antigravity uses a separate protocol.
- `antigravity.ts` — Google Antigravity `hooks.json` config, stdin/stdout schemas (6 events, camelCase payload fields), `ParseAntigravityHookInput()`, tool re-exports
- `antigravity-tool-schemas.ts` — 16 current Antigravity tools and 4 legacy capture names, input/response types, `AntigravityTypedToolCallSchema`, and `ParseAntigravityToolArgs`
- `antigravity-hooks-integration.ts` — `mergeAntigravityHooksFiles()`, `resolveMatchingAntigravityHandlers()`, matcher/timeout helpers
- `claude.ts` — Claude Code event schemas (35 CLI and SDK events including `Interrupt`), tool input/response schemas, settings schema, `ParseHookInput()` discriminated union parser, stdout schemas
- `claude-hooks-integration.ts` — `mergeClaudeHooksFiles()`, `resolveMatchingClaudeHandlers()`, matcher/`if` guard evaluation
- `claude-tasks.ts` — Claude Code task management tool input/response schemas (TaskCreate, TaskUpdate, TaskGet, TaskList, TaskOutput, TaskStop)
- `claude-agents.ts` — Claude Agent/Task, ListAgents, SendMessage and SubagentHandback inputs plus the three Agent response statuses
- `claude-tool-schemas.ts` — Claude tool arguments and structured results, including Read variants, Monitor sources and plan approval. Keep the retired `file_unchanged` result for saved captures.
- `codex.ts` — Public compatibility barrel for Codex schemas and integration helpers
- `codex-schemas.ts` — Internal Codex event schemas (14 events), event-specific stdout, command/MCP handlers, skipped compatibility entries, and stdin parser
- `codex-tasks.ts` — Codex `update_plan` argument, function-call envelope, and output schemas
- `codex-agents.ts` — source-derived collaboration V1/V2 decoded input and response schemas; keep version-specific names and wait semantics separate
- `codex-hooks-integration.ts` — Codex integration helpers with `if` guard support
- `copilot.ts` — Public compatibility barrel for Copilot schemas and integration helpers
- `copilot-schemas.ts` — Internal GitHub Copilot hook schemas (14 events), `CopilotHooksFileSchema`, stdin/stdout and directory parsers
- `copilot-hooks-integration.ts` — `mergeCopilotHooksFiles()`, `resolveMatchingCopilotHandlers()`
- `gemini.ts` — Gemini CLI settings hooks, stdin/stdout schemas, `ParseGeminiHookInput()`
- `gemini-hooks-integration.ts` — `mergeGeminiHooksFiles()`, `resolveMatchingGeminiHandlers()`
- `cursor.ts` — Cursor agent, Tab and workspace stdin schemas (21 events, camelCase), config and event-specific stdout schemas, `ParseCursorHookInput()`
- `claude-bash-if.ts` — internal conservative Bash hook selection; do not reuse uncertain-match behavior to grant settings permissions
- `common.ts` — Shared shapes where Claude and Codex overlap (not re-exported from root barrel)
- `index.ts` — Root barrel re-exporting all modules

### Key patterns

- **Acyclic schema dependencies** (Issue #15): Schema modules must not import or re-export integration modules. Codex/Copilot integrations import `codex-schemas.ts`/`copilot-schemas.ts` directly. The public `codex.ts`/`copilot.ts` barrels retain their existing helper exports for compatibility; do not import these barrels from the integrations. Claude/Gemini schema modules already have this dependency direction. Internal schema modules are not new package subpaths. `module-dependencies.test.ts` checks runtime cycles, and `dist-smoke.test.ts` checks built imports in fresh Node/Bun processes.
- **`.loose()` for forward compatibility**: Input schemas use `.loose()` so unknown fields from future platform versions pass through without breaking parsing. This is intentional — do not replace with `.strict()`.
- **Forward-compatible enums in input paths** (Issue #3): Enum fields in hook stdin use `.or(z.string())` to accept known values + unknown future values. Pattern:
  ```ts
  export const EnumNameSchema = z.enum(["value1", "value2"]);
  export const EnumNameInputSchema = EnumNameSchema.or(z.string()); // Accept future values
  // Use EnumNameInputSchema in hook input schemas, keep EnumNameSchema for outputs/settings
  ```
  This enables downstream consumers to accept future enum values without requiring package version bumps. See commit 514179c for full implementation examples in claude.ts and gemini.ts.
- **Discriminated unions**: `HookEventInputSchema` discriminates on `hook_event_name`; `ReadToolResponseSchema` on `type`; `HookHandlerSchema` on handler `type`; `TaskToolInputSchema` on `tool_name`; `AntigravityTypedToolCallSchema` on `name`.
- **Fallback catch-all schemas**: Unknown hook event types use fallback schemas with `.refine()` guard to ensure known event types still validate their specific schemas:
  ```ts
  const UnknownHookEventInputSchema = HookInputBaseSchema.extend({
    hook_event_name: z.string().refine(
      (name) => !HookEventNameSchema.safeParse(name).success,
      { message: "Use specific event schema for known event names" },
    ),
  }).loose();
  ```
- **Per-platform Parse functions**: Each platform exports a top-level `Parse*HookInput()` that returns `z.SafeParseReturnType` — one-call parsing of unknown stdin JSON.
- **Antigravity tool schemas**: `AntigravityBuiltinToolNameSchema` lists the 16 documented tools, including `read_file`, `write_file`, `edit_file` and the three MCP tools. The typed dispatchers also accept four older capture names listed in `AntigravityLegacyToolNameSchema`. Inputs use `.loose()`. Dual exports provide both `*ToolInputSchema` and `*ArgsSchema` aliases. Exercise the argument and full-call dispatchers when adding a tool.
- **All fields optional on input base schemas**: `HookInputBaseSchema` and `CodexHookInputBaseSchema` have all fields optional for resilient parsing of partial payloads.
- **Lazy evaluation in integration modules** (Issues #4, #13): Never access `SomeSchema.options` at module level in `*-hooks-integration.ts` files. tsup/esbuild chunk splitting causes the schema chunk to be uninitialized when the integration module runs, yielding `undefined`. Always access `.options` inside the function body:
  ```ts
  // WRONG — module level, breaks with chunk splitting
  const CLAUDE_HOOK_EVENTS = HookEventNameSchema.options;

  // RIGHT — lazy, inside the function that uses it
  export function mergeClaudeHooksFiles(files: unknown[]) {
    const claudeHookEvents = HookEventNameSchema.options;
    return mergeHookConfigLayers({ ..., events: claudeHookEvents });
  }
  ```
  This applies to all integration files: `claude-hooks-integration.ts`, `codex-hooks-integration.ts`, `gemini-hooks-integration.ts`, `copilot-hooks-integration.ts`, `antigravity-hooks-integration.ts`.

### Schema Consolidation & Public `./common` Surface

**Extracted patterns & public `./common` exports (in `common.ts`):**
- **Primitives & Input Field Schemas**: `JsonObjectSchema` / `JsonObject`, `NullableStringSchema` / `NullableString`, `NullableStringDefaultSchema` / `NullableStringDefault`, `OptionalStringField` / `OptionalString`, `OptionalNumberField` / `OptionalNumber`, `OptionalBooleanField` / `OptionalBoolean`, `ToolNameSchema` / `ToolName`, `OptionalToolNameField` / `OptionalToolName`.
- **Cross-Agent Dispatch & Resolution Functions**: `toCrossAgentInputSchema(schema)`, `regexMatcherMatches`, `simpleGlobToRegExp`, `defaultedTimeoutSec`, `parseSchemaResult`, `appendHookEntriesByEvent`, `mergeHookConfigLayers`.
- **Context & Result Types**: `HookResolutionContext`, `RegexMatcherOptions`, `ParsedSchemaResult`, `MergeHookConfigLayersOptions`.
- **Shared Event Names, Handler, & Matcher Shapes**: `PreToolPermissionDecisionSchema` / `PreToolPermissionDecision`, `SharedHookEventNameSchema` / `SharedHookEventName`, `ToolCallCoreSchema` / `ToolCallCore`, `HookShellSchema`, `HookHandlerCommonSchema`, `CommandHookHandlerSchema` / `CommandHookHandler`, `SharedCommandMatcherGroupSchema` / `SharedCommandMatcherGroup`.
- **Shared Hook Output Schemas**: `SharedHookSpecificPreToolUseOutputSchema`, `SharedHookSpecificSessionStartOutputSchema`, `SharedHookSpecificPostToolUseOutputSchema`, `SharedHookSpecificUserPromptSubmitOutputSchema`, `SharedHookSpecificStopOutputSchema`, `SharedHookSpecificOutputSchema` (discriminated union), `createCodexCommandOutputSchema`, `sharedHookSpecificAdditionalContextSchema`, `SharedHookStdoutCommonFieldsSchema`.

**Public Surface & Semver Policy (Issue #18):**
- `./common` is an exported subpath (`package.json` `exports["./common"]`).
- All exported schemas, types, and utility functions in `common.ts` are considered intentional public API surface.
- Downstream packages may import these directly from `agent-hook-schemas/common`.
- Convenience type aliases (e.g. `OptionalString`, `OptionalNumber`, `OptionalBoolean`, `OptionalToolName`, `NullableString`, `ToolName`, `ToolCallCore`) are intentionally retained for consumers building custom cross-agent validators.
- **De-export Policy**: Any proposed removal or de-export of convenience types must only be scheduled for a future **MAJOR** version bump. Do not remove or break exported types in patch or minor releases.
- `CodexNullableStringSchema` in `codex.ts` is retained as a compatibility alias.

**Intentional platform differences (NOT consolidated):**
- **Input base schemas** differ across agents. Cursor provides generation and workspace metadata, Codex has event-specific model and agent metadata, Gemini adds a timestamp, and Antigravity uses camelCase protojson keys.
- **Decision enums** vary by event. Claude PreToolUse accepts `allow`, `deny`, `ask`, and `defer`. Codex uses `allow`, `deny`, and `ask` for tool permissions. Gemini has `allow`, `deny`, `block`, and `ask`. Native Antigravity PreToolUse defaults to `allow` and also accepts `auto_approve`, `deny`, `ask`, `force_ask`, or `deny_unless_prior_grant`.
- **Tool inputs** are objects on Claude, Cursor, and Gemini. Codex accepts tool-defined JSON. Antigravity uses an `args` object inside `toolCall`.
- **Event naming conventions** differ: Claude/Codex use PascalCase (`SessionStart`, `PreToolUse`), Cursor uses camelCase (`sessionStart`, `preToolUse`), Gemini uses PascalCase (`BeforeTool`, `AfterTool`), Antigravity uses PascalCase (`PreToolUse`, `PreInvocation`).

## Bun Runtime

Default to using Bun instead of Node.js.

- Use `bun <file>` instead of `node <file>` or `ts-node <file>`
- Use `bun test` instead of `jest` or `vitest`
- Use `bun build <file.html|file.ts|file.css>` instead of `webpack` or `esbuild`
- Use `bun install` instead of `npm install` or `yarn install` or `pnpm install`
- Use `bun run <script>` instead of `npm run <script>` or `yarn run <script>` or `pnpm run <script>`
- Use `bunx <package> <command>` instead of `npx <package> <command>`
- Bun automatically loads .env, so don't use dotenv.

## APIs

- `Bun.serve()` supports WebSockets, HTTPS, and routes. Don't use `express`.
- `bun:sqlite` for SQLite. Don't use `better-sqlite3`.
- `Bun.redis` for Redis. Don't use `ioredis`.
- `Bun.sql` for Postgres. Don't use `pg` or `postgres.js`.
- `WebSocket` is built-in. Don't use `ws`.
- Prefer `Bun.file` over `node:fs`'s readFile/writeFile
- Bun.$`ls` instead of execa.

## Testing

Use `bun test` to run tests.

```ts#index.test.ts
import { test, expect } from "bun:test";

test("hello world", () => {
  expect(1).toBe(1);
});
```

## Codex Capture Schemas

- When refining Codex hook schemas, treat archived transcript captures as the source of truth for payload shape.
- Four events (`SubagentStart`, `PreCompact`, `PostCompact`, `SubagentStop`) are modeled from the public hooks reference (developers.openai.com/codex/hooks), not captures. Keep their input schemas `.loose()` and their stdout schemas non-strict (built on `SharedHookStdoutCommonFieldsSchema`, NOT `createCodexCommandOutputSchema`/`.strict()`) until a capture proves the generated `additionalProperties: false` wire shape. Do NOT add these four to `CodexHookEventNameWireSchema`.
- `Interrupt` is also reference-derived. Its loose advisory stdout only types `systemMessage`; do not add it to `CodexHookEventNameWireSchema` without capture evidence.
- DON'T trust WebFetch/doc-summary field renames over captured snake_case fields: Claude `PostToolUse` carries `tool_response` (not `tool_result`); `SessionEnd` carries `reason` (not `end_reason`). When a doc summary disagrees with an existing field name, keep the captured name and let `.loose()` absorb the alias.
- When adding a Codex event, also add a `case` to `codexResolutionContextFromInput` in `codex-hooks-integration.ts` (exhaustive `switch`, no `default`) and a key to `CodexHooksConfigSchema`, or `bun run build` fails the DTS step. The Claude equivalent is `subjectForClaudeInput` in `claude-hooks-integration.ts`, which has a `const _exhaustive: never = i.hook_event_name` guard — every new entry in `HookEventNameSchema` needs a matching `case` there (Claude's `HooksConfigSchema` keys auto-derive from the enum, so only the switch needs the manual edit).
- For `update_plan`, model the decoded arguments, the outer `function_call` envelope, and the `function_call_output` record separately.
- Keep `update_plan` step statuses limited to `pending`, `in_progress`, and `completed` unless new captured payloads prove otherwise.
- Preserve compatibility aliases only when they forward to the captured Codex shapes; do not keep Claude-era task contracts once the real payload is known.
- Verify Codex schema changes with `bun test --parallel=4 codex-tasks.test.ts index.test.ts codex-hooks-integration.test.ts` and `bun run build`.
