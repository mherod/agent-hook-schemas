import { describe, expect, expectTypeOf, test } from "bun:test";
import * as claude from "./claude.ts";
import * as ci from "./claude-hooks-integration.ts";
import * as codex from "./codex.ts";
import * as agents from "./codex-agents.ts";
import * as copilot from "./copilot.ts";
import * as cursor from "./cursor.ts";
import * as gemini from "./gemini.ts";
import * as gi from "./gemini-hooks-integration.ts";
import * as ant from "./antigravity.ts";
import * as ai from "./antigravity-hooks-integration.ts";

const command = { type: "command" as const, command: "check" };
const mcp = { type: "mcp_tool" as const, server: "tools", tool: "check" };
const group = { hooks: [command] };

describe("Claude Code release contracts", () => {
  test("retains literal event names and declared fields in inferred hook inputs", () => {
    expectTypeOf<claude.SessionStartInput["hook_event_name"]>().toEqualTypeOf<"SessionStart">();
    expectTypeOf<claude.SessionStartInput["model"]>().toEqualTypeOf<string | undefined>();
    expectTypeOf<claude.SubagentStartInput["agent_type"]>().toEqualTypeOf<string | undefined>();
    const input = { hook_event_name: "SessionStart", model: "model", future_flag: true } as const;
    expect(claude.SessionStartInputSchema.parse(input)).toEqual(input);
  });

  test("parses managed tool failures, permission suggestions and legacy approvals", () => {
    const failure = { hook_event_name: "PostToolUse", tool_name: "Bash", tool_response: "Tool failed" };
    expect(claude.ParseHookInput(failure).success).toBe(true);
    expect(claude.PostToolUseInputSchema.parse(failure).tool_response).toBe("Tool failed");
    const suggestion = { type: "addDirectories", destination: "session", directories: ["/project/docs"] };
    const request = { hook_event_name: "PermissionRequest", permission_suggestions: [suggestion] };
    expect(claude.ParseHookInput(request).success).toBe(true);
    expect(claude.PermissionSuggestionSchema).toBe(claude.PermissionUpdateEntrySchema);
    expect(claude.HookCommandOutputSchema.parse({ decision: "approve" }).decision).toBe("approve");
    expect(claude.McpServerProvenanceSchema.parse({ name: "tools", source: "sdk", built_in: true }).built_in).toBe(true);
    expect(claude.McpServerProvenanceSchema.safeParse({ name: "tools", source: "sdk", built_in: false }).success).toBe(false);
  });

  test("distinguishes SDK interrupts from command-hook registrations", () => {
    expect(claude.HookEventNameSchema.options).toHaveLength(34);
    expect(claude.ClaudeSdkHookEventNameSchema.options).toHaveLength(35);
    expect(claude.ClaudeSdkHookEventNameSchema.parse("Interrupt")).toBe("Interrupt");
    expect(claude.HookEventNameSchema.safeParse("Interrupt").success).toBe(false);
    const interrupt = claude.ParseHookInput({ hook_event_name: "Interrupt", source: "user", reason: "stop", via: "client" });
    if (!interrupt.success) throw interrupt.error;
    const config = { Stop: [group], Interrupt: [group] };
    expect(ci.resolveMatchingClaudeHandlersFromInput(config, interrupt.data)).toEqual([]);
    expect(ci.claudeResolutionContextFromInput(interrupt.data).subject).toBe("Interrupt");
    expect(claude.ParseHookInput({ hook_event_name: "Interrupt", source: "user", reason: "invalid" }).success).toBe(false);
  });

  test("resolves only supported handler kinds for every registered event", () => {
    const all = [command, { type: "http" as const, url: "https://example.test" }, mcp,
      { type: "prompt" as const, prompt: "Review" }, { type: "agent" as const, prompt: "Review" }];
    const full = new Set(["PermissionDenied", "PostToolBatch", "PostToolUse", "PostToolUseFailure",
      "PreToolUse", "Stop", "SubagentStop", "TaskCompleted", "TaskCreated", "TeammateIdle",
      "UserPromptExpansion", "UserPromptSubmit"]);
    for (const event of claude.HookEventNameSchema.options) {
      const expected = event === "Setup" ? [command] : event === "SessionStart" ? [command, mcp]
        : event === "PermissionRequest" ? all.slice(0, 4) : full.has(event) ? all : all.slice(0, 3);
      expect(ci.resolveMatchingClaudeHandlers({ [event]: [{ hooks: all }] }, event, { subject: "" })).toEqual(expected);
    }
    const config = { SessionStart: [{ hooks: [command, mcp] }] };
    expect(ci.resolveMatchingClaudeHandlers(config, "SessionStart", { subject: "startup" })).toEqual([command]);
    expect(ci.resolveMatchingClaudeHandlers(config, "SessionStart", { subject: "compact" })).toEqual([command, mcp]);
  });

  test("deduplicates matching settings and preserves each plugin or skill's copy", () => {
    const handler = { ...mcp, input: { first: "a", second: ["b"] } };
    const equivalent = { ...mcp, input: { second: ["b"], first: "a" } };
    const config = { PreToolUse: [{ matcher: "Bash", hooks: [handler] }] };
    const merged = ci.mergeClaudeHooksFiles([{ hooks: config }, { hooks: { PreToolUse: [{ hooks: [equivalent] }] } }]);
    if (!merged.ok) throw merged.error;
    const input = claude.PreToolUseInputSchema.parse({ hook_event_name: "PreToolUse", tool_name: "Bash" });
    expect(ci.resolveMatchingClaudeHandlersFromInput(merged.config, input)).toEqual([handler]);
    expect(ci.resolveMatchingClaudeHandlersFromInput(merged.config, input, [config, config])).toEqual([handler, handler, handler]);
  });

  test("matches Monitor commands on the relevant Bash hooks and PowerShell argument filters", () => {
    const bash = { ...command, if: "Bash(tail *)" };
    const monitor = { ...command, if: "Monitor(tail *)" };
    for (const event of ["PreToolUse", "PermissionRequest", "PostToolUse"] as const) {
      const ctx = { subject: "Monitor", toolName: "Monitor", toolInput: { command: "tail file" } };
      expect(ci.resolveMatchingClaudeHandlers({ [event]: [{ matcher: "^Bash$", hooks: [bash, monitor] }] }, event, ctx))
        .toEqual(event === "PostToolUse" ? [] : [bash]);
      expect(ci.resolveMatchingClaudeHandlers({ [event]: [{ matcher: "Bash", hooks: [command] }] }, event,
        { ...ctx, toolInput: { ws: { url: "wss://example.test" } } })).toEqual([]);
    }
    const input = claude.PreToolUseInputSchema.parse({ hook_event_name: "PreToolUse", tool_name: "Monitor", tool_input: { command: "tail file" } });
    expect(ci.resolveMatchingClaudeHandlersFromInput({ PreToolUse: [{ matcher: "Monitor", hooks: [monitor, bash] }] }, input)).toEqual([monitor, bash]);
    expect(ci.claudeToolIfMatches("PowerShell", { command: "Get-ChildItem docs" }, "PowerShell(Get-ChildItem *)")).toBe(true);
    expect(ci.claudePermissionRuleMatches("PowerShell(Get-ChildItem *)", "PowerShell", { command: "Get-ChildItem docs" })).toBe(false);
    expect(ci.claudePermissionRuleMatches("Monitor(*)", "Monitor", {})).toBe(true);
  });

  test("preserves ask/defaultMode through settings merging and respects deny, ask, allow precedence", () => {
    const result = ci.mergeClaudeSettings([
      { permissions: { allow: ["Read"], defaultMode: "plan" } },
      { permissions: { ask: ["Read"], deny: ["Read(private)"], defaultMode: "default" } },
    ]);
    if (!result.ok) throw result.error;
    const { permissions } = result.settings;
    expect(permissions).toEqual({ allow: ["Read"], ask: ["Read"], deny: ["Read(private)"], defaultMode: "default" });
    expect(ci.evaluateSettingsPermissions(permissions, "Read", { file_path: "private" })).toBe("deny");
    expect(ci.evaluateSettingsPermissions(permissions, "Read", { file_path: "public" })).toBe("ask");
    for (const teammateMode of ["in-process", "auto", "tmux", "iterm2"] as const) {
      expect(claude.ClaudeSettingsSchema.parse({ teammateMode }).teammateMode).toBe(teammateMode);
    }
    expect(claude.ClaudeSettingsSchema.safeParse({ teammateMode: "tabs" }).success).toBe(false);
  });

  test("retains documented built-in names, tool arguments and Bash change summaries", () => {
    for (const name of ["ListPlugins", "ListSkills", "propose_skills", "REPL", "SearchPlugins", "SearchSkills", "SuggestPluginInstall", "SuggestSkills"] as const) {
      expect(claude.ClaudeCodeBuiltinToolNameSchema.parse(name)).toBe(name);
    }
    expect(claude.ReadToolInputSchema.parse({ file_path: "/paper.pdf", pages: "2-3", allow_large: true })).toMatchObject({ pages: "2-3", allow_large: true });
    expect(claude.WebFetchToolInputSchema.parse({ url: "https://example.test", prompt: "read", offset: 12 }).offset).toBe(12);
    expect(claude.BashToolInputSchema.parse({ command: "test", dangerouslyDisableSandbox: false }).dangerouslyDisableSandbox).toBe(false);
    const diff = { createdFiles: ["new"], deletedFiles: ["old"], files: [{ filePath: "new", created: true, hunks: [] }] };
    expect(claude.BashToolResponseSchema.parse({ stdout: "", stderr: "", bashEditDiff: diff }).bashEditDiff).toEqual(diff);
    expect(claude.AgentToolInputSchema.parse({ prompt: "check", effort: "high" }).effort).toBe("high");
    const grep = { pattern: "abc", "-C": 2, "-A": 1, "-B": 1, "-n": true, "-o": true, context: 2, type: "ts", head_limit: 10, offset: 5 };
    expect(claude.GrepToolInputSchema.parse(grep)).toEqual(grep);
    const question = { questions: [], annotations: { Q: { notes: "note", preview: "preview" } }, metadata: { source: "review" } };
    expect(claude.AskUserQuestionToolInputSchema.parse(question)).toEqual(question);
    expect(claude.NotebookEditToolInputSchema.safeParse({ notebook_path: "/n.ipynb", new_source: "1+2", edit_mode: "insert", cell_type: "code" }).success).toBe(true);
    expect(claude.NotebookEditToolInputSchema.safeParse({ notebook_path: 7 }).success).toBe(false);
  });
});

