import { describe, expect, it } from "vitest";
import { completeSignIn, type SignInDb } from "@/lib/auth/complete-sign-in";

// Intent: Google ID-token and email-code sign-ins never reach /auth/callback, so one shared function
// must claim the invite, record the signup source and send first-timers to setup (TRL-94 sign-in part).
function fakeDb(onboardedAt: string | null) {
  const calls: { fn: string; args: Record<string, string> }[] = [];
  const db = {
    rpc: async (fn: string, args: Record<string, string>) => { calls.push({ fn, args }); return {}; },
    from: () => ({ select: () => ({ maybeSingle: async () => ({ data: { onboarded_at: onboardedAt } }) }) }),
  } as unknown as SignInDb;
  return { db, calls };
}
const cookies = (jar: Record<string, string>) => (n: string) => jar[n];

describe("completeSignIn", () => {
  it("claims the invite code, records the source from the cookie and sends a first sign-in to onboarding", async () => {
    const { db, calls } = fakeDb(null);
    const r = await completeSignIn(db, cookies({ trackr_ref: "ABC123", trackr_src: "s=linkedin&m=social&c=fall&r=linkedin.com&p=%2Fguide" }), "/board");
    expect(calls).toEqual([
      { fn: "claim_referral", args: { p_code: "ABC123" } },
      { fn: "record_signup_source", args: { p_source: "linkedin", p_medium: "social", p_campaign: "fall", p_referrer: "linkedin.com", p_landing: "/guide" } },
    ]);
    expect(r).toEqual({ redirect: "/onboarding?next=%2Fboard", clearCookies: ["trackr_ref", "trackr_src"] });
  });

  it("sends an onboarded person straight to next and touches no cookies it did not use", async () => {
    const { db, calls } = fakeDb("2026-12-01T00:00:00Z");
    const r = await completeSignIn(db, cookies({}), "/board");
    expect(calls).toEqual([]);
    expect(r).toEqual({ redirect: "/board", clearCookies: [] });
  });

  it("replaces an off-site next with /home", async () => {
    const { db } = fakeDb("2026-12-01T00:00:00Z");
    expect((await completeSignIn(db, cookies({}), "https://evil.example")).redirect).toBe("/home");
    expect((await completeSignIn(db, cookies({}), "//evil.example")).redirect).toBe("/home");
  });

  it("does not loop a first sign-in that is already headed to onboarding", async () => {
    const { db } = fakeDb(null);
    expect((await completeSignIn(db, cookies({}), "/onboarding?step=2")).redirect).toBe("/onboarding?step=2");
  });
});
