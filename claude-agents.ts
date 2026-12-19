import { z } from "zod";
import { JsonObjectSchema, OptionalBooleanField, OptionalNumberField, OptionalStringField } from "./common.ts";
import { AgentToolInputSchema } from "./claude-tool-schemas.ts";

export { AgentToolInputSchema, type AgentToolInput } from "./claude-tool-schemas.ts";

/**
 * Documentation-derived discovery input. No parameter contract is published;
 * preserve any runtime-specific filters instead of inventing required fields.
 * https://code.claude.com/docs/en/cross-session-messaging
 */
export const ListAgentsToolInputSchema = z.object({}).loose();
export type ListAgentsToolInput = z.infer<typeof ListAgentsToolInputSchema>;

/**
 * Models documented text delivery and idle subscriptions. Object messages are
 * retained as opaque JSON for compatibility, without validating a protocol.
 * https://code.claude.com/docs/en/cross-session-messaging
 */
export const SendMessageToolInputSchema = z.object({
  to: z.string(),
  message: z.union([z.string(), JsonObjectSchema]).optional(),
  summary: z.string().optional(),
  notify_when_idle: z.boolean().optional(),
}).loose().refine((input) => input.message !== undefined || input.notify_when_idle === true, {
  message: "Provide a message or request an idle notification",
  path: ["message"],
});
export type SendMessageToolInput = z.infer<typeof SendMessageToolInputSchema>;

/** The report is the handback tool's input. Agent.content may only acknowledge it. */
export const SubagentHandbackToolInputSchema = z.looseObject({ message: z.string() });
export type SubagentHandbackToolInput = z.infer<typeof SubagentHandbackToolInputSchema>;

// The hook reference documents final-request usage. Keep SDK-only breakdowns
// optional for hooks from hosts which only emit the four token counters.
const agentUsage = z.looseObject({
  input_tokens: z.number(),
  output_tokens: z.number(),
  cache_creation_input_tokens: z.number().nullable(),
  cache_read_input_tokens: z.number().nullable(),
  server_tool_use: z.looseObject({
    web_search_requests: z.number(), web_fetch_requests: z.number(),
  }).nullish(),
  service_tier: z.string().nullish(),
  cache_creation: z.looseObject({
    ephemeral_1h_input_tokens: z.number(), ephemeral_5m_input_tokens: z.number(),
  }).nullish(),
  inference_geo: z.string().nullish(),
  speed: z.string().nullish(),
  output_tokens_details: z.looseObject({ thinking_tokens: z.number().nullish() }).nullish(),
});
const agentRun = {
  agentId: z.string(),
  resolvedModel: OptionalStringField,
  modelsUsed: z.array(z.string()).optional(),
};
const agentLaunch = {
  description: z.string(),
  prompt: z.string(),
  outputFile: z.string(),
};

/** Structured Agent/Task tool_response from PostToolUse, discriminated by launch status. */
export const AgentToolResponseSchema = z.discriminatedUnion("status", [
  z.looseObject({
    status: z.literal("completed"),
    ...agentRun,
    agentType: OptionalStringField,
    content: z.array(z.looseObject({
      type: z.literal("text"), text: z.string(), citations: z.array(z.unknown()).nullish(),
    })),
    totalToolUseCount: z.number(),
    totalDurationMs: z.number(),
    totalTokens: z.number(),
    usage: agentUsage,
    toolsUsed: z.array(z.string()).optional(),
    toolStats: z.looseObject({
      readCount: z.number(), searchCount: z.number(), bashCount: z.number(),
      editFileCount: z.number(), linesAdded: z.number(), linesRemoved: z.number(),
      otherToolCount: z.number(), frameCount: OptionalNumberField,
    }).optional(),
    prompt: OptionalStringField,
    worktreePath: OptionalStringField,
    worktreeBranch: OptionalStringField,
  }),
  z.looseObject({
    status: z.literal("async_launched"),
    ...agentRun,
    ...agentLaunch,
    isAsync: z.literal(true).optional(),
    canReadOutputFile: OptionalBooleanField,
  }),
  z.looseObject({
    status: z.literal("remote_launched"),
    ...agentLaunch,
    taskId: z.string(),
    sessionUrl: z.string(),
  }),
]);
export type AgentToolResponse = z.infer<typeof AgentToolResponseSchema>;

/** Decoded tool payloads; Task is the SDK's backward-compatible name for Agent. */
export const ClaudeAgentToolInputSchema = z.discriminatedUnion("tool_name", [
  z.object({ tool_name: z.literal("Agent"), tool_input: AgentToolInputSchema }).loose(),
  z.object({ tool_name: z.literal("Task"), tool_input: AgentToolInputSchema }).loose(),
  z.object({ tool_name: z.literal("ListAgents"), tool_input: ListAgentsToolInputSchema }).loose(),
  z.object({ tool_name: z.literal("SendMessage"), tool_input: SendMessageToolInputSchema }).loose(),
  z.looseObject({ tool_name: z.literal("SubagentHandback"), tool_input: SubagentHandbackToolInputSchema }),
]);
export type ClaudeAgentToolInput = z.infer<typeof ClaudeAgentToolInputSchema>;

export function ParseAgentToolInput(input: unknown) {
  return AgentToolInputSchema.safeParse(input);
}

export function ParseAgentToolResponse(output: unknown) {
  return AgentToolResponseSchema.safeParse(output);
}

export function ParseSubagentHandbackToolInput(input: unknown) {
  return SubagentHandbackToolInputSchema.safeParse(input);
}

export function ParseListAgentsToolInput(input: unknown) {
  return ListAgentsToolInputSchema.safeParse(input);
}

export function ParseSendMessageToolInput(input: unknown) {
  return SendMessageToolInputSchema.safeParse(input);
}

export function ParseClaudeAgentToolInput(input: unknown) {
  return ClaudeAgentToolInputSchema.safeParse(input);
}
