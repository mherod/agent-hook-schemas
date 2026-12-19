import { z } from "zod";
import { JsonObjectSchema, OptionalBooleanField, OptionalNumberField, OptionalStringField } from "./common.ts";

// ---------------------------------------------------------------------------
// Tool inputs (PreToolUse / PermissionRequest / PostToolUse*)
// ---------------------------------------------------------------------------

export const BashToolInputSchema = z.object({
  command: z.string(),
  description: z.string().optional(),
  timeout: OptionalNumberField,
  run_in_background: OptionalBooleanField,
  dangerouslyDisableSandbox: OptionalBooleanField,
});
export type BashToolInput = z.infer<typeof BashToolInputSchema>;

/** Response from the `Bash` built-in tool. */
export const BashToolResponseSchema = z
  .object({
    stdout: z.string(),
    stderr: z.string(),
    interrupted: OptionalBooleanField,
    rawOutputPath: OptionalStringField,
    backgroundTaskId: OptionalStringField,
    backgroundedByUser: OptionalBooleanField,
    timedOutAfterMs: OptionalNumberField,
    backgroundCwdHint: OptionalStringField,
    backgroundEndsWithFinalResponse: z.literal(true).optional(),
    dangerouslyDisableSandbox: OptionalBooleanField,
    returnCodeInterpretation: OptionalStringField,
    structuredContent: z.array(z.unknown()).optional(),
    persistedOutputPath: OptionalStringField,
    persistedOutputSize: OptionalNumberField,
    staleReadFileStateHint: OptionalStringField,
    ghRateLimitHint: OptionalStringField,
    gitOperation: z.looseObject({
      commit: z.looseObject({
        sha: z.string(), kind: z.enum(["committed", "amended", "cherry-picked"]), branch: OptionalStringField,
      }).optional(),
      push: z.looseObject({ branch: z.string() }).optional(),
      branch: z.looseObject({ ref: z.string(), action: z.enum(["merged", "rebased"]) }).optional(),
      pr: z.looseObject({
        number: z.number(),
        url: OptionalStringField,
        action: z.enum(["created", "edited", "merged", "commented", "closed", "reopened", "ready",
          "draft", "auto-merge-enabled", "auto-merge-disabled"]),
      }).optional(),
    }).optional(),
    bashEditDiff: z.object({
      changedFiles: z.array(z.string()).optional(),
      createdFiles: z.array(z.string()).optional(),
      deletedFiles: z.array(z.string()).optional(),
      files: z.array(z.object({
        filePath: z.string(), hunks: z.array(JsonObjectSchema).optional(),
        created: OptionalBooleanField, deleted: OptionalBooleanField,
      }).loose()).optional(),
      moreFiles: OptionalNumberField,
      unavailable: OptionalBooleanField,
      skipped: OptionalBooleanField,
      shared: OptionalBooleanField,
    }).loose().optional(),
    isImage: OptionalBooleanField,
    noOutputExpected: OptionalBooleanField,
  })
  .loose();
export type BashToolResponse = z.infer<typeof BashToolResponseSchema>;

/** A Monitor has one source. The SDK fills in an omitted watch deadline. */
const monitorFields = {
  description: z.string(),
  timeout_ms: z.number().max(3_600_000).default(300_000),
};
export const MonitorToolInputSchema = z.union([
  z.looseObject({ ...monitorFields, command: z.string(), ws: z.never().optional() }),
  z.looseObject({
    ...monitorFields,
    ws: z.looseObject({ url: z.string(), protocols: z.array(z.string()).optional() }),
    command: z.never().optional(),
  }),
]);
export type MonitorToolInput = z.infer<typeof MonitorToolInputSchema>;
export const MonitorToolResponseSchema = z.looseObject({
  taskId: z.string(),
  timeoutMs: z.number(),
  persistent: OptionalBooleanField,
  keptInSandboxByCheck: OptionalBooleanField,
  endsWithFinalResponse: z.literal(true).optional(),
});
export type MonitorToolResponse = z.infer<typeof MonitorToolResponseSchema>;

export const WriteToolInputSchema = z.object({
  file_path: z.string(),
  content: z.string(),
});
export type WriteToolInput = z.infer<typeof WriteToolInputSchema>;

const structuredPatch = z.array(z.looseObject({
  oldStart: z.number(), oldLines: z.number(), newStart: z.number(), newLines: z.number(),
  lines: z.array(z.string()),
}));
const gitDiff = z.looseObject({
  filename: z.string(), status: z.enum(["modified", "added"]),
  additions: z.number(), deletions: z.number(), changes: z.number(), patch: z.string(),
  repository: z.string().nullish(),
});
export const WriteToolResponseSchema = z.looseObject({
  type: z.enum(["create", "update"]),
  filePath: z.string(),
  content: z.string(),
  originalFile: z.string().nullable(),
  structuredPatch,
  gitDiff: gitDiff.optional(),
  userModified: OptionalBooleanField,
});
export type WriteToolResponse = z.infer<typeof WriteToolResponseSchema>;

