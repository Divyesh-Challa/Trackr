import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { ApiError, FinishReason, GoogleGenAI, ThinkingLevel } from "@google/genai";
import { z } from "zod";
import { createClient } from "./supabase/server";
import { createAdminClient } from "./supabase/admin";

type Provider = "anthropic" | "gemini";

// USD per million tokens (input, output) for cost logging and the daily budget breaker.
// Gemini's figure is its paid-tier price; free-tier calls are logged at it too, so the
// budget breaker behaves the same once billing is on.
const MODELS: Record<Provider, { model: string; price: { input: number; output: number } }> = {
  anthropic: { model: "claude-sonnet-5-5", price: { input: 2, output: 10 } },
  gemini: { model: process.env.GEMINI_MODEL ?? "gemini-3.6-flash", price: { input: 0.5, output: 3 } },
};

// A second stable Gemini model for when the first answers 503 (overload is per model). If the
// configured model is already this one, the previous stable Flash takes its place.
const GEMINI_FALLBACK_MODEL = "gemini-3.8-flash";
const GEMINI_FALLBACK_ALTERNATE = "gemini-3.6-flash";
function geminiFallbackModel(): string {
  return MODELS.gemini.model === GEMINI_FALLBACK_MODEL ? GEMINI_FALLBACK_ALTERNATE : GEMINI_FALLBACK_MODEL;
}

export type AiFeature =
  | "tailor" | "cover_letter" | "interview_question" | "interview_feedback" | "job_match" | "job_question" | "assistant"
  | "resume_parse" | "screener_answers" | "practice_feedback";

/** Monthly calls included with Pro, per feature. */
export const MONTHLY_LIMITS: Record<AiFeature, number> = {
  tailor: 30,
  cover_letter: 30,
  interview_question: 150,
  interview_feedback: 150,
  job_match: 300,
  job_question: 300,
  assistant: 300,
  resume_parse: 10,
  screener_answers: 30,
  practice_feedback: 150,
};

/**
 * Monthly calls for free accounts: a taste of Pro (one full apply kit and a few Scout messages).
 * A 0 makes the tool Pro-only. resume_parse is free because onboarding can't depend on a plan.
 */
export const FREE_MONTHLY_LIMITS: Record<AiFeature, number> = {
  tailor: 1,
  cover_letter: 1,
  interview_question: 0,
  interview_feedback: 0,
  job_match: 0,
  job_question: 0,
  assistant: 5,
  resume_parse: 5,
  screener_answers: 1,
  practice_feedback: 3,
};

/**
 * AI_FREE_TIER=1 means the model runs on a provider's free tier, so the UI says the provider
 * may use what's sent. It no longer changes who may use AI; FREE_MONTHLY_LIMITS does that.
 */
export function aiFreeTier(): boolean {
  return process.env.AI_FREE_TIER === "1";
}

export function monthlyLimits(pro: boolean): Record<AiFeature, number> {
  return pro ? MONTHLY_LIMITS : FREE_MONTHLY_LIMITS;
}

const DAILY_BUDGET_USD = Number(process.env.AI_DAILY_BUDGET_USD ?? 5);

// Gemini is opt-in (AI_PROVIDER=gemini). On its free tier Google may use prompts to improve
// its products; set AI_FREE_TIER=1 alongside it so users are told before they send anything.
// The value is compared case-insensitively: a hosting dashboard value of GEMINI otherwise falls
// through to the Anthropic branch and, with no Anthropic key, switches every AI tool off.
function provider(): Provider | null {
  if (process.env.AI_PROVIDER?.trim().toLowerCase() === "gemini") return process.env.GEMINI_API_KEY ? "gemini" : null;
  return process.env.ANTHROPIC_API_KEY ? "anthropic" : null;
}

