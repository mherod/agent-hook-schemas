/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";

// Smoke test: import from the built dist bundle (not source) to catch
// module initialization order regressions like issues #4/#5/#13 where
// schema values were undefined at bundle load time.
describe("dist bundle smoke test", () => {
  for (const runtime of ["node", process.execPath]) {
    for (const entry of ["agent-hook-schemas", "agent-hook-schemas/codex", "agent-hook-schemas/copilot",
      "agent-hook-schemas/codex-tools", "agent-hook-schemas/codex-app-tools",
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

  test("agent schemas parse through the published root and subpath exports", async () => {
    const root = await import("agent-hook-schemas");
    const claude = await import("agent-hook-schemas/claude-agents");
    const codex = await import("agent-hook-schemas/codex-agents");
    const message = { to: "reviewer", notify_when_idle: true };
    expect(claude.ParseSendMessageToolInput(message)).toEqual({ success: true, data: message });
    expect(root.ParseSendMessageToolInput(message)).toEqual({ success: true, data: message });
    expect(claude.AgentToolInputSchema.parse({ prompt: "Review" })).toEqual({ prompt: "Review" });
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