export const EditToolInputSchema = z.object({
  file_path: z.string(),
  old_string: z.string(),
  new_string: z.string(),
  replace_all: OptionalBooleanField,
});
export type EditToolInput = z.infer<typeof EditToolInputSchema>;

/** Response from `Edit` when the file was modified. */
export const EditToolResponseSchema = z
  .object({
    filePath: z.string(),
    oldString: z.string(),
    newString: z.string(),
    originalFile: z.string().nullish(),
    structuredPatch: structuredPatch.optional(),
    gitDiff: gitDiff.optional(),
    userModified: OptionalBooleanField,
    replaceAll: OptionalBooleanField,
  })
  .loose();
export type EditToolResponse = z.infer<typeof EditToolResponseSchema>;

export const ReadToolInputSchema = z.object({
  file_path: z.string(),
  pages: z.string().optional(),
  allow_large: OptionalBooleanField,
  offset: OptionalNumberField,
  limit: OptionalNumberField,
});
export type ReadToolInput = z.infer<typeof ReadToolInputSchema>;

export const NotebookEditToolInputSchema = z.object({
  notebook_path: z.string(),
  new_source: z.string(),
  cell_id: z.string().optional(),
  cell_type: z.enum(["code", "markdown"]).optional(),
  edit_mode: z.enum(["replace", "insert", "delete"]).optional(),
}).loose();
export type NotebookEditToolInput = z.infer<typeof NotebookEditToolInputSchema>;

export const NotebookEditToolResponseSchema = z.looseObject({
  new_source: z.string(),
  old_source: OptionalStringField,
  cell_id: OptionalStringField,
  cell_type: z.enum(["code", "markdown"]),
  language: z.string(),
  edit_mode: z.string(),
  error: OptionalStringField,
  notebook_path: z.string(),
  original_file: z.string(),
  updated_file: z.string(),
});
export type NotebookEditToolResponse = z.infer<typeof NotebookEditToolResponseSchema>;

/** File content returned by `Read`. */
export const ReadToolResponseTextSchema = z
  .object({
    type: z.literal("text"),
    file: z
      .object({
        filePath: z.string(),
        content: z.string(),
        numLines: OptionalNumberField,
        startLine: OptionalNumberField,
        totalLines: OptionalNumberField,
        truncatedByTokenCap: OptionalBooleanField,
        notText: z.enum(["utf16be", "utf32le", "not_utf8", "nul", "utf16le_odd_length"]).optional(),
      })
      .loose(),
  })
  .loose();
export type ReadToolResponseText = z.infer<typeof ReadToolResponseTextSchema>;

const imageMediaType = z.enum(["image/jpeg", "image/png", "image/gif", "image/webp"]);
export const ReadToolResponseImageSchema = z.looseObject({
  type: z.literal("image"),
  file: z.looseObject({
    base64: z.string(), type: imageMediaType, originalSize: z.number(),
    dimensions: z.looseObject({
      originalWidth: OptionalNumberField, originalHeight: OptionalNumberField,
      displayWidth: OptionalNumberField, displayHeight: OptionalNumberField,
    }).optional(),
  }),
});
export type ReadToolResponseImage = z.infer<typeof ReadToolResponseImageSchema>;

export const ReadToolResponseNotebookSchema = z.looseObject({
  type: z.literal("notebook"),
  file: z.looseObject({
    filePath: z.string(), cells: z.array(z.unknown()),
    part: z.looseObject({ firstCell: z.number(), totalCells: z.number() }).optional(),
  }),
});
export type ReadToolResponseNotebook = z.infer<typeof ReadToolResponseNotebookSchema>;

export const ReadToolResponsePdfSchema = z.looseObject({
  type: z.literal("pdf"),
  file: z.looseObject({ filePath: z.string(), originalSize: z.number(), base64: z.string() }),
});
export type ReadToolResponsePdf = z.infer<typeof ReadToolResponsePdfSchema>;

export const ReadToolResponsePartsSchema = z.looseObject({
  type: z.literal("parts"),
  file: z.looseObject({ filePath: z.string(), originalSize: z.number(), count: z.number(), outputDir: z.string() }),
  firstPage: OptionalNumberField,
  // Page bytes are only present in process, not on emitted tool_use_result.
  pages: z.array(z.looseObject({ base64: z.string(), mediaType: imageMediaType, error: OptionalStringField })).optional(),
});
export type ReadToolResponseParts = z.infer<typeof ReadToolResponsePartsSchema>;