// Usage is logged with the service role (users can't write their own usage rows).
export function aiConfigured(): boolean {
  return Boolean(provider() && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export type AiResult<T> = { ok: true; data: T } | { ok: false; error: string; code?: "not_pro" | "quota" | "budget" | "off" };

/** A file sent alongside the prompt, base64-encoded. */
export type AiFile = { mimeType: "application/pdf"; data: string };

type CallOptions<S extends z.ZodType> = {
  system: string;
  prompt: string;
  files: AiFile[];
  schema: S;
  effort: "low" | "medium" | "high";
  maxTokens: number;
};

/** What one model call produced, whichever provider ran it. */
type ModelReply<T> = {
  model: string;
  inputTokens: number;
  outputTokens: number;
  outcome: { kind: "ok"; data: T } | { kind: "refusal" } | { kind: "cut_off" } | { kind: "bad_shape" };
};

class BusyError extends Error {
  constructor(readonly httpStatus = 429) {
    super("AI busy");
  }
}
class ServiceError extends Error {
  constructor(readonly status: number) {
    super(`AI service error ${status}`);
  }
}

let anthropic: Anthropic | null = null;

async function callAnthropic<S extends z.ZodType>(o: CallOptions<S>): Promise<ModelReply<z.infer<S>>> {
  anthropic ??= new Anthropic();
  try {
    const response = await anthropic.beta.messages.parse({
      model: MODELS.anthropic.model,
      max_tokens: o.maxTokens,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: o.effort, format: betaZodOutputFormat(o.schema) },
      system: o.system,
      messages: [
        {
          role: "user",
          content: [
            ...o.files.map((f) => ({ type: "document" as const, source: { type: "base64" as const, media_type: f.mimeType, data: f.data } })),
            { type: "text" as const, text: o.prompt },
          ],
        },
      ],
    });
    const { input_tokens, output_tokens } = response.usage;
    const reply = { model: response.model, inputTokens: input_tokens, outputTokens: output_tokens };
    if (response.stop_reason === "refusal") return { ...reply, outcome: { kind: "refusal" } };
    if (response.stop_reason === "max_tokens" || !response.parsed_output) return { ...reply, outcome: { kind: "cut_off" } };
    return { ...reply, outcome: { kind: "ok", data: response.parsed_output as z.infer<S> } };
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) throw new BusyError();
    if (err instanceof Anthropic.APIError) throw new ServiceError(err.status ?? 500);
    throw err;
  }
}

let gemini: GoogleGenAI | null = null;
const GEMINI_THINKING = { low: ThinkingLevel.LOW, medium: ThinkingLevel.MEDIUM, high: ThinkingLevel.HIGH };
const GEMINI_BLOCKED = new Set<string>([
  FinishReason.SAFETY,
  FinishReason.RECITATION,
  FinishReason.BLOCKLIST,
  FinishReason.PROHIBITED_CONTENT,
  FinishReason.SPII,
]);

/** Google's error status word (such as UNAVAILABLE) from an ApiError, whose message is the response body. */
function geminiErrorStatus(err: ApiError): string | undefined {
  try {
    const status = (JSON.parse(err.message) as { error?: { status?: unknown } }).error?.status;
    return typeof status === "string" ? status : undefined;
  } catch {
    return undefined;
  }
}

async function callGemini<S extends z.ZodType>(o: CallOptions<S>): Promise<ModelReply<z.infer<S>>> {
  try {
    return await callGeminiModel(MODELS.gemini.model, o);
  } catch (err) {
    if (!(err instanceof BusyError) || err.httpStatus !== 503) throw err;
    return await callGeminiModel(geminiFallbackModel(), o);
  }
}

async function callGeminiModel<S extends z.ZodType>(model: string, o: CallOptions<S>): Promise<ModelReply<z.infer<S>>> {
  // The SDK's default is five retries with up to 60s waits, which outlasts a server action.
  gemini ??= new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: { timeout: 90_000, retryOptions: { attempts: 2, maxDelay: 5 } },
  });
  try {
    const response = await gemini.models.generateContent({
      model,
      contents: [{ role: "user", parts: [...o.files.map((f) => ({ inlineData: f })), { text: o.prompt }] }],
      config: {
        systemInstruction: o.system,
        responseMimeType: "application/json",
        responseJsonSchema: z.toJSONSchema(o.schema),
        maxOutputTokens: o.maxTokens,
        thinkingConfig: { thinkingLevel: GEMINI_THINKING[o.effort] },
      },
    });
    const usage = response.usageMetadata;
    const reply = {
      model: response.modelVersion ?? model,
      inputTokens: usage?.promptTokenCount ?? 0,
      // Thinking tokens are billed as output.
      outputTokens: (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0),
    };
    const finish = response.candidates?.[0]?.finishReason;
    if (response.promptFeedback?.blockReason || (finish && GEMINI_BLOCKED.has(finish))) return { ...reply, outcome: { kind: "refusal" } };
    if (finish === FinishReason.MAX_TOKENS) return { ...reply, outcome: { kind: "cut_off" } };
    // Gemini's schema support is looser than zod's, so validate what comes back.
    let json: unknown;
    try {
      json = JSON.parse(response.text ?? "");
    } catch {
      return { ...reply, outcome: { kind: "bad_shape" } };
    }
    const parsed = o.schema.safeParse(json);
    return { ...reply, outcome: parsed.success ? { kind: "ok", data: parsed.data } : { kind: "bad_shape" } };
  } catch (err) {
    if (err instanceof ApiError) {
      // Status codes only: the body can echo the request, so it is never logged.
      console.error("Gemini call failed", { model, httpStatus: err.status, errorStatus: geminiErrorStatus(err) });
      if (err.status === 429 || err.status === 503) throw new BusyError(err.status);
      throw new ServiceError(err.status);
    }
    throw err;
  }
}