describe("Codex released hook contracts", () => {
  test("retains skipped compatibility entries while resolving executable siblings and tool aliases", () => {
    const capped = { ...mcp, additionalContextLimit: 32 };
    const entries = [{ type: "prompt" as const, prompt: "Review" }, command, { type: "agent" as const }, capped];
    for (const event of ["PreToolUse", "PostToolUse", "PermissionRequest"] as const) {
      const layer = { hooks: { [event]: [{ matcher: "^Agent$", hooks: entries }] } };
      const merged = codex.mergeCodexHooksFiles([layer]);
      if (!merged.ok) throw merged.error;
      expect(merged.config[event]?.[0]?.hooks).toEqual(entries);
      expect(codex.resolveMatchingCodexHandlers(merged.config, event, { subject: "spawn_agent" })).toEqual([command, capped]);
      expect(codex.resolveMatchingCodexHandlers(merged.config, event, { subject: "AgentHelper" })).toEqual([]);
    }
    for (const limit of [0, 10001]) {
      expect(codex.CodexMcpToolHookHandlerSchema.safeParse({ ...mcp, additionalContextLimit: limit }).success).toBe(false);
    }
    expect(codex.CodexConfiguredHookHandlerSchema.safeParse({ type: "unexpected" }).success).toBe(false);
  });

  test("validates parent-agent metadata and event-specific reply tags", () => {
    for (const hook_event_name of ["SubagentStart", "SubagentStop"] as const) {
      const parsed = codex.ParseCodexHookInput({ hook_event_name, agent_type: "review" });
      if (!parsed.success) throw parsed.error;
      expect(codex.codexResolutionContextFromInput(parsed.data)).toEqual({ subject: "review" });
    }
    for (const event of ["PreToolUse", "PermissionRequest", "PostToolUse", "PreCompact", "PostCompact", "UserPromptSubmit"] as const) {
      const input = { hook_event_name: event, agent_id: "child", agent_type: "reviewer" };
      expect(codex.ParseCodexHookInput(input)).toEqual({ success: true, data: input });
      expect(codex.ParseCodexHookInput({ ...input, agent_id: 3 }).success).toBe(false);
    }
    for (const [event, schema] of [
      ["PreToolUse", codex.CodexPreToolUseStdoutSchema],
      ["PermissionRequest", codex.CodexPermissionRequestStdoutSchema],
      ["PostToolUse", codex.CodexPostToolUseStdoutSchema],
      ["SessionStart", codex.CodexSessionStartStdoutSchema],
      ["UserPromptSubmit", codex.CodexUserPromptSubmitStdoutSchema],
    ] as const) {
      const details = event === "PermissionRequest" ? { decision: { behavior: "allow" } } : {};
      expect(schema.safeParse({ hookSpecificOutput: { hookEventName: event, ...details } }).success).toBe(true);
      expect(schema.safeParse({ hookSpecificOutput: { hookEventName: "Stop", ...details } }).success).toBe(false);
    }
  });

  test("recognizes conditional worker stop and spawn service tiers", () => {
    const input = { tool_name: "stop_agent", tool_input: { target: "/root/review" } };
    expect(agents.ParseCodexCollaborationV2ToolInput({ ...input, tool_name: "stop_agent" }).data?.tool_input).toEqual(input.tool_input);
    expect(agents.ParseCodexCollaborationV1ToolInput(input).success).toBe(false);
    expect(agents.ParseCodexCollaborationV2ToolResponse("stop_agent", "").success).toBe(true);
    expect(agents.ParseCodexCollaborationV2ToolResponse("stop_agent", { previous_status: "running" }).success).toBe(false);
    for (const schema of [agents.CodexSpawnAgentV1ToolInputSchema, agents.CodexSpawnAgentV2ToolInputSchema]) {
      const spawn = { task_name: "review", message: "Read", service_tier: "priority" };
      expect(schema.parse(spawn).service_tier).toBe("priority");
      expect(schema.safeParse({ ...spawn, service_tier: 1 }).success).toBe(false);
    }
  });
});

