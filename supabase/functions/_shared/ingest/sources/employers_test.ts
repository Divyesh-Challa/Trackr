import { assert, assertEquals, assertRejects } from "jsr:@std/assert@1";
import { detailApiUrl } from "../enrich.ts";
import { type HttpClient, HOST_PACING, paceKey } from "../http.ts";
import { canonicalKey, domainFromUrl, PHENOM_HOSTS, SUCCESSFACTORS_HOSTS } from "../normalize.ts";
import {
  decodeEntities, employerBoard, loadEmployerSources, parseSuccessFactorsFeed, phenom, PHENOM_MAX_REQUESTS, phenomJobUrl,
  phenomPathLocale, phenomQueries, sfLocation, successfactors,
} from "./employers.ts";
import { workdayJobUrl } from "./workday.ts";

const SCOTIA = employerBoard({ name: "Scotiabank", domain: "scotiabank.com", system: "successfactors", host: "jobs.scotiabank.com" });
const BELL = employerBoard({ name: "Bell", domain: "bell.ca", system: "phenom", host: "jobs.bell.ca", lang: "en_ca" });

const item = (title: string, id: string, location: string, extra = "") =>
  `<item><title>${title}</title><description><![CDATA[&lt;p&gt;Hi &amp;amp; bye&lt;/p&gt;${extra}]]></description>` +
  `<link>https://jobs.scotiabank.com/job/Toronto-Student-ON/${id}/</link><guid isPermaLink="false">${id}</guid><g:id>${id}</g:id>` +
  `<g:location>${location}</g:location></item>`;
const feed = (...items: string[]) => `<?xml version="1.0"?><rss xmlns:g="x"><channel><title></title>${items.join("")}</channel></rss>`;

Deno.test("decodeEntities decodes names and numeric references once", () => {
  assertEquals(decodeEntities("A &amp; B &lt;p&gt; &#39;x&#39; &#x41; &unknown; &amp;amp;"), "A & B <p> 'x' A &unknown; &amp;");
});

Deno.test("sfLocation reads the country code and spells Canada out", () => {
  assertEquals(sfLocation("Toronto, ON, CA"), "Toronto, ON, Canada");
  assertEquals(sfLocation("Oshawa, ON, CA, L1H 8W8"), "Oshawa, ON, Canada");
  assertEquals(sfLocation("Ottawa ou Calgary, CA"), "Ottawa ou Calgary, Canada");
  assertEquals(sfLocation("Lima, LIM, PE"), null); // not Prince Edward Island
  assertEquals(sfLocation("Singapore, 01, SG, 048583"), null);
  assertEquals(sfLocation("Remote"), "Remote");
});

Deno.test("the feed parser keeps student titles in Canada, cuts the location from the title and the images from the body", () => {
  const xml = feed(
    item("Summer Student (Bogota, DC, CO)", "601000001", "Bogota, DC, CO"),
    item("Mortgage Specialist (Ajax, ON, CA)", "601000002", "Ajax, ON, CA"),
    item("Software Engineer Intern &amp; Co-op (Toronto, ON, CA, M5H4A6)", "601000003", "Toronto, ON, CA, M5H4A6", "&lt;img src=&quot;data:image/png;base64,AAAA&quot;&gt;"),
    item("Software Engineer Intern &amp; Co-op (Toronto, ON, CA, M5H4A6)", "601000003", "Toronto, ON, CA, M5H4A6"),
  );
  const found = parseSuccessFactorsFeed(xml, SCOTIA);
  assertEquals(found.length, 1);
  const [p] = found;
  assertEquals(p.title, "Software Engineer Intern & Co-op");
  assertEquals(p.locations, ["Toronto, ON, Canada"]);
  assertEquals(p.source, "successfactors");
  assertEquals(p.source_id, "601000003");
  assertEquals(p.company_domain, "scotiabank.com");
  assert(p.description_html?.startsWith("<p>Hi &amp; bye</p>"));
  assert(!p.description_html!.includes("<img"));
});

