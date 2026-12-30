// Intent (TRL-142 part email-sender): the digest sends through the EMAIL binding with EMAIL_FROM, and without
// that config it claims no user's digest.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));

const { mockCreateAdminClient, mockEmailSend, mockRpc } = vi.hoisted(() => ({
  mockCreateAdminClient: vi.fn(),
  mockEmailSend: vi.fn(),
  mockRpc: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mockCreateAdminClient }));
vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: () => ({ env: { EMAIL: { send: mockEmailSend } } }) }));

import { POST } from "../route";

const CRON_SECRET = "cron-secret-for-digest-test";

const request = (secret = CRON_SECRET) =>
  new Request("http://localhost:3000/api/cron/digest", {
    method: "POST",
    headers: { authorization: `Bearer ${secret}` },
  }) as unknown as NextRequest;

const rows = [
  { user_id: "u1", email: "ada@uwaterloo.ca", full_name: "Ada Lovelace", jobs: [{ id: "j1", title: "SWE Intern", company: "Shopify", place: "Ottawa, ON" }] },
  { user_id: "u2", email: "grace@ubc.ca", full_name: "Grace Hopper", jobs: [{ id: "j2", title: "Data Intern", company: "Wealthsimple", place: "Toronto, ON" }] },
];

describe("POST /api/cron/digest", () => {
  const origEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CRON_SECRET = CRON_SECRET;
    process.env.EMAIL_FROM = "Trackr <hello@trackr.example>";
    mockRpc.mockResolvedValue({ data: rows, error: null });
    mockCreateAdminClient.mockReturnValue({ rpc: mockRpc });
    mockEmailSend.mockResolvedValue({ messageId: "msg_1" });
  });

  afterEach(() => {
    process.env = { ...origEnv };
  });

  it("sends one email per user from EMAIL_FROM with a one-click unsubscribe header", async () => {
    const res = await POST(request());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ users: 2, sent: 2, failures: [] });
    expect(mockEmailSend).toHaveBeenCalledTimes(2);
    const first = mockEmailSend.mock.calls[0][0];
    expect(first.from).toBe("Trackr <hello@trackr.example>");
    expect(first.to).toBe("ada@uwaterloo.ca");
    expect(first.subject).toBe("New on Trackr: SWE Intern at Shopify");
    expect(first.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(first.headers["List-Unsubscribe"]).toContain("/api/digest/unsubscribe?u=u1&t=");
  });

  it("answers 503 and claims no digest when EMAIL_FROM is unset", async () => {
    delete process.env.EMAIL_FROM;
    const res = await POST(request());
    expect(res.status).toBe(503);
    expect(mockRpc).not.toHaveBeenCalled();
    expect(mockEmailSend).not.toHaveBeenCalled();
  });

  it("answers 401 to a wrong secret", async () => {
    const res = await POST(request("wrong"));
    expect(res.status).toBe(401);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("answers 502 listing each refused send while the others still go out", async () => {
    mockEmailSend.mockRejectedValueOnce(new Error("E_RATE_LIMIT_EXCEEDED: daily sending limit reached"));
    const res = await POST(request());
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ users: 2, sent: 1, failures: ["E_RATE_LIMIT_EXCEEDED: daily sending limit reached"] });
  });
});
