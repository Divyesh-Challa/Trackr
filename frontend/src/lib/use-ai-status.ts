"use client";

import { useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { getAiStatus } from "@/app/actions/ai";

const subscribe = () => () => {};

/**
 * The shared ["ai-status"] query. The status can resolve before a later part of the page hydrates,
 * so it reads as "unknown" until this component has hydrated, keeping the first client render equal to the server's.
 */
export function useAiStatus(enabled = true) {
  const hydrated = useSyncExternalStore(subscribe, () => true, () => false);
  const query = useQuery({ queryKey: ["ai-status"], queryFn: () => getAiStatus(), enabled });
  return { ...query, data: hydrated ? query.data : undefined };
}
