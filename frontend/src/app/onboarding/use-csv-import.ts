import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { importApplications } from "@/lib/api";
import { importCsv } from "@/lib/csv";
import type { CsvState } from "./SetupSteps";

/** Imports as soon as the file is chosen, so the rows are on the board whatever the student does next. */
export function useCsvImport(): [CsvState, (file: File) => Promise<void>] {
  const queryClient = useQueryClient();
  const [state, setState] = useState<CsvState>({ status: "idle", message: null });

  async function importFile(file: File) {
    if (file.size > 2_000_000) return setState({ status: "failed", message: "That file is over 2 MB. Split it and try again." });
    const { rows, errors } = importCsv(await file.text());
    if (!rows.length) return setState({ status: "failed", message: errors[0]?.message ?? "No rows to import." });
    setState({ status: "importing", message: null });
    try {
      const n = await importApplications(rows);
      void queryClient.invalidateQueries({ queryKey: ["applications"] });
      const skipped = errors.length ? ` Skipped ${errors.length} row${errors.length === 1 ? "" : "s"}.` : "";
      setState({ status: "done", message: `Imported ${n} application${n === 1 ? "" : "s"}.${skipped}` });
    } catch (e) {
      const message = (e as Error).message;
      void queryClient.invalidateQueries({ queryKey: ["applications"] });
      setState({ status: "failed", message: message.includes("free_plan_limit") ? "Import stopped at the free plan's 50 active applications." : message });
    }
  }
  return [state, importFile];
}
