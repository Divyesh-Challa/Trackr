import type { Metadata } from "next";
import { Zilla_Slab, Inter, Geist_Mono } from "next/font/google";
import "./globals.css";
import Providers from "./providers";
import Shell from "../components/shell/Shell";
import SmoothScroll from "../components/providers/SmoothScroll";
import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { SITE_URL } from "@/lib/site";

const zilla = Zilla_Slab({
  subsets: ["latin"],
  weight: ["600"],
  variable: "--font-wordmark",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const mono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

const THEME_SCRIPT = `try{var t=localStorage.getItem("theme");if(t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark");if(localStorage.getItem("sidebar")==="collapsed")document.documentElement.dataset.sidebar="collapsed"}catch(e){}`;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "Trackr | Canadian internships & co-ops, tracked",
  description:
    "Tech internships and co-ops across Canada, straight from company job boards, often minutes after they go live, with a tracker for every application.",
  openGraph: {
    siteName: "Trackr",
    type: "website",
    title: "Trackr | Canadian internships & co-ops, tracked",
    description: "Tech internships, co-ops and new grad roles across Canada, with a tracker for every application.",
  },
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${zilla.variable} ${inter.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        {/* Applies the saved theme and sidebar state before first paint, so neither flashes. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-background text-slate-900 antialiased flex flex-col selection:bg-accent selection:text-accent-ink font-sans overflow-x-clip">
        <SmoothScroll>
          <Providers>
            <Shell>{children}</Shell>
          </Providers>
        </SmoothScroll>
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