describe("Copilot input, output and registration compatibility", () => {
  test("subagent output can replace a response while root Stop retains its own contract", () => {
    const rewrite = { modifiedResponse: "redacted", decision: "allow" as const };
    expect(copilot.CopilotSubagentStopStdoutSchema.parse(rewrite)).toEqual(rewrite);
    expect(copilot.ParseCopilotHookOutput(rewrite).data).toEqual(rewrite);
    expect(copilot.CopilotAgentStopStdoutSchema.safeParse(rewrite).success).toBe(false);
    expect(copilot.CopilotSubagentStopStdoutSchema.safeParse({ ...rewrite, decision: "block" }).success).toBe(false);
    for (const schema of [copilot.CopilotSessionStartStdoutSchema, copilot.CopilotPostToolUseStdoutSchema]) {
      expect(schema.parse({ additionalContext: null }).additionalContext).toBeUndefined();
      expect(schema.safeParse({ additionalContext: 1 }).success).toBe(false);
    }
  });

  test("validates stop responses, retry flags and provenance in both wire formats", () => {
    const base = { sessionId: "session", timestamp: 1, cwd: "/project", transcriptPath: "/log", stopReason: "end_turn" };
    const child = { ...base, agentName: "review", agentId: "child", agentType: "review", parentAgentId: "parent", response: "done" };
    expect(copilot.ParseCopilotHookInput(child).success).toBe(true);
    expect(copilot.ParseCopilotHookInput({ ...child, response: 3 }).success).toBe(false);
    expect(copilot.ParseCopilotHookInput({ ...child, parentAgentId: 3 }).success).toBe(false);
    expect(copilot.ParseCopilotHookInput({ ...base, stop_hook_active: true }).success).toBe(true);
    expect(copilot.ParseCopilotHookInput({ ...base, stop_hook_active: "yes" }).success).toBe(false);
    const vs = { hook_event_name: "SubagentStop", last_assistant_message: "done", agent_id: "child", agent_type: "review", parent_agent_id: "parent" };
    expect(copilot.ParseCopilotHookInput(vs).success).toBe(true);
    expect(copilot.ParseCopilotHookInput({ ...vs, last_assistant_message: 7 }).success).toBe(false);
    expect(copilot.ParseCopilotHookInput({ ...vs, parent_agent_id: 7 }).success).toBe(false);
    expect(copilot.ParseCopilotHookInput({ hook_event_name: "Stop", stop_hook_active: "yes" }).success).toBe(false);
  });

  test("keeps platform overrides and reports malformed directory entries without losing sibling commands", () => {
    const platform = { ...command, windows: "win.ps1", linux: "linux.sh", osx: "mac.sh" };
    expect(copilot.CopilotHooksConfigSchema.parse({ PostToolUse: [platform] }).PostToolUse).toEqual([platform]);
    for (const event of ["preToolUse", "PostToolUse", "notification"] as const) {
      const hooks = { [event]: [{ ...command, matcher: "[" }, { ...command, matcher: "valid|name" }] };
      const loaded = copilot.parseCopilotHooksDirectoryFile({ version: 1, hooks });
      if (!loaded.ok) throw loaded.error;
      expect(loaded.file.hooks[event]).toEqual([{ ...command, matcher: "valid|name" }]);
      expect(loaded.diagnostics.map(({ event, index }) => [event, index])).toEqual([[event, 0]]);
      expect(copilot.CopilotSettingsSchema.safeParse({ hooks }).success).toBe(false);
    }
    const wildcard = { ...command, matcher: "**" };
    expect(copilot.CopilotHooksConfigSchema.safeParse({ PreToolUse: [wildcard] }).success).toBe(true);
    expect(copilot.CopilotHooksConfigSchema.safeParse({ preToolUse: [wildcard] }).success).toBe(false);
    expect(copilot.CopilotHooksConfigSchema.safeParse({ agentStop: [{ ...command, matcher: "[" }] }).success).toBe(true);
  });

  test("resolves both notification spellings from the shared payload and honors an explicit spelling", () => {
    const native = { ...command, matcher: "agent_idle" };
    const compatible = { ...native, command: "compatible" };
    const config = { notification: [native], Notification: [compatible] };
    const input = copilot.CopilotNotificationInputSchema.parse({ hook_event_name: "Notification", notification_type: "agent_idle" });
    expect(copilot.resolveMatchingCopilotHandlersFromInput(config, input)).toEqual([native, compatible]);
    expect(copilot.resolveMatchingCopilotHandlersFromInput(config, input, "notification")).toEqual([native]);
    expect(copilot.resolveMatchingCopilotHandlersFromInput(config, input, "Notification")).toEqual([compatible]);
  });
});

