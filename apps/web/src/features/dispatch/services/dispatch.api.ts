import { client } from "@/lib/api/client";
import type { Booking, BookingStatus } from "@/features/bookings/services/bookings.api";

export interface GeocodeResult {
  name: string;
  label: string;
  lat: number;
  lng: number;
  city?: string;
  country?: string;
  source: string;
}

export interface SyncOptimizeResponse {
  planId?: string;
  syncedCount?: number;
  unassignedCount?: number;
  message?: string;
}

export const DISPATCHABLE_STATUSES: ReadonlySet<BookingStatus> = new Set<BookingStatus>([
  "CONFIRMED",
  "ASSIGNED",
  "ACCEPTED",
  "PREPARATION",
]);

function parseDay(value?: string | null): Date | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function isUpcomingOrActive(booking: Booking, now = new Date()): boolean {
  const day =
    parseDay(booking.dismantleDate) ||
    parseDay(booking.eventDate) ||
    parseDay(booking.assemblyDate);
  if (!day) return true;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return day.getTime() >= today.getTime();
}

export function hasVenuePin(booking: Pick<Booking, "eventLat" | "eventLng">): boolean {
  return (
    typeof booking.eventLat === "number" &&
    Number.isFinite(booking.eventLat) &&
    typeof booking.eventLng === "number" &&
    Number.isFinite(booking.eventLng)
  );
}

export function needsVenuePin(booking: Booking, now = new Date()): boolean {
  return (
    DISPATCHABLE_STATUSES.has(booking.status) &&
    isUpcomingOrActive(booking, now) &&
    !hasVenuePin(booking)
  );
}

/**
 * Live venue autocomplete via backend proxy (`GET /api/geocode?q=...`).
 * Accepts either a bare array `[...]` or `{ results: [...] }` envelope.
 * Always degrades gracefully to `[]` when offline or disabled.
 */
export async function geocodeVenueApi(
  q: string,
  signal?: AbortSignal,
): Promise<GeocodeResult[]> {
  const trimmed = q.trim();
  if (trimmed.length < 3) return [];

  try {
    const data = await client.get<GeocodeResult[] | { results?: GeocodeResult[] }>(
      `/api/geocode?q=${encodeURIComponent(trimmed)}`,
      { signal, skipAuthRedirect: true } as RequestInit,
    );
    const list = Array.isArray(data)
      ? data
      : data && typeof data === "object" && Array.isArray(data.results)
        ? data.results
        : [];
    return list.filter(
      (item): item is GeocodeResult =>
        item != null &&
        typeof item.lat === "number" &&
        Number.isFinite(item.lat) &&
        typeof item.lng === "number" &&
        Number.isFinite(item.lng),
    );
  } catch {
    return [];
  }
}

export async function syncAndOptimizeDispatchApi(
  serviceDate: string,
): Promise<SyncOptimizeResponse> {
  return client.post<SyncOptimizeResponse>("/api/dispatch/sync-and-optimize", {
    serviceDate,
  });
}
