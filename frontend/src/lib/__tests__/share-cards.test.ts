import { describe, expect, it } from "vitest";
import { applicationsSentThisTerm, cardLines, inviteLink, termOf } from "../share-cards";

const link = inviteLink("https://trackr.example", "abcd1234");

describe("share card text", () => {
  it("builds the invite link the referrals page shows", () => {
    expect(link).toBe("https://trackr.example/?ref=abcd1234");
  });

  it("offer card names the term and prints the invite link, with no company by default", () => {
    const lines = cardLines({ kind: "offer", term: "S2027", company: null, link });
    expect(lines.headline).toBe("Co-op offer landed");
    expect(lines.sub).toBe("Summer 2027 term");
    expect(lines.invite).toBe("Join me on Trackr: https://trackr.example/?ref=abcd1234");
  });

  it("offer card adds the company only when one is passed", () => {
    expect(cardLines({ kind: "offer", term: "W2027", company: "Shopify", link }).sub).toBe("Winter 2027 term · Shopify");
  });

  it("season card counts applications and handles one", () => {
    expect(cardLines({ kind: "season", term: "W2027", count: 1, link }).headline).toBe("1 application sent");
    expect(cardLines({ kind: "season", term: "W2027", count: 23, link }).headline).toBe("23 applications sent");
  });
});

describe("season counting", () => {
  it("maps dates to Waterloo-style terms", () => {
    expect(termOf(new Date(2027, 0, 9))).toBe("W2027");
    expect(termOf(new Date(2027, 4, 1))).toBe("S2027");
    expect(termOf(new Date(2027, 11, 31))).toBe("F2027");
  });

  it("counts only applications past Wishlist and applied this term", () => {
    const apps = [
      { status: "APPLIED", applied_date: "2027-02-01" },
      { status: "OFFER", applied_date: "2027-01-02" },
      { status: "WISHLIST", applied_date: "2027-02-10" },
      { status: "REJECTED", applied_date: "2026-12-30" },
    ] as const;
    expect(applicationsSentThisTerm([...apps], new Date(2027, 2, 1))).toBe(2);
  });

  it("does not count applications dated in a later term", () => {
    const apps = [
      { status: "APPLIED", applied_date: "2027-02-01" },
      { status: "APPLIED", applied_date: "2027-05-02" },
    ] as const;
    expect(applicationsSentThisTerm([...apps], new Date(2027, 2, 1))).toBe(1);
  });
});
