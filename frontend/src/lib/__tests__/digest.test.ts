import { describe, expect, it } from "vitest";
import { renderDigest, unsubscribeToken, validUnsubscribe } from "../digest";

const jobs = [
  { id: "j1", title: "Software Intern <Summer>", company: "Acme & Co", place: "Toronto" },
  { id: "j2", title: "Data Co-op", company: "Beta", place: "Remote" },
];

describe("unsubscribe token", () => {
  it("accepts its own token and rejects others", () => {
    const t = unsubscribeToken("user-1", "s3cret");
    expect(validUnsubscribe("user-1", t, "s3cret")).toBe(true);
    expect(validUnsubscribe("user-2", t, "s3cret")).toBe(false);
    expect(validUnsubscribe("user-1", t, "other")).toBe(false);
    expect(validUnsubscribe("user-1", "short", "s3cret")).toBe(false);
  });
});

describe("renderDigest", () => {
  const out = renderDigest({ name: "Sam Lee", jobs, site: "https://t.test", unsubscribeUrl: "https://t.test/u?x=1" });

  it("greets by first name and counts roles in the subject", () => {
    expect(out.text.startsWith("Hi Sam,")).toBe(true);
    expect(out.subject).toBe("2 new roles for you, including Acme & Co");
  });

  it("escapes posting text in the HTML", () => {
    expect(out.html).toContain("Software Intern &lt;Summer&gt;");
    expect(out.html).toContain("Acme &amp; Co");
    expect(out.html).not.toContain("<Summer>");
  });

  it("links each job with digest tags and includes the unsubscribe link", () => {
    expect(out.text).toContain("https://t.test/discover/j1?utm_source=digest&utm_medium=email");
    expect(out.html).toContain("https://t.test/u?x=1");
  });

  it("names the role when there is only one", () => {
    expect(renderDigest({ name: "", jobs: [jobs[1]], site: "s", unsubscribeUrl: "u" }).subject).toBe("New on Trackr: Data Co-op at Beta");
  });
});
