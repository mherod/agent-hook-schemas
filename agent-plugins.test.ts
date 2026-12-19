import { describe, expect, expectTypeOf, test } from "bun:test";
import {
  AgentPluginsHookEventNameSchema, AgentPluginsHooksFileSchema, AgentPluginsHookHandlerSchema,
  AgentPluginsToolAfterProfileSchema, AgentPluginsToolProfileSchema,
  ParseAgentPluginsHookInput, ParseAgentPluginsHookOutput, ParseAgentPluginsHookStdout, ParseAgentPluginsHooksFile,
} from "./agent-plugins.ts";
import { AntigravityHooksFileSchema } from "./antigravity.ts";

const base = { cwd: "/project", session_id: "root" };
const tool = { ...base, tool_use_id: "call", tool_name: "native", tool_input: null };
const pre = { ...tool, hook_event_name: "PreToolUse" as const };
const post = { ...tool, hook_event_name: "PostToolUse" as const, tool_result: ["opaque", 0, null] };

describe("Agent Plugins 1.1.0 hooks.json", () => {
  const file = { $schema: "https://agent-plugins.org/schemas/1.1.0/hooks.schema.json", hooks: {} } as const;

  test("requires the versioned envelope and closed nonempty event registrations", () => {
    expect(AgentPluginsHooksFileSchema.parse(file)).toEqual(file);
    expect(ParseAgentPluginsHooksFile(file).data).toEqual(file);
    const handler = { command: "./bin/check", args: ["${PLUGIN_ROOT}/check.mjs", "a b", "", "../argument"],
      extensions: { "com.example.editor": { config: [true, null, 3] } } };
    const hooks = Object.fromEntries(AgentPluginsHookEventNameSchema.options.map(name => [name, [handler]]));
    expect(AgentPluginsHooksFileSchema.parse({ ...file, hooks })).toEqual({ ...file, hooks });
    expect(AntigravityHooksFileSchema.safeParse({ ...file, hooks }).success).toBe(false);
    for (const invalid of [{ hooks }, { ...file, $schema: "1.1.0" }, { ...file, version: 1 },
      { ...file, hooks: { Stop: [] } }, { ...file, hooks: { PreInvocation: [handler] } },
      { ...file, hooks: { PreToolUse: [{ matcher: "*", hooks: [handler] }] } }]) {
      expect(AgentPluginsHooksFileSchema.safeParse(invalid).success).toBe(false);
    }
  });

  test("distinguishes executable tokens from command lines and leaves arguments opaque", () => {
    for (const command of ["node", "python3.14", "./check.sh", "./bin/../check", "./bin/tools/check"]) {
      expect(AgentPluginsHookHandlerSchema.parse({ command })).toEqual({ command });
    }
    for (const command of ["", ".", "..", "./", "./.", "./bin/..", "./dir/", "../bin/run", "./../run",
      "./bin/../../run", "bin/run", "/bin/run", "C:\\run.exe", ".\\run.exe", "node a.js", "a|b", "a\0b"]) {
      expect(AgentPluginsHookHandlerSchema.safeParse({ command }).success).toBe(false);
    }
    for (const field of [{ type: "command" }, { matcher: "Read" }, { timeout: 4 }, { args: [0] },
      { args: ["a\0b"] }, { extensions: { editor: {} } }, { extensions: { "org.example": "invalid" } }]) {
      expect(AgentPluginsHookHandlerSchema.safeParse({ command: "check", ...field }).success).toBe(false);
    }
  });
});

