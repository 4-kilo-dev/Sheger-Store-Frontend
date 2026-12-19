import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Ban,
  Check,
  Clock,
  Crosshair,
  Fuel,
  Loader2,
  MapPin,
  Package,
  PanelLeftClose,
  Plus,
  Route,
  Search,
  Sparkles,
  Trash2,
  Truck,
  Undo2,
  Warehouse,
  Weight,
  X,
} from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { usePermissions } from "@/hooks/use-permissions";
import { PERMISSION } from "@/lib/auth/permission-keys";
import { getAddisToday } from "../config";
import {
  createJob,
  createRoadAlert,
  deleteRoadAlert,
  DISPATCH_API_BASE,
  geocode,
  getDepots,
  getJobs,
  getRoadAlerts,
  getVehicles,
  optimizePlan,
  toggleRoadAlert,
  updateVehicle,
  type GeocodeResult,
  type Job,
  type JobType,
  type OptimizePlanResponse,
  type Vehicle,
  type VehicleProfile,
} from "../services/dispatch-board.api";
import {
  computeFuelSavings,
  computePeakLoad,
  draftPointsToPolygon,
  formatDistanceKm,
  formatDuration,
  getRouteColor,
  secondsToHHMM,
} from "../utils/dispatch-math";
import {
  DispatchBoardMap,
  type FocusTarget,
  type MapMode,
} from "../components/DispatchBoardMap";

type TabId = "dispatch" | "jobs" | "fleet";

const TRAFFIC_OPTIONS = [
  { value: 1.0, label: "1.0×", hint: "Normal" },
  { value: 0.7, label: "0.7×", hint: "Moderate" },
  { value: 0.5, label: "0.5×", hint: "Heavy" },
] as const;

const inputCls =
  "h-8 w-full rounded-md border bg-[var(--surface-2)] px-2.5 text-[12px] text-foreground placeholder:text-[var(--text-3)] outline-none transition focus:border-[var(--accent)]";

function VehicleCapacityCard({
  vehicle,
  onSave,
  isSaving,
}: {
  vehicle: Vehicle;
  onSave: (id: string, body: Partial<Vehicle>) => Promise<void>;
  isSaving: boolean;
}) {
  const [label, setLabel] = useState(vehicle.label);
  const [profile, setProfile] = useState<VehicleProfile>(vehicle.profile);
  const [capacityCases, setCapacityCases] = useState(String(vehicle.capacityCases));
  const [capacityWeightKg, setCapacityWeightKg] = useState(
    String(vehicle.capacityWeightKg),
  );
  const [shiftStart, setShiftStart] = useState(vehicle.shiftStart);
  const [shiftEnd, setShiftEnd] = useState(vehicle.shiftEnd);
  const [active, setActive] = useState(vehicle.active);

  useEffect(() => {
    setLabel(vehicle.label);
    setProfile(vehicle.profile);
    setCapacityCases(String(vehicle.capacityCases));
    setCapacityWeightKg(String(vehicle.capacityWeightKg));
    setShiftStart(vehicle.shiftStart);
    setShiftEnd(vehicle.shiftEnd);
    setActive(vehicle.active);
  }, [vehicle]);

  const parsedCases = Math.max(0, Math.round(Number(capacityCases) || 0));
  const parsedWeight = Math.max(0, Math.round(Number(capacityWeightKg) || 0));

  const isDirty =
    label.trim() !== vehicle.label ||
    profile !== vehicle.profile ||
    parsedCases !== vehicle.capacityCases ||
    parsedWeight !== vehicle.capacityWeightKg ||
    shiftStart !== vehicle.shiftStart ||
    shiftEnd !== vehicle.shiftEnd ||
    active !== vehicle.active;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!label.trim()) {
      toast.error("Vehicle label is required");
      return;
    }
    await onSave(vehicle.id, {
      label: label.trim(),
      profile,
      capacityCases: parsedCases,
      capacityWeightKg: parsedWeight,
      shiftStart,
      shiftEnd,
      active,
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-lg border p-3 space-y-2.5 transition"
      style={{
        borderColor: isDirty ? "var(--accent)" : "var(--border)",
        background: "var(--surface)",
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <span
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md"
            style={{
              background: active ? "var(--accent-dim)" : "var(--surface-2)",
              color: active ? "var(--accent)" : "var(--text-3)",
            }}
          >
            <Truck className="h-3.5 w-3.5" />
          </span>
          <input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            aria-label="Vehicle label"
            className="h-7 min-w-0 flex-1 rounded bg-transparent px-1.5 text-[12px] font-semibold text-foreground outline-none focus:bg-[var(--surface-2)]"
          />
        </div>
        <button
          type="button"
          onClick={() => setActive((v) => !v)}
          className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold transition"
          style={{
            borderColor: active
              ? "rgba(48, 164, 108, 0.45)"
              : "var(--border)",
            background: active
              ? "rgba(48, 164, 108, 0.14)"
              : "var(--surface-2)",
            color: active ? "#30A46C" : "var(--text-3)",
          }}
        >
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ background: active ? "#30A46C" : "var(--text-3)" }}
          />
          {active ? "Active" : "Inactive"}
        </button>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <label className="block space-y-1">
          <span className="text-[10px] font-medium" style={{ color: "var(--text-2)" }}>
            Profile
          </span>
          <select
            value={profile}
            onChange={(e) => setProfile(e.target.value as VehicleProfile)}
            className={inputCls}
            style={{ borderColor: "var(--border)" }}
          >
            <option value="auto">Van / Auto</option>
            <option value="truck">Truck</option>
            <option value="motorcycle">Moto</option>
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-[10px] font-medium" style={{ color: "var(--text-2)" }}>
            Max Cases
          </span>
          <input
            type="number"
            min={0}
            value={capacityCases}
            onChange={(e) => setCapacityCases(e.target.value)}
            className={`${inputCls} font-data`}
            style={{ borderColor: "var(--border)" }}
          />
        </label>
        <label className="block space-y-1">
          <span className="text-[10px] font-medium" style={{ color: "var(--text-2)" }}>
            Max Weight kg
          </span>
          <input
            type="number"
            min={0}
            value={capacityWeightKg}
            onChange={(e) => setCapacityWeightKg(e.target.value)}
            className={`${inputCls} font-data`}
            style={{ borderColor: "var(--border)" }}
          />
        </label>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label className="block space-y-1">
          <span className="text-[10px] font-medium" style={{ color: "var(--text-2)" }}>
            Shift Start
          </span>
          <input
            type="time"
            value={shiftStart}
            onChange={(e) => setShiftStart(e.target.value)}
            className={`${inputCls} font-data`}
            style={{ borderColor: "var(--border)" }}
          />
        </label>
        <label className="block space-y-1">
          <span className="text-[10px] font-medium" style={{ color: "var(--text-2)" }}>
            Shift End
          </span>
          <input
            type="time"
            value={shiftEnd}
            onChange={(e) => setShiftEnd(e.target.value)}
            className={`${inputCls} font-data`}
            style={{ borderColor: "var(--border)" }}
          />
        </label>
      </div>

      <div className="flex items-center justify-between pt-0.5">
        <span className="text-[10px]" style={{ color: isDirty ? "var(--accent)" : "var(--text-3)" }}>
          {isDirty ? "Unsaved changes" : "Synced"}
        </span>
        <button
          type="submit"
          disabled={!isDirty || isSaving}
          className="inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-[11px] font-bold transition disabled:opacity-40"
          style={{
            background: "var(--accent)",
            color: "var(--accent-foreground)",
          }}
        >
          {isSaving ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <Check className="h-3 w-3" />
          )}
          Save
        </button>
      </div>
    </form>
  );
}

