import { MapPinOff } from "lucide-react";
import type { Booking } from "@/features/bookings/services/bookings.api";
import { needsVenuePin } from "@/features/dispatch/services/dispatch.api";

interface PinStatusBadgeProps {
  booking: Booking;
  className?: string;
}

export function PinStatusBadge({ booking, className = "" }: PinStatusBadgeProps) {
  if (!needsVenuePin(booking)) return null;

  return (
    <span
      title="Missing coordinates — add a venue pin before dispatch optimization"
      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold leading-none whitespace-nowrap ${className}`}
      style={{
        borderColor: "color-mix(in oklab, #f59e0b 40%, transparent)",
        background: "color-mix(in oklab, #f59e0b 14%, transparent)",
        color: "#f59e0b",
      }}
    >
      <MapPinOff className="h-2.5 w-2.5 shrink-0" />
      Needs pin
    </span>
  );
}
