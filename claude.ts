import { z } from "zod";
import {
  CommandHookHandlerSchema,
  HookHandlerCommonSchema,
  HookFailurePolicySchema,
  HookShellSchema,
  JsonObjectSchema,
  OptionalBooleanField,
  OptionalToolNameField,
  PreToolPermissionDecisionSchema,
  type SharedHookSpecificContextOnlyEventName,
  SharedHookEventNameSchema,
  SharedHookSpecificPostToolUseOutputSchema,
  SharedHookSpecificPreToolUseOutputSchema,
  SharedHookSpecificSessionStartOutputSchema,
  SharedHookSpecificStopOutputSchema,
  SharedHookSpecificUserPromptSubmitOutputSchema,
  ToolCallCoreSchema,
  sharedHookSpecificAdditionalContextSchema,
  toCrossAgentInputSchema,
} from "./common.ts";

export type { CommandHookHandler, JsonObject, PreToolPermissionDecision } from "./common.ts";
export {
  CommandHookHandlerSchema,
  HookShellSchema,
  JsonObjectSchema,
  PreToolPermissionDecisionSchema,
  ToolCallCoreSchema,
} from "./common.ts";

// ---------------------------------------------------------------------------
// Enums & shared literals
// ---------------------------------------------------------------------------

/**
 * Claude Code `defaultMode` / hook stdin `permission_mode` values (configure permissions).
 * See [Permission modes](https://code.claude.com/docs/en/permission-modes.md).
 *
 * - `default` — prompt on first use of each tool
 * - `acceptEdits` — auto-accept file edits for the session (except protected dirs)
 * - `plan` — plan mode: analyze only, no file changes or shell
 * - `auto` — auto-approve with classifier safety checks (research preview)
 * - `dontAsk` — auto-deny unless pre-approved via `/permissions` or allow rules
 * - `bypassPermissions` — skip prompts except protected dirs; use only in isolated envs
 */
export const PermissionModeSchema = z.enum([
  "default",
  "acceptEdits",
  "plan",
  "auto",
  "dontAsk",
  "bypassPermissions",
]);

/**
 * Forward-compatible version of PermissionModeSchema for hook input parsing.
 * Accepts known values + any unknown string for future compatibility.
 */
export const PermissionModeInputSchema = PermissionModeSchema.or(z.string());
export type PermissionMode = z.infer<typeof PermissionModeSchema>;

export const HookEventNameSchema = z.enum([
  "SessionStart",
  "Setup",
  "InstructionsLoaded",
  "UserPromptSubmit",
  "UserPromptExpansion",
  "PreSkillShellCommand",
  "PreToolUse",
  "PermissionRequest",
  "PostToolUse",
  "PostToolUseFailure",
  "PostToolBatch",
  "PermissionDenied",
  "Notification",
  "MessageDisplay",
  "SubagentStart",
  "SubagentStop",
  "TaskCreated",
  "TaskCompleted",
  "Stop",
  "StopFailure",
  "Interrupt",
  "TeammateIdle",
  "ConfigChange",
  "CwdChanged",
  "FileChanged",
  "WorktreeCreate",
  "WorktreeRemove",
  "DirectoryAdded",
  "PreCompact",
  "PostCompact",
  "PreModelSwitch",
  "PostModelSwitch",
  "SessionEnd",
  "Elicitation",
  "ElicitationResult",
]);

/**
 * Forward-compatible version of HookEventNameSchema for hook input parsing.
 * Accepts known event names + any unknown string for future event types.
 */
export const HookEventNameInputSchema = HookEventNameSchema.or(z.string());
export type HookEventName = z.infer<typeof HookEventNameSchema>;
/** CLI settings and TypeScript SDK callbacks now share all 35 event names. */
export const ClaudeSdkHookEventNameSchema = HookEventNameSchema;
export type ClaudeSdkHookEventName = z.infer<typeof ClaudeSdkHookEventNameSchema>;

export const SessionStartSourceSchema = z.enum([
  "startup",
  "resume",
  "clear",
  "compact",
  "init",
  "restore",
  "fork",
]);
export type SessionStartSource = z.infer<typeof SessionStartSourceSchema>;

/**
 * Forward-compatible version of SessionStartSourceSchema for hook input parsing.
 * Accepts known sources + any unknown string for future source types.
 */
export const SessionStartSourceInputSchema = SessionStartSourceSchema.or(z.string());

export const DirectoryAddedSourceSchema = z.enum(["slash_command", "register_repo_root"]);
export type DirectoryAddedSource = z.infer<typeof DirectoryAddedSourceSchema>;

/**
 * Forward-compatible version of DirectoryAddedSourceSchema for hook input parsing.
 * Accepts known sources + any unknown string for future source types.
 */
export const DirectoryAddedSourceInputSchema = DirectoryAddedSourceSchema.or(z.string());

export const MemoryTypeSchema = z.enum(["User", "Project", "Local", "Managed"]);
export type MemoryType = z.infer<typeof MemoryTypeSchema>;

export const InstructionsLoadReasonSchema = z.enum([
  "session_start",
  "nested_traversal",
  "path_glob_match",
  "include",
  "compact",
]);
export type InstructionsLoadReason = z.infer<typeof InstructionsLoadReasonSchema>;

export const ConfigChangeSourceSchema = z.enum([
  "user_settings",
  "project_settings",
  "local_settings",
  "policy_settings",
  "skills",
]);

/**
 * Forward-compatible version of ConfigChangeSourceSchema for hook input parsing.
 * Accepts known sources + any unknown string for future source types.
 */
export const ConfigChangeSourceInputSchema = ConfigChangeSourceSchema.or(z.string());
export type ConfigChangeSource = z.infer<typeof ConfigChangeSourceSchema>;

export const NotificationTypeSchema = z.enum([
  "permission_prompt",
  "idle_prompt",
  "auth_success",
  "auth_storage_failure",
  "elicitation_dialog",
  "elicitation_complete",
  "elicitation_response",
  "elicitation_url_dialog",
  "agent_needs_input",
  "agent_completed",
  "quota_auto_resume_fired",
  "quota_auto_resume_stale",
  "quota_auto_resume_disabled",
  "plugin_notification",
]);

/**
 * Forward-compatible version of NotificationTypeSchema for hook input parsing.
 * Accepts known types + any unknown string for future notification types.
 */
export const NotificationTypeInputSchema = NotificationTypeSchema.or(z.string());
export type NotificationType = z.infer<typeof NotificationTypeSchema>;

export const CompactTriggerSchema = z.enum(["manual", "auto"]);
export type CompactTrigger = z.infer<typeof CompactTriggerSchema>;

export const SessionEndReasonSchema = z.enum([
  "clear",
  "resume",
  "logout",
  "prompt_input_exit",
  "bypass_permissions_disabled",
  "other",
]);
export type SessionEndReason = z.infer<typeof SessionEndReasonSchema>;

export const StopFailureErrorSchema = z.enum([
  "rate_limit",
  "overloaded",
  "authentication_failed",
  "oauth_org_not_allowed",
  "account_on_hold",
  "billing_error",
  "invalid_request",
  "model_not_found",
  "server_error",
  "max_output_tokens",
  "cloud_credential_error",
  "unknown",
]);
export type StopFailureError = z.infer<typeof StopFailureErrorSchema>;

/**
 * Forward-compatible version of StopFailureErrorSchema for hook input parsing.
 * Accepts known error types + any unknown string for future error types so a
 * new `error_type` value (e.g. a future model error) never fails stdin parsing.
 */
export const StopFailureErrorInputSchema = StopFailureErrorSchema.or(z.string());

export const FileWatchEventSchema = z.enum(["change", "add", "unlink"]);
export type FileWatchEvent = z.infer<typeof FileWatchEventSchema>;

export const ElicitationModeSchema = z.enum(["form", "url"]);
export type ElicitationMode = z.infer<typeof ElicitationModeSchema>;