export function DispatchPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { canAny } = usePermissions();
  const search = useSearch({ strict: false }) as { date?: string };

  const hasAccess = canAny([
    PERMISSION.DRIVER_TRIP_VIEW,
    PERMISSION.DRIVER_TRIP_EDIT,
  ]);
  const canEdit = canAny([PERMISSION.DRIVER_TRIP_EDIT]);

  const initialDate =
    search?.date && /^\d{4}-\d{2}-\d{2}$/.test(search.date)
      ? search.date
      : getAddisToday();

  const [serviceDate, setServiceDate] = useState(initialDate);
  const [speedMultiplier, setSpeedMultiplier] = useState<number>(1.0);
  const [activeTab, setActiveTab] = useState<TabId>("dispatch");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [planResult, setPlanResult] = useState<OptimizePlanResponse | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [mapMode, setMapMode] = useState<MapMode>("view");
  const [highlightedJobId, setHighlightedJobId] = useState<string | null>(null);
  const [focusTarget, setFocusTarget] = useState<FocusTarget | null>(null);

  // Road Closure draw state
  const [draftClosurePoints, setDraftClosurePoints] = useState<[number, number][]>([]);
  const [closureLabel, setClosureLabel] = useState("");
  const [closureReason, setClosureReason] = useState("");

  // Add Job form state
  const [jobTitle, setJobTitle] = useState("");
  const [jobType, setJobType] = useState<JobType>("delivery");
  const [jobAddress, setJobAddress] = useState("");
  const [jobLat, setJobLat] = useState<number | null>(null);
  const [jobLng, setJobLng] = useState<number | null>(null);
  const [jobDurationMin, setJobDurationMin] = useState("60");
  const [jobCases, setJobCases] = useState("4");
  const [jobWeightKg, setJobWeightKg] = useState("200");
  const [jobWindowStart, setJobWindowStart] = useState("08:30");
  const [jobWindowEnd, setJobWindowEnd] = useState("17:30");
  const [jobNotes, setJobNotes] = useState("");
  const [geocodeQuery, setGeocodeQuery] = useState("");
  const [geocodeResults, setGeocodeResults] = useState<GeocodeResult[]>([]);
  const [isGeocoding, setIsGeocoding] = useState(false);

  // Keep URL search param ?date= in sync
  useEffect(() => {
    if (search?.date && /^\d{4}-\d{2}-\d{2}$/.test(search.date) && search.date !== serviceDate) {
      setServiceDate(search.date);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search?.date]);

  const handleDateChange = (nextDate: string) => {
    setServiceDate(nextDate);
    setPlanResult(null);
    setSelectedRouteId(null);
    navigate({
      to: "/dispatch",
      search: { date: nextDate },
      replace: true,
    });
  };

  /** Moves a job stop from one route/trip to another (manual ops override). */
  const handleReassignStop = (
    fromRouteId: string,
    stopId: string,
    toRouteId: string,
  ) => {
    if (!planResult || fromRouteId === toRouteId) return;
    const fromRoute = planResult.routes.find((r) => r.id === fromRouteId);
    const stop = fromRoute?.stops.find((s) => s.id === stopId);
    if (!fromRoute || !stop) return;

    const toRoute = planResult.routes.find((r) => r.id === toRouteId);
    const nextRoutes = planResult.routes.map((r) => {
      if (r.id === fromRouteId) {
        const remaining = r.stops
          .filter((s) => s.id !== stopId)
          .sort((a, b) => a.sequence - b.sequence)
          .map((s, idx) => ({ ...s, sequence: idx }));
        return { ...r, stops: remaining };
      }
      if (r.id === toRouteId) {
        const sorted = [...r.stops].sort((a, b) => a.sequence - b.sequence);
        const endIdx = sorted.findIndex((s) => s.stopType === "end");
        const moved = { ...stop, planRouteId: toRouteId };
        if (endIdx >= 0) sorted.splice(endIdx, 0, moved);
        else sorted.push(moved);
        return {
          ...r,
          stops: sorted.map((s, idx) => ({ ...s, sequence: idx })),
        };
      }
      return r;
    });

    setPlanResult({ ...planResult, routes: nextRoutes });
    const job = stop.jobId ? jobById.get(stop.jobId) : null;
    toast.success(
      `Moved ${job?.title ?? "stop"} → ${toRoute?.vehicleLabel ?? "truck"}`,
      { description: "Peak load bars & pins updated instantly." },
    );
  };

  // Debounced OSM geocode autocomplete
  useEffect(() => {
    const q = geocodeQuery.trim();
    if (q.length < 2) {
      setGeocodeResults([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      setIsGeocoding(true);
      try {
        const res = await geocode(q);
        setGeocodeResults(res);
      } catch {
        setGeocodeResults([]);
      } finally {
        setIsGeocoding(false);
      }
    }, 320);
    return () => window.clearTimeout(timer);
  }, [geocodeQuery]);

  // Queries
  const depotsQuery = useQuery({
    queryKey: ["dispatch-depots"],
    queryFn: getDepots,
    enabled: hasAccess,
  });
  const vehiclesQuery = useQuery({
    queryKey: ["dispatch-vehicles"],
    queryFn: getVehicles,
    enabled: hasAccess,
  });
  const jobsQuery = useQuery({
    queryKey: ["dispatch-jobs", serviceDate],
    queryFn: () => getJobs(serviceDate),
    enabled: hasAccess,
  });
  const alertsQuery = useQuery({
    queryKey: ["dispatch-road-alerts"],
    queryFn: getRoadAlerts,
    enabled: hasAccess,
  });

  const depots = depotsQuery.data ?? [];
  const vehicles = vehiclesQuery.data ?? [];
  const jobs = jobsQuery.data ?? [];
  const roadAlerts = alertsQuery.data ?? [];
  const routes = planResult?.routes ?? [];
  const selectedRoute = selectedRouteId
    ? routes.find((r) => r.id === selectedRouteId) ?? null
    : null;
  const visibleRoutes = selectedRoute ? [selectedRoute] : routes;
  const visibleJobs = useMemo(() => {
    if (!selectedRoute) return jobs;
    const ids = new Set(
      selectedRoute.stops
        .filter((s) => s.stopType === "job" && s.jobId)
        .map((s) => s.jobId as string),
    );
    return jobs.filter((j) => ids.has(j.id));
  }, [selectedRoute, jobs]);
  const unassigned = planResult?.unassigned ?? [];

  const jobById = useMemo(() => new Map(jobs.map((j) => [j.id, j])), [jobs]);
  const vehicleById = useMemo(
    () => new Map(vehicles.map((v) => [v.id, v])),
    [vehicles],
  );
  const fuelSavings = useMemo(
    () => computeFuelSavings(routes, jobById, depots[0]),
    [routes, jobById, depots],
  );

  // Mutations
  const optimizeMutation = useMutation({
    mutationFn: optimizePlan,
    onSuccess: (data) => {
      setPlanResult(data);
      setSelectedRouteId(null);
      queryClient.invalidateQueries({ queryKey: ["dispatch-jobs", serviceDate] });
      toast.success(`Optimized ${data.routes.length} route${data.routes.length === 1 ? "" : "s"}`, {
        description:
          data.unassigned.length > 0
            ? `${data.unassigned.length} unassigned stop${data.unassigned.length === 1 ? "" : "s"}`
            : `Total ${formatDistanceKm(data.plan.totalDistanceM)} · ${formatDuration(data.plan.totalDurationSec)}`,
      });
    },
    onError: (err: Error) => toast.error(err.message || "Optimization failed"),
  });

  const createJobMutation = useMutation({
    mutationFn: createJob,
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ["dispatch-jobs", serviceDate] });
      toast.success(`Added "${created.title}"`);
      setJobTitle("");
      setJobAddress("");
      setGeocodeQuery("");
      setGeocodeResults([]);
      setJobLat(null);
      setJobLng(null);
      setJobNotes("");
      if (mapMode === "pick-job") setMapMode("view");
      setFocusTarget({ lat: created.lat, lng: created.lng, seq: Date.now() });
    },
    onError: (err: Error) => toast.error(err.message || "Failed to add job"),
  });

  const createAlertMutation = useMutation({
    mutationFn: createRoadAlert,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["dispatch-road-alerts"] });
      toast.success("Road closure saved");
      setClosureLabel("");
      setClosureReason("");
      setDraftClosurePoints([]);
      setMapMode("view");
    },
    onError: (err: Error) => toast.error(err.message || "Failed to save closure"),
  });

  const toggleAlertMutation = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      toggleRoadAlert(id, active),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["dispatch-road-alerts"] });
    },
    onError: (err: Error) => toast.error(err.message || "Failed to update closure"),
  });

  const deleteAlertMutation = useMutation({
    mutationFn: deleteRoadAlert,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["dispatch-road-alerts"] });
      toast.success("Road closure removed");
    },
    onError: (err: Error) => toast.error(err.message || "Failed to delete closure"),
  });

  const updateVehicleMutation = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Partial<Vehicle> }) =>
      updateVehicle(id, body),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ["dispatch-vehicles"] });
      toast.success(`Saved ${updated.label}`);
    },
    onError: (err: Error) => toast.error(err.message || "Failed to update vehicle"),
  });

  const handleSaveClosure = (e: FormEvent) => {
    e.preventDefault();
    const polygon = draftPointsToPolygon(draftClosurePoints);
    if (!polygon) {
      toast.error("Click at least 2 points on the map to define a road closure");
      return;
    }
    if (!closureLabel.trim()) {
      toast.error("Enter a closure label (e.g. Bole Road Construction)");
      return;
    }
    createAlertMutation.mutate({
      label: closureLabel.trim(),
      reason: closureReason.trim() || null,
      polygon,
      active: true,
    });
  };

  const handleCreateJob = (e: FormEvent) => {
    e.preventDefault();
    if (!jobTitle.trim()) {
      toast.error("Job title is required");
      return;
    }
    if (jobLat == null || jobLng == null) {
      toast.error("Search an address or use Pick Pin on Map");
      return;
    }
    createJobMutation.mutate({
      title: jobTitle.trim(),
      type: jobType,
      address: jobAddress.trim() || `${jobLat.toFixed(5)}, ${jobLng.toFixed(5)}`,
      lat: jobLat,
      lng: jobLng,
      serviceDurationSec: Math.max(0, Math.round((Number(jobDurationMin) || 0) * 60)),
      cases: Math.max(0, Math.round(Number(jobCases) || 0)),
      weightKg: Math.max(0, Math.round(Number(jobWeightKg) || 0)),
      serviceDate,
      timeWindowStart: jobWindowStart,
      timeWindowEnd: jobWindowEnd,
      notes: jobNotes.trim() || null,
    });
  };

  const focusJobOnMap = (job: Job) => {
    setHighlightedJobId(job.id);
    setFocusTarget({ lat: job.lat, lng: job.lng, seq: Date.now() });
  };

  if (!hasAccess) {
    return (
      <AppShell>
        <div
          className="rounded-xl border p-10 text-center text-[13px]"
          style={{ borderColor: "var(--border)", background: "var(--surface)", color: "var(--text-2)" }}
        >
          You do not have permission to access Fleet Dispatch.
        </div>
      </AppShell>
    );
  }

  const apiError =
    depotsQuery.error ||
    vehiclesQuery.error ||
    jobsQuery.error ||
    alertsQuery.error;

  return (
    <AppShell>
      <div className="-m-3 md:-m-6 flex flex-col lg:flex-row lg:h-[calc(100vh-3.5rem)] overflow-hidden">
        {/* Left Control Sidebar (collapsible for full-width map view) */}
        {!sidebarCollapsed && (
        <aside
          className="flex w-full lg:w-[396px] shrink-0 flex-col border-b lg:border-b-0 lg:border-r max-h-[60vh] lg:max-h-none"
          style={{ background: "var(--surface)", borderColor: "var(--border)" }}
        >
          {/* Header + Tab Switcher */}
          <div
            className="border-b px-4 pt-3.5 pb-3 space-y-3"
            style={{ borderColor: "var(--border)" }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div
                  className="flex h-7 w-7 items-center justify-center rounded-lg"
                  style={{ background: "var(--accent)", color: "var(--accent-foreground)" }}
                >
                  <Route className="h-4 w-4" />
                </div>
                <div>
                  <h1 className="text-[14px] font-bold tracking-tight text-foreground leading-none">
                    Fleet Dispatch
                  </h1>
                  <p className="text-[10px] font-medium mt-0.5" style={{ color: "var(--text-3)" }}>
                    {jobs.length} jobs · {vehicles.filter((v) => v.active).length} active vehicles
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {canEdit && (
                  <span
                    className="rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider"
                    style={{
                      borderColor: "rgba(253, 224, 71, 0.35)",
                      background: "var(--accent-dim)",
                      color: "var(--accent)",
                    }}
                  >
                    Live
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setSidebarCollapsed(true)}
                  title="Collapse panel for full-width map"
                  className="flex h-7 w-7 items-center justify-center rounded-lg border transition hover:brightness-110"
                  style={{
                    background: "var(--background)",
                    borderColor: "var(--border)",
                    color: "var(--text-2)",
                  }}
                >
                  <PanelLeftClose className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div
              className="grid grid-cols-3 rounded-lg p-0.5 border"
              style={{ background: "var(--background)", borderColor: "var(--border)" }}
            >
              {(
                [
                  { id: "dispatch", label: "Dispatch" },
                  { id: "jobs", label: `Jobs (${jobs.length})` },
                  { id: "fleet", label: `Fleet (${vehicles.length})` },
                ] as const
              ).map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(tab.id);
                      if (tab.id !== "jobs" && mapMode === "pick-job") setMapMode("view");
                      if (tab.id !== "dispatch" && mapMode === "draw-closure") setMapMode("view");
                    }}
                    className="rounded-md py-1.5 text-[11px] font-semibold transition"
                    style={{
                      background: active ? "var(--surface-2)" : "transparent",
                      color: active ? "var(--accent)" : "var(--text-2)",
                    }}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* API Unreachable Banner */}
          {apiError && (
            <div
              className="mx-3 mt-3 flex items-start gap-2 rounded-lg border px-3 py-2 text-[11px]"
              style={{
                borderColor: "rgba(239, 68, 68, 0.45)",
                background: "rgba(239, 68, 68, 0.1)",
                color: "#FCA5A5",
              }}
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="font-semibold">Dispatch engine offline</div>
                <div className="text-[10px] opacity-85 truncate">
                  {DISPATCH_API_BASE}
                </div>
              </div>
            </div>
          )}

          {/* Scrollable Tab Body */}
          <div className="flex-1 overflow-y-auto scrollbar-thin p-3.5 space-y-3.5">
            {/* ==================== DISPATCH TAB ==================== */}
            {activeTab === "dispatch" && (
              <>
                {/* Controls Card */}
                <div
                  className="rounded-lg border p-3 space-y-3"
                  style={{ background: "var(--background)", borderColor: "var(--border)" }}
                >
                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="block space-y-1">
                      <span className="label-eyebrow text-[10px]">Service Date</span>
                      <input
                        type="date"
                        value={serviceDate}
                        onChange={(e) => handleDateChange(e.target.value)}
                        className={`${inputCls} font-data`}
                        style={{ borderColor: "var(--border)" }}
                      />
                    </label>
                    <div className="space-y-1">
                      <span className="label-eyebrow text-[10px] block">Traffic Speed</span>
                      <div
                        className="grid grid-cols-3 h-8 rounded-md border p-0.5"
                        style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
                      >
                        {TRAFFIC_OPTIONS.map((opt) => {
                          const selected = speedMultiplier === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => setSpeedMultiplier(opt.value)}
                              title={opt.hint}
                              className="rounded text-[10px] font-bold font-data transition"
                              style={{
                                background: selected ? "var(--accent)" : "transparent",
                                color: selected ? "var(--accent-foreground)" : "var(--text-2)",
                              }}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={optimizeMutation.isPending || jobs.length === 0}
                    onClick={() =>
                      optimizeMutation.mutate({ serviceDate, speedMultiplier })
                    }
                    className="flex h-10 w-full items-center justify-center gap-2 rounded-lg text-[12px] font-bold tracking-tight transition hover:brightness-105 disabled:opacity-50"
                    style={{
                      background: "var(--accent)",
                      color: "var(--accent-foreground)",
                    }}
                  >
                    {optimizeMutation.isPending ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Optimizing routes…
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-4 w-4" />
                        Optimize Routes
                      </>
                    )}
                  </button>
                </div>

                {/* Fuel Savings KPI Strip */}
                {routes.length > 0 && (
                  <div
                    className="rounded-lg border p-3"
                    style={{ background: "var(--background)", borderColor: "var(--border)" }}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="label-eyebrow text-[10px] flex items-center gap-1.5">
                        <Fuel className="h-3 w-3" style={{ color: "var(--accent)" }} />
                        Fuel Savings vs Direct Trips
                      </span>
                      <span className="text-[10px] font-data" style={{ color: "var(--text-3)" }}>
                        {formatDistanceKm(planResult!.plan.totalDistanceM)}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div
                        className="rounded-md border px-2 py-2"
                        style={{ background: "var(--surface)", borderColor: "var(--border)" }}
                      >
                        <div className="font-data text-[16px] font-bold leading-none text-[#30A46C]">
                          {fuelSavings.savedPct}%
                        </div>
                        <div className="mt-1 text-[9px] font-medium" style={{ color: "var(--text-3)" }}>
                          vs Direct Trips
                        </div>
                      </div>
                      <div
                        className="rounded-md border px-2 py-2"
                        style={{ background: "var(--surface)", borderColor: "var(--border)" }}
                      >
                        <div className="font-data text-[16px] font-bold leading-none text-foreground">
                          {fuelSavings.litersSaved.toFixed(1)}L
                        </div>
                        <div className="mt-1 text-[9px] font-medium" style={{ color: "var(--text-3)" }}>
                          Liters Saved
                        </div>
                      </div>
                      <div
                        className="rounded-md border px-2 py-2"
                        style={{ background: "var(--surface)", borderColor: "var(--border)" }}
                      >
                        <div className="font-data text-[15px] font-bold leading-none" style={{ color: "var(--accent)" }}>
                          {fuelSavings.etbSaved.toLocaleString()}
                        </div>
                        <div className="mt-1 text-[9px] font-medium" style={{ color: "var(--text-3)" }}>
                          ETB Saved (160/L)
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Optimized Route Cards */}
                {routes.length > 0 ? (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between px-0.5">
                      <div className="label-eyebrow text-[10px]">
                        Vehicle Routes ({routes.length})
                      </div>
                      {selectedRouteId && (
                        <button
                          type="button"
                          onClick={() => setSelectedRouteId(null)}
                          className="rounded px-2 py-0.5 text-[10px] font-semibold transition"
                          style={{
                            background: "rgba(253, 224, 71, 0.16)",
                            color: "var(--primary)",
                            border: "1px solid rgba(253, 224, 71, 0.35)",
                          }}
                        >
                          Show all routes
                        </button>
                      )}
                    </div>
                    {routes.map((route, rIdx) => {
                      const color = getRouteColor(rIdx);
                      const isSelected = selectedRouteId === route.id;
                      const isDimmed = selectedRouteId !== null && !isSelected;
                      const vehicle = vehicleById.get(route.vehicleId);
                      const peak = computePeakLoad(route.stops, jobById);
                      const maxCases = vehicle?.capacityCases ?? 0;
                      const maxWeight = vehicle?.capacityWeightKg ?? 0;
                      const casesPct =
                        maxCases > 0 ? Math.min(100, Math.round((peak.peakCases / maxCases) * 100)) : 0;
                      const weightPct =
                        maxWeight > 0
                          ? Math.min(100, Math.round((peak.peakWeightKg / maxWeight) * 100))
                          : 0;
                      const orderedStops = [...route.stops]
                        .sort((a, b) => a.sequence - b.sequence)
                        .filter((s) => s.stopType === "job" && s.jobId);

                      return (
                        <div
                          key={route.id}
                          className="rounded-lg border overflow-hidden transition-all"
                          style={{
                            background: "var(--background)",
                            borderColor: isSelected ? color : "var(--border)",
                            boxShadow: isSelected ? `0 0 0 1px ${color}` : undefined,
                            opacity: isDimmed ? 0.5 : 1,
                          }}
                        >
                          {/* Clickable route header to isolate/focus this trip on the map */}
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedRouteId((cur) => (cur === route.id ? null : route.id))
                            }
                            title={
                              isSelected
                                ? "Click to show all routes"
                                : "Click to focus only this route on the map"
                            }
                            className="flex w-full items-center justify-between gap-2 px-3 py-2 border-b text-left transition hover:brightness-110 cursor-pointer"
                            style={{ borderColor: "var(--border)", background: "var(--surface)" }}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="h-3 w-3 shrink-0 rounded-full ring-2 ring-[#09090B]"
                                style={{ background: color }}
                              />
                              <div className="min-w-0">
                                <div className="text-[12px] font-bold text-foreground truncate">
                                  {route.vehicleLabel}
                                </div>
                                <div className="text-[10px] font-data" style={{ color: "var(--text-3)" }}>
                                  {orderedStops.length} stop{orderedStops.length === 1 ? "" : "s"} ·{" "}
                                  {formatDistanceKm(route.distanceM)} ·{" "}
                                  {formatDuration(route.durationSec)}
                                </div>
                              </div>
                            </div>
                            <span
                              className="rounded px-1.5 py-0.5 text-[9px] font-bold uppercase"
                              style={{
                                background: isSelected ? color : "var(--surface-2)",
                                color: isSelected ? "#09090B" : "var(--text-2)",
                              }}
                            >
                              {isSelected ? "Focused" : vehicle?.profile ?? "auto"}
                            </span>
                          </button>

                          {/* Peak On-Board Load Bars */}
                          <div
                            className="grid grid-cols-2 gap-2.5 px-3 py-2 border-b"
                            style={{ borderColor: "var(--border)" }}
                          >
                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[10px]">
                                <span style={{ color: "var(--text-2)" }}>Peak Cases</span>
                                <span className="font-data font-semibold text-foreground">
                                  {peak.peakCases}/{maxCases || "—"}
                                </span>
                              </div>
                              <div
                                className="h-1.5 w-full overflow-hidden rounded-full"
                                style={{ background: "var(--surface-2)" }}
                              >
                                <div
                                  className="h-full rounded-full transition-all"
                                  style={{
                                    width: `${casesPct}%`,
                                    background: casesPct >= 90 ? "#E54666" : color,
                                  }}
                                />
                              </div>
                            </div>
                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[10px]">
                                <span style={{ color: "var(--text-2)" }}>Peak Weight</span>
                                <span className="font-data font-semibold text-foreground">
                                  {peak.peakWeightKg}/{maxWeight || "—"} kg
                                </span>
                              </div>
                              <div
                                className="h-1.5 w-full overflow-hidden rounded-full"
                                style={{ background: "var(--surface-2)" }}
                              >
                                <div
                                  className="h-full rounded-full transition-all"
                                  style={{
                                    width: `${weightPct}%`,
                                    background: weightPct >= 90 ? "#E54666" : color,
                                  }}
                                />
                              </div>
                            </div>
                          </div>

                          {/* Stop Timeline */}
                          <div className="divide-y" style={{ borderColor: "var(--border)" }}>
                            {orderedStops.map((stop, sIdx) => {
                              const job = stop.jobId ? jobById.get(stop.jobId) : undefined;
                              if (!job) return null;
                              const isDelivery = job.type === "delivery";
                              const badgeColor = isDelivery ? "#3E93DE" : "#E8A030";
                              const active = highlightedJobId === job.id;
                              return (
                                <button
                                  key={stop.id}
                                  type="button"
                                  onClick={() => focusJobOnMap(job)}
                                  className="flex w-full items-start gap-2.5 px-3 py-2 text-left transition hover:bg-[var(--surface-2)]/60"
                                  style={{
                                    background: active ? "var(--surface-2)" : "transparent",
                                  }}
                                >
                                  <span
                                    className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-data text-[10px] font-bold text-[#09090B]"
                                    style={{ background: badgeColor }}
                                  >
                                    {sIdx + 1}
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="truncate text-[11px] font-semibold text-foreground">
                                        {job.title}
                                      </span>
                                      <span className="font-data shrink-0 text-[10px] font-semibold" style={{ color }}>
                                        {secondsToHHMM(stop.arrivalTime)}–{secondsToHHMM(stop.departureTime)}
                                      </span>
                                    </div>
                                    <div className="mt-0.5 flex items-center justify-between gap-2 text-[10px]" style={{ color: "var(--text-3)" }}>
                                      <div className="flex items-center gap-2">
                                        <span className="font-medium" style={{ color: badgeColor }}>
                                          {isDelivery ? "Delivery" : "Pickup"}
                                        </span>
                                        <span>{Math.round(job.serviceDurationSec / 60)}m</span>
                                        <span className="font-data">
                                          {job.cases}c · {job.weightKg}kg
                                        </span>
                                      </div>
                                      {routes.length > 1 && (
                                        <select
                                          value={route.id}
                                          onClick={(e) => e.stopPropagation()}
                                          onChange={(e) => {
                                            e.stopPropagation();
                                            handleReassignStop(route.id, stop.id, e.target.value);
                                          }}
                                          title="Reassign stop to another truck/trip"
                                          className="max-w-[115px] rounded border px-1 py-0.5 text-[9px] font-medium outline-none"
                                          style={{
                                            background: "var(--surface-2)",
                                            borderColor: "var(--border)",
                                            color: "var(--text-2)",
                                          }}
                                        >
                                          {routes.map((opt) => (
                                            <option key={opt.id} value={opt.id}>
                                              → {opt.vehicleLabel}
                                            </option>
                                          ))}
                                        </select>
                                      )}
                                    </div>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div
                    className="rounded-lg border border-dashed p-5 text-center"
                    style={{ borderColor: "var(--border)", background: "var(--background)" }}
                  >
                    <Route className="mx-auto h-5 w-5 mb-1.5" style={{ color: "var(--text-3)" }} />
                    <div className="text-[12px] font-semibold text-foreground">
                      No plan generated yet
                    </div>
                    <p className="mt-1 text-[11px]" style={{ color: "var(--text-3)" }}>
                      Pick a date and click <strong style={{ color: "var(--accent)" }}>Optimize Routes</strong> to build multi-vehicle routes with fuel savings.
                    </p>
                  </div>
                )}

                {/* Unassigned Tray */}
                {unassigned.length > 0 && (
                  <div
                    className="rounded-lg border p-3 space-y-2"
                    style={{
                      borderColor: "rgba(239, 68, 68, 0.4)",
                      background: "rgba(239, 68, 68, 0.08)",
                    }}
                  >
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#FCA5A5]">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Unassigned Stops ({unassigned.length})
                    </div>
                    <div className="space-y-1.5">
                      {unassigned.map((u, idx) => (
                        <div
                          key={`${u.jobId ?? u.title}-${idx}`}
                          className="rounded-md border px-2.5 py-1.5"
                          style={{ background: "var(--surface)", borderColor: "var(--border)" }}
                        >
                          <div className="text-[11px] font-semibold text-foreground">
                            {u.title}
                          </div>
                          <div className="text-[10px]" style={{ color: "var(--text-3)" }}>
                            {u.description}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Road Closures Card */}
                <div
                  className="rounded-lg border p-3 space-y-2.5"
                  style={{ background: "var(--background)", borderColor: "var(--border)" }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="label-eyebrow text-[10px] flex items-center gap-1.5">
                      <Ban className="h-3 w-3 text-[#EF4444]" />
                      Road Closures ({roadAlerts.filter((a) => a.active).length} active)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (mapMode === "draw-closure") {
                          setMapMode("view");
                          setDraftClosurePoints([]);
                        } else {
                          setMapMode("draw-closure");
                          setDraftClosurePoints([]);
                        }
                      }}
                      className="inline-flex h-6 items-center gap-1 rounded-md border px-2 text-[10px] font-semibold transition"
                      style={{
                        borderColor:
                          mapMode === "draw-closure"
                            ? "#EF4444"
                            : "var(--border)",
                        background:
                          mapMode === "draw-closure"
                            ? "rgba(239, 68, 68, 0.16)"
                            : "var(--surface-2)",
                        color:
                          mapMode === "draw-closure"
                            ? "#FCA5A5"
                            : "var(--foreground)",
                      }}
                    >
                      {mapMode === "draw-closure" ? (
                        <>
                          <X className="h-3 w-3" /> Cancel
                        </>
                      ) : (
                        <>
                          <Plus className="h-3 w-3" /> Draw Closure
                        </>
                      )}
                    </button>
                  </div>

                  {mapMode === "draw-closure" && (
                    <form
                      onSubmit={handleSaveClosure}
                      className="rounded-md border p-2.5 space-y-2"
                      style={{ borderColor: "rgba(239,68,68,0.45)", background: "var(--surface)" }}
                    >
                      <div className="flex items-center justify-between text-[10px]" style={{ color: "var(--text-2)" }}>
                        <span>
                          {draftClosurePoints.length === 0
                            ? "Click 2 pts (30m block) or 3+ pts (polygon)"
                            : `${draftClosurePoints.length} point${draftClosurePoints.length === 1 ? "" : "s"} placed`}
                        </span>
                        <div className="flex items-center gap-1">
                          {draftClosurePoints.length > 0 && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  setDraftClosurePoints((prev) => prev.slice(0, -1))
                                }
                                className="rounded px-1.5 py-0.5 hover:bg-[var(--surface-2)]"
                                title="Undo last point"
                              >
                                <Undo2 className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDraftClosurePoints([])}
                                className="rounded px-1.5 py-0.5 hover:bg-[var(--surface-2)]"
                              >
                                Clear
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                      <input
                        value={closureLabel}
                        onChange={(e) => setClosureLabel(e.target.value)}
                        placeholder="Closure label (e.g. Meskel Sq detour)"
                        className={inputCls}
                        style={{ borderColor: "var(--border)" }}
                      />
                      <input
                        value={closureReason}
                        onChange={(e) => setClosureReason(e.target.value)}
                        placeholder="Reason (optional)"
                        className={inputCls}
                        style={{ borderColor: "var(--border)" }}
                      />
                      <button
                        type="submit"
                        disabled={
                          draftClosurePoints.length < 2 || createAlertMutation.isPending
                        }
                        className="flex h-8 w-full items-center justify-center gap-1.5 rounded-md bg-[#EF4444] text-[11px] font-bold text-white transition hover:brightness-110 disabled:opacity-40"
                      >
                        {createAlertMutation.isPending ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Ban className="h-3.5 w-3.5" />
                        )}
                        Save Closure
                      </button>
                    </form>
                  )}

                  {roadAlerts.length === 0 ? (
                    <p className="text-[11px]" style={{ color: "var(--text-3)" }}>
                      No road closures defined. Draw one on the map to force detours.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {roadAlerts.map((alert) => (
                        <div
                          key={alert.id}
                          className="flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5"
                          style={{ background: "var(--surface)", borderColor: "var(--border)" }}
                        >
                          <div className="min-w-0 flex-1">
                            <div
                              className="truncate text-[11px] font-semibold"
                              style={{
                                color: alert.active ? "var(--foreground)" : "var(--text-3)",
                              }}
                            >
                              {alert.label}
                            </div>
                            {alert.reason && (
                              <div className="truncate text-[10px]" style={{ color: "var(--text-3)" }}>
                                {alert.reason}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                toggleAlertMutation.mutate({
                                  id: alert.id,
                                  active: !alert.active,
                                })
                              }
                              className="rounded px-1.5 py-0.5 text-[9px] font-bold uppercase transition"
                              style={{
                                background: alert.active
                                  ? "rgba(239, 68, 68, 0.16)"
                                  : "var(--surface-2)",
                                color: alert.active ? "#FCA5A5" : "var(--text-3)",
                              }}
                            >
                              {alert.active ? "On" : "Off"}
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteAlertMutation.mutate(alert.id)}
                              aria-label={`Delete ${alert.label}`}
                              className="rounded p-1 transition hover:bg-destructive/15 hover:text-destructive"
                              style={{ color: "var(--text-3)" }}
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}

            {/* ==================== JOBS TAB ==================== */}
            {activeTab === "jobs" && (
              <>
                <form
                  onSubmit={handleCreateJob}
                  className="rounded-lg border p-3 space-y-2.5"
                  style={{ background: "var(--background)", borderColor: "var(--border)" }}
                >
                  <div className="label-eyebrow text-[10px]">Add Job · {serviceDate}</div>

                  <input
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                    placeholder="Event / Venue title"
                    className={inputCls}
                    style={{ borderColor: "var(--border)" }}
                  />

                  {/* Delivery vs Pickup toggle */}
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setJobType("delivery")}
                      className="flex items-center justify-center gap-1.5 rounded-md border py-1.5 text-[11px] font-semibold transition"
                      style={{
                        borderColor:
                          jobType === "delivery" ? "#3E93DE" : "var(--border)",
                        background:
                          jobType === "delivery"
                            ? "rgba(62, 147, 222, 0.16)"
                            : "var(--surface-2)",
                        color: jobType === "delivery" ? "#3E93DE" : "var(--text-2)",
                      }}
                    >
                      <ArrowUpRight className="h-3.5 w-3.5" />
                      Delivery / Assembly
                    </button>
                    <button
                      type="button"
                      onClick={() => setJobType("pickup")}
                      className="flex items-center justify-center gap-1.5 rounded-md border py-1.5 text-[11px] font-semibold transition"
                      style={{
                        borderColor:
                          jobType === "pickup" ? "#E8A030" : "var(--border)",
                        background:
                          jobType === "pickup"
                            ? "rgba(232, 160, 48, 0.16)"
                            : "var(--surface-2)",
                        color: jobType === "pickup" ? "#E8A030" : "var(--text-2)",
                      }}
                    >
                      <ArrowDownLeft className="h-3.5 w-3.5" />
                      Pickup / Breakdown
                    </button>
                  </div>

                  {/* Live OSM Autocomplete + Pick Pin */}
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5">
                      <div className="relative flex-1">
                        <Search
                          className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2"
                          style={{ color: "var(--text-3)" }}
                        />
                        <input
                          value={geocodeQuery}
                          onChange={(e) => {
                            setGeocodeQuery(e.target.value);
                            setJobAddress(e.target.value);
                          }}
                          placeholder="Search Addis venue (OSM)…"
                          className={`${inputCls} pl-7`}
                          style={{ borderColor: "var(--border)" }}
                        />
                        {isGeocoding && (
                          <Loader2
                            className="absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin"
                            style={{ color: "var(--text-3)" }}
                          />
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setMapMode((m) => (m === "pick-job" ? "view" : "pick-job"))
                        }
                        title="Pick pin on map"
                        className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border px-2 text-[10px] font-semibold transition"
                        style={{
                          borderColor:
                            mapMode === "pick-job" ? "#6E56CF" : "var(--border)",
                          background:
                            mapMode === "pick-job"
                              ? "rgba(110, 86, 207, 0.2)"
                              : "var(--surface-2)",
                          color:
                            mapMode === "pick-job" ? "#C4B5FD" : "var(--foreground)",
                        }}
                      >
                        <Crosshair className="h-3.5 w-3.5" />
                        Pin
                      </button>
                    </div>

                    {geocodeResults.length > 0 && (
                      <div
                        className="max-h-40 overflow-y-auto rounded-md border divide-y"
                        style={{ background: "var(--surface)", borderColor: "var(--border)" }}
                      >
                        {geocodeResults.map((r, i) => (
                          <button
                            key={`${r.lat}-${r.lng}-${i}`}
                            type="button"
                            onClick={() => {
                              setJobLat(r.lat);
                              setJobLng(r.lng);
                              setJobAddress(r.label);
                              setGeocodeQuery(r.name);
                              setGeocodeResults([]);
                              setFocusTarget({ lat: r.lat, lng: r.lng, seq: Date.now() });
                            }}
                            className="flex w-full items-start gap-2 px-2.5 py-1.5 text-left transition hover:bg-[var(--surface-2)]"
                          >
                            <MapPin className="mt-0.5 h-3 w-3 shrink-0" style={{ color: "var(--accent)" }} />
                            <div className="min-w-0">
                              <div className="truncate text-[11px] font-semibold text-foreground">
                                {r.name}
                              </div>
                              <div className="truncate text-[10px]" style={{ color: "var(--text-3)" }}>
                                {r.label}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}

                    {jobLat != null && jobLng != null && (
                      <div
                        className="flex items-center justify-between rounded-md border px-2 py-1 text-[10px] font-data"
                        style={{
                          borderColor: "rgba(110, 86, 207, 0.45)",
                          background: "rgba(110, 86, 207, 0.12)",
                          color: "#DDD6FE",
                        }}
                      >
                        <span>
                          Pin: {jobLat.toFixed(5)}, {jobLng.toFixed(5)}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setJobLat(null);
                            setJobLng(null);
                          }}
                          className="hover:text-white"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Dynamic duration + cases + kg */}
                  <div className="grid grid-cols-3 gap-2">
                    <label className="block space-y-1">
                      <span className="text-[10px] font-medium" style={{ color: "var(--text-2)" }}>
                        {jobType === "delivery" ? "Assembly (m)" : "Breakdown (m)"}
                      </span>
                      <input
                        type="number"
                        min={0}
                        value={jobDurationMin}
                        onChange={(e) => setJobDurationMin(e.target.value)}
                        className={`${inputCls} font-data`}
                        style={{ borderColor: "var(--border)" }}
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[10px] font-medium" style={{ color: "var(--text-2)" }}>
                        Cases
                      </span>
                      <input
                        type="number"
                        min={0}
                        value={jobCases}
                        onChange={(e) => setJobCases(e.target.value)}
                        className={`${inputCls} font-data`}
                        style={{ borderColor: "var(--border)" }}
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[10px] font-medium" style={{ color: "var(--text-2)" }}>
                        Weight kg
                      </span>
                      <input
                        type="number"
                        min={0}
                        value={jobWeightKg}
                        onChange={(e) => setJobWeightKg(e.target.value)}
                        className={`${inputCls} font-data`}
                        style={{ borderColor: "var(--border)" }}
                      />
                    </label>
                  </div>

                  {/* Time window */}
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block space-y-1">
                      <span className="text-[10px] font-medium" style={{ color: "var(--text-2)" }}>
                        Window Start
                      </span>
                      <input
                        type="time"
                        value={jobWindowStart}
                        onChange={(e) => setJobWindowStart(e.target.value)}
                        className={`${inputCls} font-data`}
                        style={{ borderColor: "var(--border)" }}
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[10px] font-medium" style={{ color: "var(--text-2)" }}>
                        Window End
                      </span>
                      <input
                        type="time"
                        value={jobWindowEnd}
                        onChange={(e) => setJobWindowEnd(e.target.value)}
                        className={`${inputCls} font-data`}
                        style={{ borderColor: "var(--border)" }}
                      />
                    </label>
                  </div>

                  <input
                    value={jobNotes}
                    onChange={(e) => setJobNotes(e.target.value)}
                    placeholder="Access notes / contact (optional)"
                    className={inputCls}
                    style={{ borderColor: "var(--border)" }}
                  />

                  <button
                    type="submit"
                    disabled={createJobMutation.isPending}
                    className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg text-[12px] font-bold transition hover:brightness-105 disabled:opacity-50"
                    style={{
                      background: "var(--accent)",
                      color: "var(--accent-foreground)",
                    }}
                  >
                    {createJobMutation.isPending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    Add Job to {serviceDate}
                  </button>
                </form>

                {/* Day Job List */}
                <div className="space-y-2">
                  <div className="label-eyebrow text-[10px] px-0.5">
                    Scheduled Jobs ({jobs.length})
                  </div>
                  {jobs.length === 0 ? (
                    <div
                      className="rounded-lg border border-dashed p-5 text-center text-[11px]"
                      style={{ borderColor: "var(--border)", color: "var(--text-3)" }}
                    >
                      No jobs for {serviceDate}.
                    </div>
                  ) : (
                    jobs.map((job) => {
                      const isDelivery = job.type === "delivery";
                      const badgeColor = isDelivery ? "#3E93DE" : "#E8A030";
                      const active = highlightedJobId === job.id;
                      return (
                        <button
                          key={job.id}
                          type="button"
                          onClick={() => focusJobOnMap(job)}
                          className="w-full rounded-lg border p-2.5 text-left transition hover:bg-[var(--surface-2)]/60"
                          style={{
                            borderColor: active ? "var(--accent)" : "var(--border)",
                            background: "var(--background)",
                          }}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="truncate text-[12px] font-semibold text-foreground">
                                {job.title}
                              </div>
                              <div className="truncate text-[10px] mt-0.5" style={{ color: "var(--text-3)" }}>
                                {job.address}
                              </div>
                            </div>
                            <span
                              className="shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase"
                              style={{
                                background: isDelivery
                                  ? "rgba(62,147,222,0.16)"
                                  : "rgba(232,160,48,0.16)",
                                color: badgeColor,
                              }}
                            >
                              {isDelivery ? "Delivery" : "Pickup"}
                            </span>
                          </div>
                          <div
                            className="mt-2 flex flex-wrap items-center gap-3 text-[10px] font-data"
                            style={{ color: "var(--text-2)" }}
                          >
                            <span className="flex items-center gap-1">
                              <Clock className="h-3 w-3" style={{ color: "var(--text-3)" }} />
                              {job.timeWindowStart}–{job.timeWindowEnd}
                            </span>
                            <span>
                              {isDelivery ? "Asm" : "Brk"}{" "}
                              {Math.round(job.serviceDurationSec / 60)}m
                            </span>
                            <span className="flex items-center gap-1">
                              <Package className="h-3 w-3" style={{ color: "var(--text-3)" }} />
                              {job.cases}
                            </span>
                            <span className="flex items-center gap-1">
                              <Weight className="h-3 w-3" style={{ color: "var(--text-3)" }} />
                              {job.weightKg}kg
                            </span>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </>
            )}

            {/* ==================== FLEET TAB ==================== */}
            {activeTab === "fleet" && (
              <>
                <div className="space-y-2">
                  <div className="label-eyebrow text-[10px] px-0.5">
                    Warehouse Depots ({depots.length})
                  </div>
                  {depots.length === 0 ? (
                    <div
                      className="rounded-lg border border-dashed p-4 text-center text-[11px]"
                      style={{ borderColor: "var(--border)", color: "var(--text-3)" }}
                    >
                      No depots configured.
                    </div>
                  ) : (
                    depots.map((depot) => (
                      <div
                        key={depot.id}
                        className="rounded-lg border p-3"
                        style={{ background: "var(--background)", borderColor: "var(--border)" }}
                      >
                        <div className="flex items-start gap-2.5">
                          <span
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border"
                            style={{
                              background: "#09090B",
                              borderColor: "var(--accent)",
                              color: "var(--accent)",
                            }}
                          >
                            <Warehouse className="h-3.5 w-3.5" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="text-[12px] font-bold text-foreground">
                              {depot.name}
                            </div>
                            <div className="text-[10px] mt-0.5" style={{ color: "var(--text-3)" }}>
                              {depot.address}
                            </div>
                            <div className="mt-1.5 flex items-center gap-3 text-[10px] font-data" style={{ color: "var(--text-2)" }}>
                              <span>
                                {depot.openTime}–{depot.closeTime}
                              </span>
                              <span>
                                {depot.lat.toFixed(4)}, {depot.lng.toFixed(4)}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="space-y-2.5">
                  <div className="label-eyebrow text-[10px] px-0.5">
                    Vehicle Capacities ({vehicles.length})
                  </div>
                  {vehicles.map((vehicle) => (
                    <VehicleCapacityCard
                      key={vehicle.id}
                      vehicle={vehicle}
                      isSaving={
                        updateVehicleMutation.isPending &&
                        updateVehicleMutation.variables?.id === vehicle.id
                      }
                      onSave={async (id, body) => {
                        await updateVehicleMutation.mutateAsync({ id, body });
                      }}
                    />
                  ))}
                </div>
              </>
            )}
          </div>
        </aside>
        )}

        {/* Right Full-Height Map Canvas */}
        <section className="relative flex-1 min-h-[420px] lg:min-h-0 p-2.5 lg:p-3" style={{ background: "var(--background)" }}>
          <DispatchBoardMap
            depots={depots}
            jobs={visibleJobs}
            routes={visibleRoutes}
            roadAlerts={roadAlerts}
            mode={mapMode}
            pickedPin={
              jobLat != null && jobLng != null
                ? { lat: jobLat, lng: jobLng }
                : null
            }
            draftClosurePoints={draftClosurePoints}
            highlightedJobId={highlightedJobId}
            focusTarget={focusTarget}
            sidebarCollapsed={sidebarCollapsed}
            onToggleSidebar={() => setSidebarCollapsed((c) => !c)}
            onPickJobPin={({ lat, lng }) => {
              setJobLat(lat);
              setJobLng(lng);
              if (!jobAddress.trim()) {
                setJobAddress(`${lat.toFixed(5)}, ${lng.toFixed(5)}`);
              }
            }}
            onAddClosurePoint={(lngLat) => {
              setDraftClosurePoints((prev) => [...prev, lngLat]);
            }}
          />
        </section>
      </div>
    </AppShell>
  );
}
