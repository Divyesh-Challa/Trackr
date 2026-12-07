import type { Metadata } from "next";
import TrackerBoard from "@/components/tracker/TrackerBoard";
import TrialNotice from "./TrialNotice";

export const metadata: Metadata = { title: "Applications | Trackr" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function BoardPage({ searchParams }: { searchParams: Promise<{ open?: string; view?: string }> }) {
  const { open, view } = await searchParams;
  return (
    <>
      <TrialNotice />
      <TrackerBoard key={`${open}-${view}`} initialOpenId={open && UUID.test(open) ? open : null} initialView={view === "insights" ? "insights" : "board"} />
    </>
  );
}
