import { z } from "zod";

// Agent Plugins 1.1.0 §7.3, including Antigravity's portable hooks.json.
// https://agent-plugins.org/specification
export const AgentPluginsHookEventNameSchema = z.enum([
  "SessionStart", "UserPromptSubmit", "PreToolUse", "PostToolUse", "Stop",
]);
export type AgentPluginsHookEventName = z.infer<typeof AgentPluginsHookEventNameSchema>;

const nonempty = z.string().min(1);
const jsonObject = z.record(z.string(), z.json());

// Check only the token and lexical path. The host must resolve symlinks and
// enforce containment in the actual plugin root before executing anything.
function isExecutableToken(command: string): boolean {
  if (/[\s\0\\:|;&<>]/.test(command) || command === "." || command === "..") return false;
  if (!command.includes("/")) return true;
  if (!command.startsWith("./") || /\/(?:\.\.?)?$/.test(command)) return false;
  let depth = 0;
  for (const part of command.split("/")) {
    if (!part || part === ".") continue;
    depth += part === ".." ? -1 : 1;
    if (depth < 0) return false;
  }
  return true;
}

const namespace = z.string().regex(/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i);
export const AgentPluginsHookHandlerSchema = z.strictObject({
  command: nonempty.refine(isExecutableToken, "Expected a bare executable or a path inside ./"),
  args: z.array(z.string().regex(/^[^\0]*$/)).optional(),
  extensions: z.record(namespace, jsonObject).optional(),
});
export type AgentPluginsHookHandler = z.infer<typeof AgentPluginsHookHandlerSchema>;

export const AgentPluginsHooksFileSchema = z.strictObject({
  $schema: z.literal("https://agent-plugins.org/schemas/1.1.0/hooks.schema.json"),
  hooks: z.partialRecord(AgentPluginsHookEventNameSchema, z.array(AgentPluginsHookHandlerSchema).min(1)),
});
export type AgentPluginsHooksFile = z.infer<typeof AgentPluginsHooksFileSchema>;

export function ParseAgentPluginsHooksFile(json: unknown) {
  return AgentPluginsHooksFileSchema.safeParse(json);
}

// Handlers must tolerate unfamiliar input properties recursively (§7.3.3).
// Match POSIX, drive-rooted and UNC paths independently of the parsing host.
const absolutePath = nonempty.regex(/^(?:\/|[a-z]:[\\/]|\\\\[^\\]+\\[^\\]+)/i).regex(/^[^\0]*$/);
const operation = z.discriminatedUnion("kind", [
  z.looseObject({ kind: z.enum(["edit", "write", "delete"]), path: absolutePath }),
  z.looseObject({ kind: z.literal("move"), from: absolutePath, to: absolutePath }),
]);

