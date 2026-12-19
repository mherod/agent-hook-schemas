import { describe, expect, expectTypeOf, test } from "bun:test";
import * as claude from "./claude.ts";

describe("Claude hook replies", () => {
  test("SDK directory and file changes can replace or clear the dynamic watch list", () => {
    for (const hookEventName of ["CwdChanged", "FileChanged"] as const) {
      for (const fields of [{}, { watchPaths: [] }, { watchPaths: ["/project/config"] }]) {
        const output = { hookSpecificOutput: { hookEventName, ...fields } };
        expect(claude.ClaudeSdkHookOutputSchema.parse(output)).toEqual(output);
        expect(claude.HookCommandOutputSchema.safeParse(output).success).toBe(false);
      }
      for (const watchPaths of ["/project", [42], null]) {
        const output = { hookSpecificOutput: { hookEventName, watchPaths } };
        expect(claude.ClaudeSdkHookOutputSchema.safeParse(output).success).toBe(false);
      }
    }
    const command = { watchPaths: ["/project/config"] };
    expect(claude.HookCommandOutputSchema.parse(command)).toEqual(command);
  });

  test("SDK async replies cannot fall through to a loose synchronous reply", () => {
    for (const asyncReply of [{ async: true }, { async: true, asyncTimeout: 5000 }] as const) {
      expect(claude.ClaudeSdkHookOutputSchema.parse(asyncReply)).toEqual(asyncReply);
    }
    const sync = { systemMessage: "Checked", hookSpecificOutput: { hookEventName: "PostModelSwitch", additionalContext: "Use the new model" } } as const;
    expect(claude.ClaudeSdkHookOutputSchema.parse(sync)).toEqual(sync);
    for (const invalid of [{ async: false }, { asyncTimeout: 1 }, { async: 1 },
      { async: true, asyncTimeout: "never" }, { async: true, decision: "block" }, { hookSpecificOutput: { hookEventName: "Future" } }]) {
      expect(claude.ClaudeSdkHookOutputSchema.safeParse(invalid).success).toBe(false);
    }
    for (const hookSpecificOutput of [{ hookEventName: "Elicitation" }, { hookEventName: "ElicitationResult" }] as const) {
      const output = { hookSpecificOutput };
      expect(claude.ClaudeSdkHookOutputSchema.parse(output)).toEqual(output);
      expect(claude.HookCommandOutputSchema.safeParse(output).success).toBe(false);
    }
  });

  test("a prompt can flag an impossible condition and must explain a block", () => {
    const blocked = { ok: false, impossible: true, reason: "No tests are configured" };
    expect(claude.PromptHookModelResponseSchema.parse(blocked)).toEqual(blocked);
    expect(claude.PromptHookModelResponseSchema.safeParse({ ok: true }).success).toBe(true);
    expect(claude.PromptHookModelResponseSchema.safeParse({ ok: false }).success).toBe(false);
    expect(claude.PromptHookModelResponseSchema.safeParse({ ...blocked, impossible: 1 }).success).toBe(false);
  });
});

