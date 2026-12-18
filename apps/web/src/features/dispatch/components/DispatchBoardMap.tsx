import { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import type {
  GeoJSONSource,
  Map as MapLibreMap,
  MapMouseEvent,
  Marker as MapLibreMarker,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type {
  Depot,
  Job,
  PlanRoute,
  RoadAlert,
} from "../services/dispatch-board.api";
import {
  decodeValhallaShape,
  draftPointsToPolygon,
  escapeHtml,
  getRouteColor,
  secondsToHHMM,
} from "../utils/dispatch-math";

const OPENFREEMAP_DARK_STYLE = "https://tiles.openfreemap.org/styles/dark";
const OPENFREEMAP_LIGHT_STYLE = "https://tiles.openfreemap.org/styles/liberty";
const ADDIS_CENTER: [number, number] = [38.7636, 9.0192];

function isLightThemeActive(): boolean {
  return (
    typeof document !== "undefined" &&
    document.documentElement.classList.contains("light")
  );
}

function boostDarkMapLabels(map: MapLibreMap) {
  const layers = map.getStyle()?.layers ?? [];
  for (const layer of layers) {
    if (layer.type !== "symbol") continue;
    const layout = layer.layout as Record<string, unknown> | undefined;
    if (!layout || !("text-field" in layout)) continue;
    try {
      const isPlace = /place|city|town|suburb|quarter|neighbour|poi/i.test(layer.id);
      map.setPaintProperty(layer.id, "text-color", isPlace ? "#FAFAFA" : "#D4D4D8");
      map.setPaintProperty(layer.id, "text-halo-color", "#09090B");
      map.setPaintProperty(layer.id, "text-halo-width", 1.5);
    } catch {
      // Ignore layers without text paint properties
    }
  }
}

const ROUTES_SOURCE_ID = "vortex-dispatch-routes";
const ROUTES_CASING_LAYER_ID = "vortex-dispatch-routes-casing";
const ROUTES_LINE_LAYER_ID = "vortex-dispatch-routes-line";

const ALERTS_SOURCE_ID = "vortex-dispatch-alerts";
const ALERTS_FILL_LAYER_ID = "vortex-dispatch-alerts-fill";
const ALERTS_LINE_LAYER_ID = "vortex-dispatch-alerts-line";

const DRAFT_SOURCE_ID = "vortex-dispatch-closure-draft";
const DRAFT_FILL_LAYER_ID = "vortex-dispatch-closure-draft-fill";
const DRAFT_LINE_LAYER_ID = "vortex-dispatch-closure-draft-line";

export type MapMode = "view" | "pick-job" | "draw-closure";

export interface FocusTarget {
  lat: number;
  lng: number;
  seq: number; // increment to re-trigger pan for same coords
}

interface DispatchBoardMapProps {
  depots: Depot[];
  jobs: Job[];
  routes: PlanRoute[];
  roadAlerts: RoadAlert[];
  mode: MapMode;
  pickedPin: { lat: number; lng: number } | null;
  draftClosurePoints: [number, number][];
  highlightedJobId?: string | null;
  focusTarget?: FocusTarget | null;
  onPickJobPin: (coords: { lat: number; lng: number }) => void;
  onAddClosurePoint: (lngLat: [number, number]) => void;
}

type MapLibreModule = typeof import("maplibre-gl");

function ensureGeoJsonLayers(map: MapLibreMap) {
  if (!map.getSource(ROUTES_SOURCE_ID)) {
    map.addSource(ROUTES_SOURCE_ID, {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] },
    });
    map.addLayer({
      id: ROUTES_CASING_LAYER_ID,
      type: "line",
      source: ROUTES_SOURCE_ID,
      layout: { "line-join": "round", "line-cap": "round" },
      paint: {
        "line-color": "#09090B",
        "line-width": 7,
        "line-opacity": 0.78,
      },
    });
    map.addLayer({
      id: ROUTES_LINE_LAYER_ID,
      type: "line",
      source: ROUTES_SOURCE_ID,
      layout: { "line-join": "round", "line-cap": "round" },
      paint: {
        "line-color": ["get", "color"],
        "line-width": 4,
        "line-opacity": 0.96,
      },
    });
  }

  if (!map.getSource(ALERTS_SOURCE_ID)) {
    map.addSource(ALERTS_SOURCE_ID, {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] },
    });
    map.addLayer({
      id: ALERTS_FILL_LAYER_ID,
      type: "fill",
      source: ALERTS_SOURCE_ID,
      paint: {
        "fill-color": "#EF4444",
        "fill-opacity": 0.22,
      },
    });
    map.addLayer({
      id: ALERTS_LINE_LAYER_ID,
      type: "line",
      source: ALERTS_SOURCE_ID,
      paint: {
        "line-color": "#EF4444",
        "line-width": 2.5,
        "line-dasharray": [2, 1.5],
      },
    });
  }

  if (!map.getSource(DRAFT_SOURCE_ID)) {
    map.addSource(DRAFT_SOURCE_ID, {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] },
    });
    map.addLayer({
      id: DRAFT_FILL_LAYER_ID,
      type: "fill",
      source: DRAFT_SOURCE_ID,
      filter: ["==", "$type", "Polygon"],
      paint: {
        "fill-color": "#FDE047",
        "fill-opacity": 0.2,
      },
    });
    map.addLayer({
      id: DRAFT_LINE_LAYER_ID,
      type: "line",
      source: DRAFT_SOURCE_ID,
      paint: {
        "line-color": "#FDE047",
        "line-width": 2.5,
        "line-dasharray": [2, 1.5],
      },
    });
  }
}

