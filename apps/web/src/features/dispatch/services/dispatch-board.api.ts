export const DISPATCH_API_BASE = (
  import.meta.env.VITE_DISPATCH_API_URL ?? "http://localhost:4000"
)
  .trim()
  .replace(/\/+$/, "");

export type VehicleProfile = "auto" | "truck" | "motorcycle";
export type JobType = "delivery" | "pickup";
export type JobStatus = "unassigned" | "planned" | "in_progress" | "completed";
export type StopType = "start" | "job" | "end";

export interface Depot {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  openTime: string;
  closeTime: string;
}

export interface Vehicle {
  id: string;
  label: string;
  profile: VehicleProfile;
  depotId: string;
  shiftStart: string;
  shiftEnd: string;
  capacityCases: number;
  capacityWeightKg: number;
  active: boolean;
}

export interface UpdateVehicleInput {
  label?: string;
  profile?: VehicleProfile;
  shiftStart?: string;
  shiftEnd?: string;
  capacityCases?: number;
  capacityWeightKg?: number;
  active?: boolean;
}

export interface Job {
  id: string;
  externalRef?: string | null;
  title: string;
  type: JobType;
  address: string;
  lat: number;
  lng: number;
  serviceDurationSec: number;
  cases: number;
  weightKg: number;
  serviceDate: string;
  timeWindowStart: string;
  timeWindowEnd: string;
  priority: number;
  status: JobStatus;
  notes?: string | null;
  createdAt?: string;
}

export interface CreateJobInput {
  externalRef?: string | null;
  title: string;
  type: JobType;
  address: string;
  lat: number;
  lng: number;
  serviceDurationSec: number;
  cases: number;
  weightKg: number;
  serviceDate: string;
  timeWindowStart: string;
  timeWindowEnd: string;
  priority?: number;
  notes?: string | null;
}

export interface RoadAlert {
  id: string;
  label: string;
  reason?: string | null;
  polygon: [number, number][]; // [lng, lat][]
  active: boolean;
  createdAt?: string;
}

export interface CreateRoadAlertInput {
  label: string;
  reason?: string | null;
  polygon: [number, number][];
  active?: boolean;
}

export interface GeocodeResult {
  name: string;
  label: string;
  lat: number;
  lng: number;
  city?: string;
  country?: string;
  source?: "nominatim" | "photon";
}

export interface PlanStop {
  id: string;
  planRouteId: string;
  jobId: string | null;
  sequence: number;
  stopType: StopType;
  arrivalTime: number; // seconds since midnight
  departureTime: number; // seconds since midnight
  waitingSec: number;
}

export interface PlanRoute {
  id: string;
  planId: string;
  vehicleId: string;
  vehicleLabel: string;
  geometryPolyline: string | null;
  durationSec: number;
  distanceM: number;
  stops: PlanStop[];
}

export interface UnassignedJob {
  jobId: string | null;
  title: string;
  description: string;
}

export interface DispatchPlanSummary {
  id: string;
  planDate: string;
  status: "draft" | "published";
  totalDurationSec: number;
  totalDistanceM: number;
  unassignedCount: number;
  rawUnassigned?: UnassignedJob[] | null;
  createdAt?: string;
}

export interface OptimizePlanResponse {
  plan: DispatchPlanSummary;
  routes: PlanRoute[];
  unassigned: UnassignedJob[];
}

export interface OptimizePlanInput {
  serviceDate: string;
  speedMultiplier?: number;
  excludePolygons?: [number, number][][];
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (init?.body && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  let res: Response;
  try {
    res = await fetch(`${DISPATCH_API_BASE}${path}`, {
      ...init,
      headers,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Network error reaching dispatch API";
    throw new Error(
      `Dispatch API unreachable at ${DISPATCH_API_BASE}: ${message}`,
    );
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (typeof data?.error === "string") {
        message = data.error;
      } else if (data?.fieldErrors) {
        const firstField = Object.entries(data.fieldErrors).find(
          ([, v]) => Array.isArray(v) && v.length > 0,
        );
        if (firstField) {
          message = `${firstField[0]}: ${(firstField[1] as string[])[0]}`;
        }
      }
    } catch {
      // keep default status error
    }
    throw new Error(message);
  }

  return res.json() as Promise<T>;
}

export function getDepots(): Promise<Depot[]> {
  return request<Depot[]>("/api/depots");
}

export function getVehicles(): Promise<Vehicle[]> {
  return request<Vehicle[]>("/api/vehicles");
}

export function updateVehicle(
  id: string,
  body: UpdateVehicleInput,
): Promise<Vehicle> {
  return request<Vehicle>(`/api/vehicles/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

export function getJobs(date?: string): Promise<Job[]> {
  const qs = date ? `?date=${encodeURIComponent(date)}` : "";
  return request<Job[]>(`/api/jobs${qs}`);
}

export function createJob(body: CreateJobInput): Promise<Job> {
  return request<Job>("/api/jobs", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function getRoadAlerts(): Promise<RoadAlert[]> {
  return request<RoadAlert[]>("/api/road-alerts");
}

export function createRoadAlert(body: CreateRoadAlertInput): Promise<RoadAlert> {
  return request<RoadAlert>("/api/road-alerts", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function toggleRoadAlert(
  id: string,
  active: boolean,
): Promise<RoadAlert> {
  return request<RoadAlert>(`/api/road-alerts/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ active }),
  });
}

export function deleteRoadAlert(
  id: string,
): Promise<{ deleted: boolean; id: string }> {
  return request<{ deleted: boolean; id: string }>(
    `/api/road-alerts/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
}

export async function geocode(q: string): Promise<GeocodeResult[]> {
  const trimmed = q.trim();
  if (trimmed.length < 2) return [];
  const data = await request<{ results: GeocodeResult[] }>(
    `/api/geocode?q=${encodeURIComponent(trimmed)}`,
  );
  return data.results ?? [];
}

export function optimizePlan(
  input: OptimizePlanInput,
): Promise<OptimizePlanResponse> {
  return request<OptimizePlanResponse>("/api/plans/optimize", {
    method: "POST",
    body: JSON.stringify({
      serviceDate: input.serviceDate,
      speedMultiplier: input.speedMultiplier ?? 1.0,
      ...(input.excludePolygons?.length
        ? { excludePolygons: input.excludePolygons }
        : {}),
    }),
  });
}
