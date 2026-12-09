import { ImageResponse } from "next/og";
import { SITE_URL } from "@/lib/site";

export const alt = "Trackr: Canadian tech internships, co-ops and new grad roles, with a tracker for every application";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Link preview for shares on LinkedIn, Discord, iMessage and X. Colours match --accent in theme.css.
export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 80,
          background: "#ffffff",
          color: "#0f0f0e",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ fontSize: 44, fontWeight: 700, color: "rgb(36 86 214)" }}>Trackr</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          {/* U+2011 non-breaking hyphen keeps "co‑ops" on one line. */}
          <div style={{ fontSize: 72, lineHeight: 1.1, letterSpacing: -2 }}>
            Canadian tech internships, co‑ops and new grad roles.
          </div>
          <div style={{ fontSize: 34, color: "#55534e" }}>New roles within minutes, with a tracker for every application.</div>
        </div>
        <div style={{ fontSize: 28, color: "#55534e" }}>{new URL(SITE_URL).host}</div>
      </div>
    ),
    size,
  );
}
