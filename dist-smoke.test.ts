/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";

// Smoke test: import from the built dist bundle (not source) to catch
// module initialization order regressions like issues #4/#5/#13 where
// schema values were undefined at bundle load time.
describe("dist bundle smoke test", () => {
  for (const runtime of ["node", process.execPath]) {
    for (const entry of ["agent-hook-schemas", "agent-hook-schemas/codex", "agent-hook-schemas/copilot",
      "agent-hook-schemas/agent-plugins", "agent-hook-schemas/codex-tools", "agent-hook-schemas/codex-app-tools",
      "agent-hook-schemas/codex-hooks-integration", "agent-hook-schemas/copilot-hooks-integration"]) {
      test(`${runtime === "node" ? "Node" : "Bun"}: ${entry} initializes first in a fresh process`, () => {
        const result = spawnSync(runtime, ["scripts/check-bundle-imports.mjs", entry], {
          cwd: import.meta.dir,
          encoding: "utf8",
          timeout: 10_000,
        });
        expect(result.error).toBeUndefined();
        expect(result.status, result.stderr).toBe(0);
      });
    }
  }

  test("all named exports from dist/index are defined", async () => {
    const dist = await import("./dist/index.js");
    for (const [key, value] of Object.entries(dist)) {
      expect(value, `dist/index.js export "${key}" is undefined`).toBeDefined();
    }
  });

  test("portable hooks share the root entry and stay separate from native Antigravity", async () => {
    const root = await import("agent-hook-schemas");
    const portable = await import("agent-hook-schemas/agent-plugins");
    expect(portable.AgentPluginsHooksFileSchema).toBe(root.AgentPluginsHooksFileSchema);
    const input = { hook_event_name: "UserPromptSubmit", session_id: "one", cwd: "/work", prompt: "" } as const;
    expect(portable.ParseAgentPluginsHookInput(input).data).toEqual(input);
    expect(root.ParseAgentPluginsHookStdout("PreToolUse", "  ")).toEqual({ success: true, data: undefined });
    expect(portable.ParseAgentPluginsHookOutput("PreToolUse", {}).success).toBe(false);
    expect(root.ParseAntigravityHookOutput("PreToolUse", {}).success).toBe(true);
  });

  test("agent schemas parse through the published root and subpath exports", async () => {
    const root = await import("agent-hook-schemas");
    const claude = await import("agent-hook-schemas/claude-agents");
    const codex = await import("agent-hook-schemas/codex-agents");
    const message = { to: "reviewer", notify_when_idle: true };
    expect(claude.ParseSendMessageToolInput(message)).toEqual({ success: true, data: message });
    expect(root.ParseSendMessageToolInput(message)).toEqual({ success: true, data: message });
    expect(claude.AgentToolInputSchema.parse({ prompt: "Review" })).toEqual({ prompt: "Review" });
    const handback = { tool_name: "SubagentHandback" as const, tool_input: { message: "Done" } };
    expect(claude.ParseClaudeAgentToolInput(handback).data).toEqual(handback);
    expect(root.ParseAgentToolResponse).toBe(claude.ParseAgentToolResponse);
    expect(root.ReadToolResponseSchema.safeParse({ type: "pdf", file: { filePath: "/paper.pdf", base64: "", originalSize: 0 } }).success).toBe(true);
    expect(root.ClaudeSdkHookOutputSchema.safeParse({ async: true, asyncTimeout: "invalid" }).success).toBe(false);
    const call = { tool_name: "spawn_agent" as const, tool_input: { task_name: "review", message: "Review" } };
    expect(codex.ParseCodexCollaborationV2ToolInput(call)).toEqual({ success: true, data: call });
    expect(root.ParseCodexCollaborationV2ToolInput(call)).toEqual({ success: true, data: call });
    expect(codex.ParseCodexCollaborationV1ToolResponse("spawn_agent", { agent_id: "agent-1", nickname: null }).success).toBe(true);
  });

  test("core and app tools parse through root, Codex and dedicated built entries", async () => {
    const root = await import("agent-hook-schemas");
    const codex = await import("agent-hook-schemas/codex");
    const core = await import("agent-hook-schemas/codex-tools");
    const app = await import("agent-hook-schemas/codex-app-tools");
    const command = { tool_name: "exec_command" as const, tool_input: { cmd: "pwd" } };
    const page = { tool_name: "read_page" as const, tool_input: { page_id: "page" } };
    for (const entry of [root, codex, core]) {
      expect(entry.CodexBuiltinToolNameSchema.options).toHaveLength(20);
      expect(entry.ParseCodexBuiltinToolInput(command)).toEqual({ success: true, data: command });
      expect(entry.ParseCodexBuiltinToolArgs("exec", "text(1);").success).toBe(true);
    }
    for (const entry of [root, codex, app]) {
      expect(entry.CodexAppToolNameSchema.options).toHaveLength(74);
      expect(entry.CodexAppDecember2026ToolNameSchema.options).toHaveLength(54);
      expect(entry.ParseCodexAppToolArgs("update_up_next", { status: null }).success).toBe(true);
      expect(entry.ParseCodexAppToolInput(page)).toEqual({ success: true, data: page });
      expect(entry.ParseCodexAppToolResponse({ content: [{ type: "text", text: "Done" }] }).success).toBe(true);
    }
    expect(root.CodexAppReadPageToolInputSchema).toBe(app.CodexAppReadPageToolInputSchema);
    expect(codex.CodexExecCommandToolInputSchema).toBe(core.CodexExecCommandToolInputSchema);
  });

  test("HookEventNameSchema.options is non-empty at bundle load", async () => {
    const { HookEventNameSchema } = await import("./dist/claude.js");
    expect(HookEventNameSchema.options.length).toBeGreaterThan(0);
  });

  test("September reference additions work through built root and provider entries", async () => {
    const root = await import("agent-hook-schemas");
    const claude = await import("agent-hook-schemas/claude");
    const copilot = await import("agent-hook-schemas/copilot");
    const output = { hookSpecificOutput: { hookEventName: "Stop", additionalContext: "Run tests" } } as const;
    expect(root.HookCommandOutputSchema.parse(output)).toEqual(output);
    expect(claude.HookCommandOutputSchema.parse(output)).toEqual(output);
    expect(claude.ClaudeCodeBuiltinToolNameSchema.parse("SubagentHandback")).toBe("SubagentHandback");
    const replacement = { modifiedTransformedPrompt: "Expanded prompt" };
    expect(root.CopilotUserPromptTransformedStdoutSchema.parse(replacement)).toEqual(replacement);
    expect(copilot.ParseCopilotHookOutput(replacement)).toEqual({ success: true, data: replacement });
  });

  test("December hook contracts work through the published entries for all six agents", async () => {
    const [root, claude, codex, copilot, cursor, gemini, antigravity] = await Promise.all([
      import("agent-hook-schemas"), import("agent-hook-schemas/claude"), import("agent-hook-schemas/codex"),
      import("agent-hook-schemas/copilot"), import("agent-hook-schemas/cursor"),
      import("agent-hook-schemas/gemini"), import("agent-hook-schemas/antigravity"),
    ]);
    const command = { type: "command", command: "check", onFailure: "block" } as const;
    const file = { hooks: { PreToolUse: [{ hooks: [command] }] } };
    for (const merge of [root.mergeClaudeHooksFiles, root.mergeCodexHooksFiles]) {
      const parsed = merge([file]);
      expect(parsed.ok && parsed.config.PreToolUse?.[0]?.hooks).toEqual([command]);
    }
    expect(claude.HookEventNameSchema.parse("PreSkillShellCommand")).toBe("PreSkillShellCommand");
    expect(claude.ClaudeSdkHookEventNameSchema.parse("Interrupt")).toBe("Interrupt");
    const interrupts = { Interrupt: [{ matcher: "user", hooks: [command] }] };
    expect(claude.HooksConfigSchema.parse(interrupts)).toEqual(interrupts);
    expect(root.ParseHookInput({ hook_event_name: "Interrupt", source: "user", reason: "stop" }).success).toBe(true);
    const optIn = { ...command, includeWorkspaceRoots: true };
    expect(codex.CodexHookHandlerSchema.parse(optIn)).toEqual(optIn);
    expect(root.ParseCodexHookInput({ hook_event_name: "Stop", workspace_roots: [null] }).success).toBe(false);
    const alias = { ...command, matcher: "Edit" };
    expect(copilot.resolveMatchingCopilotHandlers({ PermissionRequest: [alias] }, "PermissionRequest", "apply_patch")).toEqual([alias]);
    for (const event of ["PreModelRequest", "PostModelRequest"] as const) {
      expect(codex.CodexHooksFileSchema.parse({ hooks: { [event]: [{ hooks: [command] }] } }).hooks[event])
        .toEqual([{ hooks: [command] }]);
    }
    expect(copilot.ParseCopilotHookOutput({ modifiedResponse: "Reviewed" }).data).toEqual({ modifiedResponse: "Reviewed" });
    const recovery = { additional_context: "Retry after rebuilding" };
    expect(cursor.ParseCursorHookOutput("postToolUseFailure", recovery).data).toEqual(recovery);
    expect(gemini.ParseGeminiHookOutput("BeforeTool", { decision: "deny" }).success).toBe(false);
    expect(gemini.ParseGeminiHookOutput("BeforeModel", { decision: "deny" }).success).toBe(true);
    const welcome = { injectSteps: [{ userMessage: "Ready" }] };
    expect(antigravity.ParseAntigravityHookOutput("SessionStart", welcome).data).toEqual(welcome);
    expect(antigravity.ParseAntigravityHookOutput("PreToolUse", {}).data).toEqual({ decision: "allow" });
    expect(root.ParseAntigravityHookOutput("PostToolUse", { overwriteResult: null }).success).toBe(false);
    expect(antigravity.ParseAntigravityToolArgs("read_file", { Path: 7 }).success).toBe(false);
  });

  test("CodexHookEventNameSchema.options is non-empty at bundle load", async () => {
    const { CodexHookEventNameSchema } = await import("./dist/codex.js");
    expect(CodexHookEventNameSchema.options.length).toBeGreaterThan(0);
  });

  test("GeminiHookEventNameSchema.options is non-empty at bundle load", async () => {
    const { GeminiHookEventNameSchema } = await import("./dist/gemini.js");
    expect(GeminiHookEventNameSchema.options.length).toBeGreaterThan(0);
  });

  test("CopilotHookEventNameSchema.options is non-empty at bundle load", async () => {
    const { CopilotHookEventNameSchema } = await import("./dist/copilot.js");
    expect(CopilotHookEventNameSchema.options.length).toBeGreaterThan(0);
  });

  test("AntigravityHookEventNameSchema.options is non-empty at bundle load", async () => {
    const { AntigravityHookEventNameSchema } = await import("./dist/antigravity.js");
    expect(AntigravityHookEventNameSchema.options.length).toBeGreaterThan(0);
  });

  test("Antigravity built-in tool schemas and parse helpers work through built bundle", async () => {
    const root = await import("agent-hook-schemas");
    const antigravity = await import("agent-hook-schemas/antigravity");

    expect(antigravity.AntigravityBuiltinToolNameSchema.options).toHaveLength(16);
    expect(root.AntigravityBuiltinToolNameSchema.options).toHaveLength(16);

    const call = {
      name: "run_command" as const,
      args: {
        CommandLine: "bun test",
        Cwd: "/workspace",
        WaitMsBeforeAsync: 5000,
        toolAction: "Running tests",
        toolSummary: "Run tests",
      },
    };
    expect(antigravity.ParseAntigravityToolCall(call).success).toBe(true);
    expect(root.ParseAntigravityToolCall(call).success).toBe(true);
  });
});
