// Intent: a production build must finish when Supabase does not answer. A hung database made
// `next build` give up on /login, /, /blog and /sitemap.xml after three 60 s attempts each,
// so no push to main could deploy. During the build, a public read must give up and return an
// error, which those pages already render as their fallback (the counts line is left out).
import net from "node:net";
import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { countActiveJobs } from "@/lib/data/jobs";
import { BUILD_READ_TIMEOUT_MS, createPublicClient } from "@/lib/supabase/server";

// Accepts the connection and never answers, as Supabase's gateway did while Postgres hung.
let server: net.Server;
const sockets = new Set<net.Socket>();
let requestArrived: Promise<void>;

beforeEach(async () => {
  let arrived!: () => void;
  requestArrived = new Promise((resolve) => (arrived = resolve));
  server = net.createServer((socket) => {
    sockets.add(socket);
    socket.once("data", () => arrived());
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as net.AddressInfo;
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", `http://127.0.0.1:${port}`);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_build");
  vi.stubEnv("NEXT_PHASE", PHASE_PRODUCTION_BUILD);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
});

afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  for (const socket of sockets) socket.destroy();
  sockets.clear();
  await new Promise((resolve) => server.close(resolve));
});

it("gives up on a Supabase that never answers during next build, so the sign-in page renders without counts", async () => {
  let settled = false;
  const read = countActiveJobs(createPublicClient()).then((result) => {
    settled = true;
    return result;
  });
  await requestArrived;

  await vi.advanceTimersByTimeAsync(BUILD_READ_TIMEOUT_MS - 1);
  expect(settled).toBe(false);

  await vi.advanceTimersByTimeAsync(1);
  const { count, error } = await read;
  expect(count).toBeNull();
  expect(error?.message).toMatch(/^AbortError/);
});
