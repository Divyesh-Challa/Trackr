// Port of the URL, description, pay and enrichment cases in ingest/tests/test_parsing.py.

import { assert, assertEquals, assertFalse } from "jsr:@std/assert@1";
import { applyDetail, detailApiUrl, parseDetail } from "./enrich.ts";
import { canonicalKey, cleanUrl, domainFromUrl, htmlToMarkdown, parseStatedPay } from "./normalize.ts";

for (
  const [url, key] of [
    ["https://boards.greenhouse.io/acme/jobs/4012345?gh_src=x", "greenhouse:4012345"],
    ["https://job-boards.greenhouse.io/acme/jobs/4012345", "greenhouse:4012345"],
    ["https://acme.com/careers?gh_jid=4012345", "greenhouse:4012345"],
    ["https://jobs.lever.co/acme/3B66F322-55eb-4c4b-9b36-028dfcdd85e9/apply", "lever:3b66f322-55eb-4c4b-9b36-028dfcdd85e9"],
    ["https://jobs.ashbyhq.com/cohere/7133d205-5421-4336-a8e2-6037b5f55073/application", "ashby:7133d205-5421-4336-a8e2-6037b5f55073"],
    ["https://rbc.wd3.myworkdayjobs.com/rbcglobal1/job/TORONTO/Developer_R-0000187114?utm_source=Simplify", "workday:rbc:r-0000187114"],
    ["https://jobs.smartrecruiters.com/Ubisoft2/744000158126459-modeler", "smartrecruiters:744000158126459"],
    ["https://careers.amd.com/jobs/90301?utm_source=Simplify&ref=Simplify", "careers.amd.com/jobs/90301"],
  ]
) {
  Deno.test(`canonical key: ${url}`, () => assertEquals(canonicalKey(url), key));
}

Deno.test("clean url strips tracking only", () => {
  assertEquals(cleanUrl("https://x.com/jobs/1?utm_source=Simplify&ref=Simplify&id=7"), "https://x.com/jobs/1?id=7");
});

Deno.test("url encoding follows urllib (quote_plus, sorted kept params)", () => {
  assertEquals(cleanUrl("https://x.com/p?a=b c&q=%E2%9C%93&t=~*"), "https://x.com/p?a=b+c&q=%E2%9C%93&t=~%2A");
  assertEquals(canonicalKey("https://x.com/p/apply?z=1&a=2&utm_medium=x"), "x.com/p?a=2&z=1");
  assertEquals(canonicalKey("https://www.x.com/jobs/1/"), "x.com/jobs/1");
});

Deno.test("html to markdown handles escaped greenhouse html", () => {
  const md = htmlToMarkdown("&lt;h2&gt;About&lt;/h2&gt;&lt;p&gt;We build things for Canadian students every day.&lt;/p&gt;")!;
  assert(md.startsWith("## About") && md.includes("Canadian students"));
  assertEquals(htmlToMarkdown("<p>short</p>"), null);
});

Deno.test("html to markdown matches markdownify on common shapes", () => {
  const html = "<h3>What you'll do</h3><ul><li>Build <b>fast</b> things_with_underscores</li><li>Ship *often*" +
    "<ul><li>nested</li></ul></li></ul><p>Apply at <a href=\"https://x.com/a_b\">https://x.com/a_b</a> or " +
    "<a href=\"https://x.com\" title=\"Home\">our site</a>.<br>Thanks&nbsp;all &amp; welcome!</p>" +
    "<ol start=\"3\"><li>one</li><li>two</li></ol><pre>a\n  b</pre><script>var x = 1;</script>";
  assertEquals(
    htmlToMarkdown(html),
    "### What you'll do\n\n- Build **fast** things\\_with\\_underscores\n- Ship \\*often\\*\n  - nested\n\n" +
      "Apply at <https://x.com/a_b> or [our site](https://x.com \"Home\").  \nThanks all & welcome!\n\n" +
      "3. one\n4. two\n\n```\na\n  b\n```\n\nvar x = 1;",
  );
});

for (
  const [text, expected] of [
    ["The pay range is $28 - $35 CAD per hour.", [28, 35, "CAD", "hour"]],
    ["Salary: CA$52,000 – CA$68,000 per year", [52000, 68000, "CAD", "year"]],
    ["$90k-$110k/yr USD", [90000, 110000, "USD", "year"]],
    ["$3,600 - $4,500 per month", [3600, 4500, "CAD", "month"]],
    ["**Pay range:**\n\n$54,600.00 - $103,350.00\n\nThe above pay scale", [54600, 103350, "CAD", "year"]],
    ["**Salary:** $61,000 - $67,000 USD\n\nWant to start", [61000, 67000, "USD", "year"]],
    ["A reasonable estimate of the pay range for this position is $26 - $28.5.", [26, 28, "CAD", "hour"]],
    ["**Pay Details:** $23-$30 CAD hourly", [23, 30, "CAD", "hour"]],
    ["pay range for this position is $26 - $28.5 CAD per/hr.", [26, 28, "CAD", "hour"]],
    ["compensation range is between $4,000 to $5,000 CAD monthly.", [4000, 5000, "CAD", "month"]],
  ] as [string, (string | number)[]][]
) {
  Deno.test(`stated pay: ${text.slice(0, 40)}`, () => {
    const s = parseStatedPay(text)!;
    assertEquals([s.min, s.max, s.currency, s.period], [...expected]);
  });
}

