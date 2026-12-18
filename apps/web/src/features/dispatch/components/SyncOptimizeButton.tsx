import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Loader2, Route } from "lucide-react";
import { toast } from "sonner";
import { usePermissions } from "@/hooks/use-permissions";
import { PERMISSION } from "@/lib/auth/permission-keys";
import { getAddisToday } from "@/features/dispatch/config";
import { syncAndOptimizeDispatchApi } from "@/features/dispatch/services/dispatch.api";

interface SyncOptimizeButtonProps {
  serviceDate?: string;
  showDatePicker?: boolean;
  className?: string;
}

export function SyncOptimizeButton({
  serviceDate: initialDate,
  showDatePicker = true,
  className = "",
}: SyncOptimizeButtonProps) {
  const navigate = useNavigate();
  const { canAny } = usePermissions();
  const [date, setDate] = useState(initialDate || getAddisToday());
  const [isPending, setIsPending] = useState(false);

  if (!canAny([PERMISSION.DRIVER_TRIP_EDIT])) {
    return null;
  }

  const targetDate = initialDate || date || getAddisToday();

  const handleSync = async () => {
    setIsPending(true);
    try {
      const res = await syncAndOptimizeDispatchApi(targetDate);
      const synced = res.syncedCount ?? 0;
      const unassigned = res.unassignedCount ?? 0;
      const description =
        res.message ||
        `Synced ${synced} job${synced === 1 ? "" : "s"}${unassigned > 0 ? ` · ${unassigned} unassigned` : ""}`;

      toast.success(`Dispatch optimized for ${targetDate}`, {
        description,
        action: {
          label: "Open Dispatch",
          onClick: () => {
            navigate({ to: "/dispatch", search: { date: targetDate } });
          },
        },
      });
    } catch (err: any) {
      toast.error(err?.message || "Failed to sync and optimize dispatch");
    } finally {
      setIsPending(false);
    }
  };

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      {showDatePicker && !initialDate && (
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          aria-label="Dispatch service date"
          className="h-9 rounded-lg border px-2.5 text-[12px] outline-none transition focus:border-[var(--accent)]"
          style={{
            borderColor: "var(--border)",
            background: "var(--surface-2)",
            color: "var(--foreground)",
          }}
        />
      )}
      <button
        type="button"
        onClick={handleSync}
        disabled={isPending}
        className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-[12px] font-semibold transition hover:brightness-110 disabled:opacity-50 whitespace-nowrap"
        style={{
          borderColor: "color-mix(in oklab, var(--accent) 45%, transparent)",
          background: "color-mix(in oklab, var(--accent) 14%, transparent)",
          color: "var(--accent)",
        }}
      >
        {isPending ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <Route className="h-3.5 w-3.5" />
        )}
        {isPending ? "Optimizing…" : "Sync & Optimize"}
      </button>
    </div>
  );
}