export const ElicitationActionSchema = z.enum(["accept", "decline", "cancel"]);
export type ElicitationAction = z.infer<typeof ElicitationActionSchema>;

export const PermissionDestinationSchema = z.enum([
  "session",
  "localSettings",
  "projectSettings",
  "userSettings",
]);
export type PermissionDestination = z.infer<typeof PermissionDestinationSchema>;

/**
 * Claude Code tools reference (2026-12-19), including the retired SendFeedback
 * and TaskOutput names for historical hook payloads.
 * Availability depends on the version, model, provider and session settings. MCP tools use
 * {@link McpToolNamePattern} instead (`mcp__<server>__<tool>`).
 */
export const ClaudeCodeBuiltinToolNameSchema = z.enum([
  "Agent",
  "Artifact",
  "AskUserQuestion",
  "Bash",
  "CodeHost",
  "CronCreate",
  "CronDelete",
  "CronList",
  "Edit",
  "EndConversation",
  "EnterPlanMode",
  "EnterWorktree",
  "ExitPlanMode",
  "ExitWorktree",
  "Glob",
  "Grep",
  "ListAgents",
  "ListMcpResourcesTool",
  "ListPlugins",
  "ListSkills",
  "LSP",
  "McpEvents",
  "Monitor",
  "NotebookEdit",
  "PowerShell",
  "propose_skills",
  "PushNotification",
  "Read",
  "ReadMcpResourceTool",
  "RemoteTrigger",
  "REPL",
  "ReportFindings",
  "ScheduleWakeup",
  "SearchPlugins",
  "SearchSkills",
  "SendFeedback",
  "SendMessage",
  "SendUserFile",
  "ShareOnboardingGuide",
  "Skill",
  "SubagentHandback",
  "SuggestPluginInstall",
  "SuggestSkills",
  "TaskCreate",
  "TaskGet",
  "TaskList",
  "TaskOutput",
  "TaskStop",
  "TaskUpdate",
  "TodoWrite",
  "ToolSearch",
  "WaitForMcpServers",
  "WebFetch",
  "WebSearch",
  "Workflow",
  "Write",
]);
export type ClaudeCodeBuiltinToolName = z.infer<typeof ClaudeCodeBuiltinToolNameSchema>;

/** Matches MCP tool names such as `mcp__github__search_repositories`. */
export const McpToolNamePattern = /^mcp__[^_]+__.+/;

export const McpToolNameSchema = z.string().regex(McpToolNamePattern, {
  message: 'Expected MCP tool name like "mcp__github__search_repositories"',
});

/**
 * Permission-rule syntax for hook handler `if` (tool events only), e.g.
 * `Bash(git *)`, `Edit(*.ts)`. Requires Claude Code v2.1.85+.
 */
export const ToolHookIfRuleSchema = z.string().min(1);
export type ToolHookIfRule = z.infer<typeof ToolHookIfRuleSchema>;

/** Common matcher strings from the hooks guide (regex fragments; still typed as string). */
export const PostToolUseEditWriteMatcher = "Edit|Write" as const;
export const PreToolUseBashMatcher = "Bash" as const;

// ---------------------------------------------------------------------------
// Tool inputs / responses — see claude-tool-schemas.ts
// ---------------------------------------------------------------------------

export * from "./claude-tool-schemas.ts";
export * from "./claude-agents.ts";
import { BashToolInputSchema, EditToolInputSchema, GenericToolInputSchema, WriteToolInputSchema } from "./claude-tool-schemas.ts";

// ---------------------------------------------------------------------------
// Permission suggestions & updates
// ---------------------------------------------------------------------------

export const PermissionRuleSchema = z.object({
  toolName: z.string(),
  ruleContent: z.string().optional(),
});
export type PermissionRule = z.infer<typeof PermissionRuleSchema>;

export const PermissionRuleBehaviorSchema = z.enum(["allow", "deny", "ask"]);
export type PermissionRuleBehavior = z.infer<typeof PermissionRuleBehaviorSchema>;

const PermissionUpdateRulesPayloadSchema = z.object({
  rules: z.array(PermissionRuleSchema),
  behavior: PermissionRuleBehaviorSchema,
  destination: PermissionDestinationSchema,
});

export const PermissionUpdateAddRulesSchema = PermissionUpdateRulesPayloadSchema.extend({
  type: z.literal("addRules"),
});

export const PermissionUpdateReplaceRulesSchema = PermissionUpdateRulesPayloadSchema.extend({
  type: z.literal("replaceRules"),
});

export const PermissionUpdateRemoveRulesSchema = PermissionUpdateRulesPayloadSchema.extend({
  type: z.literal("removeRules"),
});

export const PermissionUpdateSetModeSchema = z.object({
  type: z.literal("setMode"),
  mode: PermissionModeSchema,
  destination: PermissionDestinationSchema,
});

const PermissionUpdateDirectoriesPayloadSchema = z.object({
  directories: z.array(z.string()),
  destination: PermissionDestinationSchema,
});

export const PermissionUpdateAddDirectoriesSchema = z
  .object({ type: z.literal("addDirectories") })
  .extend(PermissionUpdateDirectoriesPayloadSchema.shape);

export const PermissionUpdateRemoveDirectoriesSchema = z
  .object({ type: z.literal("removeDirectories") })
  .extend(PermissionUpdateDirectoriesPayloadSchema.shape);

export const PermissionUpdateEntrySchema = z.discriminatedUnion("type", [
  PermissionUpdateAddRulesSchema,
  PermissionUpdateReplaceRulesSchema,
  PermissionUpdateRemoveRulesSchema,
  PermissionUpdateSetModeSchema,
  PermissionUpdateAddDirectoriesSchema,
  PermissionUpdateRemoveDirectoriesSchema,
]);
export type PermissionUpdateEntry = z.infer<typeof PermissionUpdateEntrySchema>;
export const PermissionSuggestionSchema = PermissionUpdateEntrySchema;
export type PermissionSuggestion = PermissionUpdateEntry;

export const PermissionRequestBehaviorSchema = z.enum(["allow", "deny"]);
export type PermissionRequestBehavior = z.infer<typeof PermissionRequestBehaviorSchema>;

export const PermissionRequestDecisionOutputSchema = z.object({
  behavior: PermissionRequestBehaviorSchema,
  updatedInput: JsonObjectSchema.optional(),
  updatedPermissions: z.array(PermissionUpdateEntrySchema).optional(),
  message: z.string().optional(),
  interrupt: OptionalBooleanField,
});
export type PermissionRequestDecisionOutput = z.infer<typeof PermissionRequestDecisionOutputSchema>;

// ---------------------------------------------------------------------------
// Common hook input fragments (optional fields vary by event)
// ---------------------------------------------------------------------------

export const AgentHookContextSchema = z.object({
  agent_id: z.string().optional(),
  agent_type: z.string().optional(),
});
export type AgentHookContext = z.infer<typeof AgentHookContextSchema>;

export const EffortLevelSchema = z.enum(["low", "medium", "high", "xhigh", "max"]);
export type EffortLevel = z.infer<typeof EffortLevelSchema>;

export const HookEffortSchema = z.object({
  level: EffortLevelSchema.or(z.string()),
}).loose();
export type HookEffort = z.infer<typeof HookEffortSchema>;

/** MCP provenance from Agent SDK 0.3.278; source is an open vocabulary. */
export const McpServerProvenanceSchema = z.object({
  name: z.string(),
  source: z.string(),
  built_in: z.literal(true).optional(),
}).loose();
export type McpServerProvenance = z.infer<typeof McpServerProvenanceSchema>;