/**
 * One structured model call for the signed-in user: checks plan and quota first, records
 * usage after. Never falls back to canned text; failures come back as honest errors.
 */
export async function runStructured<S extends z.ZodType>(opts: {
  feature: AiFeature;
  system: string;
  prompt: string;
  schema: S;
  files?: AiFile[];
  effort?: "low" | "medium" | "high";
  maxTokens?: number;
}): Promise<AiResult<z.infer<S>>> {
  const which = provider();
  if (!which || !aiConfigured()) return { ok: false, code: "off", error: "AI tools aren't switched on yet." };

  const supabase = await createClient();
  const admin = createAdminClient()!;
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, code: "not_pro", error: "Sign in first." };
  const pro = Boolean((await supabase.rpc("am_i_pro")).data);
  const { data: status, error: checkError } = await supabase.rpc("ai_check", {
    p_feature: opts.feature,
    p_monthly_limit: monthlyLimits(pro)[opts.feature],
    p_daily_budget_usd: DAILY_BUDGET_USD,
    p_require_pro: FREE_MONTHLY_LIMITS[opts.feature] === 0,
  });
  if (checkError) return { ok: false, error: "Couldn't check your AI allowance. Try again." };
  if (status === "not_pro") return { ok: false, code: "not_pro", error: "AI tools are part of Pro." };
  if (status === "quota") return { ok: false, code: "quota", error: "You've used this month's allowance for this tool. It resets on the 1st." };
  if (status === "budget") return { ok: false, code: "budget", error: "AI tools are busy right now. Please try again tomorrow." };

  const call = { system: opts.system, prompt: opts.prompt, files: opts.files ?? [], schema: opts.schema, effort: opts.effort ?? "medium", maxTokens: opts.maxTokens ?? 8000 };
  let reply: ModelReply<z.infer<S>>;
  try {
    reply = which === "gemini" ? await callGemini(call) : await callAnthropic(call);
  } catch (err) {
    if (err instanceof BusyError) return { ok: false, error: "AI tools are busy. Try again in a minute." };
    if (err instanceof ServiceError) return { ok: false, error: `The AI service returned an error (${err.status}). Try again.` };
    // Network failures and timeouts: report them instead of crashing the page.
    console.error("AI request failed", err);
    return { ok: false, error: "The AI request failed. Try again." };
  }

  const { price } = MODELS[which];
  const cost = (reply.inputTokens * price.input + reply.outputTokens * price.output) / 1_000_000;
  await admin.rpc("ai_record", {
    p_user: auth.user.id,
    p_feature: opts.feature,
    p_model: reply.model,
    p_input_tokens: reply.inputTokens,
    p_output_tokens: reply.outputTokens,
    p_cost_usd: Number(cost.toFixed(5)),
  });

  switch (reply.outcome.kind) {
    case "ok":
      return { ok: true, data: reply.outcome.data };
    case "refusal":
      return { ok: false, error: "The AI couldn't help with this one. Try rephrasing or editing the job description." };
    case "cut_off":
      return { ok: false, error: "The AI's answer was cut off. Please try again." };
    case "bad_shape":
      return { ok: false, error: "The AI's answer came back garbled. Please try again." };
  }
}