Deno.test("one SuccessFactors sweep is one request", async () => {
  const gets: string[] = [];
  const client = {
    getText: (url: string, opts?: { timeoutMs?: number }) => {
      gets.push(`${url} ${opts?.timeoutMs}`);
      return Promise.resolve(feed(item("Student Analyst (Toronto, ON, CA)", "601000009", "Toronto, ON, CA")));
    },
  } as unknown as HttpClient;
  assertEquals((await successfactors(client, SCOTIA)).length, 1);
  assertEquals(gets, ["https://jobs.scotiabank.com/sitemap.xml 90000"]);
  await assertRejects(() => successfactors(client, { ...SCOTIA, host: undefined }), Error, "needs a host");
});

Deno.test("Phenom sweeps rotate two terms at a time and cover every term", () => {
  assertEquals(phenomQueries({ sweep: 0 }), ["internship", "co-op"]);
  assertEquals(phenomQueries({ sweep: 1 }), ["student", "new graduate"]);
  assertEquals(phenomQueries({ sweep: 2 }), ["internship", "co-op"]);
  assertEquals(phenomQueries({ queries: [" a ", "a", "b", "c"], maxRequests: 3 }), ["a", "b", "c"]);
});

Deno.test("Phenom page URLs use the posting's own locale and sequence number", () => {
  assertEquals(phenomPathLocale("en_CA"), "ca/en");
  assertEquals(phenomPathLocale("fr_CA"), "ca/fr");
  assertEquals(phenomPathLocale(undefined), "ca/en");
  assertEquals(
    phenomJobUrl("jobs.bell.ca", { title: "Director, Site Origination", locale: "en_CA", jobSeqNo: "BECACA432025EXTERNALENCA" }),
    "https://jobs.bell.ca/ca/en/job/BECACA432025EXTERNALENCA/Director-Site-Origination",
  );
});

Deno.test("a Phenom sweep sends at most two searches, adds the country and dedupes", async () => {
  const bodies: { keywords: string; lang: string }[] = [];
  const job = (seq: string) => ({
    title: "Software Developer Co-op", location: "Regina, Saskatchewan", country: "Canada", locale: "en_CA", jobSeqNo: seq,
    reqId: "1", postedDate: "2026-11-13T00:00:00.000+0000", description: "<p>x</p>",
  });
  const client = {
    postJson: (_url: string, body: { keywords: string; lang: string }) => {
      bodies.push(body);
      return Promise.resolve({ refineSearch: { data: { jobs: [job("A1"), job("A1"), job("B2")] } } });
    },
  } as unknown as HttpClient;
  const found = await phenom(client, BELL, { sweep: 0 });
  assertEquals(bodies.length, PHENOM_MAX_REQUESTS);
  assertEquals(bodies.map((b) => b.keywords), ["internship", "co-op"]);
  assertEquals(bodies[0].lang, "en_ca");
  assertEquals(found.map((p) => p.job_url.split("/")[6]), ["A1", "B2"]);
  assertEquals(found[0].locations, ["Regina, Saskatchewan, Canada"]);
  assertEquals(found[0].posted_at, { y: 2026, mo: 11, d: 13, h: 0, mi: 0, s: 0, us: 0, off: 0 });
});

