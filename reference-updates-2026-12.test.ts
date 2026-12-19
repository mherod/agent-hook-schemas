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

  test("registers Interrupt once in both CLI settings and the SDK and matches its source", () => {
    expect(claude.HookEventNameSchema.options).toHaveLength(35);
    expect(claude.ClaudeSdkHookEventNameSchema.options).toEqual(claude.HookEventNameSchema.options);
    expect(claude.ClaudeSdkInterruptInputSchema).toBe(claude.InterruptInputSchema);
    const hooks = { Stop: [group], Interrupt: [
      { ...group, matcher: "user" }, { matcher: "session|system", hooks: [mcp] },
    ] };
    expect(claude.ClaudeSettingsHooksSchema.parse({ hooks })).toEqual({ hooks });
    const merged = ci.mergeClaudeHooksFiles([{ hooks }]);
    if (!merged.ok) throw merged.error;
    for (const source of ["user", "session", "system"]) {
      const interrupt = claude.ParseHookInput({ hook_event_name: "Interrupt", source, reason: "stop", via: "client" });
      if (!interrupt.success) throw interrupt.error;
      expect(ci.claudeResolutionContextFromInput(interrupt.data)).toEqual({ subject: source });
      expect(ci.resolveMatchingClaudeHandlersFromInput(merged.config, interrupt.data)).toEqual(source === "user" ? [command] : [mcp]);
    }
    const input = { hook_event_name: "Interrupt", source: "user", reason: "rewind", via: "terminal" };
    for (const field of [{ reason: "invalid" }, { source: 3 }, { via: null }, { reason: undefined }]) {
      expect(claude.ParseHookInput({ ...input, ...field }).success).toBe(false);
    }
    expect(ci.effectiveClaudeHandlerTimeoutSec(command, "Interrupt")).toBe(30);
    expect(ci.effectiveClaudeHandlerTimeoutSec({ async: true }, "Interrupt")).toBe(30);
    expect(ci.effectiveClaudeHandlerTimeoutSec({ async: true, timeout: 4 }, "Interrupt")).toBe(4);
    expect(ci.effectiveClaudeHandlerTimeoutSec({ asyncRewake: true }, "Interrupt")).toBe(30);
  });

  test("validates managed settings separately from hook file registrations", () => {
    for (const schema of [claude.ClaudeSettingsSchema, claude.ClaudeSettingsFragmentSchema, copilot.CopilotSettingsSchema]) {
      const restrictions: claude.ClaudeSettings["strictPluginOnlyCustomization"][] = [true, ["skills", "hooks"]];
      for (const strictPluginOnlyCustomization of restrictions) {
        const policy = { allowManagedHooksOnly: true, strictPluginOnlyCustomization };
        expect(schema.parse(policy)).toEqual(policy);
      }
      expect(schema.safeParse({ allowManagedHooksOnly: "yes" }).success).toBe(false);
      expect(schema.safeParse({ strictPluginOnlyCustomization: [false] }).success).toBe(false);
    }
    for (const strictPluginOnlyCustomization of [false, ["extensions"]]) {
      expect(copilot.CopilotSettingsSchema.safeParse({ strictPluginOnlyCustomization }).success).toBe(true);
      expect(claude.ClaudeSettingsSchema.safeParse({ strictPluginOnlyCustomization }).success).toBe(false);
    }
  });

  test("preserves HTTP allowlists, including explicit empty arrays, when merging settings", () => {
    const urls = ["https://example.test/*"];
    const result = ci.mergeClaudeSettings([
      { allowedHttpHookUrls: urls, httpHookAllowedEnvVars: [] },
      { allowedHttpHookUrls: ["https://other.test/*"] },
    ]);
    if (!result.ok) throw result.error;
    expect(result.settings.allowedHttpHookUrls).toEqual([...urls, "https://other.test/*"]);
    expect(result.settings.httpHookAllowedEnvVars).toEqual([]);
    expect(urls).toHaveLength(1);
    const absent = ci.mergeClaudeSettings([{}]);
    if (!absent.ok) throw absent.error;
    expect(absent.settings).not.toHaveProperty("allowedHttpHookUrls");
    expect(absent.settings).not.toHaveProperty("httpHookAllowedEnvVars");
    for (const field of [{ allowedHttpHookUrls: "*" }, { httpHookAllowedEnvVars: [1] }]) {
      expect(ci.mergeClaudeSettings([{}, field])).toMatchObject({ ok: false, index: 1 });
      expect(ci.mergeClaudeHooksFiles([field]).ok).toBe(false);
    }
  });

  test("types SDK model context and image or document metadata on prompts", () => {
    const context = { model: "claude", context_window: { context_window_size: 200000, future: true } };
    const input = { hook_event_name: "UserPromptSubmit" as const, prompt: "", ...context, attachments: [
      { type: "image", media_type: "image/png", file_path: "/tmp/screenshot.png" },
      { type: "document", extra: true }, { type: "future" },
    ] };
    expectTypeOf<claude.StopInput["model"]>().toEqualTypeOf<string | undefined>();
    expect(claude.UserPromptSubmitInputSchema.parse(input)).toEqual(input);
    expect(claude.StopInputSchema.parse({ hook_event_name: "Stop", ...context }).context_window?.context_window_size).toBe(200000);
    for (const field of [{ model: 4 }, { context_window: { context_window_size: "many" } },
      { attachments: [{}] }, { attachments: [{ type: "image", media_type: false }] }, { attachments: "photo" }]) {
      expect(claude.ParseHookInput({ ...input, ...field }).success).toBe(false);
    }
    for (const type of ["auth_storage_failure", "plugin_notification"] as const) {
      expect(claude.NotificationTypeSchema.parse(type)).toBe(type);
    }
    expect(claude.StopFailureErrorSchema.parse("cloud_credential_error")).toBe("cloud_credential_error");
  });

  test("preserves prompt continuation settings and model-switch context", () => {
    const prompt = { type: "prompt" as const, prompt: "Review", continueOnBlock: true };
    const settings = ci.mergeClaudeSettings([{ hooks: { PreToolUse: [{ hooks: [prompt] }] } }]);
    if (!settings.ok) throw settings.error;
    expect(settings.settings.hooks.PreToolUse?.[0]?.hooks).toEqual([prompt]);
    expect(claude.HookHandlerSchema.safeParse({ ...prompt, continueOnBlock: "true" }).success).toBe(false);
    expect(claude.HookHandlerSchema.parse({ ...prompt, type: "agent" })).not.toHaveProperty("continueOnBlock");
    const output = { hookSpecificOutput: { hookEventName: "PostModelSwitch", additionalContext: "Brief answers" } } as const;
    expect(claude.HookCommandOutputSchema.parse(output)).toEqual(output);
    expect(claude.PostModelSwitchStdoutSchema.parse(output)).toEqual(output);
    expect(claude.PostModelSwitchStdoutSchema.safeParse({ hookSpecificOutput: { hookEventName: "Stop" } }).success).toBe(false);
    expect(claude.HookCommandOutputSchema.safeParse({
      hookSpecificOutput: { ...output.hookSpecificOutput, permissionDecision: "deny" },
    }).success).toBe(false);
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
  test("retains workspace opt-ins on both executable handler types through resolution", () => {
    for (const includeWorkspaceRoots of [true, false]) {
      const handlers = [{ ...command, command_windows: "win.exe", includeWorkspaceRoots }, { ...mcp, includeWorkspaceRoots }];
      const merged = codex.mergeCodexHooksFiles([{ hooks: { Stop: [{ hooks: handlers }] } }]);
      if (!merged.ok) throw merged.error;
      expect(codex.resolveMatchingCodexHandlers(merged.config, "Stop", { subject: "" })).toEqual(handlers);
    }
    for (const handler of [command, mcp]) {
      expect(codex.CodexHookHandlerSchema.parse({ ...handler, timeout: 0 })).not.toHaveProperty("includeWorkspaceRoots");
      for (const field of [{ includeWorkspaceRoots: 1 }, { timeout: -1 }, { timeout: 0.5 }]) {
        expect(codex.CodexHookHandlerSchema.safeParse({ ...handler, ...field }).success).toBe(false);
      }
    }
    const state = { "plugin:check": { enabled: false, trusted_hash: "hash", trusted_content_hash: "content" } };
    expect(codex.CodexHooksConfigSchema.parse({ state })).toEqual({ state });
    expect(codex.CodexHooksConfigSchema.safeParse({ state: { check: { enabled: 1 } } }).success).toBe(false);
  });

  test("validates workspace roots on tool and stop events without requiring them in older captures", () => {
    expectTypeOf<codex.CodexStopInput["workspace_roots"]>().toEqualTypeOf<string[] | undefined>();
    expectTypeOf<codex.CodexSubagentStopInput["workspace_roots"]>().toEqualTypeOf<string[] | undefined>();
    for (const hook_event_name of ["PreToolUse", "PostToolUse", "Stop", "SubagentStop"] as const) {
      const input = { hook_event_name, workspace_roots: ["/app", "/lib"], future: true };
      expect(codex.ParseCodexHookInput(input)).toEqual({ success: true, data: input });
      expect(codex.ParseCodexHookInput({ hook_event_name, workspace_roots: [] }).data).toEqual({ hook_event_name, workspace_roots: [] });
      expect(codex.ParseCodexHookInput({ hook_event_name }).success).toBe(true);
      expect(codex.ParseCodexHookInput({ ...input, workspace_roots: ["/app", null] }).success).toBe(false);
    }
  });

  test("keeps intercepted tool metadata, including the distinction between local and unknown", () => {
    expectTypeOf<codex.CodexPreToolUseInput["review_only"]>().toEqualTypeOf<boolean | undefined>();
    expectTypeOf<codex.CodexPostToolUseInput["parent_tool_use_id"]>().toEqualTypeOf<string | undefined>();
    for (const hook_event_name of ["PreToolUse", "PostToolUse"] as const) {
      const input = { hook_event_name, tool_name: "apply_patch", tool_use_id: "patch",
        parent_tool_use_id: "shell", cwd: "/app/src", workspace_cwd: "/app" };
      expect(codex.ParseCodexHookInput(input)).toEqual({ success: true, data: input });
      for (const tool_target_is_remote of [false, true]) {
        const call = { ...input, tool_target_is_remote };
        expect(codex.ParseCodexHookInput(call)).toEqual({ success: true, data: call });
      }
      for (const field of [{ parent_tool_use_id: 1 }, { workspace_cwd: [] }, { tool_target_is_remote: "true" }]) {
        expect(codex.ParseCodexHookInput({ ...input, ...field }).success).toBe(false);
      }
    }
    expect(codex.CodexPreToolUseInputSchema.parse({ hook_event_name: "PreToolUse", review_only: true }).review_only).toBe(true);
    expect(codex.ParseCodexHookInput({ hook_event_name: "PreToolUse", review_only: 1 }).success).toBe(false);
    expect(codex.CodexPostToolUseInputSchema.shape).not.toHaveProperty("review_only");
  });

  test("V2 spawn distinguishes inherited, restricted and empty environment lists", () => {
    const input = { task_name: "review", message: "Check" };
    expect(agents.CodexSpawnAgentV2ToolInputSchema.parse(input)).toEqual(input);
    for (const environment_ids of [[], ["local", "worker"]]) {
      const call = { tool_name: "spawn_agent" as const, tool_input: { ...input, environment_ids } };
      expect(agents.ParseCodexCollaborationV2ToolInput(call)).toEqual({ success: true, data: call });
    }
    expect(agents.CodexSpawnAgentV2ToolInputSchema.safeParse({ ...input, environment_ids: [1] }).success).toBe(false);
    expect(agents.CodexSpawnAgentV1ToolInputSchema.shape).not.toHaveProperty("environment_ids");
  });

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
  test("PascalCase PermissionRequest resolves Claude matchers, including directory entries", () => {
    const handlers = ["*", "**", "Edit|Write", "Edi.", "apply_patch", "Bash", "["]
      .map(matcher => ({ ...command, matcher }));
    const loaded = copilot.parseCopilotHooksDirectoryFile({ version: 1, hooks: { PermissionRequest: handlers } });
    if (!loaded.ok) throw loaded.error;
    expect(loaded.diagnostics.map(issue => issue.index)).toEqual([6]);
    const config = loaded.file.hooks;
    const input = copilot.CopilotVSCodePermissionRequestInputSchema.parse({
      hook_event_name: "PermissionRequest", tool_name: "apply_patch",
    });
    expect(copilot.resolveMatchingCopilotHandlersFromInput(config, input)).toEqual(handlers.slice(0, 5));
    expect(copilot.CopilotHooksConfigSchema.safeParse({ permissionRequest: handlers.slice(0, 2) }).success).toBe(false);
    expect(copilot.resolveMatchingCopilotHandlers({ permissionRequest: handlers }, "permissionRequest", "apply_patch"))
      .toEqual([handlers[4]!]);
    expect(copilot.CopilotHooksConfigSchema.safeParse({
      PermissionRequest: [{ type: "http", url: "http://example.test", matcher: "*" }],
    }).success).toBe(false);
  });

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
  test("accepts the shell example's continue flag only on the shell reply", () => {
    const shell = { continue: true, permission: "ask" as const, user_message: "Confirm this command" };
    expect(cursor.ParseCursorHookOutput("beforeShellExecution", shell).data).toEqual(shell);
    expect(cursor.ParseCursorHookOutput("beforeShellExecution", { ...shell, continue: 1 }).success).toBe(false);
    expect(cursor.ParseCursorHookOutput("beforeShellExecution", { ...shell, updated_input: {} }).success).toBe(false);
    expect(cursor.ParseCursorHookOutput("beforeMCPExecution", shell).success).toBe(false);
    expect(cursor.ParseCursorHookOutput("preToolUse", shell).success).toBe(false);
  });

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

  test("defaults omitted pre-tool decisions and validates explicit decisions", () => {
    expect(ant.ParseAntigravityHookOutput("PreToolUse", { decision: "auto_approve" }).success).toBe(true);
    for (const reply of [{}, { reason: "No change" }, { overwrite: { Path: "file" } }]) {
      expect(ant.ParseAntigravityHookOutput("PreToolUse", reply).data).toEqual({ ...reply, decision: "allow" });
    }
    for (const decision of ["approve", "", null, false]) {
      expect(ant.ParseAntigravityHookOutput("PreToolUse", { decision }).success).toBe(false);
    }
  });

  test("accepts zero-based integer counters and integer timeout seconds", () => {
    for (const [event, field] of [
      ["PreToolUse", "stepIdx"], ["PostToolUse", "stepIdx"], ["PreInvocation", "invocationNum"],
      ["PostInvocation", "invocationNum"], ["PreInvocation", "initialNumSteps"],
      ["PostInvocation", "initialNumSteps"], ["Stop", "executionNum"],
    ] as const) {
      expect(ant.ParseAntigravityHookInput(event, { [field]: 0 }).success).toBe(true);
      expect(ant.ParseAntigravityHookInput(event, { [field]: -1 }).success).toBe(false);
      expect(ant.ParseAntigravityHookInput(event, { [field]: 1.5 }).success).toBe(false);
    }
    for (const timeout of [0.1, -1]) {
      expect(ant.AntigravityCommandHookHandlerSchema.safeParse({ ...command, timeout }).success).toBe(false);
    }
  });

  test("types the root conversation, post-tool text and stop continuation state", () => {
    expectTypeOf<ant.AntigravityHookInputBase["rootConversationId"]>().toEqualTypeOf<string | undefined>();
    expectTypeOf<ant.AntigravityPostToolUseInput["result"]>().toEqualTypeOf<string | undefined>();
    expectTypeOf<ant.AntigravityStopInput["continuationActive"]>().toEqualTypeOf<boolean | undefined>();
    for (const event of ant.AntigravityHookEventNameSchema.options) {
      const input = { conversationId: "child", rootConversationId: "root", hookEventName: event };
      expect(ant.ParseAntigravityHookInput(event, input).data?.rootConversationId).toBe("root");
      expect(ant.ParseAntigravityHookInput(event, { ...input, rootConversationId: 1 }).success).toBe(false);
    }
    for (const result of ["", "redacted"]) {
      expect(ant.ParseAntigravityHookInput("PostToolUse", { result }).data?.result).toBe(result);
      expect(ant.ParseAntigravityHookOutput("PostToolUse", { overwriteResult: result }).data).toEqual({ overwriteResult: result });
    }
    expect(ant.ParseAntigravityHookInput("PostToolUse", { result: {} }).success).toBe(false);
    expect(ant.ParseAntigravityHookOutput("PostToolUse", { overwriteResult: null }).success).toBe(false);
    expect(ant.ParseAntigravityHookInput("Stop", { continuationActive: false }).data?.continuationActive).toBe(false);
    expect(ant.ParseAntigravityHookInput("Stop", { continuationActive: 1 }).success).toBe(false);
  });

  test("validates injected messages and matches full tool names", () => {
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
