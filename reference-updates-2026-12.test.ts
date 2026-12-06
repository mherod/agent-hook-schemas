import { describe, expect, test } from "bun:test";
import * as claude from "./claude.ts";
import * as ci from "./claude-hooks-integration.ts";
import * as codex from "./codex.ts";
import * as ant from "./antigravity.ts";
import * as ai from "./antigravity-hooks-integration.ts";

const command = { type: "command" as const, command: "check" };
const mcp = { type: "mcp_tool" as const, server: "tools", tool: "check" };
const group = { hooks: [command] };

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
