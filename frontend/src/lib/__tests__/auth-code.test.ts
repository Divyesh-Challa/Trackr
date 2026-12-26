import { describe, expect, it } from "vitest";
import { digitsOnly } from "@/lib/auth/code";

// Intent: the six code boxes accept a paste of a code typed with spaces or dashes.
describe("digitsOnly", () => {
  it("keeps the first six digits of a pasted code with spaces or dashes", () => {
    expect(digitsOnly(" 123-456 ")).toBe("123456");
    expect(digitsOnly("12345678")).toBe("123456");
    expect(digitsOnly("abc")).toBe("");
  });
});