/** Shared stdin fields for most hook events (+ optional subagent context). All fields optional for resilient parsing. */
export const HookInputBaseSchema = z
  .object({
    session_id: z.string().optional(),
    prompt_id: z.string().optional(),
    transcript_path: z.string().optional(),
    cwd: z.string().optional(),
    scratchpad_dir: z.string().optional(),
    permission_mode: PermissionModeInputSchema.optional(),
    effort: HookEffortSchema.optional(),
    model: z.string().optional(),
    context_window: z.object({ context_window_size: z.number() }).loose().optional(),
  })
  .extend(AgentHookContextSchema.partial().shape);
export type HookInputBase = z.infer<typeof HookInputBaseSchema>;

/**
 * Claude Code hook stdin: {@link HookInputBaseSchema} + `hook_event_name` + `fields`.
 * Unknown keys are allowed (`.loose()`). Tool- and task-shaped events use explicit `.extend()` chains.
 */
function hookStdinLoose<const N extends HookEventName, const Fields extends z.ZodRawShape>(
  hookEventName: N,
  fields: Fields,
) {
  return HookInputBaseSchema.extend({ hook_event_name: z.literal(hookEventName) })
    .extend(fields)
    .loose();
}

const TaskTimelinePayloadSchema = z.object({
  task_id: z.string(),
  task_subject: z.string(),
  task_description: z.string().optional(),
  teammate_name: z.string().optional(),
  team_name: z.string().optional(),
});

// ---------------------------------------------------------------------------
// Per-event hook inputs (stdin / HTTP body)
// ---------------------------------------------------------------------------

export const SessionStartInputSchema = hookStdinLoose("SessionStart", {
  source: SessionStartSourceInputSchema.optional(),
  session_title: z.string().optional(),
  seconds_since_last_response: z.number().optional(),
  context_tokens: z.number().optional(),
  prompt_cache_likely_expired: OptionalBooleanField,
  estimated_cache_write_usd: z.number().optional(),
});
export type SessionStartInput = z.infer<typeof SessionStartInputSchema>;

export const SetupInputSchema = hookStdinLoose("Setup", {
  trigger: z.enum(["init", "maintenance"]).optional(),
});
export type SetupInput = z.infer<typeof SetupInputSchema>;

export const InstructionsLoadedInputSchema = hookStdinLoose("InstructionsLoaded", {
  file_path: z.string().optional(),
  memory_type: MemoryTypeSchema.optional(),
  load_reason: InstructionsLoadReasonSchema.optional(),
  globs: z.array(z.string()).optional(),
  trigger_file_path: z.string().optional(),
  parent_file_path: z.string().optional(),
});
export type InstructionsLoadedInput = z.infer<typeof InstructionsLoadedInputSchema>;

/** Images and documents sent with a prompt in Claude Code 2.1.348+. */
export const UserPromptAttachmentSchema = z.object({
  type: z.enum(["image", "document"]).or(z.string()),
  media_type: z.string().optional(),
  file_path: z.string().optional(),
}).loose();
export type UserPromptAttachment = z.infer<typeof UserPromptAttachmentSchema>;

export const UserPromptSubmitInputSchema = hookStdinLoose("UserPromptSubmit", {
  prompt: z.string().optional(),
  attachments: z.array(UserPromptAttachmentSchema).optional(),
  source: z.enum(["user", "sdk", "system", "loop_wakeup", "schedule_wakeup", "poll_event"]).or(z.string()).optional(),
  session_title: z.string().optional(),
});
export type UserPromptSubmitInput = z.infer<typeof UserPromptSubmitInputSchema>;

export const UserPromptExpansionInputSchema = hookStdinLoose("UserPromptExpansion", {
  expansion_type: z.enum(["slash_command", "mcp_prompt"]).optional(),
  command_name: z.string().optional(),
  command_args: z.string().optional(),
  command_source: z.string().optional(),
  prompt: z.string().optional(),
});
export type UserPromptExpansionInput = z.infer<typeof UserPromptExpansionInputSchema>;

export const PreSkillShellCommandInputSchema = HookInputBaseSchema.extend({
  hook_event_name: z.literal("PreSkillShellCommand"),
  tool_name: z.enum(["Bash", "PowerShell"]),
  tool_input: z.object({ command: z.string() }).loose(),
  tool_use_id: z.string(),
  command_name: z.string(),
  command_source: z.string().optional(),
  invoked_by: z.enum(["user", "claude", "other"]),
}).loose();
export type PreSkillShellCommandInput = z.infer<typeof PreSkillShellCommandInputSchema>;

/** CLI settings since 2.1.335 and the TypeScript SDK use the same payload. */
export const InterruptInputSchema = hookStdinLoose("Interrupt", {
  source: z.enum(["user", "session", "system"]),
  reason: z.enum(["stop", "permission_denied", "rewind", "other"]),
  via: z.enum(["terminal", "client"]).optional(),
});
export type InterruptInput = z.infer<typeof InterruptInputSchema>;
export const ClaudeSdkInterruptInputSchema = InterruptInputSchema;
export type ClaudeSdkInterruptInput = InterruptInput;

export const PreToolUseInputSchema = HookInputBaseSchema.extend({
  hook_event_name: z.literal("PreToolUse"),
})
  .extend(ToolCallCoreSchema.partial().shape)
  .extend({
    tool_use_id: z.string().optional(),
    mcp_server: McpServerProvenanceSchema.optional(),
  })
  .loose();
export type PreToolUseInput = z.infer<typeof PreToolUseInputSchema>;

export const PermissionRequestInputSchema = HookInputBaseSchema.extend({
  hook_event_name: z.literal("PermissionRequest"),
})
  .extend(ToolCallCoreSchema.partial().shape)
  .extend({
    permission_suggestions: z.array(PermissionSuggestionSchema).optional(),
    mcp_server: McpServerProvenanceSchema.optional(),
  })
  .loose();
export type PermissionRequestInput = z.infer<typeof PermissionRequestInputSchema>;

export const PostToolUseInputSchema = HookInputBaseSchema.extend({
  hook_event_name: z.literal("PostToolUse"),
})
  .extend(ToolCallCoreSchema.partial().shape)
  .extend({
    tool_response: JsonObjectSchema.or(z.string()).optional(),
    tool_use_id: z.string().optional(),
    duration_ms: z.number().optional(),
    mcp_server: McpServerProvenanceSchema.optional(),
  })
  .loose();
export type PostToolUseInput = z.infer<typeof PostToolUseInputSchema>;

const ToolCallWithResponseSchema = z.object({
  tool_name: z.string(),
  tool_input: JsonObjectSchema,
  tool_use_id: z.string(),
  tool_response: z.unknown().optional(),
}).loose();
export type ToolCallWithResponse = z.infer<typeof ToolCallWithResponseSchema>;

export const PostToolBatchInputSchema = HookInputBaseSchema.extend({
  hook_event_name: z.literal("PostToolBatch"),
})
  .extend({
    tool_calls: z.array(ToolCallWithResponseSchema).optional(),
  })
  .loose();
export type PostToolBatchInput = z.infer<typeof PostToolBatchInputSchema>;

export const PostToolUseFailureInputSchema = HookInputBaseSchema.extend({
  hook_event_name: z.literal("PostToolUseFailure"),
})
  .extend(ToolCallCoreSchema.partial().shape)
  .extend({
    tool_use_id: z.string().optional(),
    error: z.string().optional(),
    is_interrupt: OptionalBooleanField,
    duration_ms: z.number().optional(),
    mcp_server: McpServerProvenanceSchema.optional(),
  })
  .loose();
export type PostToolUseFailureInput = z.infer<typeof PostToolUseFailureInputSchema>;

export const PermissionDeniedInputSchema = HookInputBaseSchema.extend({
  hook_event_name: z.literal("PermissionDenied"),
})
  .extend(ToolCallCoreSchema.partial().shape)
  .extend({
    tool_use_id: z.string().optional(),
    reason: z.string().optional(),
    mcp_server: McpServerProvenanceSchema.optional(),
  })
  .loose();
