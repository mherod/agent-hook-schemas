import { z } from "zod";
import {
  type GeminiCommandHookHandler,
  type GeminiHookEventInput,
  type GeminiHookEventName,
  type GeminiHooksConfig,
  type GeminiMatcherGroup,
  type GeminiSettings,
  GeminiHookEventNameSchema,
  GeminiHooksConfigSchema,
  GeminiSettingsSchema,
} from "./gemini.ts";
import {
  mergeHookConfigLayers,
  parseSchemaResult,
} from "./common.ts";

/** One settings layer: optional `hooks` plus other keys allowed (`.loose()`). */
const GeminiHooksSettingsLayerSchema = z
  .object({
    hooks: GeminiHooksConfigSchema.optional(),
  })
  .loose();

/** These are the only events for which the CLI supplies matcher context. */
const geminiMatcherFields: Partial<Record<GeminiHookEventName, string>> = {
  BeforeTool: "tool_name", AfterTool: "tool_name",
  SessionStart: "source", SessionEnd: "reason", PreCompress: "trigger",
};

/**
 * Merge hook matcher groups from multiple `settings.json` layers (later files in the array
 * append after earlier ones per event), matching Codex-style concatenation semantics.
 */
export function mergeGeminiHooksFiles(
  files: unknown[],
):
  | { ok: true; config: GeminiHooksConfig }
  | { ok: false; index: number; error: z.ZodError } {
  // Lazy evaluation: extract options inside function to avoid module-level initialization
  // issues when bundler splits this into separate chunks
  const geminiHookEvents = GeminiHookEventNameSchema.options;
  return mergeHookConfigLayers<
    GeminiHookEventName,
    GeminiMatcherGroup,
    typeof GeminiHooksSettingsLayerSchema
  >({
    files,
    schema: GeminiHooksSettingsLayerSchema,
    events: geminiHookEvents,
    getHooks: (layer) => layer.hooks,
  });
}

/**
 * Whether `matcher` matches `subject` for this event: wildcards when omitted, `""`, or `"*"`; regex
 * test for tool events; otherwise exact string equality (Gemini CLI hooks docs).
 */
export function geminiMatcherMatches(
  event: GeminiHookEventName,
  matcher: string | undefined,
  subject: string,
): boolean {
  const pattern = matcher?.trim();
  const field = geminiMatcherFields[event];
  if (!pattern || pattern === "*" || !field || !subject) return true;
  if (field === "tool_name") {
    try {
      return new RegExp(pattern).test(subject);
    } catch {
      return pattern === subject;
    }
  }
  return pattern === subject;
}

/** Command handlers that would run for this event and subject, in merge order then group order. */
export function resolveMatchingGeminiHandlers(
  config: GeminiHooksConfig,
  event: GeminiHookEventName,
  subject: string,
): GeminiCommandHookHandler[] {
  return resolveMatchingGeminiHandlerGroups(config, event, subject).flatMap(group => group.handlers);
}

/** Resolve handlers from merged config + parsed stdin payload. */
export function resolveMatchingGeminiHandlersFromInput(
  config: GeminiHooksConfig,
  input: GeminiHookEventInput,
): GeminiCommandHookHandler[] {
  const event = GeminiHookEventNameSchema.safeParse(input.hook_event_name);
  if (!event.success) return [];
  const field = geminiMatcherFields[event.data];
  const subject = field && input[field];
  return resolveMatchingGeminiHandlers(config, event.data, typeof subject === "string" ? subject : "");
}

/** Effective timeout in milliseconds (Gemini default runtime: 60000). */
export function effectiveGeminiHandlerTimeoutMs(
  handler: Pick<GeminiCommandHookHandler, "timeout">,
): number {
  return handler.timeout ?? 60_000;
}

// ---------------------------------------------------------------------------
// Sequential-aware resolution
// ---------------------------------------------------------------------------

/** A source group with the effective execution mode for the entire event. */
export type GeminiResolvedHandlerGroup = {
  sequential: boolean;
  handlers: GeminiCommandHookHandler[];
};

/**
 * Preserve source order, keep the first entry for each name/command key, and
 * apply the sequential mode of any retained entry to every group in the plan.
 */
export function resolveMatchingGeminiHandlerGroups(
  config: GeminiHooksConfig,
  event: GeminiHookEventName,
  subject: string,
): GeminiResolvedHandlerGroup[] {
  const retained: GeminiCommandHookHandler[][] = [];
  const seen = new Set<string>();
  let sequential = false;
  for (const group of config[event] ?? []) {
    if (!geminiMatcherMatches(event, group.matcher, subject)) continue;
    const handlers = group.hooks.filter(handler => {
      const key = `${handler.name ?? ""}:${handler.command}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (handlers.length) {
      retained.push(handlers);
      if (group.sequential) sequential = true;
    }
  }
  return retained.map(handlers => ({ handlers, sequential }));
}

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

/** Validate a complete Gemini `settings.json` file. Returns typed settings or Zod error. */
export function parseGeminiSettings(json: unknown):
  | { ok: true; settings: GeminiSettings }
  | { ok: false; error: z.ZodError } {
  return parseSchemaResult(GeminiSettingsSchema, json, "settings");
}
