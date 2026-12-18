import { createFileRoute } from "@tanstack/react-router";
import { DispatchPage } from "@/features/dispatch/pages/DispatchPage";

export const Route = createFileRoute("/dispatch")({
  validateSearch: (search: Record<string, unknown>): { date?: string } => ({
    date: typeof search.date === "string" ? search.date : undefined,
  }),
  component: DispatchPage,
});