describe("Cursor and Grok Build Agents Window", () => {
  test("checks version and tool-failure recovery through the public parsers", () => {
    expect(cursor.ParseCursorHooksFile({ hooks: {} }).success).toBe(false);
    expect(cursor.ParseCursorHooksFile({ version: 1, hooks: {} }).success).toBe(true);
    const context = { additional_context: "Try the workspace-relative path" };
    expect(cursor.ParseCursorHookOutput("postToolUseFailure", context).data).toEqual(context);
    expect(cursor.ParseCursorHookOutput("postToolUseFailure", { updated_mcp_tool_output: {} }).success).toBe(false);
    expect(cursor.ParseCursorHookOutput("postToolUseFailure", { additional_context: 1 }).success).toBe(false);
  });

  test("validates each cloud event against its deployment surface", () => {
    const editor = new Set(["workspaceOpen", "beforeTabFileRead", "afterTabFileEdit"]);
    const worker = new Set(["sessionStart", "sessionEnd", "beforeMCPExecution", "afterMCPExecution"]);
    for (const event of cursor.CursorHookEventNameSchema.options) {
      const config = { version: 1, hooks: { [event]: [{ command: "check" }] } };
      expect(cursor.ParseCursorHooksFile(config).success).toBe(true);
      expect(cursor.CursorCloudHooksFileSchema.safeParse(config).success).toBe(!editor.has(event) && !worker.has(event));
      expect(cursor.CursorSelfHostedHooksFileSchema.safeParse(config).success).toBe(!editor.has(event));
    }
  });
});

