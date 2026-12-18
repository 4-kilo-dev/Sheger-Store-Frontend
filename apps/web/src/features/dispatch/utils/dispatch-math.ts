import type { Depot, Job, PlanRoute, PlanStop } from "../services/dispatch-board.api";

export const ROUTE_COLORS = [
  "#38BDF8", // electric sky (high contrast on dark & light maps)
  "#34D399", // emerald
  "#FB7185", // rose coral
  "#A78BFA", // violet
  "#F97316", // vivid orange
] as const;

export const FUEL_PRICE_ETB_PER_LITER = 160;
export const FUEL_LITERS_PER_KM = 0.14;
const ROAD_TORTUOSITY_FACTOR = 1.32;

export function getRouteColor(index: number): string {
  return ROUTE_COLORS[index % ROUTE_COLORS.length];
}

/** Converts seconds since midnight to "HH:MM". */
export function secondsToHHMM(sec: number): string {
  const clamped = Math.max(0, Math.round(sec));
  const h = Math.floor(clamped / 3600) % 24;
  const m = Math.floor((clamped % 3600) / 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function formatDistanceKm(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return "0.0 km";
  return `${(meters / 1000).toFixed(1)} km`;
}

export function formatDuration(seconds: number): string {
  const mins = Math.round(Math.max(0, seconds) / 60);
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

/**
 * Decodes a single Valhalla precision-6 encoded polyline into [lng, lat][] coordinates.
 */
export function decodePolyline6(encoded: string): [number, number][] {
  const coords: [number, number][] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  const factor = 1e6;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    const dlat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += dlat;

    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    const dlng = result & 1 ? ~(result >> 1) : result >> 1;
    lng += dlng;

    coords.push([lng / factor, lat / factor]);
  }

  return coords;
}

/**
 * Splits a multi-leg Valhalla shape (joined by "\n") and decodes each leg independently.
 */
export function decodeValhallaShape(shape: string | null | undefined): [number, number][][] {
  if (!shape) return [];
  return shape
    .split("\n")
    .map((leg) => leg.trim())
    .filter(Boolean)
    .map((leg) => decodePolyline6(leg))
    .filter((pts) => pts.length >= 2);
}

/** Great-circle distance in kilometers between two lat/lng points. */
export function haversineKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface FuelSavingsMetrics {
  directBaselineKm: number;
  optimizedKm: number;
  savedKm: number;
  savedPct: number;
  litersSaved: number;
  etbSaved: number;
}

/**
 * Compares the optimized total route distance against naive direct round-trips
 * (depot -> job -> depot) for every assigned job.
 */
export function computeFuelSavings(
  routes: PlanRoute[],
  jobById: Map<string, Job>,
  depot: Depot | undefined,
): FuelSavingsMetrics {
  const optimizedKm = routes.reduce((acc, r) => acc + r.distanceM / 1000, 0);
  if (!depot || routes.length === 0) {
    return {
      directBaselineKm: 0,
      optimizedKm,
      savedKm: 0,
      savedPct: 0,
      litersSaved: 0,
      etbSaved: 0,
    };
  }

  let directBaselineKm = 0;
  for (const route of routes) {
    for (const stop of route.stops) {
      if (stop.stopType !== "job" || !stop.jobId) continue;
      const job = jobById.get(stop.jobId);
      if (!job) continue;
      directBaselineKm += 2 * haversineKm(depot, job) * ROAD_TORTUOSITY_FACTOR;
    }
  }

  const savedKm = Math.max(0, directBaselineKm - optimizedKm);
  const savedPct =
    directBaselineKm > 0 ? Math.round((savedKm / directBaselineKm) * 100) : 0;
  const litersSaved = savedKm * FUEL_LITERS_PER_KM;
  const etbSaved = Math.round(litersSaved * FUEL_PRICE_ETB_PER_LITER);

  return {
    directBaselineKm,
    optimizedKm,
    savedKm,
    savedPct,
    litersSaved,
    etbSaved,
  };
}

export interface PeakLoadMetrics {
  peakCases: number;
  peakWeightKg: number;
  deliveredCases: number;
  pickedUpCases: number;
  deliveredWeightKg: number;
  pickedUpWeightKg: number;
}

/**
 * Computes true peak on-board load across a route:
 * Deliveries start on the truck and are unloaded at each stop;
 * pickups are loaded at each stop.
 */
export function computePeakLoad(
  stops: PlanStop[],
  jobById: Map<string, Job>,
): PeakLoadMetrics {
  const ordered = [...stops].sort((a, b) => a.sequence - b.sequence);
  let deliveredCases = 0;
  let deliveredWeightKg = 0;
  let pickedUpCases = 0;
  let pickedUpWeightKg = 0;

  for (const s of ordered) {
    if (s.stopType !== "job" || !s.jobId) continue;
    const job = jobById.get(s.jobId);
    if (!job) continue;
    if (job.type === "delivery") {
      deliveredCases += job.cases;
      deliveredWeightKg += job.weightKg;
    } else {
      pickedUpCases += job.cases;
      pickedUpWeightKg += job.weightKg;
    }
  }

  let currentCases = deliveredCases;
  let currentWeight = deliveredWeightKg;
  let peakCases = currentCases;
  let peakWeightKg = currentWeight;

  for (const s of ordered) {
    if (s.stopType !== "job" || !s.jobId) continue;
    const job = jobById.get(s.jobId);
    if (!job) continue;
    if (job.type === "delivery") {
      currentCases -= job.cases;
      currentWeight -= job.weightKg;
    } else {
      currentCases += job.cases;
      currentWeight += job.weightKg;
    }
    if (currentCases > peakCases) peakCases = currentCases;
    if (currentWeight > peakWeightKg) peakWeightKg = currentWeight;
  }

  return {
    peakCases,
    peakWeightKg,
    deliveredCases,
    pickedUpCases,
    deliveredWeightKg,
    pickedUpWeightKg,
  };
}

/**
 * Converts 2 clicked [lng, lat] points into a closed ~30m half-width rectangle
 * polygon suitable for Valhalla `exclude_polygons`.
 */
export function bufferTwoPointClosure(
  p1: [number, number],
  p2: [number, number],
  halfWidthMeters = 30,
): [number, number][] {
  const [lng1, lat1] = p1;
  const [lng2, lat2] = p2;
  const meanLatRad = (((lat1 + lat2) / 2) * Math.PI) / 180;
  const metersPerDegLat = 111_320;
  const metersPerDegLng = 111_320 * Math.cos(meanLatRad);

  const dx = (lng2 - lng1) * metersPerDegLng;
  const dy = (lat2 - lat1) * metersPerDegLat;
  const len = Math.hypot(dx, dy);

  // Fallback square if user clicks nearly the same spot twice
  if (len < 1) {
    const dLat = halfWidthMeters / metersPerDegLat;
    const dLng = halfWidthMeters / metersPerDegLng;
    return [
      [lng1 - dLng, lat1 - dLat],
      [lng1 + dLng, lat1 - dLat],
      [lng1 + dLng, lat1 + dLat],
      [lng1 - dLng, lat1 + dLat],
      [lng1 - dLng, lat1 - dLat],
    ];
  }

  const nx = (-dy / len) * halfWidthMeters;
  const ny = (dx / len) * halfWidthMeters;

  const offLng = nx / metersPerDegLng;
  const offLat = ny / metersPerDegLat;

  const c1: [number, number] = [lng1 + offLng, lat1 + offLat];
  const c2: [number, number] = [lng2 + offLng, lat2 + offLat];
  const c3: [number, number] = [lng2 - offLng, lat2 - offLat];
  const c4: [number, number] = [lng1 - offLng, lat1 - offLat];

  return [c1, c2, c3, c4, c1];
}

/**
 * Turns 2 points into a buffered rectangle or 3+ points into a closed polygon ring.
 */
export function draftPointsToPolygon(
  points: [number, number][],
): [number, number][] | null {
  if (points.length < 2) return null;
  if (points.length === 2) {
    return bufferTwoPointClosure(points[0], points[1], 30);
  }
  const first = points[0];
  const last = points[points.length - 1];
  if (first[0] === last[0] && first[1] === last[1]) {
    return points;
  }
  return [...points, first];
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
