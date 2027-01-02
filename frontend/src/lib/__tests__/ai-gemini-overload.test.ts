import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("server-only", () => ({}));

const { generateContent, ApiError, rpc } = vi.hoisted(() => {
  class ApiError extends Error {
    constructor(readonly status: number, body: unknown) {
      super(JSON.stringify(body));
    }
  }
  return { generateContent: vi.fn(), ApiError, rpc: vi.fn() };
});

vi.mock("@google/genai", () => ({
  ApiError,
  FinishReason: { SAFETY: "SAFETY", RECITATION: "RECITATION", BLOCKLIST: "BLOCKLIST", PROHIBITED_CONTENT: "PROHIBITED_CONTENT", SPII: "SPII", MAX_TOKENS: "MAX_TOKENS" },
  ThinkingLevel: { LOW: "LOW", MEDIUM: "MEDIUM", HIGH: "HIGH" },
  GoogleGenAI: class {
    models = { generateContent };
  },
}));
vi.mock("@anthropic-ai/sdk", () => ({ default: class {} }));
vi.mock("@anthropic-ai/sdk/helpers/beta/zod", () => ({ betaZodOutputFormat: () => ({}) }));
vi.mock("../supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "user-1" } } }) },
    rpc: async (name: string) => ({ data: name === "ai_check" ? "ok" : false, error: null }),
  }),
}));
vi.mock("../supabase/admin", () => ({ createAdminClient: () => ({ rpc }) }));

import { runStructured } from "../ai";

// Intent (TRL-129): a Gemini 503 is retried once on a second stable model, a 429 is busy with no fallback,
// and a failed call logs the HTTP status and error status without prompt text.
const busy503 = () => new ApiError(503, { error: { code: 503, status: "UNAVAILABLE", message: "The model is overloaded. SECRET-PROMPT-ECHO" } });
const busy429 = () => new ApiError(429, { error: { code: 429, status: "RESOURCE_EXHAUSTED", message: "quota" } });
const answer = (modelVersion: string) => ({
  modelVersion,
  usageMetadata: { promptTokenCount: 594, candidatesTokenCount: 205 },
  candidates: [{ finishReason: "STOP" }],
  text: '{"name":"Ada Lovelace"}',
});
const run = () => runStructured({ feature: "resume_parse", system: "s", prompt: "SECRET-PROMPT", schema: z.object({ name: z.string() }) });

describe("Gemini overload", () => {
  let errors: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    vi.stubEnv("AI_PROVIDER", "gemini");
    vi.stubEnv("GEMINI_API_KEY", "AIzaSy-test-key-value");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-key");
    generateContent.mockReset();
    rpc.mockReset();
    errors = vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    errors.mockRestore();
  });

  it("retries a 503 once on gemini-3.8-flash and records that model in ai_usage", async () => {
    generateContent.mockRejectedValueOnce(busy503()).mockResolvedValueOnce(answer("gemini-3.8-flash"));

    const result = await run();

    expect(result).toEqual({ ok: true, data: { name: "Ada Lovelace" } });
    expect(generateContent.mock.calls.map(([c]) => c.model)).toEqual(["gemini-3.6-flash", "gemini-3.8-flash"]);
    expect(rpc).toHaveBeenCalledWith("ai_record", expect.objectContaining({ p_model: "gemini-3.8-flash", p_input_tokens: 594, p_output_tokens: 205 }));
  });

  it("answers busy after a second 503 and records no usage", async () => {
    generateContent.mockRejectedValue(busy503());

    const result = await run();

    expect(result).toEqual({ ok: false, error: "AI tools are busy. Try again in a minute." });
    expect(generateContent).toHaveBeenCalledTimes(2);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("keeps a 429 as busy with no second model", async () => {
    generateContent.mockRejectedValue(busy429());

    const result = await run();

    expect(result).toEqual({ ok: false, error: "AI tools are busy. Try again in a minute." });
    expect(generateContent).toHaveBeenCalledTimes(1);
  });

  it("logs the HTTP status and error status of each failed call, never the prompt or key", async () => {
    generateContent.mockRejectedValueOnce(busy503()).mockRejectedValueOnce(busy429());

    await run();

    expect(errors.mock.calls).toEqual([
      ["Gemini call failed", { model: "gemini-3.6-flash", httpStatus: 503, errorStatus: "UNAVAILABLE" }],
      ["Gemini call failed", { model: "gemini-3.8-flash", httpStatus: 429, errorStatus: "RESOURCE_EXHAUSTED" }],
    ]);
    const logged = JSON.stringify(errors.mock.calls);
    for (const secret of ["SECRET-PROMPT", "AIzaSy-test-key-value"]) expect(logged).not.toContain(secret);
  });
});
