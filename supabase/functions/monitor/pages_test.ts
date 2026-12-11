import { assertEquals } from "jsr:@std/assert@1";
import { MAX_SINGLE, notifications, type Page } from "./pages.ts";

Deno.test("a few pages each get their own notification", () => {
  const pages: Page[] = [
    { key: "ingest_fast_stale", kind: "open", summary: "The fast ingest last finished 42 min ago" },
    { key: "test", kind: "resolved", summary: "Test page" },
  ];
  assertEquals(notifications(pages), [
    { title: "Breach: ingest_fast_stale", body: "The fast ingest last finished 42 min ago", url: "/", tag: "monitor:ingest_fast_stale" },
    { title: "Resolved: test", body: "Test page", url: "/", tag: "monitor:test" },
  ]);
});

Deno.test("a burst becomes one summary", () => {
  const pages: Page[] = Array.from({ length: MAX_SINGLE + 1 }, (_, i) => ({
    key: `edge_heartbeat:lane${i}`,
    kind: i === 0 ? "resolved" : "open",
    summary: "x",
  }));
  const [n, ...rest] = notifications(pages);
  assertEquals(rest, []);
  assertEquals(n.title, `${MAX_SINGLE} monitors breached, 1 resolved`);
  assertEquals(n.tag, "monitor:batch");
});

Deno.test("no pages, no notifications", () => {
  assertEquals(notifications([]), []);
});