export type PermissionDeniedInput = z.infer<typeof PermissionDeniedInputSchema>;

export const NotificationInputSchema = hookStdinLoose("Notification", {
  message: z.string().optional(),
  title: z.string().optional(),
  notification_type: NotificationTypeInputSchema.optional(),
});
export type NotificationInput = z.infer<typeof NotificationInputSchema>;

/**
 * Fires just before an assistant message renders on screen. Hooks may rewrite
 * what is displayed via `hookSpecificOutput.displayContent` (transcript stays
 * unchanged). Default timeout 10s.
 */
export const MessageDisplayInputSchema = hookStdinLoose("MessageDisplay", {
  turn_id: z.string().optional(),
  message_id: z.string().optional(),
  index: z.number().optional(),
  final: OptionalBooleanField,
  delta: z.string().optional(),
  // Retain the earlier captured spelling.
  message_text: z.string().optional(),
});
export type MessageDisplayInput = z.infer<typeof MessageDisplayInputSchema>;

export const BackgroundTaskSummarySchema = z.object({
  id: z.string(),
  type: z.string(),
  status: z.string(),
  description: z.string(),
  command: z.string().optional(),
  agent_type: z.string().optional(),
  server: z.string().optional(),
  tool: z.string().optional(),
  name: z.string().optional(),
}).loose();
export type BackgroundTaskSummary = z.infer<typeof BackgroundTaskSummarySchema>;

export const SessionCronSummarySchema = z.object({
  id: z.string(),
  schedule: z.string(),
  recurring: z.boolean(),
  prompt: z.string(),
}).loose();
export type SessionCronSummary = z.infer<typeof SessionCronSummarySchema>;

export const SubagentStartInputSchema = hookStdinLoose("SubagentStart", {
  agent_id: z.string().optional(),
  agent_type: z.string().optional(),
});
export type SubagentStartInput = z.infer<typeof SubagentStartInputSchema>;

export const SubagentStopInputSchema = hookStdinLoose("SubagentStop", {
  stop_hook_active: OptionalBooleanField,
  agent_id: z.string().optional(),
  agent_type: z.string().optional(),
  agent_transcript_path: z.string().optional(),
  last_assistant_message: z.string().optional(),
  background_tasks: z.array(BackgroundTaskSummarySchema).optional(),
  session_crons: z.array(SessionCronSummarySchema).optional(),
});
export type SubagentStopInput = z.infer<typeof SubagentStopInputSchema>;

export const TaskCreatedInputSchema = HookInputBaseSchema.extend({
  hook_event_name: z.literal("TaskCreated"),
})
  .extend(TaskTimelinePayloadSchema.partial().shape)
  .loose();
export type TaskCreatedInput = z.infer<typeof TaskCreatedInputSchema>;

export const TaskCompletedInputSchema = HookInputBaseSchema.extend({
  hook_event_name: z.literal("TaskCompleted"),
})
  .extend(TaskTimelinePayloadSchema.partial().shape)
  .loose();
export type TaskCompletedInput = z.infer<typeof TaskCompletedInputSchema>;

export const StopInputSchema = hookStdinLoose("Stop", {
  stop_hook_active: OptionalBooleanField,
  last_assistant_message: z.string().optional(),
  background_tasks: z.array(BackgroundTaskSummarySchema).optional(),
  session_crons: z.array(SessionCronSummarySchema).optional(),
});
export type StopInput = z.infer<typeof StopInputSchema>;

export const StopFailureInputSchema = hookStdinLoose("StopFailure", {
  error: StopFailureErrorInputSchema.optional(),
  error_details: z.string().optional(),
  last_assistant_message: z.string().optional(),
});
export type StopFailureInput = z.infer<typeof StopFailureInputSchema>;

export const TeammateIdleInputSchema = hookStdinLoose("TeammateIdle", {
  teammate_name: z.string().optional(),
  team_name: z.string().optional(),
});
export type TeammateIdleInput = z.infer<typeof TeammateIdleInputSchema>;

export const ConfigChangeInputSchema = hookStdinLoose("ConfigChange", {
  source: ConfigChangeSourceInputSchema.optional(),
  file_path: z.string().optional(),
});
export type ConfigChangeInput = z.infer<typeof ConfigChangeInputSchema>;

export const CwdChangedInputSchema = hookStdinLoose("CwdChanged", {
  old_cwd: z.string().optional(),
  new_cwd: z.string().optional(),
});
export type CwdChangedInput = z.infer<typeof CwdChangedInputSchema>;

export const FileChangedInputSchema = hookStdinLoose("FileChanged", {
  file_path: z.string().optional(),
  event: FileWatchEventSchema.optional(),
});
export type FileChangedInput = z.infer<typeof FileChangedInputSchema>;

export const WorktreeCreateInputSchema = hookStdinLoose("WorktreeCreate", {
  name: z.string().optional(),
});
export type WorktreeCreateInput = z.infer<typeof WorktreeCreateInputSchema>;

export const WorktreeRemoveInputSchema = hookStdinLoose("WorktreeRemove", {
  worktree_path: z.string().optional(),
});
export type WorktreeRemoveInput = z.infer<typeof WorktreeRemoveInputSchema>;

export const DirectoryAddedInputSchema = hookStdinLoose("DirectoryAdded", {
  directory: z.string().optional(),
  source: DirectoryAddedSourceInputSchema.optional(),
});
export type DirectoryAddedInput = z.infer<typeof DirectoryAddedInputSchema>;

export const PreCompactInputSchema = hookStdinLoose("PreCompact", {
  trigger: CompactTriggerSchema.optional(),
  custom_instructions: z.string().nullable().optional(),
});
export type PreCompactInput = z.infer<typeof PreCompactInputSchema>;

/**
 * Cross-agent variant of {@link PreCompactInputSchema}: accepts any
 * `hook_event_name` string (e.g., Gemini's `PreCompress`) while still typing
 * the `trigger` and `custom_instructions` fields. All fields optional.
 *
 * Use this in shared dispatch logic that parses compact-family events across
 * agent platforms through a single schema.
 */
export const PreCompactInputCrossAgentSchema = toCrossAgentInputSchema(PreCompactInputSchema);
export type PreCompactInputCrossAgent = z.infer<typeof PreCompactInputCrossAgentSchema>;

export const PostCompactInputSchema = hookStdinLoose("PostCompact", {
  trigger: CompactTriggerSchema.optional(),
  compact_summary: z.string().optional(),
});
export type PostCompactInput = z.infer<typeof PostCompactInputSchema>;

/** Model-switch metadata from the public hooks reference; stdin remains partial and extensible. */
export const ModelSwitchInputFieldsSchema = z.object({
  from_model: z.string().optional(),
  to_model: z.string().optional(),
  requested_model: z.string().nullable().optional(),
  context_tokens: z.number().optional(),
  prompt_cache_warm: z.boolean().optional(),
  cache_ttl: z.enum(["5m", "1h"]).or(z.string()).optional(),
  estimated_cache_write_usd: z.number().optional(),
  pricing: z.enum(["configured", "catalog", "default"]).or(z.string()).optional(),
});
export type ModelSwitchInputFields = z.infer<typeof ModelSwitchInputFieldsSchema>;

export const PreModelSwitchInputSchema = HookInputBaseSchema.extend({
  hook_event_name: z.literal("PreModelSwitch"),
  source: z.enum(["command", "picker", "sdk"]).or(z.string()).optional(),
}).extend(ModelSwitchInputFieldsSchema.shape).loose();
export type PreModelSwitchInput = z.infer<typeof PreModelSwitchInputSchema>;

/** Available in Claude Code v2.1.251+. */
export const PostModelSwitchInputSchema = HookInputBaseSchema.extend({
  hook_event_name: z.literal("PostModelSwitch"),
  source: z.enum(["command", "picker", "sdk", "auto", "resume"]).or(z.string()).optional(),
}).extend(ModelSwitchInputFieldsSchema.shape).loose();
export type PostModelSwitchInput = z.infer<typeof PostModelSwitchInputSchema>;

