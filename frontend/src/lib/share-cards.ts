// Text and drawing for the opt-in share images. Everything happens in the browser: the card is
// drawn on a canvas and handed to navigator.share or downloaded, and nothing is uploaded.
import { termLabel } from "./feed";
import type { Application } from "../types";

export type OfferCard = { kind: "offer"; term: string; company: string | null; link: string };
export type SeasonCard = { kind: "season"; term: string; count: number; link: string };
export type ShareCard = OfferCard | SeasonCard;

const SEASON_START_MONTH = { W: 0, S: 4, F: 8 } as const;

/** The co-op term a date falls in: Winter Jan-Apr, Summer May-Aug, Fall Sep-Dec, e.g. "S2027". */
export function termOf(d: Date): string {
  const m = d.getMonth();
  return `${m < 4 ? "W" : m < 8 ? "S" : "F"}${d.getFullYear()}`;
}

/** Applications sent in the term containing `now`: anything past Wishlist whose applied date is in it. */
export function applicationsSentThisTerm(apps: Pick<Application, "status" | "applied_date">[], now = new Date()): number {
  const term = termOf(now);
  const start = new Date(Number(term.slice(1)), SEASON_START_MONTH[term[0] as "W" | "S" | "F"], 1);
  return apps.filter((a) => {
    if (a.status === "WISHLIST" || !a.applied_date) return false;
    const [y, mo, d] = a.applied_date.slice(0, 10).split("-").map(Number);
    return new Date(y, mo - 1, d) >= start;
  }).length;
}

export function inviteLink(origin: string, code: string): string {
  return `${origin}/?ref=${code}`;
}

/** The lines printed on a card. The company appears only when the student chose to include it. */
export function cardLines(card: ShareCard): { headline: string; sub: string; invite: string } {
  const invite = `Join me on Trackr: ${card.link}`;
  if (card.kind === "offer") {
    return {
      headline: "Co-op offer landed",
      sub: card.company ? `${termLabel(card.term)} term · ${card.company}` : `${termLabel(card.term)} term`,
      invite,
    };
  }
  const n = card.count;
  return {
    headline: `${n} ${n === 1 ? "application" : "applications"} sent`,
    sub: `${termLabel(card.term)} co-op search`,
    invite,
  };
}

export const CARD_SIZE = { width: 1200, height: 630 };

function fit(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxWidth) t = t.slice(0, -1);
  return `${t}…`;
}

/** Draws the card on an offscreen canvas and returns a PNG. */
export function renderCard(card: ShareCard): Promise<Blob> {
  const { width, height } = CARD_SIZE;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.reject(new Error("Canvas is not available in this browser."));
  const lines = cardLines(card);
  const font = "system-ui, -apple-system, 'Segoe UI', sans-serif";

  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#10b981";
  ctx.fillRect(0, 0, 16, height);

  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#34d399";
  ctx.font = `600 34px ${font}`;
  ctx.fillText("Trackr", 80, 110);

  ctx.fillStyle = "#ffffff";
  ctx.font = `700 84px ${font}`;
  ctx.fillText(fit(ctx, lines.headline, width - 160), 80, 300);
  ctx.fillStyle = "#cbd5e1";
  ctx.font = `500 44px ${font}`;
  ctx.fillText(fit(ctx, lines.sub, width - 160), 80, 380);

  ctx.fillStyle = "#94a3b8";
  ctx.font = `500 30px ${font}`;
  ctx.fillText(fit(ctx, lines.invite, width - 160), 80, height - 90);
  ctx.fillText("A month of Pro free for both of us.", 80, height - 48);

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't make the image."))), "image/png"),
  );
}

export type ShareMethod = "share" | "download";

/** Shares the PNG as a file where the browser supports it, otherwise saves it. A cancelled share saves nothing. */
export async function shareOrDownload(blob: Blob, filename: string, text: string): Promise<ShareMethod | null> {
  const file = new File([blob], filename, { type: "image/png" });
  if (typeof navigator.share === "function" && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text });
      return "share";
    } catch (e) {
      if ((e as Error).name === "AbortError") return null;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return "download";
}