Deno.test("canonical keys come from the posting id, not the slug", () => {
  assertEquals(canonicalKey("https://jobs.scotiabank.com/job/Ajax-Mortgage-Specialist-Durham-ON/601823617/"), "successfactors:jobs.scotiabank.com:601823617");
  assertEquals(canonicalKey("https://jobs.scotiabank.com/job/Ajax-A-New-Title-ON/601823617"), "successfactors:jobs.scotiabank.com:601823617");
  assertEquals(canonicalKey("https://jobs.scotiabank.com/MD/job/Quebec-Consultant-QC/608624617/"), "successfactors:jobs.scotiabank.com:608624617");
  assertEquals(
    canonicalKey("https://jobs.bell.ca/ca/en/job/BECACA432025EXTERNALENCA/Director-Site-Origination"),
    "phenom:jobs.bell.ca:BECACA432025EXTERNALENCA",
  );
  assertEquals(canonicalKey("https://jobs.bell.ca/ca/en/job/becaca432025externalenca"), "phenom:jobs.bell.ca:BECACA432025EXTERNALENCA");
  assertEquals(
    canonicalKey("https://wd3.myworkdaysite.com/en-US/recruiting/magna/Magna/job/Pune-IN/Intern_R00249640"),
    "workday:magna:r00249640",
  );
  // The same posting through Workday's own host name gives the same key.
  assertEquals(canonicalKey("https://magna.wd3.myworkdayjobs.com/Magna/job/Pune-IN/Intern_R00249640"), "workday:magna:r00249640");
  // The same path shapes on a host that is not in the registry keep their host-and-path key.
  assertEquals(canonicalKey("https://careers.example.com/job/Ajax-Mortgage-Specialist-ON/601823617/"), "careers.example.com/job/Ajax-Mortgage-Specialist-ON/601823617");
  assertEquals(canonicalKey("https://careers.example.com/ca/en/job/ABC123/Some-Title"), "careers.example.com/ca/en/job/ABC123/Some-Title");
  // Short numbers and other paths are not mistaken for either.
  assertEquals(canonicalKey("https://example.com/job/some-title/123"), "example.com/job/some-title/123");
});

Deno.test("Workday on myworkdaysite.com builds its page and detail URLs", () => {
  const url = workdayJobUrl("wd3.myworkdaysite.com", "Magna", "/job/Pune-IN/Intern_R00249640", "magna");
  assertEquals(url, "https://wd3.myworkdaysite.com/en-US/recruiting/magna/Magna/job/Pune-IN/Intern_R00249640");
  assertEquals(detailApiUrl(url), "https://wd3.myworkdaysite.com/wday/cxs/magna/Magna/job/Pune-IN/Intern_R00249640");
  assertEquals(domainFromUrl(url), null); // a shared host says nothing about the employer
  assertEquals(paceKey("wd3.myworkdaysite.com"), "myworkdaysite.com");
  // Unchanged for the usual host.
  assertEquals(workdayJobUrl("rbc.wd3.myworkdayjobs.com", "rbcglobal1", "/job/X/Y_R1"), "https://rbc.wd3.myworkdayjobs.com/rbcglobal1/job/X/Y_R1");
});

Deno.test("the registry loads, every adapter host is paced, and unsupported systems are skipped", async () => {
  const yaml = await Deno.readTextFile(new URL("../../../../../ingest/employer_sources.yaml", import.meta.url));
  const boards = loadEmployerSources(yaml);
  assertEquals(new Set(boards.map((b) => b.ats)), new Set(["successfactors", "phenom"]));
  assertEquals(boards.length, 8);
  for (const b of boards) {
    assert(b.host && b.company && b.domain, JSON.stringify(b));
    assert(HOST_PACING.has(paceKey(b.host)), `${b.host} has no pacing`);
  }
  assertEquals(boards.filter((b) => b.ats === "phenom").every((b) => b.lang === "en_ca"), true);
  assertEquals(loadEmployerSources("employers:\n- {name: X, system: taleo, host: x.example.com}\n"), []);
});

Deno.test("the hosts that get a posting-id key are exactly the registry's SuccessFactors and Phenom hosts", async () => {
  const yaml = await Deno.readTextFile(new URL("../../../../../ingest/employer_sources.yaml", import.meta.url));
  const boards = loadEmployerSources(yaml);
  assertEquals(new Set(boards.filter((b) => b.ats === "successfactors").map((b) => b.host)), SUCCESSFACTORS_HOSTS);
  assertEquals(new Set(boards.filter((b) => b.ats === "phenom").map((b) => b.host)), PHENOM_HOSTS);
});
