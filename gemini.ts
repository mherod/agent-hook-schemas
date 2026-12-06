import { z } from "zod";
import { JsonObjectSchema, OptionalBooleanField, OptionalNumberField, OptionalStringField, OptionalToolNameField, SharedHookSpecificOutputSchema, toCrossAgentInputSchema } from "./common.ts";

// ---------------------------------------------------------------------------
// Gemini CLI hooks — settings + stdin/stdout (see Gemini CLI hooks reference)
// ---------------------------------------------------------------------------

export const GeminiHookEventNameSchema = z.enum([
  "SessionStart",
  "SessionEnd",
  "BeforeAgent",
  "AfterAgent",
  "BeforeModel",
  "AfterModel",
  "BeforeToolSelection",
  "BeforeTool",
  "AfterTool",
  "PreCompress",
  "Notification",
]);

/**
 * Forward-compatible version of GeminiHookEventNameSchema for hook input parsing.
 * Accepts known event names + any unknown string for future event types.
 */
export const GeminiHookEventNameInputSchema = GeminiHookEventNameSchema.or(z.string());
export type GeminiHookEventName = z.infer<typeof GeminiHookEventNameSchema>;

/** Hook handler in `settings.json`; `timeout` is milliseconds (default runtime: 60000). */
export const GeminiCommandHookHandlerSchema = z.object({
  type: z.literal("command"),
  command: z.string(),
  name: OptionalStringField,
  timeout: OptionalNumberField,
  description: OptionalStringField,
  env: z.record(z.string(), z.string()).optional(),
});
export type GeminiCommandHookHandler = z.infer<typeof GeminiCommandHookHandlerSchema>;

/**
 * Whether a matcher is a wildcard or compiles as a JavaScript regular expression.
 * The CLI can also match a malformed expression as a literal tool name.
 */
export function geminiMatcherPatternCompiles(matcher: string | undefined): boolean {
  if (matcher === undefined) return true;
  if (matcher === "" || matcher === "*") return true;
  try {
    new RegExp(matcher);
    return true;
  } catch {
    return false;
  }
}

/**
 * Matcher group: optional `matcher` (regex for tool events, exact string for lifecycle),
 * optional `sequential` execution, and required `hooks` list.
 */
export const GeminiMatcherGroupSchema = z
  .object({
    matcher: OptionalStringField,
    sequential: OptionalBooleanField,
    hooks: z.array(GeminiCommandHookHandlerSchema),
  });
export type GeminiMatcherGroup = z.infer<typeof GeminiMatcherGroupSchema>;

const GeminiMatcherGroupListSchema = z.array(GeminiMatcherGroupSchema);

export const GeminiHooksConfigSchema = z
  .object({
    SessionStart: GeminiMatcherGroupListSchema,
    SessionEnd: GeminiMatcherGroupListSchema,
    BeforeAgent: GeminiMatcherGroupListSchema,
    AfterAgent: GeminiMatcherGroupListSchema,
    BeforeModel: GeminiMatcherGroupListSchema,
    AfterModel: GeminiMatcherGroupListSchema,
    BeforeToolSelection: GeminiMatcherGroupListSchema,
    BeforeTool: GeminiMatcherGroupListSchema,
    AfterTool: GeminiMatcherGroupListSchema,
    PreCompress: GeminiMatcherGroupListSchema,
    Notification: GeminiMatcherGroupListSchema,
  })
  .partial();
export type GeminiHooksConfig = z.infer<typeof GeminiHooksConfigSchema>;

/** `hooks` object inside Gemini `settings.json` (merged across config layers). */
export const GeminiSettingsHooksFragmentSchema = z
  .object({
    hooks: GeminiHooksConfigSchema,
  })
  .loose();
export type GeminiSettingsHooksFragment = z.infer<typeof GeminiSettingsHooksFragmentSchema>;

// ---------------------------------------------------------------------------
// Full Gemini settings.json schema
// ---------------------------------------------------------------------------

/**
 * Gemini CLI `settings.json` (`~/.gemini/settings.json` or project `.gemini/settings.json`).
 *
 * Gemini settings are structurally simpler than Claude — hooks are the primary
 * configurable surface. All fields are optional for layered partial validation.
 */
export const GeminiSettingsSchema = z
  .object({
    hooks: GeminiHooksConfigSchema.optional(),
    hooksConfig: z.object({
      enabled: OptionalBooleanField,
      disabled: z.array(z.string()).optional(),
      notifications: OptionalBooleanField,
    }).loose().optional(),
  })
  .loose();
export type GeminiSettings = z.infer<typeof GeminiSettingsSchema>;

