import type { MetadataRoute } from "next";

// Lets students add Trackr to their phone's home screen; it opens straight to their board.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Trackr: Canadian internships & co-ops",
    short_name: "Trackr",
    description: "Tech internships, co-ops and new grad roles across Canada, with a tracker for every application.",
    start_url: "/board",
    display: "standalone",
    background_color: "#f6f5f1",
    theme_color: "#0066FF",
    icons: [
      { src: "/icon.svg", type: "image/svg+xml", sizes: "any" },
      { src: "/app-icon/192", type: "image/png", sizes: "192x192" },
      { src: "/app-icon/512", type: "image/png", sizes: "512x512" },
      { src: "/app-icon/512", type: "image/png", sizes: "512x512", purpose: "maskable" },
    ],
  };
}
