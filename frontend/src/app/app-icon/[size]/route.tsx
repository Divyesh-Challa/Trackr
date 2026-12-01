import { ImageResponse } from "next/og";
import { Glyph } from "../glyph";

// Full-bleed square: Android masks it, so the mark sits well inside the safe zone.
export function generateStaticParams() {
  return [{ size: "192" }, { size: "512" }];
}

export async function GET(_req: Request, { params }: { params: Promise<{ size: string }> }) {
  const px = (await params).size === "192" ? 192 : 512;
  return new ImageResponse(<Glyph px={px} />, { width: px, height: px });
}