/** Legacy capture from before Agent SDK 0.3.317. */
export const ReadToolResponseUnchangedSchema = z
  .object({
    type: z.literal("file_unchanged"),
    file: z.object({ filePath: z.string() }).loose(),
  })
  .loose();
export type ReadToolResponseUnchanged = z.infer<typeof ReadToolResponseUnchangedSchema>;

/** Discriminated response from the `Read` built-in tool. */
export const ReadToolResponseSchema = z.discriminatedUnion("type", [
  ReadToolResponseTextSchema,
  ReadToolResponseImageSchema,
  ReadToolResponseNotebookSchema,
  ReadToolResponsePdfSchema,
  ReadToolResponsePartsSchema,
  ReadToolResponseUnchangedSchema,
]);
export type ReadToolResponse = z.infer<typeof ReadToolResponseSchema>;

export const GlobToolInputSchema = z.object({
  pattern: z.string(),
  path: z.string().optional(),
});
export type GlobToolInput = z.infer<typeof GlobToolInputSchema>;

export const GlobToolResponseSchema = z.looseObject({
  durationMs: z.number(),
  numFiles: z.number(),
  filenames: z.array(z.string()),
  truncated: z.boolean(),
  totalMatches: OptionalNumberField,
  countIsComplete: OptionalBooleanField,
});
export type GlobToolResponse = z.infer<typeof GlobToolResponseSchema>;

export const GrepToolInputSchema = z.object({
  pattern: z.string(),
  path: z.string().optional(),
  glob: z.string().optional(),
  output_mode: z.enum(["content", "files_with_matches", "count"]).optional(),
  "-i": OptionalBooleanField,
  "-A": OptionalNumberField,
  "-B": OptionalNumberField,
  "-C": OptionalNumberField,
  context: OptionalNumberField,
  "-n": OptionalBooleanField,
  "-o": OptionalBooleanField,
  type: z.string().optional(),
  head_limit: OptionalNumberField,
  offset: OptionalNumberField,
  multiline: OptionalBooleanField,
});
export type GrepToolInput = z.infer<typeof GrepToolInputSchema>;

/** Response from the `Grep` built-in tool. */
export const GrepToolResponseSchema = z
  .object({
    mode: z.string().optional(),
    numFiles: OptionalNumberField,
    filenames: z.array(z.string()).optional(),
    content: z.string().optional(),
    numLines: OptionalNumberField,
    numMatches: OptionalNumberField,
    totalFiles: OptionalNumberField,
    totalLines: OptionalNumberField,
    appliedLimit: OptionalNumberField,
    appliedOffset: OptionalNumberField,
    timedOut: OptionalBooleanField,
  })
  .loose();
export type GrepToolResponse = z.infer<typeof GrepToolResponseSchema>;

export const WebFetchToolInputSchema = z.object({
  offset: OptionalNumberField,
  url: z.string(),
  prompt: z.string(),
});
export type WebFetchToolInput = z.infer<typeof WebFetchToolInputSchema>;

export const WebFetchToolResponseSchema = z.looseObject({
  bytes: z.number(),
  code: z.number(),
  codeText: z.string(),
  result: z.string(),
  durationMs: z.number(),
  url: z.string(),
  artifactRead: z.looseObject({
    slug: z.string(), ver: OptionalStringField, seeded: z.literal(false).optional(),
  }).optional(),
});
export type WebFetchToolResponse = z.infer<typeof WebFetchToolResponseSchema>;

export const WebSearchToolInputSchema = z.object({
  query: z.string(),
  allowed_domains: z.array(z.string()).optional(),
  blocked_domains: z.array(z.string()).optional(),
});
export type WebSearchToolInput = z.infer<typeof WebSearchToolInputSchema>;

/** A single search result link returned inside {@link WebSearchToolResponseSchema}. */
export const WebSearchResultLinkSchema = z
  .object({
    title: z.string(),
    url: z.string(),
  })
  .loose();
export type WebSearchResultLink = z.infer<typeof WebSearchResultLinkSchema>;

/** Structured search result block containing links (first element of the `results` tuple). */
export const WebSearchResultBlockSchema = z
  .object({
    tool_use_id: z.string().optional(),
    content: z.array(WebSearchResultLinkSchema),
  })
  .loose();
export type WebSearchResultBlock = z.infer<typeof WebSearchResultBlockSchema>;

/**
 * Response from the `WebSearch` built-in tool.
 *
 * `results` is a heterogeneous array: structured result blocks and AI-generated
 * summary strings interleaved. Use {@link WebSearchResultBlockSchema} to narrow
 * individual elements.
 */