const mcp = z.looseObject({
  name: z.literal("mcp"), input: z.looseObject({ name: z.string(), arguments: jsonObject }),
});
const shell = z.looseObject({
  name: z.literal("shell"), input: z.looseObject({ command: z.string() }),
});
const read = z.looseObject({
  name: z.literal("file.read"), input: z.looseObject({ path: absolutePath }),
});
const modify = z.looseObject({
  name: z.literal("file.modify"), input: z.looseObject({ operations: z.array(operation).min(1) }),
});
const fetchProfile = z.looseObject({
  name: z.literal("web.fetch"), input: z.looseObject({ url: z.url().regex(/^https?:\/\//i) }),
});
const search = z.looseObject({
  name: z.literal("web.search"), input: z.looseObject({ queries: z.array(z.string()).min(1) }),
});

export const AgentPluginsToolProfileSchema = z.discriminatedUnion("name", [
  mcp, shell, read, modify, fetchProfile, search,
]);
export type AgentPluginsToolProfile = z.infer<typeof AgentPluginsToolProfileSchema>;

const text = z.looseObject({ type: z.literal("text"), text: z.string() });
const binary = z.looseObject({ type: z.literal("binary"), media_type: nonempty, data: z.base64() });
const otherContent = z.looseObject({
  type: nonempty.refine(type => type !== "text" && type !== "binary"),
});
const searchItem = z.looseObject({ url: nonempty, title: z.string(), snippet: z.string().optional() });

// A successful read/search and an error are mutually exclusive, even on
// loose inputs. A failed modification has only an error, a success may be {}.
const readResult = z.union([
  z.looseObject({ content: z.array(z.union([text, binary, otherContent])), error: z.never().optional() }),
  z.looseObject({ error: z.string(), content: z.never().optional() }),
]);
const searchResult = z.union([
  z.looseObject({ items: z.array(searchItem), error: z.never().optional() }),
  z.looseObject({ error: z.string(), items: z.never().optional() }),
]);
export const AgentPluginsToolAfterProfileSchema = z.discriminatedUnion("name", [
  mcp.extend({ result: jsonObject }),
  shell.extend({ result: z.looseObject({ output: z.string(), exit_code: z.int() }) }),
  read.extend({ result: readResult }),
  modify.extend({ result: z.looseObject({ error: z.string().optional() }) }),
  fetchProfile.extend({ result: z.looseObject({
    status_code: z.int().min(100).max(599), content: z.array(z.union([text, otherContent])),
  }) }),
  search.extend({ result: searchResult }),
]);
export type AgentPluginsToolAfterProfile = z.infer<typeof AgentPluginsToolAfterProfileSchema>;

// An unknown profile is opaque. A known one must still pass its own parser.
const knownProfiles = new Set<string>(AgentPluginsToolProfileSchema.options.map(p => p.shape.name.value));
const opaqueProfile = z.looseObject({ name: nonempty.refine(name => !knownProfiles.has(name)) });
const common = { session_id: nonempty, cwd: absolutePath };
const tool = { ...common, tool_use_id: nonempty, tool_name: nonempty, tool_input: z.json() };
export const AgentPluginsHookInputSchema = z.discriminatedUnion("hook_event_name", [
  z.looseObject({ ...common, hook_event_name: z.literal("SessionStart") }),
  z.looseObject({ ...common, hook_event_name: z.literal("UserPromptSubmit"), prompt: z.string() }),
  z.looseObject({ ...common, hook_event_name: z.literal("Stop"), continuation_active: z.boolean() }),
  z.looseObject({
    ...tool, hook_event_name: z.literal("PreToolUse"),
    tool_profile: AgentPluginsToolProfileSchema.or(opaqueProfile).optional(),
  }),
  z.looseObject({
    ...tool, hook_event_name: z.literal("PostToolUse"), tool_result: z.json(),
    tool_profile: AgentPluginsToolAfterProfileSchema.or(opaqueProfile).optional(),
  }),
]);
export type AgentPluginsHookInput = z.infer<typeof AgentPluginsHookInputSchema>;

export function ParseAgentPluginsHookInput(json: unknown) {
  return AgentPluginsHookInputSchema.safeParse(json);
}

const context = z.strictObject({ additional_context: nonempty });
const denial = z.strictObject({ decision: z.literal("deny"), reason: nonempty });
export const AgentPluginsHookOutputSchemas = {
  SessionStart: context,
  UserPromptSubmit: context.or(denial),
  PreToolUse: z.strictObject({ decision: z.literal("allow") }).or(denial),
  PostToolUse: context,
  Stop: z.strictObject({ decision: z.literal("continue"), reason: nonempty }),
} satisfies Record<AgentPluginsHookEventName, z.ZodType>;
export type AgentPluginsHookOutput<E extends AgentPluginsHookEventName = AgentPluginsHookEventName> =
  z.infer<(typeof AgentPluginsHookOutputSchemas)[E]>;

export function ParseAgentPluginsHookOutput<E extends AgentPluginsHookEventName>(event: E, json: unknown) {
  const name = AgentPluginsHookEventNameSchema.safeParse(event);
  if (!name.success) return name;
  return AgentPluginsHookOutputSchemas[event].safeParse(json) as z.ZodSafeParseResult<AgentPluginsHookOutput<E>>;
}

const stdout = z.string().transform((raw, ctx): unknown => {
  if (!/[^ \t\r\n]/.test(raw)) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    ctx.addIssue({ code: "custom", message: "Expected one JSON object or empty stdout" });
    return z.NEVER;
  }
});

/** For a successful process only. Empty JSON whitespace yields undefined (no opinion). */
export function ParseAgentPluginsHookStdout<E extends AgentPluginsHookEventName>(event: E, raw: string) {
  const name = AgentPluginsHookEventNameSchema.safeParse(event);
  if (!name.success) return name;
  return stdout.pipe(AgentPluginsHookOutputSchemas[event].optional()).safeParse(raw) as
    z.ZodSafeParseResult<AgentPluginsHookOutput<E> | undefined>;
}