export const SessionEndInputSchema = hookStdinLoose("SessionEnd", {
  reason: SessionEndReasonSchema.optional(),
});
export type SessionEndInput = z.infer<typeof SessionEndInputSchema>;

export const ElicitationInputSchema = hookStdinLoose("Elicitation", {
  mcp_server_name: z.string().optional(),
  message: z.string().optional(),
  mode: ElicitationModeSchema.optional(),
  url: z.string().optional(),
  elicitation_id: z.string().optional(),
  requested_schema: JsonObjectSchema.optional(),
});
export type ElicitationInput = z.infer<typeof ElicitationInputSchema>;

const ElicitationResultPayloadSchema = z.object({
  mcp_server_name: z.string().optional(),
  action: ElicitationActionSchema.optional(),
  mode: ElicitationModeSchema.optional(),
  elicitation_id: z.string().optional(),
  content: JsonObjectSchema.optional(),
});

export const ElicitationResultInputSchema = HookInputBaseSchema.extend({
  hook_event_name: z.literal("ElicitationResult"),
})
  .extend(ElicitationResultPayloadSchema.shape)
  .loose();
export type ElicitationResultInput = z.infer<typeof ElicitationResultInputSchema>;

/**
 * Fallback catch-all schema for unknown Claude hook events (forward compatibility).
 * Accepts only hook_event_name values outside the CLI and SDK event sets.
 * This prevents known events with validation failures from being accepted via fallback.
 */
const UnknownHookEventInputSchema = HookInputBaseSchema.extend({
  hook_event_name: z.string().refine(
    (name) => !ClaudeSdkHookEventNameSchema.safeParse(name).success,
    { message: "Use specific event schema for known event names" },
  ),
}).loose();

/** Discriminated union: parse unknown hook stdin in one step. */
export const HookEventInputSchema = z.discriminatedUnion("hook_event_name", [
  SessionStartInputSchema,
  SetupInputSchema,
  InstructionsLoadedInputSchema,
  UserPromptSubmitInputSchema,
  UserPromptExpansionInputSchema,
  PreSkillShellCommandInputSchema,
  InterruptInputSchema,
  PreToolUseInputSchema,
  PermissionRequestInputSchema,
  PostToolUseInputSchema,
  PostToolBatchInputSchema,
  PostToolUseFailureInputSchema,
  PermissionDeniedInputSchema,
  NotificationInputSchema,
  MessageDisplayInputSchema,
  SubagentStartInputSchema,
  SubagentStopInputSchema,
  TaskCreatedInputSchema,
  TaskCompletedInputSchema,
  StopInputSchema,
  StopFailureInputSchema,
  TeammateIdleInputSchema,
  ConfigChangeInputSchema,
  CwdChangedInputSchema,
  FileChangedInputSchema,
  WorktreeCreateInputSchema,
  WorktreeRemoveInputSchema,
  DirectoryAddedInputSchema,
  PreCompactInputSchema,
  PostCompactInputSchema,
  PreModelSwitchInputSchema,
  PostModelSwitchInputSchema,
  SessionEndInputSchema,
  ElicitationInputSchema,
  ElicitationResultInputSchema,
]).or(UnknownHookEventInputSchema);
export type HookEventInput = z.infer<typeof HookEventInputSchema>;

// ---------------------------------------------------------------------------
// Hook stdout / HTTP response JSON
// ---------------------------------------------------------------------------

/**
 * Fields every `hookSpecificOutput` payload shares (Claude Code hooks reference).
 * Event-specific schemas narrow `hookEventName` with `z.literal(...)`.
 */
export const BaseHookSpecificOutputSchema = z.object({
  hookEventName: HookEventNameSchema,
});
export type BaseHookSpecificOutput = z.infer<typeof BaseHookSpecificOutputSchema>;

function isSharedHookEventName(name: HookEventName): name is z.infer<typeof SharedHookEventNameSchema> {
  return SharedHookEventNameSchema.safeParse(name).success;
}

/** `hookSpecificOutput` with optional `additionalContext` (shared with Codex stdout for overlapping events). */
export function HookSpecificAdditionalContextSchema<const N extends HookEventName>(hookEventName: N) {
  if (hookEventName === "PreToolUse") {
    return HookSpecificPreToolUseOutputSchema;
  }
  if (isSharedHookEventName(hookEventName)) {
    return sharedHookSpecificAdditionalContextSchema(
      hookEventName as SharedHookSpecificContextOnlyEventName,
    );
  }
  return BaseHookSpecificOutputSchema.extend({
    hookEventName: z.literal(hookEventName),
    additionalContext: z.string().optional(),
  });
}

const HookSpecificElicitationBodySchema = z.object({
  action: ElicitationActionSchema,
  content: JsonObjectSchema.optional(),
});

export const HookSpecificPreToolUseOutputSchema = SharedHookSpecificPreToolUseOutputSchema.extend({
  permissionDecision: PreToolPermissionDecisionSchema.optional(),
});
export type HookSpecificPreToolUseOutput = z.infer<typeof HookSpecificPreToolUseOutputSchema>;

export const HookSpecificPreSkillShellCommandOutputSchema = HookSpecificPreToolUseOutputSchema.extend({
  hookEventName: z.literal("PreSkillShellCommand"),
});
export type HookSpecificPreSkillShellCommandOutput = z.infer<typeof HookSpecificPreSkillShellCommandOutputSchema>;

export const HookSpecificPermissionRequestOutputSchema = BaseHookSpecificOutputSchema.extend({
  hookEventName: z.literal("PermissionRequest"),
  decision: PermissionRequestDecisionOutputSchema,
});
export type HookSpecificPermissionRequestOutput = z.infer<
  typeof HookSpecificPermissionRequestOutputSchema
>;

export const HookSpecificPermissionDeniedOutputSchema = BaseHookSpecificOutputSchema.extend({
  hookEventName: z.literal("PermissionDenied"),
  retry: OptionalBooleanField,
});
export type HookSpecificPermissionDeniedOutput = z.infer<
  typeof HookSpecificPermissionDeniedOutputSchema
>;

/**
 * Claude SessionStart `hookSpecificOutput`. Superset of the shared Claude ∩ Codex
 * shape ({@link SharedHookSpecificSessionStartOutputSchema}): adds Claude-only
 * fields from the hooks reference — `initialUserMessage` (seed the first turn),
 * `sessionTitle` (set the session title), `watchPaths` (register watched files),
 * and `reloadSkills` (reload skills after the hook runs).
 */
export const HookSpecificSessionStartOutputSchema = z
  .object({
    hookEventName: z.literal("SessionStart"),
    additionalContext: z.string().optional(),
    initialUserMessage: z.string().optional(),
    sessionTitle: z.string().optional(),
    watchPaths: z.array(z.string()).optional(),
    reloadSkills: OptionalBooleanField,
  })
  .strict();
export type HookSpecificSessionStartOutput = z.infer<typeof HookSpecificSessionStartOutputSchema>;

export const HookSpecificUserPromptSubmitOutputSchema =
  SharedHookSpecificUserPromptSubmitOutputSchema.extend({
    sessionTitle: z.string().optional(),
    suppressOriginalPrompt: OptionalBooleanField,
  });
export type HookSpecificUserPromptSubmitOutput = z.infer<
  typeof HookSpecificUserPromptSubmitOutputSchema
>;

export const HookSpecificPostToolUseOutputSchema = SharedHookSpecificPostToolUseOutputSchema.extend({
  // The runtime validates built-in replacements against the particular tool's output.
  updatedToolOutput: z.unknown().optional(),
  classifierContext: z.string().optional(),
});
export type HookSpecificPostToolUseOutput = z.infer<typeof HookSpecificPostToolUseOutputSchema>;