describe("Gemini released hook contracts", () => {
  test("preserves tool-defined JSON and validates MCP transport metadata", () => {
    const args = { command: 42, description: ["type owned by the tool"], nested: { flag: false } };
    const metadata = { server_name: "custom", tool_name: "run", command: "serve", args: ["--stdio"], cwd: "/project" };
    for (const hook_event_name of ["BeforeTool", "AfterTool"]) {
      const input = { hook_event_name, tool_name: "mcp__custom__run", tool_input: args, mcp_context: metadata };
      expect(gemini.ParseGeminiHookInput(input).data?.tool_input).toEqual(args);
      expect(gemini.ParseGeminiHookInput({ ...input, mcp_context: { ...metadata, args: [5] } }).success).toBe(false);
      expect(gemini.ParseGeminiHookInput({ ...input, tool_input: [] }).success).toBe(false);
    }
  });

  test("matches the tagged planner's context, literal fallback, deduplication and serial mode", () => {
    expect(gi.geminiMatcherMatches("BeforeTool", " read_.*  ", "read_file")).toBe(true);
    expect(gi.geminiMatcherMatches("AfterTool", " a[ ", "a[")).toBe(true);
    expect(gi.geminiMatcherMatches("AfterTool", "a[", "other")).toBe(false);
    expect(gi.geminiMatcherMatches("SessionStart", " startup ", "startup")).toBe(true);
    expect(gi.geminiMatcherMatches("BeforeAgent", "unused", "the prompt")).toBe(true);
    expect(gi.geminiMatcherMatches("BeforeTool", "unused", "")).toBe(true);
    const named = { ...command, name: "separate" };
    const config = { BeforeTool: [
      { hooks: [command] }, { sequential: true, hooks: [{ ...command, timeout: 1200 }] }, { hooks: [] },
    ] };
    expect(gi.resolveMatchingGeminiHandlerGroups(config, "BeforeTool", "read_file")).toEqual([{ sequential: false, handlers: [command] }]);
    const extended = { BeforeTool: [...config.BeforeTool, { sequential: true, hooks: [named] }] };
    expect(gi.resolveMatchingGeminiHandlers(extended, "BeforeTool", "read_file")).toEqual([command, named]);
    expect(gi.resolveMatchingGeminiHandlerGroups(extended, "BeforeTool", "read_file")).toEqual([
      { sequential: true, handlers: [command] }, { sequential: true, handlers: [named] },
    ]);
  });

  test("validates feedback for tool and agent denials and honors model-specific decisions", () => {
    for (const decision of ["block", "deny"]) {
      expect(gemini.ParseGeminiHookOutput({ decision }).success).toBe(false);
      for (const event of ["BeforeTool", "AfterTool", "BeforeAgent", "AfterAgent"] as const) {
        expect(gemini.ParseGeminiHookOutput(event, { decision }).success).toBe(false);
        expect(gemini.ParseGeminiHookOutput(event, { decision, reason: "Please check the request" }).success).toBe(true);
      }
      expect(gemini.ParseGeminiHookOutput("BeforeModel", { decision }).success).toBe(true);
      expect(gemini.ParseGeminiHookOutput({ decision, hookSpecificOutput: { llm_response: {} } }).success).toBe(true);
    }
    expect(gemini.ParseGeminiHookOutput("BeforeAgent", { continue: false }).success).toBe(false);
    expect(gemini.ParseGeminiHookOutput("BeforeAgent", { continue: false, reason: "Paused" }).success).toBe(true);
    expect(gemini.ParseGeminiHookOutput("AfterTool", { continue: false }).success).toBe(true);
    const hooksConfig = { enabled: true, disabled: ["notify"], notifications: false };
    expect(gi.parseGeminiSettings({ hooksConfig })).toEqual({ ok: true, settings: { hooksConfig } });
    expect(gi.parseGeminiSettings({ hooksConfig: { disabled: "notify" } }).ok).toBe(false);
  });
});