function buildJobPopupHtml(
  job: Job,
  opts?: { sequence?: number; arrivalTime?: number; departureTime?: number; vehicleLabel?: string; color?: string },
): string {
  const isDelivery = job.type === "delivery";
  const typeLabel = isDelivery ? "Delivery / Assembly" : "Pickup / Breakdown";
  const durationLabel = isDelivery ? "Assembly" : "Breakdown";
  const mins = Math.round(job.serviceDurationSec / 60);
  const badgeColor = isDelivery ? "#3E93DE" : "#E8A030";
  const etaRow =
    opts?.arrivalTime != null && opts?.departureTime != null
      ? `<div style="display:flex;align-items:center;gap:6px;margin-top:6px;font-family:'JetBrains Mono',monospace;font-size:11px;color:#FAFAFA;">
          <span style="display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:999px;background:${badgeColor};color:#09090B;font-weight:700;font-size:10px;">${opts.sequence ?? "•"}</span>
          <span>${secondsToHHMM(opts.arrivalTime)}–${secondsToHHMM(opts.departureTime)}</span>
          ${opts.vehicleLabel ? `<span style="margin-left:auto;color:${opts.color ?? "#FDE047"};font-weight:600;font-size:10px;">${escapeHtml(opts.vehicleLabel)}</span>` : ""}
        </div>`
      : "";

  const notesRow = job.notes
    ? `<div style="margin-top:6px;padding-top:6px;border-top:1px solid rgba(63,63,70,0.6);font-size:11px;color:#D4D4D8;line-height:1.35;">${escapeHtml(job.notes)}</div>`
    : "";

  return `
    <div>
      <div style="font-size:10px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:${badgeColor};margin-bottom:2px;">
        ${typeLabel}
      </div>
      <div style="font-size:13px;font-weight:700;color:#FDE047;line-height:1.25;padding-right:16px;">
        ${escapeHtml(job.title)}
      </div>
      <div style="font-size:11px;color:#A1A1AA;margin-top:3px;line-height:1.3;">
        ${escapeHtml(job.address)}
      </div>
      ${etaRow}
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:7px;font-family:'JetBrains Mono',monospace;font-size:10px;color:#E4E4E7;">
        <span style="background:rgba(39,39,42,0.9);border:1px solid rgba(63,63,70,0.7);padding:2px 6px;border-radius:5px;">${durationLabel}: ${mins} min</span>
        <span style="background:rgba(39,39,42,0.9);border:1px solid rgba(63,63,70,0.7);padding:2px 6px;border-radius:5px;">${job.cases} cases</span>
        <span style="background:rgba(39,39,42,0.9);border:1px solid rgba(63,63,70,0.7);padding:2px 6px;border-radius:5px;">${job.weightKg} kg</span>
      </div>
      ${notesRow}
    </div>
  `;
}

export function DispatchBoardMap({
  depots,
  jobs,
  routes,
  roadAlerts,
  mode,
  pickedPin,
  draftClosurePoints,
  highlightedJobId,
  focusTarget,
  onPickJobPin,
  onAddClosurePoint,
}: DispatchBoardMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const maplibreRef = useRef<MapLibreModule | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [isLight, setIsLight] = useState(() => isLightThemeActive());
  const [simPlaying, setSimPlaying] = useState(false);
  const [simTime, setSimTime] = useState<number | null>(null);
  const simMarkersRef = useRef<MapLibreMarker[]>([]);

  // Watch Vortex theme toggle (<html class="light"> / <html class="dark">)
  useEffect(() => {
    const syncTheme = () => setIsLight(isLightThemeActive());
    syncTheme();
    const obs = new MutationObserver(syncTheme);
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => obs.disconnect();
  }, []);

  // Compute day playback bounds from all active routes
  const simBounds = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;
    for (const r of routes) {
      for (const s of r.stops) {
        if (s.arrivalTime < min) min = s.arrivalTime;
        if (s.departureTime > max) max = s.departureTime;
        if (s.arrivalTime > max) max = s.arrivalTime;
      }
    }
    if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) {
      return null;
    }
    return { min, max };
  }, [routes]);

  // Reset simulation clock when a new plan arrives
  useEffect(() => {
    setSimPlaying(false);
    setSimTime(simBounds ? simBounds.min : null);
  }, [simBounds?.min, simBounds?.max]);

  // Smooth playback loop (~25 simulated minutes per real second)
  useEffect(() => {
    if (!simPlaying || !simBounds) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dtSec = Math.min(0.1, (now - last) / 1000);
      last = now;
      setSimTime((prev) => {
        const cur = prev ?? simBounds.min;
        const next = cur + dtSec * 1500;
        if (next >= simBounds.max) {
          setSimPlaying(false);
          return simBounds.max;
        }
        return next;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [simPlaying, simBounds]);

  // Render moving van/truck markers along each route's polyline at simTime
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const maplibregl = maplibreRef.current;
    if (!maplibregl) return;

    simMarkersRef.current.forEach((m) => m.remove());
    simMarkersRef.current = [];

    if (!simBounds || simTime === null || routes.length === 0) return;

    const jobById = new Map(jobs.map((j) => [j.id, j]));
    const depotById = new Map(depots.map((d) => [d.id, d]));

    const getStopCoord = (
      route: PlanRoute,
      stop: PlanRoute["stops"][number],
    ): [number, number] | null => {
      if (stop.stopType === "job" && stop.jobId) {
        const j = jobById.get(stop.jobId);
        return j ? [j.lng, j.lat] : null;
      }
      const d = depots[0] ?? depotById.values().next().value;
      return d ? [d.lng, d.lat] : null;
    };

    routes.forEach((route, idx) => {
      const stops = [...route.stops].sort((a, b) => a.sequence - b.sequence);
      if (stops.length === 0) return;

      const first = stops[0];
      const last = stops[stops.length - 1];
      // Only show vehicles that are active on this trip window
      if (simTime < first.arrivalTime || simTime > last.arrivalTime) return;

      let pos: [number, number] | null = null;
      let statusLabel = "Driving";

      // Check if parked at a stop (assembly/breakdown/depot)
      for (let i = 0; i < stops.length; i += 1) {
        const st = stops[i];
        if (simTime >= st.arrivalTime && simTime <= st.departureTime) {
          pos = getStopCoord(route, st);
          if (st.stopType === "job" && st.jobId) {
            const j = jobById.get(st.jobId);
            statusLabel = j
              ? j.type === "delivery"
                ? "Assembly"
                : "Breakdown"
              : "On site";
          } else {
            statusLabel = "At depot";
          }
          break;
        }
        // Check if driving between stop i and stop i+1
        const next = stops[i + 1];
        if (next && simTime > st.departureTime && simTime < next.arrivalTime) {
          const span = Math.max(1, next.arrivalTime - st.departureTime);
          const t = Math.min(1, Math.max(0, (simTime - st.departureTime) / span));
          const legs = route.geometryPolyline
            ? route.geometryPolyline.split("\n").filter(Boolean)
            : [];
          const legCoords = legs[i] ? decodeValhallaShape(legs[i]) : [];
          if (legCoords.length >= 2) {
            const fIdx = t * (legCoords.length - 1);
            const lo = Math.floor(fIdx);
            const hi = Math.min(legCoords.length - 1, lo + 1);
            const frac = fIdx - lo;
            pos = [
              legCoords[lo][0] + (legCoords[hi][0] - legCoords[lo][0]) * frac,
              legCoords[lo][1] + (legCoords[hi][1] - legCoords[lo][1]) * frac,
            ];
          } else {
            const a = getStopCoord(route, st);
            const b = getStopCoord(route, next);
            if (a && b) {
              pos = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
            }
          }
          break;
        }
      }

      if (!pos) return;
      const color = getRouteColor(idx);
      const shortName = route.vehicleLabel
        .replace(/\(.*\)/, "")
        .trim()
        .slice(0, 14);

      const el = document.createElement("div");
      el.style.cssText =
        `display:inline-flex;align-items:center;gap:5px;padding:4px 8px 4px 5px;` +
        `border-radius:999px;background:#09090B;border:2px solid ${color};` +
        `color:#FAFAFA;font-family:"JetBrains Mono",monospace;font-size:10px;font-weight:700;` +
        `box-shadow:0 0 0 4px ${color}33,0 6px 18px rgba(0,0,0,0.55);white-space:nowrap;pointer-events:auto;`;
      el.innerHTML =
        `<span style="display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:50%;background:${color};color:#09090B;">` +
        `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">` +
        `<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/>` +
        `<path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/>` +
        `<circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg></span>` +
        `<span>${escapeHtml(shortName)} · ${escapeHtml(statusLabel)}</span>`;

      const marker = new maplibregl.Marker({ element: el, anchor: "center" })
        .setLngLat(pos)
        .addTo(map);
      simMarkersRef.current.push(marker);
    });
  }, [mapReady, routes, jobs, depots, simBounds, simTime]);

  const markersRef = useRef<MapLibreMarker[]>([]);
  const pickMarkerRef = useRef<MapLibreMarker | null>(null);
  const draftMarkersRef = useRef<MapLibreMarker[]>([]);
  const hasAutoFittedRef = useRef(false);

  const modeRef = useRef(mode);
  modeRef.current = mode;
  const onPickJobPinRef = useRef(onPickJobPin);
  onPickJobPinRef.current = onPickJobPin;
  const onAddClosurePointRef = useRef(onAddClosurePoint);
  onAddClosurePointRef.current = onAddClosurePoint;

  // Initialize MapLibre once
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const maplibregl = await import("maplibre-gl");
        if (cancelled || !containerRef.current) return;
        maplibreRef.current = maplibregl;

        const map = new maplibregl.Map({
          container: containerRef.current,
          style: isLightThemeActive()
            ? OPENFREEMAP_LIGHT_STYLE
            : OPENFREEMAP_DARK_STYLE,
          center: ADDIS_CENTER,
          zoom: 12,
        });

        map.addControl(new maplibregl.NavigationControl(), "top-right");

        map.on("load", () => {
          if (cancelled) return;
          setMapError(null);
          if (!isLightThemeActive()) {
            boostDarkMapLabels(map);
          }
          ensureGeoJsonLayers(map);
          setMapReady(true);
        });

        map.on("click", (e: MapMouseEvent) => {
          const currentMode = modeRef.current;
          const lat = Number(e.lngLat.lat.toFixed(6));
          const lng = Number(e.lngLat.lng.toFixed(6));
          if (currentMode === "pick-job") {
            onPickJobPinRef.current({ lat, lng });
          } else if (currentMode === "draw-closure") {
            onAddClosurePointRef.current([lng, lat]);
          }
        });

        map.on("error", (ev: unknown) => {
          if (cancelled) return;
          // Ignore non-fatal tile/glyph/style-property warnings once the map style loads
          if (map.isStyleLoaded()) return;
          const errMsg =
            ev && typeof ev === "object" && "error" in ev && ev.error instanceof Error
              ? ev.error.message
              : "";
          if (/Failed to fetch|NetworkError|style\.json/i.test(errMsg)) {
            setMapError("Map tiles temporarily unreachable.");
          }
        });

        mapRef.current = map;

        const ro = new ResizeObserver(() => {
          map.resize();
        });
        ro.observe(containerRef.current);
        (map as unknown as { __ro?: ResizeObserver }).__ro = ro;
      } catch (err) {
        if (!cancelled) {
          setMapError(
            err instanceof Error
              ? `Map init error: ${err.message}`
              : "Interactive map failed to initialize in this browser.",
          );
        }
      }
    })();

    return () => {
      cancelled = true;
      const m = mapRef.current as unknown as { __ro?: ResizeObserver } | null;
      m?.__ro?.disconnect();
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      draftMarkersRef.current.forEach((m) => m.remove());
      draftMarkersRef.current = [];
      pickMarkerRef.current?.remove();
      pickMarkerRef.current = null;
      simMarkersRef.current.forEach((m) => m.remove());
      simMarkersRef.current = [];
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  // Swap basemap style live whenever Vortex toggles light / dark mode
  const appliedThemeRef = useRef<boolean | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (appliedThemeRef.current === null) {
      appliedThemeRef.current = isLight;
      return;
    }
    if (appliedThemeRef.current === isLight) return;
    appliedThemeRef.current = isLight;

    setMapReady(false);
    map.once("style.load", () => {
      if (!isLight) {
        boostDarkMapLabels(map);
      }
      ensureGeoJsonLayers(map);
      setMapReady(true);
    });
    map.setStyle(isLight ? OPENFREEMAP_LIGHT_STYLE : OPENFREEMAP_DARK_STYLE);
  }, [isLight, mapReady]);

  // Update cursor when mode changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getCanvas().style.cursor =
      mode === "pick-job" || mode === "draw-closure" ? "crosshair" : "";
  }, [mode, mapReady]);

  // Render route polylines + markers (depots, assigned stop pills, unassigned jobs)
  useEffect(() => {
    const map = mapRef.current;
    const maplibregl = maplibreRef.current;
    if (!map || !maplibregl || !mapReady) return;

    ensureGeoJsonLayers(map);

    // 1. Update routes GeoJSON
    const routeFeatures: Array<{
      type: "Feature";
      properties: { vehicleLabel: string; color: string };
      geometry: { type: "LineString"; coordinates: [number, number][] };
    }> = [];
    routes.forEach((route, idx) => {
      const color = getRouteColor(idx);
      const legs = decodeValhallaShape(route.geometryPolyline);
      legs.forEach((coords) => {
        routeFeatures.push({
          type: "Feature",
          properties: {
            vehicleLabel: route.vehicleLabel,
            color,
          },
          geometry: {
            type: "LineString",
            coordinates: coords,
          },
        });
      });
    });

    const routesSource = map.getSource(ROUTES_SOURCE_ID) as GeoJSONSource | undefined;
    routesSource?.setData({
      type: "FeatureCollection",
      features: routeFeatures,
    });

    // 2. Rebuild DOM markers
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    const bounds = new maplibregl.LngLatBounds();
    let hasBounds = false;
    const jobById = new Map(jobs.map((j) => [j.id, j]));
    const assignedJobIds = new Set<string>();

    // Depot pins (black + yellow)
    for (const depot of depots) {
      const el = document.createElement("div");
      el.style.cssText = [
        "display:flex",
        "align-items:center",
        "gap:5px",
        "background:#09090B",
        "color:#FDE047",
        "border:2px solid #FDE047",
        "border-radius:999px",
        "padding:3px 9px",
        "font-family:'Inter',sans-serif",
        "font-size:11px",
        "font-weight:700",
        "letter-spacing:0.03em",
        "box-shadow:0 4px 14px rgba(0,0,0,0.55)",
        "cursor:pointer",
        "white-space:nowrap",
      ].join(";");
      el.innerHTML = `<span style="width:7px;height:7px;border-radius:999px;background:#FDE047;display:inline-block;"></span><span>DEPOT</span>`;

      const popup = new maplibregl.Popup({
        offset: 18,
        className: "vortex-dispatch-popup",
      }).setHTML(`
        <div>
          <div style="font-size:10px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#FDE047;margin-bottom:2px;">Warehouse Depot</div>
          <div style="font-size:13px;font-weight:700;color:#FAFAFA;padding-right:16px;">${escapeHtml(depot.name)}</div>
          <div style="font-size:11px;color:#A1A1AA;margin-top:3px;">${escapeHtml(depot.address)}</div>
          <div style="margin-top:6px;font-family:'JetBrains Mono',monospace;font-size:10px;color:#E4E4E7;">Hours: ${escapeHtml(depot.openTime)}–${escapeHtml(depot.closeTime)}</div>
        </div>
      `);

      const marker = new maplibregl.Marker({ element: el, anchor: "center" })
        .setLngLat([depot.lng, depot.lat])
        .setPopup(popup)
        .addTo(map);
      markersRef.current.push(marker);
      bounds.extend([depot.lng, depot.lat]);
      hasBounds = true;
    }

    // Planned route stop pill pins
    routes.forEach((route, rIdx) => {
      const routeColor = getRouteColor(rIdx);
      const sortedStops = [...route.stops].sort((a, b) => a.sequence - b.sequence);
      let stopNum = 0;

      for (const stop of sortedStops) {
        if (stop.stopType !== "job" || !stop.jobId) continue;
        const job = jobById.get(stop.jobId);
        if (!job) continue;
        stopNum += 1;
        assignedJobIds.add(job.id);

        const isDelivery = job.type === "delivery";
        const pillBg = isDelivery ? "#3E93DE" : "#E8A030";
        const isHighlighted = highlightedJobId === job.id;

        const el = document.createElement("div");
        el.style.cssText = [
          "display:inline-flex",
          "align-items:center",
          "gap:4px",
          `background:${pillBg}`,
          "color:#09090B",
          `border:2px solid ${isHighlighted ? "#FDE047" : "#09090B"}`,
          "border-radius:999px",
          "padding:2px 7px 2px 3px",
          "font-family:'JetBrains Mono',monospace",
          "font-size:10px",
          "font-weight:700",
          "line-height:1.15",
          `box-shadow:${isHighlighted ? "0 0 0 3px rgba(253,224,71,0.45),0 6px 16px rgba(0,0,0,0.55)" : "0 4px 12px rgba(0,0,0,0.45)"}`,
          "cursor:pointer",
          "white-space:nowrap",
          "transition:transform 0.12s ease",
        ].join(";");
        el.innerHTML = `<span style="display:inline-flex;align-items:center;justify-content:center;min-width:16px;height:16px;padding:0 3px;border-radius:999px;background:#09090B;color:${routeColor};font-size:9px;font-weight:800;">${stopNum}</span><span>${secondsToHHMM(stop.arrivalTime)}–${secondsToHHMM(stop.departureTime)}</span>`;

        const popup = new maplibregl.Popup({
          offset: 18,
          className: "vortex-dispatch-popup",
        }).setHTML(
          buildJobPopupHtml(job, {
            sequence: stopNum,
            arrivalTime: stop.arrivalTime,
            departureTime: stop.departureTime,
            vehicleLabel: route.vehicleLabel,
            color: routeColor,
          }),
        );

        const marker = new maplibregl.Marker({ element: el, anchor: "bottom" })
          .setLngLat([job.lng, job.lat])
          .setPopup(popup)
          .addTo(map);
        markersRef.current.push(marker);
        bounds.extend([job.lng, job.lat]);
        hasBounds = true;
      }
    });

    // Unassigned / unrouted jobs
    for (const job of jobs) {
      if (assignedJobIds.has(job.id)) continue;
      const isDelivery = job.type === "delivery";
      const accent = isDelivery ? "#3E93DE" : "#E8A030";
      const isHighlighted = highlightedJobId === job.id;

      const el = document.createElement("div");
      el.style.cssText = [
        "display:inline-flex",
        "align-items:center",
        "gap:4px",
        "background:#18181B",
        "color:#FAFAFA",
        `border:2px solid ${isHighlighted ? "#FDE047" : accent}`,
        "border-radius:999px",
        "padding:2px 7px",
        "font-family:'Inter',sans-serif",
        "font-size:10px",
        "font-weight:600",
        "box-shadow:0 3px 10px rgba(0,0,0,0.45)",
        "cursor:pointer",
        "white-space:nowrap",
        "max-width:140px",
        "overflow:hidden",
        "text-overflow:ellipsis",
      ].join(";");
      const shortTitle =
        job.title.length > 16 ? `${job.title.slice(0, 15)}…` : job.title;
      el.innerHTML = `<span style="width:6px;height:6px;border-radius:999px;background:${accent};flex-shrink:0;"></span><span style="overflow:hidden;text-overflow:ellipsis;">${escapeHtml(shortTitle)}</span>`;

      const popup = new maplibregl.Popup({
        offset: 18,
        className: "vortex-dispatch-popup",
      }).setHTML(buildJobPopupHtml(job));

      const marker = new maplibregl.Marker({ element: el, anchor: "bottom" })
        .setLngLat([job.lng, job.lat])
        .setPopup(popup)
        .addTo(map);
      markersRef.current.push(marker);
      bounds.extend([job.lng, job.lat]);
      hasBounds = true;
    }

    // Include route polyline points in bounds
    for (const f of routeFeatures) {
      for (const coord of f.geometry.coordinates) {
        bounds.extend(coord as [number, number]);
        hasBounds = true;
      }
    }

    // Auto-fit when routes arrive or on initial data load
    if (hasBounds && (routes.length > 0 || !hasAutoFittedRef.current)) {
      hasAutoFittedRef.current = true;
      map.fitBounds(bounds, { padding: 64, maxZoom: 15, duration: 550 });
    }
  }, [depots, jobs, routes, highlightedJobId, mapReady]);

  // Render active road alerts polygons
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    ensureGeoJsonLayers(map);

    const activeFeatures: Array<{
      type: "Feature";
      properties: { id: string; label: string };
      geometry: { type: "Polygon"; coordinates: [number, number][][] };
    }> = roadAlerts
      .filter((a) => a.active && a.polygon.length >= 3)
      .map((a) => {
        const ring = a.polygon;
        const first = ring[0];
        const last = ring[ring.length - 1];
        const closed =
          first[0] === last[0] && first[1] === last[1] ? ring : [...ring, first];
        return {
          type: "Feature",
          properties: { id: a.id, label: a.label },
          geometry: { type: "Polygon", coordinates: [closed] },
        };
      });

    const source = map.getSource(ALERTS_SOURCE_ID) as GeoJSONSource | undefined;
    source?.setData({ type: "FeatureCollection", features: activeFeatures });
  }, [roadAlerts, mapReady]);

  // Render draft closure points & preview polygon
  useEffect(() => {
    const map = mapRef.current;
    const maplibregl = maplibreRef.current;
    if (!map || !maplibregl || !mapReady) return;
    ensureGeoJsonLayers(map);

    draftMarkersRef.current.forEach((m) => m.remove());
    draftMarkersRef.current = [];

    for (const [idx, pt] of draftClosurePoints.entries()) {
      const el = document.createElement("div");
      el.style.cssText = [
        "width:16px",
        "height:16px",
        "border-radius:999px",
        "background:#FDE047",
        "color:#09090B",
        "border:2px solid #09090B",
        "display:flex",
        "align-items:center",
        "justify-content:center",
        "font-family:'JetBrains Mono',monospace",
        "font-size:9px",
        "font-weight:800",
        "box-shadow:0 2px 6px rgba(0,0,0,0.4)",
      ].join(";");
      el.textContent = String(idx + 1);
      const marker = new maplibregl.Marker({ element: el, anchor: "center" })
        .setLngLat(pt)
        .addTo(map);
      draftMarkersRef.current.push(marker);
    }

    const features: Array<
      | {
          type: "Feature";
          properties: Record<string, never>;
          geometry: { type: "Polygon"; coordinates: [number, number][][] };
        }
      | {
          type: "Feature";
          properties: Record<string, never>;
          geometry: { type: "LineString"; coordinates: [number, number][] };
        }
    > = [];
    const previewPoly = draftPointsToPolygon(draftClosurePoints);
    if (previewPoly) {
      features.push({
        type: "Feature",
        properties: {},
        geometry: { type: "Polygon", coordinates: [previewPoly] },
      });
    } else if (draftClosurePoints.length >= 2) {
      features.push({
        type: "Feature",
        properties: {},
        geometry: { type: "LineString", coordinates: draftClosurePoints },
      });
    }

    const source = map.getSource(DRAFT_SOURCE_ID) as GeoJSONSource | undefined;
    source?.setData({ type: "FeatureCollection", features });
  }, [draftClosurePoints, mapReady]);

  // Purple preview marker for Pick Pin on Map
  useEffect(() => {
    const map = mapRef.current;
    const maplibregl = maplibreRef.current;
    if (!map || !maplibregl || !mapReady) return;

    if (!pickedPin) {
      pickMarkerRef.current?.remove();
      pickMarkerRef.current = null;
      return;
    }

    if (!pickMarkerRef.current) {
      pickMarkerRef.current = new maplibregl.Marker({
        color: "#6E56CF",
        draggable: true,
      })
        .setLngLat([pickedPin.lng, pickedPin.lat])
        .addTo(map);

      pickMarkerRef.current.on("dragend", () => {
        const pos = pickMarkerRef.current?.getLngLat();
        if (!pos) return;
        onPickJobPinRef.current({
          lat: Number(pos.lat.toFixed(6)),
          lng: Number(pos.lng.toFixed(6)),
        });
      });
    } else {
      pickMarkerRef.current.setLngLat([pickedPin.lng, pickedPin.lat]);
    }
  }, [pickedPin, mapReady]);

  // Fly to focused stop when requested by sidebar
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !focusTarget) return;
    map.easeTo({
      center: [focusTarget.lng, focusTarget.lat],
      zoom: Math.max(map.getZoom(), 14),
      duration: 450,
    });
  }, [focusTarget, mapReady]);

  return (
    <div className="relative h-full w-full overflow-hidden rounded-xl border bg-[var(--surface)]" style={{ borderColor: "var(--border)" }}>
      <div ref={containerRef} className="h-full w-full" />

      {/* Active mode banner */}
      {mode === "pick-job" && (
        <div
          className="pointer-events-none absolute left-3 top-3 z-10 inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-semibold shadow-lg backdrop-blur-md"
          style={{
            background: "rgba(24, 24, 27, 0.92)",
            borderColor: "#6E56CF",
            color: "#FAFAFA",
          }}
        >
          <span className="h-2 w-2 rounded-full bg-[#6E56CF]" />
          Click map to place job pin (or drag purple marker)
        </div>
      )}

      {mode === "draw-closure" && (
        <div
          className="pointer-events-none absolute left-3 top-3 z-10 inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-semibold shadow-lg backdrop-blur-md"
          style={{
            background: "rgba(24, 24, 27, 0.92)",
            borderColor: "#EF4444",
            color: "#FAFAFA",
          }}
        >
          <span className="h-2 w-2 rounded-full bg-[#EF4444]" />
          {draftClosurePoints.length === 0
            ? "Click 2 points for a 30m road block, or 3+ for a polygon"
            : draftClosurePoints.length === 1
              ? "Click 1 more point (auto-buffered rectangle) or continue"
              : `${draftClosurePoints.length} points placed · save closure in sidebar`}
        </div>
      )}

      {/* Animated fleet playback scrubber */}
      {simBounds && simTime !== null && (
        <div
          className="absolute bottom-8 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2.5 rounded-full border px-3 py-1.5 shadow-xl backdrop-blur-md"
          style={{
            background: isLight
              ? "rgba(255, 255, 255, 0.94)"
              : "rgba(24, 24, 27, 0.94)",
            borderColor: isLight
              ? "rgba(234, 179, 8, 0.55)"
              : "rgba(253, 224, 71, 0.35)",
            color: isLight ? "#09090B" : "#FAFAFA",
            minWidth: "260px",
          }}
        >
          <button
            type="button"
            onClick={() => {
              if (simTime >= simBounds.max) setSimTime(simBounds.min);
              setSimPlaying((p) => !p);
            }}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#FDE047] text-[#09090B] transition hover:bg-[#FACC15]"
            aria-label={simPlaying ? "Pause simulation" : "Play simulation"}
          >
            {simPlaying ? (
              <Pause className="h-3.5 w-3.5" />
            ) : (
              <Play className="h-3.5 w-3.5 translate-x-[1px]" />
            )}
          </button>
          <input
            type="range"
            min={simBounds.min}
            max={simBounds.max}
            step={60}
            value={simTime}
            onChange={(e) => {
              setSimPlaying(false);
              setSimTime(Number(e.target.value));
            }}
            className="h-1.5 flex-1 cursor-pointer accent-[#FDE047]"
          />
          <span
            className="w-11 shrink-0 text-right text-[11px] font-bold"
            style={{
              fontFamily: '"JetBrains Mono", monospace',
              color: isLight ? "#A16207" : "#FDE047",
            }}
          >
            {secondsToHHMM(simTime)}
          </span>
        </div>
      )}

      {/* Map legend (hidden while active mode banner occupies top-left) */}
      {mode === "view" && (
        <div
          className="pointer-events-none absolute left-3 top-3 z-10 hidden sm:flex items-center gap-3 rounded-lg border px-2.5 py-1.5 text-[10px] font-medium backdrop-blur-md"
          style={{
            background: isLight
              ? "rgba(255, 255, 255, 0.9)"
              : "rgba(24, 24, 27, 0.88)",
            borderColor: isLight
              ? "rgba(228, 228, 231, 0.95)"
              : "rgba(63, 63, 70, 0.75)",
            color: isLight ? "#18181B" : "#E4E4E7",
          }}
        >
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#FDE047] ring-1 ring-[#09090B]" />
            Depot
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#3E93DE]" />
            Delivery
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#E8A030]" />
            Pickup
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-3 rounded-[2px] border border-dashed border-[#EF4444] bg-[#EF4444]/30" />
            Closure
          </span>
        </div>
      )}

      {mapError && (
        <div
          className="absolute bottom-3 right-3 z-10 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium backdrop-blur-md"
          style={{
            background: "rgba(24, 24, 27, 0.92)",
            borderColor: "#E8A030",
            color: "#E8A030",
          }}
        >
          {mapError}
        </div>
      )}
    </div>
  );
}