export const HookSpecificPostToolUseFailureOutputSchema =
  HookSpecificAdditionalContextSchema("PostToolUseFailure");
export type HookSpecificPostToolUseFailureOutput = z.infer<
  typeof HookSpecificPostToolUseFailureOutputSchema
>;

export const HookSpecificSubagentStartOutputSchema =
  HookSpecificAdditionalContextSchema("SubagentStart");
export type HookSpecificSubagentStartOutput = z.infer<typeof HookSpecificSubagentStartOutputSchema>;

export const HookSpecificStopOutputSchema = SharedHookSpecificStopOutputSchema;
export type HookSpecificStopOutput = z.infer<typeof HookSpecificStopOutputSchema>;

export const HookSpecificSubagentStopOutputSchema = z.object({
  hookEventName: z.literal("SubagentStop"),
  additionalContext: z.string().optional(),
}).strict();
export type HookSpecificSubagentStopOutput = z.infer<typeof HookSpecificSubagentStopOutputSchema>;

export const HookSpecificNotificationOutputSchema =
  HookSpecificAdditionalContextSchema("Notification");
export type HookSpecificNotificationOutput = z.infer<typeof HookSpecificNotificationOutputSchema>;

export const HookSpecificElicitationOutputSchema = BaseHookSpecificOutputSchema.extend({
  hookEventName: z.literal("Elicitation"),
}).extend(HookSpecificElicitationBodySchema.shape);
export type HookSpecificElicitationOutput = z.infer<typeof HookSpecificElicitationOutputSchema>;

export const HookSpecificElicitationResultOutputSchema = BaseHookSpecificOutputSchema.extend({
  hookEventName: z.literal("ElicitationResult"),
}).extend(HookSpecificElicitationBodySchema.shape);
export type HookSpecificElicitationResultOutput = z.infer<
  typeof HookSpecificElicitationResultOutputSchema
>;

export const HookSpecificWorktreeCreateOutputSchema = BaseHookSpecificOutputSchema.extend({
  hookEventName: z.literal("WorktreeCreate"),
  worktreePath: z.string(),
});
export type HookSpecificWorktreeCreateOutput = z.infer<
  typeof HookSpecificWorktreeCreateOutputSchema
>;

export const HookSpecificSetupOutputSchema = BaseHookSpecificOutputSchema.extend({
  hookEventName: z.literal("Setup"),
  additionalContext: z.string().optional(),
});
export type HookSpecificSetupOutput = z.infer<typeof HookSpecificSetupOutputSchema>;

export const HookSpecificUserPromptExpansionOutputSchema =
  BaseHookSpecificOutputSchema.extend({
    hookEventName: z.literal("UserPromptExpansion"),
    additionalContext: z.string().optional(),
    suppressOriginalPrompt: OptionalBooleanField,
  });
export type HookSpecificUserPromptExpansionOutput = z.infer<
  typeof HookSpecificUserPromptExpansionOutputSchema
>;

export const HookSpecificPostToolBatchOutputSchema = BaseHookSpecificOutputSchema.extend({
  hookEventName: z.literal("PostToolBatch"),
  additionalContext: z.string().optional(),
});
export type HookSpecificPostToolBatchOutput = z.infer<
  typeof HookSpecificPostToolBatchOutputSchema
>;

/**
 * MessageDisplay `hookSpecificOutput`. `displayContent` replaces the assistant
 * text shown on screen only — the stored transcript is left unchanged.
 */
export const HookSpecificMessageDisplayOutputSchema = BaseHookSpecificOutputSchema.extend({
  hookEventName: z.literal("MessageDisplay"),
  displayContent: z.string().optional(),
});
export type HookSpecificMessageDisplayOutput = z.infer<
  typeof HookSpecificMessageDisplayOutputSchema
>;

/** Model switches support allow/deny/ask; defer and tool rewrites do not apply. */
export const HookSpecificPreModelSwitchOutputSchema = z.object({
  hookEventName: z.literal("PreModelSwitch"),
  permissionDecision: z.enum(["allow", "deny", "ask"]).optional(),
  permissionDecisionReason: z.string().optional(),
}).strict();
export type HookSpecificPreModelSwitchOutput = z.infer<typeof HookSpecificPreModelSwitchOutputSchema>;

/** The SDK also exposes model-switch context under hookSpecificOutput. */
export const HookSpecificPostModelSwitchOutputSchema = z.object({
  hookEventName: z.literal("PostModelSwitch"),
  additionalContext: z.string().optional(),
}).strict();
export type HookSpecificPostModelSwitchOutput = z.infer<typeof HookSpecificPostModelSwitchOutputSchema>;

export const PostModelSwitchStdoutSchema = z.object({
  additionalContext: z.string().optional(),
  systemMessage: z.string().optional(),
  hookSpecificOutput: HookSpecificPostModelSwitchOutputSchema.optional(),
}).loose();
export type PostModelSwitchStdout = z.infer<typeof PostModelSwitchStdoutSchema>;

export const HookSpecificOutputSchema = z.union([
  HookSpecificPreModelSwitchOutputSchema,
  HookSpecificPostModelSwitchOutputSchema,
  HookSpecificPreToolUseOutputSchema,
  HookSpecificPreSkillShellCommandOutputSchema,
  HookSpecificPermissionRequestOutputSchema,
  HookSpecificPermissionDeniedOutputSchema,
  HookSpecificSessionStartOutputSchema,
  HookSpecificUserPromptSubmitOutputSchema,
  HookSpecificUserPromptExpansionOutputSchema,
  HookSpecificPostToolUseOutputSchema,
  HookSpecificPostToolBatchOutputSchema,
  HookSpecificPostToolUseFailureOutputSchema,
  HookSpecificMessageDisplayOutputSchema,
  HookSpecificSubagentStartOutputSchema,
  HookSpecificStopOutputSchema,
  HookSpecificSubagentStopOutputSchema,
  HookSpecificNotificationOutputSchema,
  HookSpecificElicitationOutputSchema,
  HookSpecificElicitationResultOutputSchema,
  HookSpecificWorktreeCreateOutputSchema,
  HookSpecificSetupOutputSchema,
]);
export type HookSpecificOutput = z.infer<typeof HookSpecificOutputSchema>;

/** Broad stdout JSON: combine universal fields + optional event payload + block decision. */
export const HookCommandOutputSchema = z
  .object({
    continue: OptionalBooleanField,
    stopReason: z.string().optional(),
    suppressOutput: OptionalBooleanField,
    systemMessage: z.string().optional(),
    decision: z.enum(["block", "approve"]).optional(),
    reason: z.string().optional(),
    additionalContext: z.string().optional(),
    sessionTitle: z.string().optional(),
    watchPaths: z.array(z.string()).optional(),
    terminalSequence: z.string().optional(),
    hookSpecificOutput: HookSpecificOutputSchema.optional(),
  })
  .loose();
export type HookCommandOutput = z.infer<typeof HookCommandOutputSchema>;

/** Agent SDK callback replies. The async form is separate from command stdout. */
export const ClaudeSdkAsyncHookOutputSchema = z.strictObject({
  async: z.literal(true),
  asyncTimeout: z.number().optional(),
});
export type ClaudeSdkAsyncHookOutput = z.infer<typeof ClaudeSdkAsyncHookOutputSchema>;

