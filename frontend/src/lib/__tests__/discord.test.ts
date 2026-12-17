import { describe, expect, it } from "vitest";
import { discordInviteUrl } from "../discord";

// Intent: "Show a Join the Discord link ... when the site's DISCORD_INVITE_URL environment variable is set."
describe("discordInviteUrl", () => {
  it("returns the invite link when the variable is set", () => {
    expect(discordInviteUrl("https://discord.gg/trackr")).toBe("https://discord.gg/trackr");
    expect(discordInviteUrl("  https://discord.gg/trackr \n")).toBe("https://discord.gg/trackr");
  });
  it("is null when the variable is unset or blank, so no link shows", () => {
    expect(discordInviteUrl(undefined)).toBeNull();
    expect(discordInviteUrl("   ")).toBeNull();
  });
  it("rejects anything that is not an https link", () => {
    expect(discordInviteUrl("javascript:alert(1)")).toBeNull();
    expect(discordInviteUrl("http://discord.gg/trackr")).toBeNull();
    expect(discordInviteUrl("discord.gg/trackr")).toBeNull();
  });
  it("reads the environment by default", () => {
    process.env.DISCORD_INVITE_URL = "https://discord.gg/abc";
    try {
      expect(discordInviteUrl()).toBe("https://discord.gg/abc");
    } finally {
      delete process.env.DISCORD_INVITE_URL;
    }
    expect(discordInviteUrl()).toBeNull();
  });
});
