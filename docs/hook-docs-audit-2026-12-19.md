# Hook schema audit — 19 December 2026

Compared the six supported providers with `4868283` (package 0.4.0).
The main data-loss cases were Claude CLI `Interrupt` registrations, Claude prompt
`continueOnBlock`, and Codex handler `includeWorkspaceRoots`. All three now
survive parsing and merging.

## Sources and findings

| Provider | Findings and evidence |
| --- | --- |
| Claude Code | The [hooks reference](https://code.claude.com/docs/en/hooks#interrupt) supports 35 CLI events. Since 2.1.335, `Interrupt` matches `source`, ignores background options and defaults to 30 seconds. The [tools table](https://code.claude.com/docs/en/tools-reference) lists 56 names including `CodeHost` and `McpEvents`. Two removed tools, `TaskOutput` and `SendFeedback`, remain parseable. |
| Claude Agent SDK | The [online TypeScript event list](https://code.claude.com/docs/en/agent-sdk/typescript#hookevent) omits `PreSkillShellCommand`. The [0.3.353 changelog](https://github.com/anthropics/claude-agent-sdk-typescript/blob/v0.3.353/CHANGELOG.md#L188-L226) records that event in 0.3.332 and `Interrupt` in 0.3.335. Both public event schemas retain all 35 names. [Subsequent updates](https://github.com/anthropics/claude-agent-sdk-typescript/blob/v0.3.353/CHANGELOG.md#L64-L125) cover model and context metadata, attachments, partial notebooks and text decoding. |
| OpenAI Codex | Compared [0.174.0](https://github.com/openai/codex/tree/rust-v0.174.0/codex-rs/hooks/schema/generated) with [0.179.0](https://github.com/openai/codex/tree/rust-v0.179.0/codex-rs/hooks/schema/generated) by filename and Git blob ID. Four of 24 files changed. All four are command inputs with unchanged required fields. The [configuration schema](https://github.com/openai/codex/blob/rust-v0.179.0/codex-rs/core/config.schema.json) adds the workspace opt-in. The [V2 tool definition](https://github.com/openai/codex/blob/rust-v0.179.0/codex-rs/core/src/tools/handlers/multi_agents_spec.rs#L137-L145) gates `environment_ids` on host support. |
| GitHub Copilot | [PascalCase PermissionRequest](https://docs.github.com/en/copilot/reference/hooks-reference#permissionrequest-decision-control) follows the Claude-style matcher rules of `PreToolUse`. Wildcards and tool aliases work in inline and directory configurations. Native camelCase matchers keep their anchored regex behavior. |
| Cursor / Grok Build Agents Window | The [Cursor hooks URL](https://cursor.com/docs/hooks) led to the [Agents Window reference](https://docs.grok.com/build/agents-window/hooks). The shell example includes `continue` although its field table lists only permission and messages. Accept the boolean on `beforeShellExecution` only among tool permission replies. Use `permission` for the decision. The 21-event desktop inventory and cloud subsets are unchanged. |
| Gemini CLI | The [reference](https://geminicli.com/docs/hooks/reference/) covers 11 events. The [types](https://github.com/google-gemini/gemini-cli/blob/v0.74.1/packages/core/src/hooks/types.ts) and [planner](https://github.com/google-gemini/gemini-cli/blob/v0.74.1/packages/core/src/hooks/hookPlanner.ts) are byte-identical to their v0.72.0 counterparts. No implementation change was needed. |
| Google Antigravity | [Native hooks](https://antigravity.google/docs/hooks/) add root conversation identity, post-tool text, replacement output and continuation state. The [plugin guide](https://antigravity.google/docs/build-plugins/) also documents a distinct, five-event [Agent Plugins 1.1.0 protocol](https://agent-plugins.org/specification). |

## Compatibility notes

- **Claude** validates asynchronous SDK replies separately. Prompt replies with `ok: false` require a reason and may include `impossible`. [Structured tool results](https://code.claude.com/docs/en/agent-sdk/typescript#tool-output-types) now cover all five current Read variants and legacy `file_unchanged`. Read subagent reports from `SubagentHandback.tool_input.message` when available. The [0.3.353 release notes](https://github.com/anthropics/claude-agent-sdk-typescript/releases/tag/v0.3.353) also describe the report in `SubagentStop.last_assistant_message`.
- **Managed settings** use the separate [Claude](https://code.claude.com/docs/en/settings-reference#strictpluginonlycustomization) and [Copilot](https://docs.github.com/en/copilot/reference/enterprise-administrators/enterprise-managed-settings#strictpluginonlycustomization) category lists. Claude HTTP allowlists preserve explicit empty arrays and [merge across layers](https://code.claude.com/docs/en/settings#lists-merge-instead-of-overriding). Source eligibility and trust checks require host context.
- **Codex** command and MCP handlers can request `workspace_roots` for pre/post tool calls, Stop and SubagentStop. Omission differs from `[]`. For tool calls, absence of `tool_target_is_remote` leaves filesystem ownership unknown. `review_only: true` signals a pre-tool observation without execution. The [TOML alias](https://developers.openai.com/codex/hooks/) `command_windows` and decoded `hooks.state` are preserved by the config parser. The merger combines event registrations only. No capture-based output contracts changed.
- **Native Antigravity** defaults an omitted pre-tool decision to `allow`, leaving normal checks in place. `overwriteResult: ""` clears the tool text. The plugin guide explicitly allows `{}` at Stop, so the parser retains that form despite the native table marking the decision required. Timeouts for Codex and Antigravity and Antigravity counters now reject negative and fractional values.
- **Portable hooks** use the [versioned configuration](https://agent-plugins.org/schemas/1.1.0/hooks.schema.json) and strict event replies. A successful handler can express no opinion with empty output or JSON whitespace. `{}` is invalid. Input handling follows section 7.3.3, preserving unfamiliar fields recursively. Six optional profiles are modeled. Antigravity currently omits them. Executable resolution and filesystem containment remain host responsibilities.

## Verification

The built package parsed 189 selected JSON examples with no missing keys.
The sample covers 91 Claude, 20 Codex, five Copilot, 17 Cursor, 11 Gemini,
13 native Antigravity and 32 portable cases. Sources include the references above,
the [Gemini overview](https://geminicli.com/docs/hooks/), its [writing guide](https://geminicli.com/docs/hooks/writing-hooks/)
and the [portable hook guide](https://agent-plugins.org/plugin-authors/hooks).
The check used complete configuration, handler, input, output and profile examples.
It excluded pseudocode, partial fragments and unrelated manifests. Native command
strings and home-directory paths were replaced with inert strings. No sample code ran.

Local checks used Bun 1.4.4, `bun run build`, `bun test --parallel=4`,
`bun run test:types` and `bun run test:coverage`. Built-entry smoke tests run in
fresh Node and Bun processes. The coverage gate retains the existing three-line
exhaustiveness exception in `common.ts`.

These checks establish local parser behavior. They do not establish provider
runtime behavior. The 20 Cursor and seven Gemini optional local capture files
were unavailable. The npm registry connection failed, so Claude SDK evidence
comes from its tagged changelog, release notes and published documentation.