export const ClaudeSdkHookOutputSchema = z.union([
  ClaudeSdkAsyncHookOutputSchema,
  HookCommandOutputSchema.extend({
    // A malformed async response must not fall through the loose sync branch.
    async: z.never().optional(),
    asyncTimeout: z.never().optional(),
    hookSpecificOutput: z.union([
      HookSpecificOutputSchema,
      // These SDK callbacks nest the same watch list that command stdout returns at the top level.
      z.strictObject({ hookEventName: z.literal("CwdChanged"), watchPaths: HookCommandOutputSchema.shape.watchPaths }),
      z.strictObject({ hookEventName: z.literal("FileChanged"), watchPaths: HookCommandOutputSchema.shape.watchPaths }),
      // SDK callbacks may leave elicitation to the user by omitting the action.
      HookSpecificElicitationOutputSchema.partial({ action: true }),
      HookSpecificElicitationResultOutputSchema.partial({ action: true }),
    ]).optional(),
  }),
]);
export type ClaudeSdkHookOutput = z.infer<typeof ClaudeSdkHookOutputSchema>;

/** Prompt / agent hook model response. */
export const PromptHookModelResponseSchema = z.object({
  ok: z.boolean(),
  reason: z.string().optional(),
  impossible: OptionalBooleanField,
}).refine(reply => reply.ok || reply.reason !== undefined, {
  message: "A blocking response requires a reason",
  path: ["reason"],
});
export type PromptHookModelResponse = z.infer<typeof PromptHookModelResponseSchema>;

// ---------------------------------------------------------------------------
// Settings: hook configuration (practical for plugins / settings.json)
// ---------------------------------------------------------------------------

export const HookHandlerTypeSchema = z.enum(["command", "http", "mcp_tool", "prompt", "agent"]);
export type HookHandlerType = z.infer<typeof HookHandlerTypeSchema>;

const PromptOrAgentHookPromptFieldsSchema = z.object({
  prompt: z.string(),
  model: z.string().optional(),
});

export const HttpHookHandlerSchema = HookHandlerCommonSchema.extend({
  type: z.literal("http"),
  onFailure: HookFailurePolicySchema.optional(),
  url: z.string(),
  headers: z.record(z.string(), z.string()).optional(),
  allowedEnvVars: z.array(z.string()).optional(),
});
export type HttpHookHandler = z.infer<typeof HttpHookHandlerSchema>;

/** Calls an already-connected MCP server; input strings may contain event-field templates. */
export const McpToolHookHandlerSchema = HookHandlerCommonSchema.extend({
  type: z.literal("mcp_tool"),
  onFailure: HookFailurePolicySchema.optional(),
  server: z.string(),
  tool: z.string(),
  input: JsonObjectSchema.optional(),
});
export type McpToolHookHandler = z.infer<typeof McpToolHookHandlerSchema>;

export const PromptHookHandlerSchema = HookHandlerCommonSchema.extend({
  type: z.literal("prompt"),
  continueOnBlock: OptionalBooleanField,
}).extend(PromptOrAgentHookPromptFieldsSchema.shape);
export type PromptHookHandler = z.infer<typeof PromptHookHandlerSchema>;

export const AgentHookHandlerSchema = HookHandlerCommonSchema.extend({
  type: z.literal("agent"),
}).extend(PromptOrAgentHookPromptFieldsSchema.shape);
export type AgentHookHandler = z.infer<typeof AgentHookHandlerSchema>;

export const HookHandlerSchema = z.discriminatedUnion("type", [
  CommandHookHandlerSchema,
  HttpHookHandlerSchema,
  McpToolHookHandlerSchema,
  PromptHookHandlerSchema,
  AgentHookHandlerSchema,
]);
export type HookHandler = z.infer<typeof HookHandlerSchema>;

/**
 * Hook matcher group. `matcher` may be omitted, `"*"`, or `""` to match all
 * occurrences where the event supports matchers (see hooks guide).
 */
export const MatcherGroupSchema = z.object({
  matcher: z.string().optional(),
  hooks: z.array(HookHandlerSchema),
});
export type MatcherGroup = z.infer<typeof MatcherGroupSchema>;

const MatcherGroupListSchema = z.array(MatcherGroupSchema);

const hooksConfigShape = Object.fromEntries(
  HookEventNameSchema.options.map((eventName) => [eventName, MatcherGroupListSchema]),
) as Record<HookEventName, typeof MatcherGroupListSchema>;

export const HooksConfigSchema = z.object(hooksConfigShape).partial();
export type HooksConfig = z.infer<typeof HooksConfigSchema>;

/**
 * For merge / matcher / `if` resolution over this config shape, see
 * {@link mergeClaudeHooksFiles} in `claude-hooks-integration.ts`.
 */

export const ClaudeSettingsHooksSchema = z.object({
  description: z.string().optional(),
  hooks: HooksConfigSchema,
});
export type ClaudeSettingsHooks = z.infer<typeof ClaudeSettingsHooksSchema>;

// ---------------------------------------------------------------------------
// Settings: permission rules and default mode
// ---------------------------------------------------------------------------

/**
 * Individual permission rule in the `allow`, `ask`, or `deny` lists.
 * Shares the `Tool(glob)` syntax with the hook handler `if` field.
 *
 * Examples: `"Bash(git *)"`, `"Edit"`, `"WebFetch(domain:*.example.com)"`.
 */
export const PermissionRuleStringSchema = z.string().min(1);
export type PermissionRuleString = z.infer<typeof PermissionRuleStringSchema>;

export const SettingsPermissionsSchema = z.object({
  allow: z.array(PermissionRuleStringSchema).optional(),
  deny: z.array(PermissionRuleStringSchema).optional(),
  ask: z.array(PermissionRuleStringSchema).optional(),
  defaultMode: PermissionModeSchema.optional(),
}).loose();
export type SettingsPermissions = z.infer<typeof SettingsPermissionsSchema>;

// ---------------------------------------------------------------------------
// Settings: attribution, env, plugins, statusLine
// ---------------------------------------------------------------------------

export const SettingsAttributionSchema = z.object({
  commit: z.string().optional(),
  pr: z.string().optional(),
});
export type SettingsAttribution = z.infer<typeof SettingsAttributionSchema>;

export const StatusLineCommandSchema = z.object({
  type: z.literal("command"),
  command: z.string(),
});
export type StatusLineCommand = z.infer<typeof StatusLineCommandSchema>;

export const PluginSourceSchema = z.object({
  source: z.object({
    source: z.string(),
    repo: z.string(),
  }),
});

export const SettingsPluginsSchema = z.object({
  user: z.record(z.string(), z.string()).optional(),
});
export type SettingsPlugins = z.infer<typeof SettingsPluginsSchema>;

export const TeammateModeSchema = z.enum(["in-process", "auto", "tmux", "iterm2"]);
export type TeammateMode = z.infer<typeof TeammateModeSchema>;

// ---------------------------------------------------------------------------
// Settings: full settings.json schema
// ---------------------------------------------------------------------------

const claudeHookSettings = {
  hooks: HooksConfigSchema.optional(),
  disableAllHooks: OptionalBooleanField,
  allowManagedHooksOnly: OptionalBooleanField,
  strictPluginOnlyCustomization: z.union([
    z.literal(true),
    z.array(z.enum(["skills", "agents", "hooks", "mcp"])),
  ]).optional(),
  allowedHttpHookUrls: z.array(z.string()).optional(),
  httpHookAllowedEnvVars: z.array(z.string()).optional(),
};

/**
 * Complete `~/.claude/settings.json` schema modelling hooks, permissions,
 * environment, plugins, and all known top-level fields.
 *
 * Every field is optional so the schema validates partial / layered files
 * (user, project, local, policy).
 */
export const ClaudeSettingsSchema = z
  .object({
    // Hooks
    ...claudeHookSettings,

    // Permissions
    permissions: SettingsPermissionsSchema.optional(),
    defaultMode: PermissionModeSchema.optional(),

    // Environment
    env: z.record(z.string(), z.string()).optional(),

    // Attribution
    attribution: SettingsAttributionSchema.optional(),

    // Plugins
    enabledPlugins: z.record(z.string(), z.boolean()).optional(),
    plugins: SettingsPluginsSchema.optional(),
    extraKnownMarketplaces: z.record(z.string(), PluginSourceSchema).optional(),

    // UI / UX
    statusLine: StatusLineCommandSchema.optional(),
    teammateMode: TeammateModeSchema.optional(),

    // Misc
    effortLevel: z.string().optional(),
    autoUpdatesChannel: z.string().optional(),
    voiceEnabled: OptionalBooleanField,
    skipDangerousModePermissionPrompt: OptionalBooleanField,
  })
  .loose();
