import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { aiConfigured } from "../ai";

// Bug fix: production's AI_PROVIDER was GEMINI in capitals, copied from the hosting dashboard,
// and the AI tools read as switched off for every student.
describe("aiConfigured with the production AI_PROVIDER value", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("reports the AI tools as on when AI_PROVIDER is GEMINI, a Gemini key and the service key are set, and no Anthropic key is", () => {
    vi.stubEnv("AI_PROVIDER", "GEMINI");
    vi.stubEnv("GEMINI_API_KEY", "AIzaSyD-example-gemini-key");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "sb_secret_example_service_key");
    vi.stubEnv("ANTHROPIC_API_KEY", "");

    expect(aiConfigured()).toBe(true);
  });
});