/** Stable hook model API; partial objects also describe output overrides. */
export const GeminiLlmMessageSchema = z.object({
  role: z.enum(["user", "model", "system"]).or(z.string()),
  content: z.string(),
}).loose();
export type GeminiLlmMessage = z.infer<typeof GeminiLlmMessageSchema>;

export const GeminiToolConfigSchema = z.object({
  mode: z.enum(["AUTO", "ANY", "NONE"]).or(z.string()).optional(),
  allowedFunctionNames: z.array(z.string()).optional(),
}).loose();
export type GeminiToolConfig = z.infer<typeof GeminiToolConfigSchema>;

export const GeminiLlmRequestSchema = z.object({
  model: z.string().optional(),
  messages: z.array(GeminiLlmMessageSchema).optional(),
  config: z.object({ temperature: z.number().optional() }).loose().optional(),
  toolConfig: GeminiToolConfigSchema.optional(),
}).loose();
export type GeminiLlmRequest = z.infer<typeof GeminiLlmRequestSchema>;

export const GeminiLlmResponseSchema = z.object({
  candidates: z.array(z.object({
    content: z.object({
      role: z.literal("model").or(z.string()).optional(),
      parts: z.array(z.string()).optional(),
    }).loose().optional(),
    finishReason: z.string().optional(),
  }).loose()).optional(),
  usageMetadata: z.object({ totalTokenCount: z.number().optional() }).loose().optional(),
}).loose();
export type GeminiLlmResponse = z.infer<typeof GeminiLlmResponseSchema>;

// --- stdin (discriminated on hook_event_name) --------------------------------

const GeminiHookInputBaseSchema = z.object({
  session_id: OptionalStringField,
  transcript_path: OptionalStringField,
  cwd: OptionalStringField,
  timestamp: OptionalStringField,
});

export const GeminiSessionStartInputSchema = GeminiHookInputBaseSchema.extend({
  hook_event_name: z.literal("SessionStart"),
  source: z.enum(["startup", "resume", "clear"]).optional(),
}).loose();
export type GeminiSessionStartInput = z.infer<typeof GeminiSessionStartInputSchema>;

export const GeminiSessionEndInputSchema = GeminiHookInputBaseSchema.extend({
  hook_event_name: z.literal("SessionEnd"),
  reason: z.enum(["exit", "clear", "logout", "prompt_input_exit", "other"]).optional(),
}).loose();
export type GeminiSessionEndInput = z.infer<typeof GeminiSessionEndInputSchema>;

export const GeminiBeforeAgentInputSchema = GeminiHookInputBaseSchema.extend({
  hook_event_name: z.literal("BeforeAgent"),
  prompt: OptionalStringField,
}).loose();
export type GeminiBeforeAgentInput = z.infer<typeof GeminiBeforeAgentInputSchema>;

export const GeminiAfterAgentInputSchema = GeminiHookInputBaseSchema.extend({
  hook_event_name: z.literal("AfterAgent"),
  prompt: OptionalStringField,
  prompt_response: OptionalStringField,
  stop_hook_active: OptionalBooleanField,
}).loose();
export type GeminiAfterAgentInput = z.infer<typeof GeminiAfterAgentInputSchema>;

export const GeminiBeforeModelInputSchema = GeminiHookInputBaseSchema.extend({
  hook_event_name: z.literal("BeforeModel"),
  llm_request: GeminiLlmRequestSchema.optional(),
}).loose();
export type GeminiBeforeModelInput = z.infer<typeof GeminiBeforeModelInputSchema>;

export const GeminiAfterModelInputSchema = GeminiHookInputBaseSchema.extend({
  hook_event_name: z.literal("AfterModel"),
  llm_request: GeminiLlmRequestSchema.optional(),
  llm_response: GeminiLlmResponseSchema.optional(),
}).loose();
export type GeminiAfterModelInput = z.infer<typeof GeminiAfterModelInputSchema>;

export const GeminiBeforeToolSelectionInputSchema = GeminiHookInputBaseSchema.extend({
  hook_event_name: z.literal("BeforeToolSelection"),
  llm_request: GeminiLlmRequestSchema.optional(),
}).loose();
export type GeminiBeforeToolSelectionInput = z.infer<typeof GeminiBeforeToolSelectionInputSchema>;

export const GeminiMcpToolContextSchema = z.object({
  server_name: z.string(),
  tool_name: z.string(),
  command: OptionalStringField,
  args: z.array(z.string()).optional(),
  cwd: OptionalStringField,
  url: OptionalStringField,
  tcp: OptionalStringField,
}).loose();
export type GeminiMcpToolContext = z.infer<typeof GeminiMcpToolContextSchema>;