for (
  const text of [
    "We raised $20 - $30 million in 2025.", "401k matching", "Founded 2019 - 2020 per year", null,
    "Our customers save $40 - $60 on every order.", // no pay word before it
    "The pay range is $4,000 - $5,000.", // monthly or not? never inferred
  ]
) {
  Deno.test(`no pay when not stated: ${text}`, () => assertEquals(parseStatedPay(text), null));
}

for (
  const [url, domain] of [
    ["https://careers.qualcomm.com/careers/job/1", "qualcomm.com"],
    ["https://www.google.com/about/careers/applications/jobs/results/1", "google.com"],
    ["https://rbc.wd3.myworkdayjobs.com/RBCGLOBAL1/job/1", "rbc.com"],
    ["https://jobs.example.co.uk/1", "example.co.uk"],
    ["https://job-boards.greenhouse.io/acme/jobs/1", null],
    ["https://qualcomm.eightfold.ai/careers?pid=1", null],
    ["https://jobs.lever.co/acme/1", null],
    ["not a url", null],
  ] as const
) {
  Deno.test(`domain from url: ${url}`, () => assertEquals(domainFromUrl(url), domain));
}

// --- description enrichment ---

for (
  const [url, api] of [
    ["https://clio.wd3.myworkdayjobs.com/en-US/ClioCareerSite/job/Toronto/Software-Developer--Co-op_REQ-1577",
      "https://clio.wd3.myworkdayjobs.com/wday/cxs/clio/ClioCareerSite/job/Toronto/Software-Developer--Co-op_REQ-1577"],
    ["https://marvell.wd1.myworkdayjobs.com/MarvellCareers/job/Ottawa-Canada/Intern_2604525",
      "https://marvell.wd1.myworkdayjobs.com/wday/cxs/marvell/MarvellCareers/job/Ottawa-Canada/Intern_2604525"],
    ["https://qualcomm.eightfold.ai/careers/job/446721829439",
      "https://qualcomm.eightfold.ai/api/apply/v2/jobs/446721829439?domain=qualcomm.com"],
    ["https://careers.qualcomm.com/careers/job/446721829439",
      "https://qualcomm.eightfold.ai/api/apply/v2/jobs/446721829439?domain=qualcomm.com"],
    ["https://careers.amd.com/jobs/90301", null],
    ["https://acme.wd3.myworkdayjobs.com/en-US/careers", null],
  ] as const
) {
  Deno.test(`detail api url: ${url}`, () => assertEquals(detailApiUrl(url), api));
}

Deno.test("eightfold custom domain dedupes", () => {
  assertEquals(canonicalKey("https://careers.qualcomm.com/careers/job/446721829439"), "eightfold:446721829439");
  assertEquals(canonicalKey("https://qualcomm.eightfold.ai/careers/job/446721829439?utm_source=x"), "eightfold:446721829439");
});

Deno.test("apply detail fills description and derived fields", () => {
  const record: Record<string, unknown> = {
    title: "Software Developer Intern", description_md: null, salary_source: null, posted_at: null,
    job_type: "internship", citizenship_required: false, clearance_required: false, min_gpa: null,
  };
  const [html, posted] = parseDetail({
    jobPostingInfo: {
      jobDescription: "<p>This is a 4-month co-op. Pay: $30 - $40 per hour. Must be a Canadian citizen.</p>",
      startDate: "2026-11-13",
    },
  });
  assert(applyDetail(record, html, posted));
  assert((record.description_md as string).startsWith("This is a 4-month co-op"));
  assertEquals(record.job_type, "coop");
  assert(record.salary_source === "posted" && record.salary_min === 30);
  assert((record.posted_at as string).startsWith("2026-11-13"));
  assertFalse(applyDetail({ ...record, description_md: null }, null, null));
});

Deno.test("eightfold detail reads t_create as UTC", () => {
  const [html, posted] = parseDetail({ job_description: "<p>x</p>", t_create: 1793150868 });
  assertEquals(html, "<p>x</p>");
  assertEquals(posted && `${posted.y}-${posted.mo}-${posted.d}`, "2026-10-28");
});
