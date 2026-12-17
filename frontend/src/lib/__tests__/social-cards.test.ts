import { describe, expect, it } from "vitest";
import { buildCards, cardLink, displayLink, DISCIPLINE_LABELS, recentStudentRoles, type CardJob } from "../social-cards";
import { DISCIPLINES } from "../feed";

const NOW = new Date("2026-12-17T18:00:00Z");
const ago = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000).toISOString();
const job = (o: Partial<CardJob>): CardJob => ({
  company_name: "Acme", company_domain: "acme.com", city: "Toronto", disciplines: ["software"], job_type: "coop",
  title: "Software Developer Co-op", posted_sort: ago(2), is_repost: false, ...o,
});

describe("weekly counts", () => {
  const jobs = [
    job({}),
    job({ city: "Mississauga", posted_sort: ago(30), disciplines: ["software", "data_ml"] }),
    job({ city: "Vancouver", job_type: "internship", posted_sort: ago(24 * 6), disciplines: ["hardware"], company_name: "Beta" }),
    job({ posted_sort: ago(24 * 8) }), // older than a week
    job({ job_type: "new_grad" }), // not a co-op or intern role
    job({ is_repost: true }),
    job({ posted_sort: null }),
  ];

  it("counts only co-op and internship roles first posted within the window, reposts left out", () => {
    expect(recentStudentRoles(jobs, NOW, 7)).toHaveLength(3);
    expect(recentStudentRoles(jobs, NOW, 1)).toHaveLength(1);
  });

  it("groups suburbs under their city collection and ranks by count", () => {
    const cities = buildCards(jobs, NOW).find((c) => c.id === "cities")!;
    expect(cities.rows).toEqual([
      { label: "Toronto", value: "2" },
      { label: "Vancouver", value: "1" },
    ]);
  });

  it("counts a role in every discipline it carries", () => {
    const d = buildCards(jobs, NOW).find((c) => c.id === "disciplines")!;
    expect(d.rows).toEqual([
      { label: "Software", value: "2" },
      { label: "Data & ML", value: "1" },
      { label: "Hardware", value: "1" },
    ]);
  });

  it("ranks companies by new roles and lists the last 24 hours separately", () => {
    const cards = buildCards(jobs, NOW);
    expect(cards.find((c) => c.id === "companies")!.rows.map((r) => [r.label, r.value])).toEqual([["Acme", "2 new"], ["Beta", "1 new"]]);
    const day = cards.find((c) => c.id === "24h")!;
    expect(day.big).toBe("1");
    expect(day.rows).toEqual([{ label: "Software Developer Co-op", value: "Acme", domain: "acme.com" }]);
    expect(cards.find((c) => c.id === "overall")!.big).toBe("3");
  });
});

describe("card links", () => {
  it("tags every card with source, medium and a dated campaign that names the card", () => {
    const url = new URL(cardLink("https://trackr.example", { id: "cities", path: "/internships" }, NOW));
    expect(url.pathname).toBe("/internships");
    expect(url.searchParams.get("utm_source")).toBe("cards");
    expect(url.searchParams.get("utm_medium")).toBe("social");
    expect(url.searchParams.get("utm_campaign")).toBe("2026-12-17-cities");
  });

  it("keeps a filtered feed's own query beside the tags", () => {
    const [overall] = buildCards([], NOW);
    const url = new URL(cardLink("https://trackr.example", overall, NOW, "instagram"));
    expect(url.searchParams.get("type")).toBe("coop,internship");
    expect(url.searchParams.get("posted")).toBe("7");
    expect(url.searchParams.get("utm_source")).toBe("instagram");
  });

  it("prints the link without its scheme", () => {
    expect(displayLink("https://trackr.example/roles?utm_medium=social")).toBe("trackr.example/roles?utm_medium=social");
  });
});

it("labels every discipline the feed filters on", () => {
  expect(DISCIPLINE_LABELS).toEqual(Object.fromEntries(DISCIPLINES.map((d) => [d.code, d.label])));
});