export const GeminiBeforeToolInputSchema = GeminiHookInputBaseSchema.extend({
  hook_event_name: z.literal("BeforeTool"),
  tool_name: OptionalToolNameField,
  tool_input: JsonObjectSchema.optional(),
  mcp_context: GeminiMcpToolContextSchema.optional(),
  original_request_name: OptionalStringField,
}).loose();
export type GeminiBeforeToolInput = z.infer<typeof GeminiBeforeToolInputSchema>;

export const GeminiAfterToolInputSchema = GeminiHookInputBaseSchema.extend({
  hook_event_name: z.literal("AfterTool"),
  tool_name: OptionalToolNameField,
  tool_input: JsonObjectSchema.optional(),
  tool_response: JsonObjectSchema.optional(),
  mcp_context: GeminiMcpToolContextSchema.optional(),
  original_request_name: OptionalStringField,
}).loose();
export type GeminiAfterToolInput = z.infer<typeof GeminiAfterToolInputSchema>;

export const GeminiPreCompressInputSchema = GeminiHookInputBaseSchema.extend({
  hook_event_name: z.literal("PreCompress"),
  trigger: z.enum(["auto", "manual"]).optional(),
}).loose();
export type GeminiPreCompressInput = z.infer<typeof GeminiPreCompressInputSchema>;

/**
 * Cross-agent variant of {@link GeminiPreCompressInputSchema}: accepts any
 * `hook_event_name` string (e.g., Claude's `PreCompact`) while still typing
 * the `trigger` field. All fields optional.
 *
 * Use this in shared dispatch logic that parses compact-family events across
 * agent platforms through a single schema.
 */
export const GeminiPreCompressInputCrossAgentSchema = toCrossAgentInputSchema(
  GeminiPreCompressInputSchema,
);
export type GeminiPreCompressInputCrossAgent = z.infer<
  typeof GeminiPreCompressInputCrossAgentSchema
>;

export const GeminiNotificationInputSchema = GeminiHookInputBaseSchema.extend({
  hook_event_name: z.literal("Notification"),
  notification_type: OptionalStringField,
  message: OptionalStringField,
  details: z
    .object({
      type: z.string().optional(),
      title: z.string().optional(),
      serverName: z.string().optional(),
      toolName: z.string().optional(),
      toolDisplayName: z.string().optional(),
    })
    .passthrough()
    .optional(),
}).loose();
export type GeminiNotificationInput = z.infer<typeof GeminiNotificationInputSchema>;

/**
 * Fallback catch-all schema for unknown Gemini hook events (forward compatibility).
 * Accepts only hook_event_name values that aren't in the known GeminiHookEventNameSchema enum.
 * This prevents known events with validation failures from being accepted via fallback.
 */
const GeminiUnknownHookEventInputSchema = GeminiHookInputBaseSchema.extend({
  hook_event_name: z.string().refine(
    (name) => !GeminiHookEventNameSchema.safeParse(name).success,
    { message: "Use specific event schema for known event names" },
  ),
}).loose();

/** Discriminated union for Gemini hook stdin JSON. */
export const GeminiHookEventInputSchema = z.discriminatedUnion("hook_event_name", [
  GeminiSessionStartInputSchema,
  GeminiSessionEndInputSchema,
  GeminiBeforeAgentInputSchema,
  GeminiAfterAgentInputSchema,
  GeminiBeforeModelInputSchema,
  GeminiAfterModelInputSchema,
  GeminiBeforeToolSelectionInputSchema,
  GeminiBeforeToolInputSchema,
  GeminiAfterToolInputSchema,
  GeminiPreCompressInputSchema,
  GeminiNotificationInputSchema,
]).or(GeminiUnknownHookEventInputSchema);
export type GeminiHookEventInput = z.infer<typeof GeminiHookEventInputSchema>;

// --- stdout (common + hookSpecificOutput bag) --------------------------------

/**
 * Gemini CLI decision values for hook stdout.
 *
 * - `"allow"` — permit the action
 * - `"deny"` — reject the action (soft denial, agent may retry)
 * - `"block"` — hard block, terminates the action path
 * - `"ask"` — prompt user for interactive confirmation (supported in Gemini CLI v0.55.1+ runtime scheduler)
 *
 * **Why 4 values (vs. Claude 4, Codex 3):** Gemini CLI v0.55.1+ runtime scheduler implements
 * `ask` for interactive user prompts alongside `allow`, `deny`, and alias `block`. It omits
 * `defer` because there is no background agent mode. `approve` is declared in upstream TypeScript
 * types but lacks an executed decision path in the runtime scheduler, so it is excluded until
 * execution support is evidenced.
 *
 * @see PreToolPermissionDecisionSchema — Claude equivalent (adds `defer`)
 * @see CodexPreToolUsePermissionDecisionWireSchema — Codex equivalent (uses `allow`/`deny`/`ask`)
 */