describe("Antigravity file, MCP and decision contracts", () => {
  test("validates all six new tools through both public dispatchers and their named parsers", () => {
    const cases = [
      ["read_file", ant.ParseAntigravityReadFileArgs, { Path: "/file", StartLine: 1, EndLine: 4, ByteOffset: 0 }, { Path: 7 }],
      ["write_file", ant.ParseAntigravityWriteFileArgs, { Path: "/file", Content: "", Append: true, ArtifactMetadata: { Summary: "note" } }, { Path: "/file", Content: 3 }],
      ["edit_file", ant.ParseAntigravityEditFileArgs, { Path: "/file", Target: "old", Replacement: "new" }, { Path: "/file", Target: "old" }],
      ["call_mcp_tool", ant.ParseAntigravityCallMcpToolArgs, { ServerName: "search", ToolName: "find", Arguments: { q: "docs" } }, { ServerName: "search", ToolName: "find" }],
      ["list_resources", ant.ParseAntigravityListResourcesArgs, { ServerName: "search" }, { ServerName: false }],
      ["read_resource", ant.ParseAntigravityReadResourceArgs, { ServerName: "search", Uri: "resources://docs" }, { ServerName: "search", Uri: 2 }],
    ] as const;
    for (const [name, parse, valid, invalid] of cases) {
      expect(parse(valid).success).toBe(true);
      expect(parse(invalid).success).toBe(false);
      expect(ant.ParseAntigravityToolArgs(name, valid).success).toBe(true);
      expect(ant.ParseAntigravityToolArgs(name, invalid).success).toBe(false);
      expect(ant.ParseAntigravityToolCall({ id: "call", name, args: valid }).data?.id).toBe("call");
      expect(ant.ParseAntigravityToolCall({ name, args: invalid }).success).toBe(false);
    }
    expect(ant.ParseAntigravityToolArgs("__proto__", { future: true }).success).toBe(true);
    expectTypeOf(ant.ParseAntigravityToolArgs("read_file", {}).data?.Path).toEqualTypeOf<string | undefined>();
    const call = ant.ParseAntigravityToolCall({ name: "read_file", args: { Path: "/file" } });
    if (!call.success || call.data.name !== "read_file") throw new Error("Expected read_file");
    expectTypeOf(call.data.args?.Path).toEqualTypeOf<string | undefined>();
    const run = { CommandLine: "test", WaitMsBeforeAsync: 500, BypassSandbox: false, NotificationTimeoutSeconds: 3, toolSummary: "Check" };
    expect(ant.ParseAntigravityToolArgs("run_command", run).data).toEqual(run);
    expect(ant.ParseAntigravityToolArgs("run_command", { ...run, BypassSandbox: "false" }).success).toBe(false);
    expect(ant.ParseAntigravityToolArgs("schedule", { Prompt: "check", ExactTiming: 1 }).success).toBe(false);
  });

  test("requires pre-tool decisions, validates injected messages and matches full tool names", () => {
    expect(ant.ParseAntigravityHookOutput("PreToolUse", { decision: "auto_approve" }).success).toBe(true);
    expect(ant.ParseAntigravityHookOutput("PreToolUse", {}).success).toBe(false);
    expect(ant.ParseAntigravityHookOutput("PreInvocation", { terminationBehavior: "terminate", injectSteps: [{ errorMessage: { userMessage: "failed" } }] }).success).toBe(true);
    expect(ant.ParseAntigravityHookOutput("PreInvocation", { terminationBehavior: "force_continue" }).success).toBe(false);
    expect(ant.ParseAntigravityHookOutput("PreInvocation", { injectSteps: [{ errorMessage: { userMessage: 7 } }] }).success).toBe(false);
    expect(ai.antigravityMatcherMatches("run_command", "prefix_run_command")).toBe(false);
    expect(ai.antigravityMatcherMatches("read_file|run_command", "run_command")).toBe(true);
    expect(ant.AntigravityHookInputBaseSchema.parse({ hookEventName: "FutureEvent" }).hookEventName).toBe("FutureEvent");
    expect(ant.ParseAntigravityHookInput("FutureEvent", { hookEventName: "FutureEvent", cwd: "/work" }).data?.cwd).toBe("/work");
    expect(ant.ParseAntigravityHookInput("PreToolUse", { toolCall: { name: "read_file", id: 7 } }).success).toBe(false);
  });
});