export const WebSearchToolResponseSchema = z
  .object({
    query: z.string(),
    results: z.array(z.union([WebSearchResultBlockSchema, z.string()])),
    durationSeconds: OptionalNumberField,
    searchCount: OptionalNumberField,
  })
  .loose();
export type WebSearchToolResponse = z.infer<typeof WebSearchToolResponseSchema>;

// ---------------------------------------------------------------------------
// ToolSearch tool input / response
// ---------------------------------------------------------------------------

/** Tool input for the `ToolSearch` built-in tool (deferred tool lookup). */
export const ToolSearchToolInputSchema = z
  .object({
    query: z.string(),
    max_results: OptionalNumberField,
  })
  .loose();
export type ToolSearchToolInput = z.infer<typeof ToolSearchToolInputSchema>;

/** Response from the `ToolSearch` built-in tool. */
export const ToolSearchToolResponseSchema = z
  .object({
    matches: z.array(z.string()),
    query: z.string(),
    total_deferred_tools: OptionalNumberField,
  })
  .loose();
export type ToolSearchToolResponse = z.infer<typeof ToolSearchToolResponseSchema>;

/** Agent SDK AgentInput with compatibility fields for older hooks. */
export const AgentToolInputSchema = z.object({
  prompt: z.string(),
  effort: z.enum(["low", "medium", "high", "xhigh", "max"]).optional(),
  // Keep description optional for compatibility with existing captures.
  description: z.string().optional(),
  subagent_type: z.string().optional(),
  model: z.string().optional(),
  run_in_background: OptionalBooleanField,
  name: z.string().optional(),
  /** Deprecated upstream; retained when parsing older payloads. */
  team_name: z.string().optional(),
  /** Deprecated upstream; newer runtimes inherit the parent's permission mode. */
  mode: z.string().optional(),
  isolation: z.enum(["worktree", "remote"]).or(z.string()).optional(),
}).loose();
export type AgentToolInput = z.infer<typeof AgentToolInputSchema>;

export const AskUserQuestionOptionSchema = z.object({
  label: z.string(),
  description: z.string().optional(),
  preview: z.string().optional(),
});
export type AskUserQuestionOption = z.infer<typeof AskUserQuestionOptionSchema>;

export const AskUserQuestionItemSchema = z.object({
  question: z.string(),
  header: z.string(),
  options: z.array(AskUserQuestionOptionSchema),
  multiSelect: OptionalBooleanField,
});
export type AskUserQuestionItem = z.infer<typeof AskUserQuestionItemSchema>;

const questionAnnotations = z.record(z.string(), z.looseObject({
  preview: OptionalStringField,
  notes: OptionalStringField,
  unanswered: z.enum(["skipped", "replied_in_chat", "dismissed"]).or(z.string()).optional(),
}));
export const AskUserQuestionToolInputSchema = z.looseObject({
  questions: z.array(AskUserQuestionItemSchema),
  answers: z.record(z.string(), z.string()).optional(),
  annotations: questionAnnotations.optional(),
  metadata: z.object({ source: z.string().optional() }).loose().optional(),
});
export type AskUserQuestionToolInput = z.infer<typeof AskUserQuestionToolInputSchema>;

export const AskUserQuestionToolResponseSchema = z.looseObject({
  questions: z.array(AskUserQuestionItemSchema),
  answers: z.record(z.string(), z.string()),
  response: OptionalStringField,
  annotations: questionAnnotations.optional(),
  afkTimeoutMs: OptionalNumberField,
});
export type AskUserQuestionToolResponse = z.infer<typeof AskUserQuestionToolResponseSchema>;

/** Claude injects the plan and path before calling hooks. The model may send {}. */
export const ExitPlanModeToolInputSchema = z.looseObject({
  plan: OptionalStringField,
  planFilePath: OptionalStringField,
  allowedPrompts: z.array(z.looseObject({ tool: z.literal("Bash"), prompt: z.string() })).optional(),
});
export type ExitPlanModeToolInput = z.infer<typeof ExitPlanModeToolInputSchema>;

export const ExitPlanModeToolResponseSchema = z.looseObject({
  plan: z.string().nullable(),
  isAgent: z.boolean(),
  filePath: OptionalStringField,
  hasTaskTool: OptionalBooleanField,
  planWasEdited: OptionalBooleanField,
  awaitingLeaderApproval: OptionalBooleanField,
  requestId: OptionalStringField,
});
export type ExitPlanModeToolResponse = z.infer<typeof ExitPlanModeToolResponseSchema>;

/** Unknown or MCP tools: keep structured fields loose. */
export const GenericToolInputSchema = JsonObjectSchema;
export type GenericToolInput = z.infer<typeof GenericToolInputSchema>;