export const GeminiHookStdoutDecisionSchema = z.enum(["allow", "deny", "block", "ask"]);
export type GeminiHookStdoutDecision = z.infer<typeof GeminiHookStdoutDecisionSchema>;

/**
 * Gemini-only `hookSpecificOutput` keys from the hooks reference (no `hookEventName`).
 * Union with {@link SharedHookSpecificOutputSchema} for Claude/Codex-compatible payloads.
 */
export const GeminiHookSpecificOutputExtensionSchema = z
  .object({
    tool_input: JsonObjectSchema.optional(),
    additionalContext: OptionalStringField,
    llm_request: GeminiLlmRequestSchema.optional(),
    llm_response: GeminiLlmResponseSchema.optional(),
    toolConfig: z
      .object({
        mode: z.enum(["AUTO", "ANY", "NONE"]).optional(),
        allowedFunctionNames: z.array(z.string()).optional(),
      })
      .optional(),
    tailToolCallRequest: z
      .object({
        name: z.string(),
        args: JsonObjectSchema,
      })
      .optional(),
    clearContext: OptionalBooleanField,
  })
  .loose();

/** `hookSpecificOutput`: discriminated shared events ∪ documented Gemini extension shape. */
export const GeminiHookSpecificOutputSchema = z.union([
  SharedHookSpecificOutputSchema,
  GeminiHookSpecificOutputExtensionSchema,
]);
export type GeminiHookSpecificOutput = z.infer<typeof GeminiHookSpecificOutputSchema>;

/**
 * Common stdout fields (most hooks). Advisory-only hooks ignore flow-control fields.
 * Use `.loose()` at call sites if you need extra keys.
 */
export const GeminiHookStdoutCommonFieldsSchema = z.object({
  systemMessage: OptionalStringField,
  suppressOutput: OptionalBooleanField,
  continue: OptionalBooleanField,
  stopReason: OptionalStringField,
  decision: GeminiHookStdoutDecisionSchema.optional(),
  reason: OptionalStringField,
  hookSpecificOutput: GeminiHookSpecificOutputSchema.optional(),
});
export type GeminiHookStdoutCommonFields = z.infer<typeof GeminiHookStdoutCommonFieldsSchema>;

const geminiOutput = GeminiHookStdoutCommonFieldsSchema.loose();
const geminiReasonIssue = { path: ["reason"], message: "A reason is required when this hook denies the action" };
function hasDenialReason(output: GeminiHookStdoutCommonFields): boolean {
  return (output.decision !== "deny" && output.decision !== "block") || Boolean(output.reason?.trim());
}

export const GeminiToolHookOutputSchema = geminiOutput.refine(hasDenialReason, geminiReasonIssue);
export const GeminiBeforeAgentHookOutputSchema = GeminiToolHookOutputSchema.refine(
  output => output.continue !== false || Boolean(output.reason?.trim()),
  { path: ["reason"], message: "A reason is required when BeforeAgent stops the turn" },
);
/** Untagged denials need feedback unless the reply contains explicit model output. */
export const GeminiHookCommandOutputSchema = geminiOutput.refine(output => hasDenialReason(output) ||
  (output.hookSpecificOutput !== undefined && ("llm_request" in output.hookSpecificOutput || "llm_response" in output.hookSpecificOutput)),
  geminiReasonIssue);
export type GeminiHookCommandOutput = z.infer<typeof GeminiHookCommandOutputSchema>;

/** Parse hook stdin; returns discriminated result or Zod error. */
export function ParseGeminiHookInput(json: unknown) {
  return GeminiHookEventInputSchema.safeParse(json);
}

/** Pass the event when its decision semantics matter, including reasonless model denials. */
export function ParseGeminiHookOutput(...args: [json: unknown] | [event: GeminiHookEventName, json: unknown]) {
  if (args.length === 1) return GeminiHookCommandOutputSchema.safeParse(args[0]);
  const [event, json] = args;
  switch (event) {
    case "BeforeAgent": return GeminiBeforeAgentHookOutputSchema.safeParse(json);
    case "BeforeTool":
    case "AfterTool":
    case "AfterAgent": return GeminiToolHookOutputSchema.safeParse(json);
    default: return geminiOutput.safeParse(json);
  }
}

// Merge / matcher / resolve helpers live in `gemini-hooks-integration.ts` (no re-export here:
// that would circularly import this module before schemas initialize).
