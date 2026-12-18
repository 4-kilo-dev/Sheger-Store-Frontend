import { useEffect, useRef, useState } from "react";
import type {
  Map as MapLibreMap,
  MapMouseEvent,
  Marker as MapLibreMarker,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

export const ADDIS_CENTER = { lat: 9.0192, lng: 38.7636 };
const OPENFREEMAP_STYLE = "https://tiles.openfreemap.org/styles/liberty";

interface MapPinPickerProps {
  lat: number | null;
  lng: number | null;
  onSelect: (coords: { lat: number; lng: number }) => void;
}

export default function MapPinPicker({ lat, lng, onSelect }: MapPinPickerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerRef = useRef<MapLibreMarker | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const [mapError, setMapError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const initialLat = lat ?? ADDIS_CENTER.lat;
    const initialLng = lng ?? ADDIS_CENTER.lng;

    (async () => {
      try {
        const maplibregl = await import("maplibre-gl");
        if (cancelled || !containerRef.current) return;

        const map = new maplibregl.Map({
          container: containerRef.current,
          style: OPENFREEMAP_STYLE,
          center: [initialLng, initialLat],
          zoom: lat != null && lng != null ? 15 : 12,
        });

        map.addControl(new maplibregl.NavigationControl(), "top-right");

        const marker = new maplibregl.Marker({ draggable: true, color: "#f59e0b" })
          .setLngLat([initialLng, initialLat])
          .addTo(map);

        marker.on("dragend", () => {
          const pos = marker.getLngLat();
          onSelectRef.current({
            lat: Number(pos.lat.toFixed(6)),
            lng: Number(pos.lng.toFixed(6)),
          });
        });

        map.on("click", (e: MapMouseEvent) => {
          const nextLat = Number(e.lngLat.lat.toFixed(6));
          const nextLng = Number(e.lngLat.lng.toFixed(6));
          marker.setLngLat([nextLng, nextLat]);
          onSelectRef.current({ lat: nextLat, lng: nextLng });
        });

        map.on("error", () => {
          if (!cancelled) {
            setMapError("Map tiles failed to load. You can still enter coordinates manually below.");
          }
        });

        mapRef.current = map;
        markerRef.current = marker;
      } catch {
        if (!cancelled) {
          setMapError("Interactive map unavailable in this browser. Use the manual coordinates below.");
        }
      }
    })();

    return () => {
      cancelled = true;
      markerRef.current?.remove();
      markerRef.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // Initialize map once when modal opens; subsequent coordinate changes sync via the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (lat == null || lng == null || !markerRef.current || !mapRef.current) return;
    markerRef.current.setLngLat([lng, lat]);
    mapRef.current.easeTo({ center: [lng, lat], duration: 250 });
  }, [lat, lng]);

  return (
    <div className="space-y-2">
      <div
        ref={containerRef}
        className="h-[300px] w-full overflow-hidden rounded-lg border bg-[var(--surface-2)]"
        style={{ borderColor: "var(--border)" }}
      />
      {mapError && (
        <p className="text-[11px]" style={{ color: "#f59e0b" }}>
          {mapError}
        </p>
      )}
    </div>
  );
}