describe("Agent Plugins hook stdin", () => {
  test("requires portable fields while preserving unfamiliar session and tool metadata", () => {
    const start = { ...base, hook_event_name: "SessionStart", future: true } as const;
    const prompt = { ...base, hook_event_name: "UserPromptSubmit", prompt: "" } as const;
    const stop = { ...base, hook_event_name: "Stop", continuation_active: false } as const;
    for (const input of [start, prompt, stop, pre, post, { ...pre, tool_input: 42 }, { ...post, tool_result: null },
      { ...start, cwd: "C:\\project" }, { ...start, cwd: "\\\\host\\share\\project" }]) {
      expect(ParseAgentPluginsHookInput(input)).toEqual({ success: true, data: input });
    }
    for (const input of [{ ...start, session_id: "" }, { ...start, cwd: "project" }, { ...start, hook_event_name: "Interrupt" },
      { ...prompt, prompt: undefined }, { ...stop, continuation_active: 0 }, { ...pre, tool_name: "" },
      { ...pre, tool_use_id: "" }, { ...pre, tool_input: undefined }, { ...post, tool_result: undefined },
      { ...post, tool_result: { invalid: BigInt(1) } }, { ...pre, tool_profile: {} }]) {
      expect(ParseAgentPluginsHookInput(input).success).toBe(false);
    }
  });

  const content = [
    { type: "text", text: "", future: true },
    { type: "binary", media_type: "application/octet-stream", data: "YQ==" },
    { type: "future", sequence: 1 },
  ];
  const operations = [
    ...["edit", "write", "delete"].map(kind => ({ kind, path: "/path", extra: true })),
    { kind: "move", from: "/x", to: "/y" },
  ];
  const profiles = [
    { name: "mcp", input: { name: "find", arguments: {}, extension: true }, result: { content: [] } },
    { name: "shell", input: { command: "check" }, result: { output: "failed", exit_code: 1 } },
    { name: "file.read", input: { path: "/x" }, result: { content } },
    { name: "file.modify", input: { operations }, result: {} },
    { name: "web.fetch", input: { url: "http://localhost" }, result: { status_code: 404, content: [content[0], content[2]] } },
    { name: "web.search", input: { queries: ["q", "q"] }, result: { items: [{ url: "https://example.test", title: "", snippet: "text" }] } },
  ];

  for (const { name, input, result } of profiles) {
    test("checks " + name + " before and after the call without inferring it from the native tool", () => {
      const before = { name, input, future: true };
      const after = { ...before, result };
      expect(AgentPluginsToolProfileSchema.parse(before)).toMatchObject(before);
      expect(ParseAgentPluginsHookInput({ ...pre, tool_profile: before }).data?.tool_profile).toEqual(before);
      expect(ParseAgentPluginsHookInput({ ...post, tool_profile: after }).data?.tool_profile).toEqual(after);
      expect(ParseAgentPluginsHookInput({ ...post, tool_profile: before }).success).toBe(false);
      expect(ParseAgentPluginsHookInput({ ...pre, tool_profile: { name, input: {} } }).success).toBe(false);
      expect(AgentPluginsToolAfterProfileSchema.safeParse({ ...before, result: { error: "failure" } }).success)
        .toBe(["mcp", "file.read", "file.modify", "web.search"].includes(name));
    });
  }

  test("retains opaque future profiles and refuses malformed familiar profiles", () => {
    const future = { name: "new.tool", input: { new_field: true }, result: { extra: 1 } };
    for (const event of [pre, post]) {
      expect(ParseAgentPluginsHookInput({ ...event, tool_profile: future }).data?.tool_profile).toEqual(future);
    }
    expect(AgentPluginsToolProfileSchema.safeParse(future).success).toBe(false);
    const bad = [
      { ...profiles[0], input: { name: "find", arguments: [] } },
      { ...profiles[1], result: { output: "", exit_code: 1.5 } },
      { ...profiles[2], input: { path: "relative" } },
      { ...profiles[2], result: { error: "", content: [] } },
      { ...profiles[2], result: { content: [{ type: "text", text: false }] } },
      { ...profiles[2], result: { content: [{ type: "binary", media_type: "image/png", data: "!" }] } },
      { ...profiles[3], input: { operations: [] } },
      { ...profiles[3], input: { operations: [{ kind: "move", from: "/a" }] } },
      { ...profiles[3], result: { error: 3 } },
      { ...profiles[4], input: { url: "file:///x" } },
      { ...profiles[4], input: { url: "http:x" } },
      { ...profiles[4], result: { status_code: 600, content: [] } },
      { ...profiles[4], result: { status_code: 200, content: [content[1]] } },
      { ...profiles[5], input: { queries: [] } },
      { ...profiles[5], result: { items: [], error: "" } },
      { ...profiles[5], result: { items: [{ title: "", url: "" }] } },
    ];
    for (const tool_profile of bad) expect(ParseAgentPluginsHookInput({ ...post, tool_profile }).success).toBe(false);
  });
});

describe("Agent Plugins hook output", () => {
  const choices = [
    [{ additional_context: "Keep the conventions" }, ["SessionStart", "UserPromptSubmit", "PostToolUse"]],
    [{ decision: "allow" }, ["PreToolUse"]],
    [{ decision: "deny", reason: "Blocked" }, ["PreToolUse", "UserPromptSubmit"]],
    [{ decision: "continue", reason: "One more check" }, ["Stop"]],
  ] as const;

  for (const event of AgentPluginsHookEventNameSchema.options) {
    test("only accepts documented " + event + " results or empty stdout", () => {
      for (const [output, events] of choices) {
        const valid = events.some(name => name === event);
        expect(ParseAgentPluginsHookOutput(event, output).success).toBe(valid);
        expect(ParseAgentPluginsHookStdout(event, " \t" + JSON.stringify(output) + "\n").success).toBe(valid);
        expect(ParseAgentPluginsHookOutput(event, { ...output, extra: true }).success).toBe(false);
      }
      for (const raw of ["", " \t\r\n"]) {
        expect(ParseAgentPluginsHookStdout(event, raw)).toEqual({ success: true, data: undefined });
      }
      for (const raw of ["{}", "null", "[]", "{}\n{}", "\u00a0", "{broken", '{"reason":""}',
        '{"decision":"deny","reason":""}', '{"additional_context":""}', '{"decision":"continue"}',
        '{"decision":"allow","reason":"x"}', '{"decision":"deny","reason":"x","additional_context":"y"}']) {
        expect(ParseAgentPluginsHookStdout(event, raw).success).toBe(false);
      }
    });
  }
  test("infers the reply from the event", () => {
    const parsed = ParseAgentPluginsHookStdout("Stop", '{"decision":"continue","reason":"check"}');
    expectTypeOf(parsed.data?.decision).toEqualTypeOf<"continue" | undefined>();
    expect(parsed.data?.reason).toBe("check");
  });

  test("returns parse failures for unrecognized events from untyped callers", () => {
    for (const event of ["Other", "constructor", "__proto__"]) {
      expect(ParseAgentPluginsHookOutput(event as never, {}).success).toBe(false);
      expect(ParseAgentPluginsHookStdout(event as never, "").success).toBe(false);
    }
  });
});
