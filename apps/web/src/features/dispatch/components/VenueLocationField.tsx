import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { Loader2, MapPin, X } from "lucide-react";
import type { GeocodeStatus } from "@/features/bookings/services/bookings.api";
import {
  geocodeVenueApi,
  type GeocodeResult,
} from "@/features/dispatch/services/dispatch.api";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const LazyMapPinPicker = lazy(() => import("./MapPinPicker"));

const DEFAULT_LAT = 9.0192;
const DEFAULT_LNG = 38.7636;

export interface VenueLocationValue {
  venue: string;
  lat: number | null;
  lng: number | null;
  geocodeStatus: GeocodeStatus | null;
}

interface VenueLocationFieldProps {
  venue: string;
  lat: number | null;
  lng: number | null;
  geocodeStatus: GeocodeStatus | null;
  onChange: (next: VenueLocationValue) => void;
  disabled?: boolean;
  placeholder?: string;
  inputClassName?: string;
}

const STATUS_STYLE: Record<GeocodeStatus, { label: string; color: string }> = {
  resolved: { label: "resolved", color: "#22c55e" },
  manual: { label: "manual", color: "#3b82f6" },
  pending: { label: "pending", color: "#f59e0b" },
  failed: { label: "failed", color: "#ef4444" },
};

export function VenueLocationField({
  venue,
  lat,
  lng,
  geocodeStatus,
  onChange,
  disabled = false,
  placeholder = "e.g. Millennium Hall",
  inputClassName = "h-10 w-full rounded-md border bg-[var(--surface-2)] px-3 text-[13px] outline-none placeholder:text-[var(--text-3)] focus:border-[var(--accent)]",
}: VenueLocationFieldProps) {
  const [results, setResults] = useState<GeocodeResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [open, setOpen] = useState(false);
  const [focused, setFocused] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [draftLat, setDraftLat] = useState<string>("");
  const [draftLng, setDraftLng] = useState<string>("");

  const containerRef = useRef<HTMLDivElement | null>(null);
  const skipNextQueryRef = useRef(false);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const hasPin =
    typeof lat === "number" &&
    Number.isFinite(lat) &&
    typeof lng === "number" &&
    Number.isFinite(lng);

  // Close suggestions dropdown on outside click
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setFocused(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  // Debounced (300ms) autocomplete with AbortController
  useEffect(() => {
    if (!focused || disabled) return;
    if (skipNextQueryRef.current) {
      skipNextQueryRef.current = false;
      return;
    }

    const q = venue.trim();
    if (q.length < 3) {
      setResults([]);
      setOpen(false);
      setIsSearching(false);
      return;
    }

    const controller = new AbortController();
    const timer = globalThis.setTimeout(async () => {
      setIsSearching(true);
      const list = await geocodeVenueApi(q, controller.signal);
      if (controller.signal.aborted) return;
      setResults(list);
      setOpen(list.length > 0);
      setIsSearching(false);
    }, 300);

    return () => {
      globalThis.clearTimeout(timer);
      controller.abort();
    };
  }, [venue, focused, disabled]);

  const handleTextChange = (nextVenue: string) => {
    if (hasPin) {
      // Invalidate stale coordinates whenever user edits the venue text manually
      onChange({
        venue: nextVenue,
        lat: null,
        lng: null,
        geocodeStatus: "pending",
      });
    } else {
      onChange({
        venue: nextVenue,
        lat,
        lng,
        geocodeStatus,
      });
    }
  };

  const handleSelectSuggestion = (item: GeocodeResult) => {
    skipNextQueryRef.current = true;
    setOpen(false);
    setResults([]);
    onChange({
      venue: item.label || item.name,
      lat: item.lat,
      lng: item.lng,
      geocodeStatus: "resolved",
    });
  };

  const handleOpenModal = () => {
    setDraftLat(String(hasPin ? lat : DEFAULT_LAT));
    setDraftLng(String(hasPin ? lng : DEFAULT_LNG));
    setModalOpen(true);
  };

  const handleConfirmPin = () => {
    const parsedLat = Number(draftLat);
    const parsedLng = Number(draftLng);
    if (
      !Number.isFinite(parsedLat) ||
      !Number.isFinite(parsedLng) ||
      parsedLat < -90 ||
      parsedLat > 90 ||
      parsedLng < -180 ||
      parsedLng > 180
    ) {
      return;
    }
    onChange({
      venue,
      lat: Number(parsedLat.toFixed(6)),
      lng: Number(parsedLng.toFixed(6)),
      geocodeStatus: "manual",
    });
    setModalOpen(false);
  };

  const handleClearPin = () => {
    onChange({
      venue,
      lat: null,
      lng: null,
      geocodeStatus: null,
    });
  };

  const numericDraftLat = draftLat.trim() === "" ? null : Number(draftLat);
  const numericDraftLng = draftLng.trim() === "" ? null : Number(draftLng);
  const isDraftValid =
    numericDraftLat !== null &&
    numericDraftLng !== null &&
    Number.isFinite(numericDraftLat) &&
    Number.isFinite(numericDraftLng) &&
    numericDraftLat >= -90 &&
    numericDraftLat <= 90 &&
    numericDraftLng >= -180 &&
    numericDraftLng <= 180;

  const statusMeta = geocodeStatus ? STATUS_STYLE[geocodeStatus] : null;

  return (
    <div ref={containerRef} className="space-y-1.5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <input
            type="text"
            value={venue}
            disabled={disabled}
            onFocus={() => setFocused(true)}
            onChange={(e) => handleTextChange(e.target.value)}
            placeholder={placeholder}
            className={inputClassName}
            style={{ borderColor: "var(--border)" }}
            autoComplete="off"
          />
          {isSearching && (
            <Loader2
              className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin"
              style={{ color: "var(--text-3)" }}
            />
          )}

          {open && results.length > 0 && (
            <ul
              className="absolute left-0 right-0 top-full z-40 mt-1 max-h-60 overflow-y-auto rounded-md border py-1 shadow-lg"
              style={{
                borderColor: "var(--border)",
                background: "var(--surface)",
              }}
            >
              {results.map((item, idx) => (
                <li key={`${item.source}-${item.lat}-${item.lng}-${idx}`}>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelectSuggestion(item);
                    }}
                    className="flex w-full items-start justify-between gap-2 px-3 py-2 text-left text-[12px] transition hover:bg-[var(--surface-2)]"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-foreground">
                        {item.name || item.label}
                      </div>
                      {item.label && item.label !== item.name && (
                        <div className="truncate text-[11px]" style={{ color: "var(--text-3)" }}>
                          {item.label}
                        </div>
                      )}
                    </div>
                    <span
                      className="shrink-0 rounded border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider"
                      style={{
                        borderColor: "var(--border)",
                        background: "var(--surface-2)",
                        color: "var(--text-3)",
                      }}
                    >
                      {item.source}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <button
          type="button"
          disabled={disabled}
          onClick={handleOpenModal}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-md border px-3 text-[12px] font-semibold transition hover:bg-[var(--surface-2)] disabled:opacity-50 whitespace-nowrap"
          style={{
            borderColor: "var(--border)",
            background: "var(--surface)",
            color: "var(--foreground)",
          }}
        >
          <MapPin className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
          Pick Pin on Map
        </button>
      </div>

      {(hasPin || statusMeta) && (
        <div className="flex flex-wrap items-center gap-2 text-[11px]" style={{ color: "var(--text-3)" }}>
          {hasPin && (
            <span className="font-mono">
              {lat.toFixed(4)}, {lng.toFixed(4)}
            </span>
          )}
          {statusMeta && (
            <span
              className="rounded-full border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider leading-none"
              style={{
                borderColor: `color-mix(in oklab, ${statusMeta.color} 40%, transparent)`,
                background: `color-mix(in oklab, ${statusMeta.color} 14%, transparent)`,
                color: statusMeta.color,
              }}
            >
              {statusMeta.label}
            </span>
          )}
          {hasPin && !disabled && (
            <button
              type="button"
              onClick={handleClearPin}
              className="inline-flex items-center gap-0.5 text-[11px] hover:underline"
              style={{ color: "var(--text-2)" }}
            >
              <X className="h-3 w-3" />
              Clear pin
            </button>
          )}
        </div>
      )}

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="sm:max-w-[580px]">
          <DialogHeader>
            <DialogTitle>Pick Venue Pin</DialogTitle>
            <DialogDescription>
              Click the map or drag the marker to set the venue coordinates. You can also enter latitude and longitude manually.
            </DialogDescription>
          </DialogHeader>

          {modalOpen && (
            <Suspense
              fallback={
                <div
                  className="flex h-[300px] w-full items-center justify-center rounded-lg border text-[12px]"
                  style={{
                    borderColor: "var(--border)",
                    background: "var(--surface-2)",
                    color: "var(--text-3)",
                  }}
                >
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Loading map…
                </div>
              }
            >
              <LazyMapPinPicker
                lat={isDraftValid ? numericDraftLat : DEFAULT_LAT}
                lng={isDraftValid ? numericDraftLng : DEFAULT_LNG}
                onSelect={({ lat: nextLat, lng: nextLng }) => {
                  setDraftLat(String(nextLat));
                  setDraftLng(String(nextLng));
                }}
              />
            </Suspense>
          )}

          <div className="grid grid-cols-2 gap-3 pt-1">
            <label className="block">
              <span
                className="mb-1 block text-[10px] font-bold uppercase tracking-wider"
                style={{ color: "var(--text-3)" }}
              >
                Latitude
              </span>
              <input
                type="number"
                step="any"
                value={draftLat}
                onChange={(e) => setDraftLat(e.target.value)}
                className="h-9 w-full rounded-md border bg-[var(--surface-2)] px-2.5 font-mono text-[12px] outline-none focus:border-[var(--accent)]"
                style={{ borderColor: "var(--border)" }}
              />
            </label>
            <label className="block">
              <span
                className="mb-1 block text-[10px] font-bold uppercase tracking-wider"
                style={{ color: "var(--text-3)" }}
              >
                Longitude
              </span>
              <input
                type="number"
                step="any"
                value={draftLng}
                onChange={(e) => setDraftLng(e.target.value)}
                className="h-9 w-full rounded-md border bg-[var(--surface-2)] px-2.5 font-mono text-[12px] outline-none focus:border-[var(--accent)]"
                style={{ borderColor: "var(--border)" }}
              />
            </label>
          </div>

          <DialogFooter>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-md border px-3.5 py-2 text-[12px] font-semibold"
              style={{ borderColor: "var(--border)", color: "var(--text-2)" }}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!isDraftValid}
              onClick={handleConfirmPin}
              className="rounded-md px-4 py-2 text-[12px] font-bold disabled:opacity-40"
              style={{
                background: "var(--accent)",
                color: "var(--accent-foreground)",
              }}
            >
              Confirm Pin
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
