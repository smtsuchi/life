import "server-only";
import Anthropic from "@anthropic-ai/sdk";

export const MODEL = "claude-opus-5-5";

let client: Anthropic | null = null;
/** Uses ANTHROPIC_API_KEY in prod; locally the SDK also picks up an `ant auth login` profile. */
export const claude = (): Anthropic => (client ??= new Anthropic());

/** Shared request options: Opus 5.5, low effort (extraction, not reasoning), server-side refusal fallback. */
export const baseParams = {
  model: MODEL,
  max_tokens: 16000,
  output_config: { effort: "low" as const },
  betas: ["server-side-fallback-2026-07-01"],
  fallbacks: "default" as const,
};

export class AiRefusal extends Error {}