describe("Claude structured tool responses", () => {
  test("Read accepts current file kinds and the retired unchanged result", () => {
    const pdf = { filePath: "/paper.pdf", originalSize: 120 };
    const image = { base64: "YQ==", originalSize: 1, type: "image/png" as const };
    const page = { base64: "YQ==", mediaType: "image/jpeg" as const };
    const parts = { file: { ...pdf, count: 2, outputDir: "/pages" }, firstPage: 3, type: "parts" as const };
    const results: claude.ReadToolResponse[] = [
      { type: "text", file: { filePath: "/a", content: "abc", truncatedByTokenCap: true, notText: "not_utf8" } },
      { type: "image", file: { ...image, dimensions: { displayHeight: 20, future: "ok" } } },
      { type: "pdf", file: { ...pdf, base64: "YQ==" } },
      { type: "notebook", file: { filePath: "/n", cells: [{ code: true }], part: { firstCell: 1, totalCells: 2 } } },
      parts, { ...parts, pages: [page] }, { type: "file_unchanged", file: { filePath: "/a" } },
    ];
    for (const value of results) expect(claude.ReadToolResponseSchema.parse(value)).toEqual(value);
    for (const invalid of [
      { type: "text", file: { filePath: "/a", content: "", truncatedByTokenCap: 1 } },
      { type: "image", file: { ...image, dimensions: { originalWidth: "wide" } } },
      { type: "notebook", file: { filePath: "/n", cells: [], part: { firstCell: 1 } } },
      { type: "pdf", file: pdf }, { ...parts, pages: [{ ...page, mediaType: "application/pdf" }] },
    ]) expect(claude.ReadToolResponseSchema.safeParse(invalid).success).toBe(false);
  });

  test("Monitor requires exactly one source and records the SDK default separately from runtime limits", () => {
    const command = { description: "Watch logs", command: "tail -f local.log" };
    const ws = { url: "wss://example.test/events", protocols: ["events"] };
    const remote = { description: "Watch events", ws, timeout_ms: 3_600_000 };
    expect(claude.MonitorToolInputSchema.parse(command)).toEqual({ ...command, timeout_ms: 300_000 });
    expect(claude.MonitorToolInputSchema.parse(remote)).toEqual(remote);
    for (const invalid of [{ description: "Missing source" }, { ...command, ws }, { ...remote, timeout_ms: 3_600_001 },
      { ...remote, ws: { ...ws, protocols: [1] } }]) {
      expect(claude.MonitorToolInputSchema.safeParse(invalid).success).toBe(false);
    }
    const result = { taskId: "task", timeoutMs: 12, endsWithFinalResponse: true, persistent: false } as const;
    expect(claude.MonitorToolResponseSchema.parse(result)).toEqual(result);
    expect(claude.MonitorToolResponseSchema.safeParse({ ...result, endsWithFinalResponse: false }).success).toBe(false);
  });

  test("Bash validates background transitions and nested Git operation metadata", () => {
    const result = {
      stdout: "", stderr: "", timedOutAfterMs: 300, backgroundTaskId: "task", backgroundEndsWithFinalResponse: true,
      gitOperation: { commit: { sha: "aaa", kind: "amended" }, pr: { number: 2, action: "reopened" } },
    } as const;
    const parsed = claude.BashToolResponseSchema.parse(result);
    expect(parsed).toEqual(result);
    expectTypeOf(parsed.backgroundTaskId).toEqualTypeOf<string | undefined>();
    for (const bad of [{ gitOperation: { push: { branch: 3 } } }, { backgroundEndsWithFinalResponse: false },
      { gitOperation: { pr: { number: "2", action: "merged" } } }, { timedOutAfterMs: "300" }]) {
      expect(claude.BashToolResponseSchema.safeParse({ ...result, ...bad }).success).toBe(false);
    }
  });

  test("Write and Edit share diffs and retain earlier Edit captures", () => {
    const diff = {
      filePath: "/file", originalFile: null, userModified: true,
      gitDiff: { filename: "file", status: "added" as const, additions: 1, deletions: 0, changes: 1, patch: "+a", repository: null },
      structuredPatch: [{ oldStart: 0, oldLines: 0, newStart: 1, newLines: 1, lines: ["+a"] }],
    };
    const write = { type: "create" as const, content: "a", ...diff };
    const edit = { filePath: "/file", oldString: "a", newString: "b" };
    expect(claude.WriteToolResponseSchema.parse(write)).toEqual(write);
    expect(claude.EditToolResponseSchema.parse(edit)).toEqual(edit);
    expect(claude.EditToolResponseSchema.parse({ ...edit, ...diff })).toEqual({ ...edit, ...diff });
    expect(claude.WriteToolResponseSchema.safeParse({ ...write, structuredPatch: [{ lines: [] }] }).success).toBe(false);
    expect(claude.EditToolResponseSchema.safeParse({ ...edit, gitDiff: { ...diff.gitDiff, additions: "one" } }).success).toBe(false);
    const notebook = { new_source: "1", language: "python", cell_type: "code" as const, edit_mode: "insert",
      notebook_path: "/note", original_file: "{}", updated_file: "{}" };
    expect(claude.NotebookEditToolResponseSchema.parse(notebook)).toEqual(notebook);
    expect(claude.NotebookEditToolResponseSchema.safeParse({ ...notebook, cell_type: "bad" }).success).toBe(false);
  });

  test("search result counts, limits and artifact metadata remain typed", () => {
    const glob = { durationMs: 1, numFiles: 1, filenames: ["a"], truncated: false, countIsComplete: true };
    const grep = { numFiles: 1, numMatches: 20, totalLines: 3, appliedOffset: 1, timedOut: false };
    const fetch = { bytes: 1, code: 200, codeText: "OK", result: "a", durationMs: 1,
      url: "https://example.test", artifactRead: { slug: "note", seeded: false as const } };
    const search = { query: "docs", results: ["Summary"], searchCount: 2 };
    expect(claude.GlobToolResponseSchema.parse(glob)).toEqual(glob);
    expect(claude.GrepToolResponseSchema.parse(grep)).toEqual(grep);
    expect(claude.WebFetchToolResponseSchema.parse(fetch)).toEqual(fetch);
    expect(claude.WebSearchToolResponseSchema.parse(search)).toEqual(search);
    expect(claude.GlobToolResponseSchema.safeParse({ ...glob, truncated: "yes" }).success).toBe(false);
    expect(claude.GrepToolResponseSchema.safeParse({ ...grep, timedOut: 1 }).success).toBe(false);
    expect(claude.WebFetchToolResponseSchema.safeParse({ ...fetch, artifactRead: { slug: "note", seeded: true } }).success).toBe(false);
    expect(claude.WebSearchToolResponseSchema.safeParse({ ...search, searchCount: "2" }).success).toBe(false);
  });

  test("preserves human replies and injected plans before and after approval", () => {
    const questions = { questions: [], answers: {}, annotations: { Q: { unanswered: "replied_in_chat" } } };
    const response = { ...questions, response: "Use defaults", afkTimeoutMs: 3000 };
    expect(claude.AskUserQuestionToolInputSchema.parse(questions)).toEqual(questions);
    expect(claude.AskUserQuestionToolResponseSchema.parse(response)).toEqual(response);
    expect(claude.AskUserQuestionToolResponseSchema.safeParse({ questions: [] }).success).toBe(false);
    expect(claude.AskUserQuestionToolInputSchema.safeParse({ ...questions, annotations: { Q: { unanswered: true } } }).success).toBe(false);
    const plan = { plan: "Do it", planFilePath: "/plan.md", allowedPrompts: [{ tool: "Bash" as const, prompt: "run tests" }] };
    expect(claude.ExitPlanModeToolInputSchema.parse({})).toEqual({});
    expect(claude.ExitPlanModeToolInputSchema.parse(plan)).toEqual(plan);
    expect(claude.ExitPlanModeToolInputSchema.safeParse({ ...plan, planFilePath: 1 }).success).toBe(false);
    const out = { plan: null, isAgent: false, planWasEdited: true, filePath: "/plan.md" };
    expect(claude.ExitPlanModeToolResponseSchema.parse(out)).toEqual(out);
    expect(claude.ExitPlanModeToolResponseSchema.safeParse({ ...out, plan: [] }).success).toBe(false);
  });
});