export type ClaudeSettings = z.infer<typeof ClaudeSettingsSchema>;

/**
 * Fragment of `~/.claude/settings.json` or `.claude/settings.json` that
 * configures hooks. Other keys are allowed (`.loose()`).
 *
 * For the full settings shape, see {@link ClaudeSettingsSchema}.
 */
export const ClaudeSettingsFragmentSchema = z.object(claudeHookSettings).loose();
export type ClaudeSettingsFragment = z.infer<typeof ClaudeSettingsFragmentSchema>;

/**
 * Plugin `hooks/hooks.json` or skill/agent frontmatter `hooks:` — same shape as
 * {@link ClaudeSettingsHooksSchema} without top-level settings keys.
 */
export const SkillOrAgentHooksFragmentSchema = ClaudeSettingsHooksSchema;
export type SkillOrAgentHooksFragment = z.infer<typeof SkillOrAgentHooksFragmentSchema>;

// ---------------------------------------------------------------------------
// Guide-oriented hook outputs (ready-made stdout bodies)
// ---------------------------------------------------------------------------

const PermissionRequestAllowDecisionSchema = z.object({
  behavior: z.literal("allow"),
  updatedInput: JsonObjectSchema.optional(),
  updatedPermissions: z.array(PermissionUpdateEntrySchema).optional(),
  message: z.string().optional(),
  interrupt: OptionalBooleanField,
});

const PermissionRequestStdoutWithDecisionSchema = <D extends z.ZodTypeAny>(decisionSchema: D) =>
  z.object({
    hookSpecificOutput: z
      .object({ hookEventName: z.literal("PermissionRequest") })
      .extend({ decision: decisionSchema }),
  });

/** Minimal PermissionRequest approval (e.g. matcher `ExitPlanMode`). */
export const PermissionRequestAllowStdoutSchema =
  PermissionRequestStdoutWithDecisionSchema(PermissionRequestAllowDecisionSchema);
export type PermissionRequestAllowStdout = z.infer<typeof PermissionRequestAllowStdoutSchema>;

/** Allow and set session permission mode to `acceptEdits` (hooks guide recipe). */
export const PermissionRequestAllowAcceptEditsSessionStdoutSchema =
  PermissionRequestStdoutWithDecisionSchema(
    z.object({
      behavior: z.literal("allow"),
      updatedPermissions: z.array(PermissionUpdateSetModeSchema),
    }),
  );
export type PermissionRequestAllowAcceptEditsSessionStdout = z.infer<
  typeof PermissionRequestAllowAcceptEditsSessionStdoutSchema
>;

// ---------------------------------------------------------------------------
// Downstream-friendly variants for consumer-side hook validation
// ---------------------------------------------------------------------------

/**
 * All-optional variant of HookInputBaseSchema for resilient downstream parsing.
 * Hooks must tolerate missing fields; this schema accepts partial payloads.
 * Use when consuming hooks in downstream apps that need graceful degradation.
 */
export const HookInputBaseSchemaPartial = HookInputBaseSchema.partial().catchall(z.unknown());
export type HookInputBasePartial = z.infer<typeof HookInputBaseSchemaPartial>;

/**
 * Shared base for tool-shaped hook events (PreToolUse, PostToolUse, PostToolUseFailure).
 * Combines HookInputBaseSchema with tool call metadata for custom tool input parsers.
 * Enables downstream consumers to build uniform parsers for tool-related events.
 */
export const ToolHookInputBaseSchema = HookInputBaseSchema.extend({
  tool_name: OptionalToolNameField,
  tool_use_id: z.string().optional(),
  tool_input: z.record(z.string(), z.unknown()).optional(),
}).loose();
export type ToolHookInputBase = z.infer<typeof ToolHookInputBaseSchema>;

/**
 * Pre-commit Git hook event schema.
 * Triggered before git commit validation (linting, tests, format checks).
 * Allows hooks to inspect staged files and potentially modify the commit.
 */
export const PreCommitInputSchema = HookInputBaseSchema.extend({
  hook_event_name: z.literal("PreCommit"),
  cwd: z.string().optional(),
  staged_files: z.array(z.string()).optional(),
  branch: z.string().optional(),
}).loose();
export type PreCommitInput = z.infer<typeof PreCommitInputSchema>;

/**
 * Pre-push Git hook event schema.
 * Triggered before git push to remote (branch protection, CI checks, etc).
 * Allows hooks to validate branch state, verify CI status, or require review.
 */
const CommitSchema = z.object({
  sha: z.string(),
  message: z.string(),
}).passthrough();

export const PrePushInputSchema = HookInputBaseSchema.extend({
  hook_event_name: z.literal("PrePush"),
  cwd: z.string().optional(),
  branch: z.string().optional(),
  remote: z.string().optional(),
  commits: z.array(CommitSchema).optional(),
}).loose();
export type PrePushInput = z.infer<typeof PrePushInputSchema>;

/**
 * Loose variant of hook command output schema for cross-event validation.
 * Accepts any additional fields from future versions without breaking parsing.
 * Use when building unified output validators across multiple hook event types.
 */
export const HookCommandOutputSchemaLoose = z.object({
  decision: z.enum(["allow", "deny", "block"]).optional(),
  reason: z.string().optional(),
  continue: OptionalBooleanField,
  systemMessage: z.string().optional(),
  terminalSequence: z.string().optional(),
}).passthrough();
export type HookCommandOutputLoose = z.infer<typeof HookCommandOutputSchemaLoose>;

// ---------------------------------------------------------------------------
// Practical helpers
// ---------------------------------------------------------------------------

/** Parse hook stdin / POST body; returns discriminated result or Zod error. */
export function ParseHookInput(json: unknown) {
  return HookEventInputSchema.safeParse(json);
}

/** Narrow `tool_input` after checking `tool_name` (e.g. `Bash`). */
export function ParseBashToolInput(toolInput: unknown) {
  return BashToolInputSchema.safeParse(toolInput);
}

/** For PostToolUse / PreToolUse `Edit` | `Write` format-on-save style hooks. */
export function ParseWriteToolInput(toolInput: unknown) {
  return WriteToolInputSchema.safeParse(toolInput);
}

export function ParseEditToolInput(toolInput: unknown) {
  return EditToolInputSchema.safeParse(toolInput);
}

/** Whether `tool_name` follows the `mcp__server__tool` convention. */
export function LooksLikeMcpToolName(toolName: string): boolean {
  return McpToolNamePattern.test(toolName);
}

/**
 * When `stop_hook_active` is true, Stop/SubagentStop hooks should usually exit 0
 * immediately to avoid an infinite continue loop (hooks guide troubleshooting).
 */
export function StopHookGuardShouldSkip(input: { stop_hook_active: boolean }): boolean {
  return input.stop_hook_active === true;
}

function ToolInputStringField(key: string, toolInput: unknown): string | undefined {
  const parsed = GenericToolInputSchema.safeParse(toolInput);
  if (!parsed.success) return undefined;
  const v = parsed.data[key];
  return typeof v === "string" ? v : undefined;
}

/** `tool_input.file_path` for Edit/Write/Read-style tools, if present. */
export function ToolInputFilePath(toolInput: unknown): string | undefined {
  return ToolInputStringField("file_path", toolInput);
}

/** `tool_input.command` for Bash-style tools, if present. */
export function ToolInputCommand(toolInput: unknown): string | undefined {
  return ToolInputStringField("command", toolInput);
}