describe("December hook registrations and failure policies", () => {
  test("parsing and merging retains failure policy on each supported handler", () => {
    for (const onFailure of ["block", "continue"] as const) {
      for (const [merge, handlers] of [
        [ci.mergeClaudeHooksFiles, [command, mcp, { type: "http", url: "https://example.test/check" }]],
        [codex.mergeCodexHooksFiles, [command, mcp]],
      ] as const) {
        const hooks = handlers.map(handler => ({ ...handler, onFailure }));
        const result = merge([{ hooks: { PreToolUse: [{ hooks }] } }]);
        expect(result.ok && result.config.PreToolUse?.[0]?.hooks).toEqual(hooks);
      }
    }
    expect(codex.CodexCommandHookHandlerSchema.safeParse({ ...command, onFailure: "ignore" }).success).toBe(false);
  });

  test("Claude registers, dispatches and validates skill shell hooks", () => {
    const hooks = { PreSkillShellCommand: [{ matcher: "Bash", hooks: [{ ...command, if: "Bash(git *)" }] }] };
    const input = {
      hook_event_name: "PreSkillShellCommand", tool_name: "Bash", tool_input: { command: "git status" },
      tool_use_id: "tool1", command_name: "review", command_source: "projectSettings", invoked_by: "user",
    };
    const parsed = claude.ParseHookInput(input);
    expect(parsed.success).toBe(true);
    const merged = ci.mergeClaudeHooksFiles([{ hooks }]);
    expect(merged.ok && parsed.success && ci.resolveMatchingClaudeHandlersFromInput(merged.config, parsed.data))
      .toEqual(hooks.PreSkillShellCommand[0]!.hooks);
    expect(claude.ParseHookInput({ ...input, invoked_by: "invalid" }).success).toBe(false);
    for (const hookEventName of ["PreSkillShellCommand", "PreToolUse"]) {
      expect(claude.HookCommandOutputSchema.safeParse({ hookSpecificOutput: { hookEventName, permissionDecision: "deny" } }).success).toBe(true);
    }
  });

  test("Codex dispatches both model events for each attempt regardless of matcher", () => {
    const request = {
      session_id: "session", thread_id: "thread", turn_id: "turn", cwd: "/project", transcript_path: null,
      model: "model", request_id: "id", kind: "sampling", attempt_number: 2,
    };
    const post = { status: "completed", response_id: null, error: null, token_usage: {
      cached_input_tokens: 3, input_tokens: 5, output_tokens: 4, reasoning_output_tokens: 1, total_tokens: 9,
    } };
    for (const event of ["PreModelRequest", "PostModelRequest"] as const) {
      const merged = codex.mergeCodexHooksFiles([{ hooks: { [event]: [{ ...group, matcher: "unused" }] } }]);
      const input = { ...request, hook_event_name: event, ...(event === "PostModelRequest" ? post : {}) };
      const parsed = codex.ParseCodexHookInput(input);
      expect(parsed.success && parsed.data).toMatchObject(input);
      expect(merged.ok && parsed.success && codex.resolveMatchingCodexHandlersFromInput(merged.config, parsed.data)).toEqual([command]);
    }
    expect(codex.ParseCodexHookInput({ ...request, hook_event_name: "PostModelRequest", ...post, status: "invalid" }).success).toBe(false);
    expect(codex.ParseCodexHookInput({ hook_event_name: "SessionStart", source: "fork" }).success).toBe(true);
  });

  test("Antigravity merges every SessionStart handler and validates its input and steps", () => {
    const layer = (value: string) => ({ startup: { SessionStart: [{ ...command, command: value }] } });
    const merged = ai.mergeAntigravityHooksFiles([layer("one"), layer("two")]);
    expect(merged.ok && ai.resolveMatchingAntigravityHandlers(merged.hooks, "SessionStart").map(h => h.command)).toEqual(["one", "two"]);
    expect(ant.ParseAntigravityHookInput("SessionStart", { hookEventName: "SessionStart", lastUserInput: "hello", cwd: "/p" }).success).toBe(true);
    expect(ant.ParseAntigravityHookInput("SessionStart", { hookEventName: "Stop" }).success).toBe(false);
    const injectSteps = [{ systemMessage: { systemMessage: "welcome", metadata: { source: "policy" } } }];
    expect(ant.ParseAntigravityHookOutput("SessionStart", { injectSteps }).success).toBe(true);
    expect(ant.ParseAntigravityHookOutput("SessionStart", { injectSteps: [{ systemMessage: 3 }] }).success).toBe(false);
  });
});
