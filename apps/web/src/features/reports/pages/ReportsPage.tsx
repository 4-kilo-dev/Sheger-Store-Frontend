import { createFileRoute, Link } from "@tanstack/react-router";
import { Fragment, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { 
  Banknote, CalendarCheck, ChevronDown, ChevronRight, Download, Gauge, TrendingUp, BarChart3, 
  Users, Filter, AlertTriangle, Check, ShieldAlert, AlertCircle, RefreshCw, Monitor,
} from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { FilterDropdown } from "@/components/filter-dropdown";
import { Button } from "@/components/ui/button";
import { 
  getBookingsReportApi, 
  getInventoryReportApi, 
  getRevenueReportApi, 
  getCustomersReportApi, 
  getEvaluationsReportApi, 
  getCanceledBookingsReportApi, 
  getUpcomingBookingsReportApi,
  getFreelancerWorkloadReportApi,
  getDriverTripsReportApi,
} from "../services/reports.api";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import { refreshAuthUserSilently } from "@/features/auth/services/auth.api";
import { useAuthUser } from "@/hooks/use-auth-user";
import { usePermissions } from "@/hooks/use-permissions";
import { PERMISSION, REPORT_TAB_PERMISSIONS } from "@/lib/auth/permission-keys";
import { DatePicker } from "@/components/ui/date-picker";
import { useDateFormatter, useCalendarSystem } from "@/context/CalendarSystemContext";
import {
  toEthiopianDate,
  toGregorianDate,
  monthLength,
} from "@/lib/calendar/ethiopian-calendar-client";
import { useSystemCurrency } from "@/hooks/use-system-currency";
import { getBookingsApi, type Booking } from "@/features/bookings/services/bookings.api";

function csvEscape(value: string | number | null | undefined): string {
  const text = value == null ? "" : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number | null | undefined>>) {
  if (rows.length === 0) {
    toast.error("Nothing to export for this report");
    return;
  }
  const lines = [
    headers.map(csvEscape).join(","),
    ...rows.map((row) => row.map(csvEscape).join(",")),
  ];
  const blob = new Blob([`\uFEFF${lines.join("\n")}`], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  toast.success(`Exported ${rows.length} row${rows.length === 1 ? "" : "s"}`);
}

const _Route = createFileRoute("/reports")({
  head: () => ({
    meta: [
      { title: "Reports & Business Intelligence · Vortex Visual" },
      { name: "description", content: "Booking, revenue, equipment, and crew performance reports." },
    ],
  }),
  component: ReportsPage,
});

const ALL_TABS = [
  { id: "revenue_bookings", label: "Revenue & Bookings", permission: PERMISSION.REPORT_REVENUE_BOOKINGS_VIEW },
  { id: "inventory_health", label: "Inventory Health", permission: PERMISSION.REPORT_INVENTORY_VIEW },
  { id: "client_directory", label: "Client Directory", permission: PERMISSION.REPORT_CLIENTS_VIEW },
  { id: "quality_crew", label: "Quality & Crew", permission: PERMISSION.REPORT_QUALITY_CREW_VIEW },
  { id: "audit_logs", label: "Audit Logs", permission: PERMISSION.REPORT_AUDIT_LOGS_VIEW },
  { id: "staff_work_sheets", label: "Staff Work Sheets", permission: PERMISSION.REPORT_STAFF_WORKSHEETS_VIEW },
] as const;

const STATUS_FILTER_OPTIONS = [
  { label: "Completed", value: "COMPLETED" },
  { label: "Done", value: "DONE" },
  { label: "Reserved", value: "RESERVED" },
  { label: "Confirmed", value: "CONFIRMED" },
  { label: "Assigned", value: "ASSIGNED" },
  { label: "Preparation", value: "PREPARATION" },
  { label: "Onsite", value: "ONSITE" },
  { label: "Canceled", value: "CANCELED" },
] as const;

const DEFAULT_STATUS_LABELS = ["Completed", "Done"] as const;

type TabId = (typeof ALL_TABS)[number]["id"];

export function ReportsPage() {
  const { canAny } = usePermissions();

  useEffect(() => {
    void refreshAuthUserSilently();
  }, []);

  if (!canAny([...REPORT_TAB_PERMISSIONS])) {
    return <AssignedStaffWorksheet />;
  }

  return <ManagementReportsPage />;
}

function AssignedStaffWorksheet() {
  const { formatDate } = useDateFormatter();
  const authUser = useAuthUser();
  const { data: bookings = [], isLoading } = useQuery({
    queryKey: ["staff-assigned-work-sheet"],
    queryFn: getBookingsApi,
  });
  const activeBookings = bookings.filter(
    (booking) =>
      booking.status !== "CANCELED" &&
      !!authUser?.id &&
      (booking.assignments || []).some((assignment: any) => assignment.userId === authUser.id),
  );

  return (
    <AppShell>
      <main className="mx-auto w-full max-w-6xl px-4 py-6">
        <div className="mb-5">
          <div className="label-eyebrow">Assigned Work</div>
          <h1 className="mt-1 text-[22px] font-bold">Staff Worksheet</h1>
        </div>
        <section className="overflow-hidden rounded-lg border border-border bg-surface">
          <div className="border-b border-border px-4 py-3 text-[12px] font-semibold text-text-2">
            {activeBookings.length} assigned booking{activeBookings.length === 1 ? "" : "s"}
          </div>
          {isLoading ? (
            <p className="px-4 py-10 text-center text-[12px] text-text-3">Loading assigned work...</p>
          ) : activeBookings.length === 0 ? (
            <p className="px-4 py-10 text-center text-[12px] text-text-3">No bookings are currently assigned to you.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-[12px]">
                <thead className="border-b border-border bg-surface-2 text-[10px] uppercase tracking-wide text-text-3">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Booking</th>
                    <th className="px-4 py-3 font-semibold">Client</th>
                    <th className="px-4 py-3 font-semibold">Venue</th>
                    <th className="px-4 py-3 font-semibold">Assembly</th>
                    <th className="px-4 py-3 font-semibold">Event</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {activeBookings.map((booking: Booking) => (
                    <tr key={booking.id} className="border-b border-border last:border-0 hover:bg-surface-2">
                      <td className="px-4 py-3 font-mono font-bold text-accent">
                        <Link to="/bookings/$code" params={{ code: booking.code }}>{booking.code}</Link>
                      </td>
                      <td className="px-4 py-3 font-medium">{booking.client || "-"}</td>
                      <td className="px-4 py-3">{booking.venue || "-"}</td>
                      <td className="px-4 py-3">{booking.assemblyDate ? formatDate(booking.assemblyDate) : "-"}</td>
                      <td className="px-4 py-3">{booking.eventDate ? formatDate(booking.eventDate) : "-"}</td>
                      <td className="px-4 py-3"><span className="font-semibold text-text-2">{booking.status.replaceAll("_", " ")}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </AppShell>
  );
}

function ManagementReportsPage() {
  const { formatDate } = useDateFormatter();
  const { calendarSystem } = useCalendarSystem();
  const { currency, formatMoney } = useSystemCurrency();
  const { can } = usePermissions();

  const canViewRevenueBookings = can(PERMISSION.REPORT_REVENUE_BOOKINGS_VIEW);
  const canViewInventory = can(PERMISSION.REPORT_INVENTORY_VIEW);
  const canViewClients = can(PERMISSION.REPORT_CLIENTS_VIEW);
  const canViewQualityCrew = can(PERMISSION.REPORT_QUALITY_CREW_VIEW);
  const canViewAuditLogs = can(PERMISSION.REPORT_AUDIT_LOGS_VIEW);
  const canViewStaffWorkSheets = can(PERMISSION.REPORT_STAFF_WORKSHEETS_VIEW);

  const renderedTabs = useMemo(
    () => ALL_TABS.filter((tab) => can(tab.permission)),
    [can],
  );

  // Open on Inventory Health when permitted, otherwise on the role's first permitted tab.
  const preferredDefaultTab: TabId = renderedTabs.some((tab) => tab.id === "inventory_health")
    ? "inventory_health"
    : (renderedTabs[0]?.id ?? "staff_work_sheets");

  const [activeTab, setActiveTab] = useState<TabId>(preferredDefaultTab);
  const currentTab: TabId = renderedTabs.some((tab) => tab.id === activeTab)
    ? activeTab
    : preferredDefaultTab;

  useEffect(() => {
    if (renderedTabs.length > 0 && !renderedTabs.some((tab) => tab.id === activeTab)) {
      setActiveTab(preferredDefaultTab);
    }
  }, [activeTab, preferredDefaultTab, renderedTabs]);
  
  // Filters State
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [selectedStatusLabels, setSelectedStatusLabels] = useState<Set<string>>(
    () => new Set(DEFAULT_STATUS_LABELS),
  );
  const [location, setLocation] = useState("");

  const status = useMemo(() => {
    const values = STATUS_FILTER_OPTIONS.filter((opt) =>
      selectedStatusLabels.has(opt.label),
    ).map((opt) => opt.value);
    return values.join(",");
  }, [selectedStatusLabels]);

  const isDefaultStatuses =
    selectedStatusLabels.size === DEFAULT_STATUS_LABELS.length &&
    DEFAULT_STATUS_LABELS.every((label) => selectedStatusLabels.has(label));

  const currentMonthRange = useMemo(() => {
    if (calendarSystem === "ethiopic") {
      const now = new Date();
      const eth = toEthiopianDate(now.toISOString().slice(0, 10));
      if (eth) {
        const start = toGregorianDate(eth.year, eth.month, 1);
        const lastDay = monthLength(eth.year, eth.month);
        const end = toGregorianDate(eth.year, eth.month, lastDay);
        return { start, end };
      }
    }
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    const pad = (n: number) => String(n).padStart(2, "0");
    return {
      start: `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}`,
      end: `${end.getFullYear()}-${pad(end.getMonth() + 1)}-${pad(end.getDate())}`,
    };
  }, [calendarSystem]);

  const currentWeekRange = useMemo(() => {
    const now = new Date();
    const day = now.getDay();
    const mondayOffset = day === 0 ? -6 : 1 - day;
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + mondayOffset);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    const pad = (n: number) => String(n).padStart(2, "0");
    return {
      start: `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}`,
      end: `${end.getFullYear()}-${pad(end.getMonth() + 1)}-${pad(end.getDate())}`,
    };
  }, []);
  const [qualityDays, setQualityDays] = useState("30");
  const [qualityView, setQualityView] = useState<"recent" | "all_done">("recent");
  const [qualityCrew, setQualityCrew] = useState("");

  const qualityDateRange = useMemo(() => {
    if (qualityView === "all_done" || qualityDays === "all") {
      return { startDate: undefined, endDate: undefined };
    }
    const days = Number.parseInt(qualityDays, 10);
    const end = new Date();
    const start = new Date(end);
    start.setDate(start.getDate() - Math.max(0, days - 1));
    return {
      startDate: start.toISOString().slice(0, 10),
      endDate: end.toISOString().slice(0, 10),
    };
  }, [qualityDays, qualityView]);

  // Queries
  const { data: bookingsReport, isLoading: loadingBookings } = useQuery({
    queryKey: ["reports-bookings", { status, startDate, endDate, location }],
    queryFn: () => getBookingsReportApi({ status, startDate, endDate, location }),
    enabled: canViewRevenueBookings,
  });

  const { data: inventoryReport = [], isLoading: loadingInventory } = useQuery({
    queryKey: ["reports-inventory"],
    queryFn: () => getInventoryReportApi(),
    enabled: canViewInventory,
  });

  const { data: revenueReport, isLoading: loadingRevenue } = useQuery({
    queryKey: ["reports-revenue", { startDate, endDate }],
    queryFn: () => getRevenueReportApi({ startDate, endDate }),
    enabled: canViewRevenueBookings,
  });

  const revenueBookingCount = useMemo(() => {
    if (typeof revenueReport?.uniqueBookingCount === "number") {
      return revenueReport.uniqueBookingCount;
    }
    const ids = new Set(
      (revenueReport?.payments || []).map((p) => p.bookingId).filter(Boolean),
    );
    return ids.size;
  }, [revenueReport]);

  const averageBookingValue = useMemo(() => {
    if (typeof revenueReport?.averageBookingValue === "number") {
      return Math.round(revenueReport.averageBookingValue);
    }
    const total = revenueReport?.totalRevenue || 0;
    return revenueBookingCount > 0 ? Math.round(total / revenueBookingCount) : 0;
  }, [revenueReport, revenueBookingCount]);

  const { data: customersReport = [], isLoading: loadingCustomers } = useQuery({
    queryKey: ["reports-customers"],
    queryFn: () => getCustomersReportApi(),
    enabled: canViewClients,
  });

  const { data: evaluationsReport, isLoading: loadingEvaluations } = useQuery({
    queryKey: ["reports-evaluations", qualityDateRange],
    queryFn: () => getEvaluationsReportApi(qualityDateRange),
    enabled: canViewQualityCrew,
  });

  const qualityCrewOptions = useMemo(
    () =>
      [...new Set((evaluationsReport?.evaluations || []).map((evaluation) => evaluation.evaluatorName))]
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b)),
    [evaluationsReport?.evaluations],
  );
  const qualityEvaluations = useMemo(
    () =>
      (evaluationsReport?.evaluations || []).filter(
        (evaluation) => !qualityCrew || evaluation.evaluatorName === qualityCrew,
      ),
    [evaluationsReport?.evaluations, qualityCrew],
  );

  const { data: canceledReport = [], isLoading: loadingCanceled } = useQuery({
    queryKey: ["reports-canceled", { startDate, endDate }],
    queryFn: () => getCanceledBookingsReportApi({ startDate, endDate }),
    enabled: canViewAuditLogs,
  });

  const { data: upcomingReport = [], isLoading: loadingUpcoming } = useQuery({
    queryKey: ["reports-upcoming"],
    queryFn: () => getUpcomingBookingsReportApi(7),
    enabled: canViewAuditLogs,
  });

  // Staff Work Sheets — freelancer pay metrics (auto-load + refetch on date change)
  const [sheetStartDate, setSheetStartDate] = useState("");
  const [sheetEndDate, setSheetEndDate] = useState("");
  const [expandedCrewIds, setExpandedCrewIds] = useState<Set<string>>(() => new Set());

  const toggleCrewExpanded = (userId: string) => {
    setExpandedCrewIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  };

  const {
    data: freelancerWorkload = [],
    isLoading: loadingFreelancerWorkload,
    isFetching: fetchingFreelancerWorkload,
  } = useQuery({
    queryKey: ["reports-freelancer-workload", { startDate: sheetStartDate, endDate: sheetEndDate }],
    queryFn: () =>
      getFreelancerWorkloadReportApi({
        startDate: sheetStartDate || undefined,
        endDate: sheetEndDate || undefined,
      }),
    enabled: canViewStaffWorkSheets && currentTab === "staff_work_sheets",
  });

  const {
    data: driverTripsReport = [],
    isLoading: loadingDriverTripsReport,
    isFetching: fetchingDriverTripsReport,
  } = useQuery({
    queryKey: ["reports-driver-trips", { startDate: sheetStartDate, endDate: sheetEndDate }],
    queryFn: () =>
      getDriverTripsReportApi({
        startDate: sheetStartDate || undefined,
        endDate: sheetEndDate || undefined,
      }),
    enabled: canViewStaffWorkSheets && currentTab === "staff_work_sheets",
  });

  const isTabLoading = useMemo(() => {
    switch (currentTab) {
      case "revenue_bookings": return loadingBookings || loadingRevenue;
      case "inventory_health": return loadingInventory;
      case "client_directory": return loadingCustomers;
      case "quality_crew": return loadingEvaluations;
      case "audit_logs": return loadingCanceled || loadingUpcoming;
      case "staff_work_sheets":
        return (
          loadingFreelancerWorkload ||
          fetchingFreelancerWorkload ||
          loadingDriverTripsReport ||
          fetchingDriverTripsReport
        );
      default: return false;
    }
  }, [currentTab, loadingBookings, loadingRevenue, loadingInventory, loadingCustomers, loadingEvaluations, loadingCanceled, loadingUpcoming, loadingFreelancerWorkload, fetchingFreelancerWorkload, loadingDriverTripsReport, fetchingDriverTripsReport]);

  // Contextual CSV Exporter
  function handleExportCSV() {
    let headers: string[] = [];
    let rows: Array<Array<string | number | null | undefined>> = [];
    const filename = `vortex-report-${currentTab}-${new Date().toISOString().slice(0, 10)}.csv`;

    try {
      if (currentTab === "revenue_bookings") {
        headers = [
          "Type",
          "Booking Code",
          "Customer",
          "Location / Agent",
          "Event / Payment Date",
          "Status",
          "Amount",
          "Payment ID / Created At",
        ];
        (revenueReport?.payments || []).forEach((p) => {
          rows.push([
            "PAYMENT",
            p.bookingCode || p.bookingId,
            p.customerName,
            p.recordedByName,
            p.createdAt,
            p.toStatus,
            p.amount,
            p.id,
          ]);
        });
        (bookingsReport?.bookings || []).forEach((b) => {
          rows.push([
            "BOOKING",
            b.bookingCode,
            b.customerName,
            b.eventLocation,
            b.eventDate,
            b.paymentStatus || b.status,
            b.paymentAmount,
            b.createdAt,
          ]);
        });
      } else if (currentTab === "inventory_health") {
        headers = ["Category", "Name", "Total Quantity", "Checked Out", "Damaged", "Missing", "Available", "Unit"];
        inventoryReport.forEach((c) => {
          c.pools.forEach((p) => {
            rows.push([
              c.name,
              p.name,
              p.totalQuantity,
              p.checkedOutQuantity,
              p.damagedQuantity,
              p.missingQuantity,
              p.availableQuantity,
              c.unit,
            ]);
          });
        });
      } else if (currentTab === "client_directory") {
        headers = ["Customer Name", "Phone", "Total Bookings", "Completed Bookings", "Revenue Contribution"];
        rows = customersReport.map((c) => [
          c.name,
          c.phone,
          c.totalBookings,
          c.completedBookings,
          c.totalRevenueContributed,
        ]);
      } else if (currentTab === "quality_crew") {
        headers = ["Name", "Booking Code", "Client Name", "Event Date", "Total Score"];
        rows = qualityEvaluations.map((e) => [
          e.evaluatorName,
          e.bookingCode || e.bookingId,
          e.clientName || e.clientNameVenue || "",
          e.eventDate,
          e.scores.reduce((sum, score) => sum + (Number.parseFloat(score.score) || 0), 0).toFixed(2),
        ]);
      } else if (currentTab === "audit_logs") {
        headers = [
          "Log Type",
          "Booking/Entity",
          "Event Date",
          "Location",
          "Value/Amount",
          "Canceled By / Crew Count",
          "Canceled At / Status",
          "Details / Reason",
        ];
        canceledReport.forEach((c) => {
          rows.push([
            "CANCELLATION",
            c.bookingCode || c.id,
            c.eventDate,
            c.eventLocation,
            c.paymentAmount,
            c.canceledBy,
            c.canceledAt,
            c.reason,
          ]);
        });
        upcomingReport.forEach((u) => {
          rows.push([
            "UPCOMING",
            u.bookingCode || u.id,
            u.eventDate,
            u.eventLocation,
            "-",
            u.assignedCrewCount,
            u.status,
            u.hasBom ? "BOM Ready" : "BOM Missing",
          ]);
        });
      } else if (currentTab === "staff_work_sheets") {
        headers = [
          "Type",
          "Name",
          "Role",
          "Phone",
          "Email",
          "Bookings / Trips",
          "Days",
          "Sqm / Approved",
          "Rejected",
          "Pending",
          "Duration (min)",
        ];
        freelancerWorkload.forEach((row) => {
          rows.push([
            row.isFreelancer ? "FREELANCER" : "STAFF",
            row.name,
            row.role,
            row.phone || "",
            row.email || "",
            row.bookingsCount,
            row.totalDays,
            row.sqmCovered,
            "",
            "",
            "",
          ]);
        });
        driverTripsReport.forEach((row) => {
          rows.push([
            "DRIVER",
            row.name,
            "",
            "",
            row.email || "",
            row.tripsCount,
            "",
            row.approvedCount,
            row.rejectedCount,
            row.pendingCount,
            row.totalDurationMinutes,
          ]);
        });
      }

      downloadCsv(filename, headers, rows);
    } catch (err: any) {
      toast.error(err?.message || "Could not export CSV");
    }
  }

  // Clear all filters
  const handleClearFilters = () => {
    setStartDate("");
    setEndDate("");
    setSelectedStatusLabels(new Set(DEFAULT_STATUS_LABELS));
    setLocation("");
  };

  // Helper styles for priority/status indicators
  const getPaymentBadgeStyle = (status: string) => {
    switch (status?.toLowerCase()) {
      case "fully_paid":
      case "paid":
        return { bg: "rgba(48, 164, 108, 0.15)", color: "#30A46C", label: "Paid" };
      case "advance":
        return { bg: "rgba(232, 160, 48, 0.15)", color: "#E8A030", label: "Advance" };
      default:
        return { bg: "rgba(229, 70, 102, 0.15)", color: "#E54666", label: "Unpaid" };
    }
  };

  return (
    <AppShell>
      {/* Header */}
      <div className="mb-6 flex flex-col justify-between gap-4 md:flex-row md:items-end no-print">
        <div>
          <div className="label-eyebrow mb-1">Business Intelligence</div>
          <h1 className="text-[20px] sm:text-[24px] font-bold tracking-tight">Operations Reports</h1>
          <p className="mt-1 text-[12px]" style={{ color: "var(--text-2)" }}>Consolidated metrics for booking pipelines, collection summaries, inventory health, and crew scores.</p>
        </div>

        <div className="flex items-center gap-2">
          {isTabLoading && <RefreshCw className="h-4 w-4 animate-spin text-zinc-500" />}
          <Button
            type="button"
            onClick={handleExportCSV}
            variant="outline"
            size="sm"
            className="flex items-center gap-1.5 h-8.5 text-[11px] font-bold cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" /> Export {renderedTabs.find((t) => t.id === currentTab)?.label || "Report"} CSV
          </Button>
        </div>
      </div>

      {/* Interactive Filters Bar */}
      {currentTab !== "staff_work_sheets" && currentTab !== "quality_crew" && (
        <div 
          className="mb-5 rounded-lg border p-4 flex flex-wrap items-center gap-4 text-[12px] no-print"
          style={{ borderColor: "var(--border)", background: "var(--surface)" }}
        >
        <div className="flex items-center gap-1.5 shrink-0" style={{ color: "var(--text-2)" }}>
          <Filter className="h-3.5 w-3.5" />
          <span className="font-bold">Filters:</span>
        </div>

        {/* Date Ranges */}
        <div className="flex items-center gap-2">
          <DatePicker
            value={startDate}
            onChange={setStartDate}
            placeholder="Start Date"
            className="h-8.5 py-1 text-[11px]"
          />
          <span style={{ color: "var(--text-3)" }}>to</span>
          <DatePicker
            value={endDate}
            onChange={setEndDate}
            placeholder="End Date"
            className="h-8.5 py-1 text-[11px]"
          />
        </div>

        {/* Quick Date Presets */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setStartDate(currentMonthRange.start);
              setEndDate(currentMonthRange.end);
            }}
            className="h-8 rounded border px-2.5 text-[11px] font-semibold transition cursor-pointer"
            style={{
              borderColor:
                startDate === currentMonthRange.start && endDate === currentMonthRange.end
                  ? "var(--accent)"
                  : "var(--border)",
              background:
                startDate === currentMonthRange.start && endDate === currentMonthRange.end
                  ? "var(--accent)"
                  : "var(--surface-2)",
              color:
                startDate === currentMonthRange.start && endDate === currentMonthRange.end
                  ? "var(--accent-foreground)"
                  : "var(--text-2)",
            }}
          >
            This Month
          </button>
          <button
            type="button"
            onClick={() => {
              setStartDate(currentWeekRange.start);
              setEndDate(currentWeekRange.end);
            }}
            className="h-8 rounded border px-2.5 text-[11px] font-semibold transition cursor-pointer"
            style={{
              borderColor:
                startDate === currentWeekRange.start && endDate === currentWeekRange.end
                  ? "var(--accent)"
                  : "var(--border)",
              background:
                startDate === currentWeekRange.start && endDate === currentWeekRange.end
                  ? "var(--accent)"
                  : "var(--surface-2)",
              color:
                startDate === currentWeekRange.start && endDate === currentWeekRange.end
                  ? "var(--accent-foreground)"
                  : "var(--text-2)",
            }}
          >
            This Week
          </button>
        </div>

        {/* Location Filter */}
        <input
          type="text"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          placeholder="Search location..."
          className="rounded border bg-[var(--surface-2)] px-2.5 py-1 text-[11px] outline-none min-w-[150px] placeholder:text-zinc-500 hover:border-zinc-500 transition"
          style={{ borderColor: "var(--border)", color: "var(--foreground)" }}
        />

        {/* Status Filter */}
        {currentTab === "revenue_bookings" && (
          <FilterDropdown
            label="Status"
            options={STATUS_FILTER_OPTIONS.map((opt) => opt.label)}
            selected={selectedStatusLabels}
            onChange={(next) =>
              setSelectedStatusLabels(next.size === 0 ? new Set(DEFAULT_STATUS_LABELS) : next)
            }
          />
        )}

        {(startDate || endDate || location || !isDefaultStatuses) && (
          <button
            onClick={handleClearFilters}
            className="text-[11px] font-bold hover:underline cursor-pointer ml-auto"
            style={{ color: "var(--accent)" }}
          >
            Clear Filters
          </button>
        )}
      </div>
      )}

      {currentTab === "quality_crew" && (
        <div
          className="mb-5 flex flex-wrap items-center gap-2 rounded-lg border p-3 text-[12px] no-print"
          style={{ borderColor: "var(--border)", background: "var(--surface)" }}
        >
          <Filter className="h-3.5 w-3.5" style={{ color: "var(--text-2)" }} />
          <select
            value={qualityDays}
            onChange={(event) => setQualityDays(event.target.value)}
            disabled={qualityView === "all_done"}
            className="h-8 rounded border bg-[var(--surface-2)] px-2 text-[11px] font-semibold"
            style={{ borderColor: "var(--border)" }}
            aria-label="Evaluation date range"
          >
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
          </select>
          <select
            value={qualityCrew}
            onChange={(event) => setQualityCrew(event.target.value)}
            className="h-8 min-w-40 rounded border bg-[var(--surface-2)] px-2 text-[11px]"
            style={{ borderColor: "var(--border)" }}
            aria-label="Filter by assigned person"
          >
            <option value="">All assigned people</option>
            {qualityCrewOptions.map((crewMember) => (
              <option key={crewMember} value={crewMember}>{crewMember}</option>
            ))}
          </select>
          <div className="ml-auto flex items-center gap-1 rounded border p-0.5" style={{ borderColor: "var(--border)" }}>
            <button
              type="button"
              onClick={() => setQualityView("recent")}
              className="h-7 rounded px-2 text-[10px] font-semibold"
              style={{
                background: qualityView === "recent" ? "var(--accent)" : "transparent",
                color: qualityView === "recent" ? "var(--accent-foreground)" : "var(--text-2)",
              }}
            >
              Recent completed
            </button>
            <button
              type="button"
              onClick={() => setQualityView("all_done")}
              className="h-7 rounded px-2 text-[10px] font-semibold"
              style={{
                background: qualityView === "all_done" ? "var(--accent)" : "transparent",
                color: qualityView === "all_done" ? "var(--accent-foreground)" : "var(--text-2)",
              }}
            >
              View all done events
            </button>
          </div>
          <span className="text-[11px]" style={{ color: "var(--text-3)" }}>
            {qualityEvaluations.length} evaluations
          </span>
        </div>
      )}

      {/* Tabs Navigation Header */}
      <div className="scrollable-tabs border-b mb-6 no-print" style={{ borderColor: "var(--border)" }}>
        {renderedTabs.map((tab) => {
          const active = currentTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className="relative px-5 py-3 text-[12.5px] font-bold tracking-tight transition whitespace-nowrap cursor-pointer hover:text-foreground"
              style={{
                color: active ? "var(--foreground)" : "var(--text-2)"
              }}
            >
              {tab.label}
              {active && (
                <span className="absolute bottom-0 left-0 right-0 h-0.5" style={{ background: "var(--accent)" }} />
              )}
            </button>
          );
        })}
      </div>

      {/* Tab Panels Contents */}
      <div className="space-y-5">
        {/* ========================================================================= */}
        {/* TAB 1: REVENUE & BOOKINGS */}
        {/* ========================================================================= */}
        {currentTab === "revenue_bookings" && (
          <div className="space-y-4">
            {/* KPI Cards Strip */}
            <div className="grid gap-3 md:grid-cols-4">
              <div className="rounded-lg border p-4" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
                <div className="flex items-center justify-between">
                  <span className="label-eyebrow">Logged Revenue</span>
                  <Banknote className="h-4 w-4" style={{ color: "var(--accent)" }} />
                </div>
                <div className="mt-3 text-[22px] font-bold">
                  {loadingRevenue ? "..." : formatMoney(revenueReport?.totalRevenue || 0)}
                </div>
                <div className="mt-1 text-[11px]" style={{ color: "var(--text-3)" }}>
                  {startDate || endDate ? "Payments in selected date range" : "Aggregated lifetime payments"}
                </div>
              </div>

              <div className="rounded-lg border p-4" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
                <div className="flex items-center justify-between">
                  <span className="label-eyebrow">Total Bookings Count</span>
                  <CalendarCheck className="h-4 w-4" style={{ color: "var(--accent)" }} />
                </div>
                <div className="mt-3 text-[22px] font-bold">
                  {loadingBookings ? "..." : (bookingsReport?.totalCount ?? 0)}
                </div>
                <div className="mt-1 text-[11px]" style={{ color: "var(--text-3)" }}>
                  {startDate || endDate ? "Events scheduled in selected range" : "All scheduled events"}
                </div>
              </div>

              <div className="rounded-lg border p-4" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
                <div className="flex items-center justify-between">
                  <span className="label-eyebrow">Total Screen Size</span>
                  <Monitor className="h-4 w-4" style={{ color: "var(--accent)" }} />
                </div>
                <div className="mt-3 text-[22px] font-bold">
                  {loadingBookings ? "..." : `${(bookingsReport?.totalScreenAreaSqm ?? 0).toLocaleString()} sqm`}
                </div>
                <div className="mt-1 text-[11px]" style={{ color: "var(--text-3)" }}>
                  Sum of screen area × rented days for matching bookings
                </div>
              </div>

              <div className="rounded-lg border p-4" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
                <div className="flex items-center justify-between">
                  <span className="label-eyebrow">Avg. Booking Value</span>
                  <TrendingUp className="h-4 w-4" style={{ color: "var(--accent)" }} />
                </div>
                <div className="mt-3 text-[22px] font-bold">
                  {loadingRevenue ? "..." : formatMoney(averageBookingValue)}
                </div>
                <div className="mt-1 text-[11px]" style={{ color: "var(--text-3)" }}>
                  Logged revenue ÷ paying bookings
                </div>
              </div>
            </div>

            <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
              {/* Monthly Revenue Trend Chart */}
              <div className="rounded-lg border" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
                <div className="flex items-center justify-between border-b px-4 py-3" style={{ borderColor: "var(--border)" }}>
                  <div className="flex items-center gap-2">
                    <BarChart3 className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
                    <span className="text-[13px] font-bold">Monthly Revenue Trend</span>
                  </div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-3)" }}>Trend forecast</span>
                </div>
                <div className="p-4 flex items-end justify-between gap-3 h-64">
                  {loadingRevenue ? (
                    <div className="w-full text-center text-[12px] py-12" style={{ color: "var(--text-3)" }}>Loading chart...</div>
                  ) : Object.keys(revenueReport?.monthlyRevenue || {}).length === 0 ? (
                    <div className="w-full text-center text-[12px] py-12" style={{ color: "var(--text-3)" }}>No chart data</div>
                  ) : (
                    Object.entries(revenueReport?.monthlyRevenue || {}).map(([month, val]) => {
                      const maxVal = Math.max(...Object.values(revenueReport?.monthlyRevenue || { 1: 1 }));
                      const percent = (val / maxVal) * 100;
                      return (
                        <div key={month} className="group flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                          <div className="w-full relative">
                            <div 
                              className="w-full rounded-t-sm transition-all group-hover:brightness-110"
                              style={{ 
                                height: `${Math.max(5, (percent / 100) * 180)}px`, 
                                background: "var(--accent)", 
                                opacity: 0.8 
                              }}
                            />
                            <div className="absolute -top-6 left-1/2 -translate-x-1/2 bg-[var(--surface-2)] text-[9px] px-1 rounded font-mono opacity-0 group-hover:opacity-100 transition whitespace-nowrap">
                              {currency} {(val / 1000).toFixed(0)}k
                            </div>
                          </div>
                          <span className="text-[10.5px] font-semibold" style={{ color: "var(--text-2)" }}>{month}</span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Status breakdown list */}
              <div className="rounded-lg border" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
                <div className="flex items-center justify-between border-b px-4 py-3" style={{ borderColor: "var(--border)" }}>
                  <div className="flex items-center gap-2">
                    <Gauge className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
                    <span className="text-[13px] font-bold">Booking Pipeline Distribution</span>
                  </div>
                </div>
                <div className="p-4 space-y-3">
                  {loadingBookings ? (
                    <div className="text-center text-[12px] py-6" style={{ color: "var(--text-3)" }}>Loading pipeline...</div>
                  ) : (
                    Object.entries(bookingsReport?.statusCounts || {}).map(([state, count]) => {
                      const pct = Math.round((count / (bookingsReport?.totalCount || 1)) * 100);
                      return (
                        <div key={state} className="text-[12px]">
                          <div className="flex justify-between mb-1">
                            <span className="font-semibold text-foreground">{state}</span>
                            <span className="font-mono text-[11px]" style={{ color: "var(--text-3)" }}>{count} ({pct}%)</span>
                          </div>
                          <div className="h-2 rounded-full overflow-hidden" style={{ background: "var(--surface-2)" }}>
                            <div className="h-full rounded-full" style={{ width: `${pct}%`, background: "var(--accent)" }} />
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            {/* Detailed Payments Ledger */}
            <div className="rounded-lg border" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
              <div className="border-b px-4 py-3" style={{ borderColor: "var(--border)" }}>
                <span className="text-[13px] font-bold">Transaction ledger</span>
              </div>
              <div className="overflow-x-auto scrollbar-thin">
                <table className="w-full text-[12px] text-left">
                  <thead>
                    <tr style={{ background: "var(--surface-2)" }}>
                      {["Payment ID", "Booking", "Client", "Amount", "Collection status", "Date Recorded", "Agent"].map((h) => (
                        <th key={h} className="border-b px-4 py-2.5 label-eyebrow" style={{ borderColor: "var(--border)" }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {loadingRevenue ? (
                      <tr><td colSpan={7} className="text-center py-6 text-zinc-500">Loading ledger...</td></tr>
                    ) : (revenueReport?.payments || []).length === 0 ? (
                      <tr><td colSpan={7} className="text-center py-6 text-zinc-500">No payment logs found</td></tr>
                    ) : (
                      (revenueReport?.payments || []).map((p, idx) => {
                        const style = getPaymentBadgeStyle(p.toStatus);
                        return (
                          <tr 
                            key={p.id} 
                            className="border-b last:border-0 hover:bg-[var(--surface-2)] transition" 
                            style={{ 
                              borderColor: "var(--border)",
                              background: idx % 2 === 0 ? "var(--surface)" : "transparent"
                            }}
                          >
                            <td className="px-4 py-2.5 font-mono text-[11px]" style={{ color: "var(--text-2)" }}>{p.id}</td>
                            <td className="px-4 py-2.5 font-bold">
                              <Link 
                                to={`/bookings/${p.bookingCode || p.bookingId}` as any} 
                                className="hover:underline cursor-pointer"
                                style={{ color: "var(--accent)" }}
                              >
                                {p.bookingCode || p.bookingId}
                              </Link>
                            </td>
                            <td className="px-4 py-2.5 font-medium">{p.customerName}</td>
                            <td className="px-4 py-2.5 font-mono font-bold">{formatMoney(parseFloat(p.amount))}</td>
                            <td className="px-4 py-2.5">
                              <span 
                                className="rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide"
                                style={{ background: style.bg, color: style.color }}
                              >
                                {style.label}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-[11px] font-mono text-zinc-400">{formatDate(p.createdAt)}</td>
                            <td className="px-4 py-2.5 text-zinc-400">{p.recordedByName}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 2: INVENTORY HEALTH */}
        {/* ========================================================================= */}
        {currentTab === "inventory_health" && (
          <div className="space-y-4">
            {loadingInventory ? (
              <div className="text-center py-12 text-zinc-500">Loading stock reports...</div>
            ) : inventoryReport.length === 0 ? (
              <div className="text-center py-12 text-zinc-500">No inventory pools reported.</div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {inventoryReport.map((c) => (
                  <div key={c.categoryId} className="rounded-lg border p-4" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
                    <div className="flex items-center justify-between border-b pb-2 mb-3" style={{ borderColor: "var(--border)" }}>
                      <span className="font-bold text-[14px]" style={{ color: "var(--accent)" }}>{c.name}</span>
                      <span className="text-[10px] uppercase font-mono tracking-wide" style={{ color: "var(--text-3)" }}>
                        {c.trackingType} ({c.unit})
                      </span>
                    </div>

                    <div className="space-y-4">
                      {c.pools.map((p) => {
                        const total = p.totalQuantity || 1;
                        const availPct = Math.min(100, Math.round((p.availableQuantity / total) * 100));
                        const outPct = Math.min(100, Math.round((p.checkedOutQuantity / total) * 100));
                        const dmgPct = Math.min(100, Math.round((p.damagedQuantity / total) * 100));
                        const misPct = Math.min(100, Math.round((p.missingQuantity / total) * 100));
                        const maintenancePct = Math.min(100, Math.round(((p.maintenanceQuantity || 0) / total) * 100));

                        return (
                          <div key={p.poolId} className="text-[12px]">
                            <div className="flex justify-between font-semibold mb-1">
                              <span>{p.name}</span>
                              <span className="font-mono text-[11px]" style={{ color: "var(--text-2)" }}>
                                {p.availableQuantity} / {p.totalQuantity} {c.unit} available
                              </span>
                            </div>

                            {/* Stacked health progress bar */}
                            <div className="flex h-2.5 rounded-full overflow-hidden w-full bg-[var(--surface-2)]">
                              {/* Available (Green) */}
                              <div style={{ width: `${availPct}%`, background: "var(--color-bom-returned)" }} title={`Available: ${availPct}%`} />
                              {/* Checked Out (Blue) */}
                              <div style={{ width: `${outPct}%`, background: "var(--color-status-accepted)" }} title={`Checked Out: ${outPct}%`} />
                              {/* Damaged (Red) */}
                              <div style={{ width: `${dmgPct}%`, background: "var(--destructive)" }} title={`Damaged: ${dmgPct}%`} />
                              {/* Missing (Grey) */}
                              <div style={{ width: `${misPct}%`, background: "var(--color-status-onsite)" }} title={`Missing: ${misPct}%`} />
                              {/* Under maintenance (Amber) */}
                              <div style={{ width: `${maintenancePct}%`, background: "#d97706" }} title={`Maintenance: ${maintenancePct}%`} />
                            </div>

                            {/* Metric details label strip */}
                            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[9.5px] mt-1.5 font-mono text-zinc-400">
                              <span className="flex items-center gap-1">
                                <span className="h-1.5 w-1.5 rounded-full" style={{ background: "var(--color-bom-returned)" }} />
                                Available: {p.availableQuantity}
                              </span>
                              <span className="flex items-center gap-1">
                                <span className="h-1.5 w-1.5 rounded-full" style={{ background: "var(--color-status-accepted)" }} />
                                Checked Out: {p.checkedOutQuantity}
                              </span>
                              <span className="flex items-center gap-1">
                                <span className="h-1.5 w-1.5 rounded-full" style={{ background: "var(--destructive)" }} />
                                Damaged: {p.damagedQuantity}
                              </span>
                              <span className="flex items-center gap-1">
                                <span className="h-1.5 w-1.5 rounded-full" style={{ background: "var(--color-status-onsite)" }} />
                                Missing: {p.missingQuantity}
                              </span>
                              {(p.maintenanceQuantity || 0) > 0 && (
                                <span className="flex items-center gap-1">
                                  <span className="h-1.5 w-1.5 rounded-full bg-amber-600" />
                                  Maintenance: {p.maintenanceQuantity}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 3: CLIENT DIRECTORY */}
        {/* ========================================================================= */}
        {currentTab === "client_directory" && (
          <div className="rounded-lg border" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
            <div className="border-b px-4 py-3" style={{ borderColor: "var(--border)" }}>
              <span className="text-[13px] font-bold">Repeat clients & lifetime valuations</span>
            </div>
            {loadingCustomers ? (
              <div className="text-center py-12 text-zinc-500">Loading directory...</div>
            ) : customersReport.length === 0 ? (
              <div className="text-center py-12 text-zinc-500">No customer logs found</div>
            ) : (
              <div className="overflow-x-auto scrollbar-thin">
                <table className="w-full text-[12px] text-left">
                  <thead>
                    <tr style={{ background: "var(--surface-2)" }}>
                      {["Customer Name", "Contact Phone", "Total Bookings", "Completed Jobs", "Lifetime Revenue contribution"].map((h) => (
                        <th key={h} className="px-4 py-2.5 label-eyebrow border-b" style={{ borderColor: "var(--border)" }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {customersReport.map((c, idx) => (
                      <tr 
                        key={c.customerId} 
                        className="border-b last:border-0 hover:bg-[var(--surface-2)] transition"
                        style={{ 
                          borderColor: "var(--border)",
                          background: idx % 2 === 0 ? "var(--surface)" : "transparent"
                        }}
                      >
                        <td className="px-4 py-3 font-semibold text-foreground flex items-center gap-2">
                          {c.name}
                          {c.totalBookings >= 5 && (
                            <span 
                              className="rounded px-1.5 py-0.5 text-[8.5px] font-bold uppercase tracking-wider" 
                              style={{ background: "color-mix(in oklab, var(--accent) 12%, transparent)", color: "var(--accent)" }}
                            >
                              Repeat Client
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono text-zinc-400">{c.phone}</td>
                        <td className="px-4 py-3 font-mono font-bold text-[12px]">{c.totalBookings}</td>
                        <td className="px-4 py-3 font-mono text-zinc-400">{c.completedBookings}</td>
                        <td className="px-4 py-3 font-mono font-bold" style={{ color: "var(--accent)" }}>
                          {formatMoney(c.totalRevenueContributed)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 4: QUALITY & CREW */}
        {/* ========================================================================= */}
        {currentTab === "quality_crew" && (
          <div className="space-y-4">
            {loadingEvaluations ? (
              <div className="text-center py-12 text-zinc-500">Loading performance data...</div>
            ) : !evaluationsReport ? (
              <div className="text-center py-12 text-zinc-500">No performance logs found.</div>
            ) : (
              <div className="overflow-hidden rounded-lg border" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
                <div className="border-b px-4 py-3" style={{ borderColor: "var(--border)" }}>
                  <span className="text-[13px] font-bold">
                    {qualityView === "all_done" ? "All Done Events" : "Completed Events"}
                  </span>
                </div>
                {qualityEvaluations.length === 0 ? (
                  <div className="px-4 py-12 text-center text-[12px]" style={{ color: "var(--text-3)" }}>
                    No completed evaluations match the current filters.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[720px] text-left text-[12px]">
                      <thead>
                        <tr style={{ background: "var(--surface-2)" }}>
                          {['Name', 'Booking Code', 'Client Name', 'Event Date', 'Total Score'].map((heading) => (
                            <th key={heading} className="border-b px-4 py-2.5 label-eyebrow" style={{ borderColor: "var(--border)" }}>
                              {heading}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {qualityEvaluations.map((evaluation) => {
                          const totalScore = evaluation.scores.reduce(
                            (sum, score) => sum + (Number.parseFloat(score.score) || 0),
                            0,
                          );
                          return (
                            <tr key={evaluation.id} className="border-b last:border-0 hover:bg-[var(--surface-2)]" style={{ borderColor: "var(--border)" }}>
                              <td className="px-4 py-3 font-semibold">{evaluation.evaluatorName}</td>
                              <td className="px-4 py-3 font-mono font-semibold">
                                <Link to={`/bookings/${evaluation.bookingCode || evaluation.bookingId}` as any} className="hover:underline" style={{ color: "var(--accent)" }}>
                                  {evaluation.bookingCode || evaluation.bookingId}
                                </Link>
                              </td>
                              <td className="px-4 py-3">{evaluation.clientName || evaluation.clientNameVenue || "—"}</td>
                              <td className="px-4 py-3 font-mono text-[11px]" style={{ color: "var(--text-2)" }}>{formatDate(evaluation.eventDate)}</td>
                              <td className="px-4 py-3 font-mono font-bold" style={{ color: "var(--accent)" }}>{totalScore.toFixed(2)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
                </div>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 5: AUDIT LOGS */}
        {/* ========================================================================= */}
        {currentTab === "audit_logs" && (
          <div className="grid gap-5 xl:grid-cols-[1.2fr_1fr]">
            {/* Canceled Bookings Audit Log */}
            <div className="rounded-lg border flex flex-col" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
              <div className="flex items-center justify-between border-b px-4 py-3" style={{ borderColor: "var(--border)" }}>
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-3.5 w-3.5" style={{ color: "var(--destructive)" }} />
                  <span className="text-[13px] font-bold">Canceled Bookings Audit Log</span>
                </div>
                <span className="rounded bg-red-500/10 border border-red-500/20 text-red-500 text-[9px] font-bold px-2 py-0.5 uppercase tracking-wide">
                  {canceledReport.length} Canceled
                </span>
              </div>
              <div className="p-4 space-y-3.5 flex-grow overflow-y-auto max-h-[500px] scrollbar-thin">
                {loadingCanceled ? (
                  <div className="text-center py-6 text-zinc-500 text-[11px]">Loading cancellation audits...</div>
                ) : canceledReport.length === 0 ? (
                  <div className="text-center py-8 text-zinc-500 text-[11px]">No cancellations recorded</div>
                ) : (
                  canceledReport.map((c) => (
                    <div 
                      key={c.id} 
                      className="rounded border p-3.5 bg-[var(--surface-2)] flex flex-col gap-2.5 text-[12px]"
                      style={{ borderColor: "var(--border)" }}
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-[12.5px]" style={{ color: "var(--accent)" }}>{c.bookingCode || c.id}</span>
                          <span className="text-[10px] text-zinc-500 font-mono">({formatDate(c.eventDate)})</span>
                        </div>
                        <span className="font-bold text-zinc-400 font-mono">{formatMoney(parseFloat(c.paymentAmount))}</span>
                      </div>

                      <div className="text-[11.5px] leading-relaxed">
                        <span className="text-zinc-400">Client:</span> <span className="font-medium">{c.customerName}</span> · <span className="text-zinc-400">Venue:</span> <span className="font-medium">{c.eventLocation}</span>
                      </div>

                      <div className="rounded p-2 bg-red-500/5 border border-red-500/10 text-red-400 text-[11px] leading-relaxed flex items-start gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                        <div>
                          <span className="font-bold">Cancellation Reason:</span> "{c.reason}"
                        </div>
                      </div>

                      <div className="text-[10px] text-zinc-500 font-mono mt-1 border-t pt-2 flex items-center justify-between" style={{ borderColor: "var(--border)" }}>
                        <span>Logged By: {c.canceledBy}</span>
                        <span>Date Canceled: {formatDate(c.canceledAt)}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Upcoming Operations (7 Days Forecast Checklist) */}
            <div className="rounded-lg border flex flex-col" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
              <div className="flex items-center justify-between border-b px-4 py-3" style={{ borderColor: "var(--border)" }}>
                <div className="flex items-center gap-2">
                  <CalendarCheck className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
                  <span className="text-[13px] font-bold">7-Day Upcoming Operations Checklist</span>
                </div>
              </div>
              <div className="p-4 space-y-3 flex-grow overflow-y-auto max-h-[500px] scrollbar-thin">
                {loadingUpcoming ? (
                  <div className="text-center py-6 text-zinc-500 text-[11px]">Loading upcoming jobs...</div>
                ) : upcomingReport.length === 0 ? (
                  <div className="text-center py-8 text-zinc-500 text-[11px]">No upcoming jobs in the next 7 days</div>
                ) : (
                  upcomingReport.map((u) => {
                    const hasAlert = !u.hasBom;
                    return (
                      <div 
                        key={u.id} 
                        className={`rounded border p-3.5 flex flex-col gap-2.5 text-[12px] transition ${
                          hasAlert ? "border-red-500/40 bg-red-500/[0.02]" : "bg-[var(--surface-2)]"
                        }`}
                        style={hasAlert ? {} : { borderColor: "var(--border)" }}
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-[12.5px]" style={{ color: "var(--accent)" }}>{u.bookingCode || u.id}</span>
                            <span 
                              className="rounded px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider"
                              style={{ 
                                background: u.status === "CONFIRMED" ? "rgba(70, 167, 88, 0.15)" : "rgba(232, 160, 48, 0.15)",
                                color: u.status === "CONFIRMED" ? "#46A758" : "#E8A030"
                              }}
                            >
                              {u.status}
                            </span>
                          </div>
                          <span className="font-mono text-[10.5px] text-zinc-400">{formatDate(u.eventDate)}</span>
                        </div>

                        <div className="text-[11px] leading-relaxed" style={{ color: "var(--text-2)" }}>
                          Customer: <span className="font-medium text-foreground">{u.customerName}</span> · Venue: <span className="font-medium text-foreground">{u.eventLocation}</span>
                        </div>

                        {/* BOM warning alarm indicator or crew status */}
                        <div className="flex items-center justify-between border-t pt-2 flex-wrap gap-2 text-[11px]" style={{ borderColor: "var(--border)" }}>
                          <span className="font-semibold" style={{ color: "var(--text-3)" }}>
                            Crew Assigned: <span className="text-foreground">{u.assignedCrewCount} technicians</span>
                          </span>

                          {u.hasBom ? (
                            <span className="rounded bg-emerald-500/10 border border-emerald-500/20 text-emerald-500 text-[10px] font-bold px-1.5 py-0.5 flex items-center gap-1">
                              <Check className="h-3 w-3" /> BOM Checked
                            </span>
                          ) : (
                            <span className="rounded bg-red-500/10 border border-red-500/20 text-red-500 text-[10px] font-bold px-1.5 py-0.5 flex items-center gap-1 animate-pulse">
                              <AlertCircle className="h-3 w-3" /> BOM Missing - Action Required
                            </span>
                          )}
                        </div>

                        {/* Navigation link to details */}
                        <div className="mt-1 flex justify-end">
                          <Link 
                            to={`/bookings/${u.bookingCode || u.id}` as any}
                            className="text-[11px] font-bold hover:underline cursor-pointer"
                            style={{ color: "var(--accent)" }}
                          >
                            Open Details →
                          </Link>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 6: STAFF WORK SHEETS — freelancer pay workload */}
        {/* ========================================================================= */}
        {currentTab === "staff_work_sheets" && (
          <div className="space-y-4">
            <div className="rounded-lg border p-4 space-y-3 no-print" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4" style={{ color: "var(--accent)" }} />
                <span className="text-[13px] font-bold">Staff & Freelancer Workload Period</span>
              </div>
              <p className="text-[11px] text-zinc-500">
                COMPLETED &amp; DONE bookings only. Each assigned staff or freelancer is credited with the booking&apos;s screen square meters × rented days. Changing dates reloads automatically.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                <div className="text-[11px] font-semibold block w-full text-left" style={{ color: "var(--text-2)" }}>
                  Start Date
                  <div className="mt-1">
                    <DatePicker value={sheetStartDate} onChange={setSheetStartDate} />
                  </div>
                </div>
                <div className="text-[11px] font-semibold block w-full text-left" style={{ color: "var(--text-2)" }}>
                  End Date
                  <div className="mt-1">
                    <DatePicker value={sheetEndDate} onChange={setSheetEndDate} />
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="h-9 font-bold text-[12px]"
                  onClick={() => {
                    setSheetStartDate("");
                    setSheetEndDate("");
                  }}
                >
                  Clear Dates
                </Button>
              </div>
            </div>

            <div className="rounded-lg border p-5" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-4 border-b pb-2.5 gap-2" style={{ borderColor: "var(--border)" }}>
                <div>
                  <h4 className="text-[13px] font-bold text-foreground">Staff & Freelancer Workload & Screen Coverage</h4>
                  <p className="text-[11px] text-zinc-500 mt-0.5">
                    Bookings worked and total screen square meters per crew member
                    {sheetStartDate || sheetEndDate
                      ? ` · ${formatDate(sheetStartDate) || "…"} → ${formatDate(sheetEndDate) || "…"}`
                      : " · all time"}
                  </p>
                </div>
                <div className="flex items-center gap-4 text-[11px]">
                  <div className="flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded bg-[var(--accent)]" />
                    <span className="text-zinc-400 font-medium">Work Done (Bookings)</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded bg-[#10b981]" />
                    <span className="text-zinc-400 font-medium">Screen Coverage (sqm)</span>
                  </div>
                </div>
              </div>

              {loadingFreelancerWorkload ? (
                <div className="h-72 flex items-center justify-center text-zinc-500 text-[11px]">
                  <RefreshCw className="h-4 w-4 animate-spin mr-2" />
                  Loading crew workload...
                </div>
              ) : freelancerWorkload.length === 0 ? (
                <div className="h-72 flex items-center justify-center text-zinc-500 text-[11px]">
                  No crew DONE assignments found for this period.
                </div>
              ) : (
                <div className="h-80 w-full text-[11px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={freelancerWorkload}
                      margin={{ top: 10, right: 10, left: -10, bottom: 5 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" opacity={0.4} />
                      <XAxis
                        dataKey="name"
                        stroke="var(--text-3)"
                        tickLine={false}
                        axisLine={false}
                        dy={6}
                      />
                      <YAxis
                        yAxisId="left"
                        orientation="left"
                        stroke="var(--accent)"
                        tickLine={false}
                        axisLine={false}
                        allowDecimals={false}
                      />
                      <YAxis
                        yAxisId="right"
                        orientation="right"
                        stroke="#10b981"
                        tickLine={false}
                        axisLine={false}
                        unit="㎡"
                      />
                      <Tooltip
                        contentStyle={{
                          background: "var(--surface)",
                          borderColor: "var(--border)",
                          borderRadius: "6px",
                          color: "var(--foreground)",
                          fontSize: "11px",
                        }}
                      />
                      <Bar
                        yAxisId="left"
                        dataKey="bookingsCount"
                        name="Bookings"
                        fill="var(--accent)"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={32}
                      />
                      <Bar
                        yAxisId="right"
                        dataKey="sqmCovered"
                        name="Square Meters"
                        fill="#10b981"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={32}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {freelancerWorkload.length > 0 && (
              <div className="rounded-lg border overflow-hidden" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
                <div className="px-4 py-3 border-b" style={{ borderColor: "var(--border)" }}>
                  <span className="text-[12px] font-bold uppercase tracking-wider text-[var(--text-3)]">
                    Crew totals ({freelancerWorkload.length})
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[12px]">
                    <thead>
                      <tr className="border-b" style={{ borderColor: "var(--border)", background: "var(--surface-2)" }}>
                        <th className="w-8 px-2 py-2.5 label-eyebrow" aria-label="Expand" />
                        <th className="px-4 py-2.5 label-eyebrow">Name</th>
                        <th className="px-4 py-2.5 label-eyebrow">Classification</th>
                        <th className="px-4 py-2.5 label-eyebrow">Role</th>
                        <th className="px-4 py-2.5 label-eyebrow">Phone</th>
                        <th className="px-4 py-2.5 label-eyebrow">Email</th>
                        <th className="px-4 py-2.5 label-eyebrow text-right">Bookings</th>
                        <th className="px-4 py-2.5 label-eyebrow text-right">Days</th>
                        <th className="px-4 py-2.5 label-eyebrow text-right">Sqm Covered</th>
                      </tr>
                    </thead>
                    <tbody>
                      {freelancerWorkload.map((row) => {
                        const isExpanded = expandedCrewIds.has(row.userId);
                        const breakdown = row.bookings || [];
                        return (
                          <Fragment key={row.userId}>
                            <tr
                              onClick={() => toggleCrewExpanded(row.userId)}
                              className="border-b last:border-0 cursor-pointer transition hover:bg-[var(--surface-2)]"
                              style={{ borderColor: "var(--border)" }}
                            >
                              <td className="px-2 py-3 text-center">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleCrewExpanded(row.userId);
                                  }}
                                  aria-expanded={isExpanded}
                                  aria-label={`Toggle event breakdown for ${row.name}`}
                                  className="inline-flex h-6 w-6 items-center justify-center rounded hover:bg-[var(--surface)]"
                                  style={{ color: "var(--text-2)" }}
                                >
                                  {isExpanded ? (
                                    <ChevronDown className="h-3.5 w-3.5" />
                                  ) : (
                                    <ChevronRight className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              </td>
                              <td className="px-4 py-3 font-semibold">{row.name}</td>
                              <td className="px-4 py-3">
                                <span
                                  className="px-1.5 py-0.5 rounded text-[9px] font-bold tracking-wide uppercase"
                                  style={{
                                    background: row.isFreelancer ? "rgba(249, 115, 22, 0.1)" : "rgba(59, 130, 246, 0.1)",
                                    color: row.isFreelancer ? "#f97316" : "#3b82f6",
                                    border: row.isFreelancer ? "1px solid rgba(249, 115, 22, 0.2)" : "1px solid rgba(59, 130, 246, 0.2)",
                                  }}
                                >
                                  {row.isFreelancer ? "Freelancer" : "Staff"}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-[11px] text-text-2">{row.role || "—"}</td>
                              <td className="px-4 py-3 font-mono text-[11px] text-zinc-400">{row.phone || "—"}</td>
                              <td className="px-4 py-3 text-zinc-400 font-mono text-[11px]">{row.email || "—"}</td>
                              <td className="px-4 py-3 text-right font-mono font-bold">{row.bookingsCount}</td>
                              <td className="px-4 py-3 text-right font-mono font-bold">{row.totalDays}</td>
                              <td className="px-4 py-3 text-right font-mono font-bold" style={{ color: "var(--accent)" }}>
                                {row.sqmCovered.toLocaleString()} ㎡
                              </td>
                            </tr>
                            {isExpanded && (
                              <tr
                                className="border-b"
                                style={{ borderColor: "var(--border)", background: "var(--surface-2)" }}
                              >
                                <td colSpan={9} className="px-4 py-3 pl-10">
                                  {breakdown.length === 0 ? (
                                    <div className="text-[11px]" style={{ color: "var(--text-3)" }}>
                                      No per-booking breakdown available.
                                    </div>
                                  ) : (
                                    <div className="overflow-x-auto rounded border" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
                                      <table className="w-full text-left text-[11px]">
                                        <thead>
                                          <tr className="border-b" style={{ borderColor: "var(--border)", background: "var(--surface-2)" }}>
                                            <th className="px-3 py-2 label-eyebrow">Booking</th>
                                            <th className="px-3 py-2 label-eyebrow">Event Date</th>
                                            <th className="px-3 py-2 label-eyebrow">Venue</th>
                                            <th className="px-3 py-2 label-eyebrow text-right">Days</th>
                                            <th className="px-3 py-2 label-eyebrow text-right">Raw Area</th>
                                            <th className="px-3 py-2 label-eyebrow text-right">Area × Days</th>
                                          </tr>
                                        </thead>
                                        <tbody>
                                          {breakdown.map((b) => (
                                            <tr
                                              key={b.bookingId}
                                              className="border-b last:border-0"
                                              style={{ borderColor: "var(--border)" }}
                                            >
                                              <td className="px-3 py-2 font-mono font-bold">
                                                <Link
                                                  to="/bookings/$code"
                                                  params={{ code: b.bookingCode || b.bookingId }}
                                                  className="hover:underline"
                                                  style={{ color: "var(--accent)" }}
                                                  onClick={(e) => e.stopPropagation()}
                                                >
                                                  {b.bookingCode || b.bookingId}
                                                </Link>
                                              </td>
                                              <td className="px-3 py-2 font-mono" style={{ color: "var(--text-2)" }}>
                                                {b.eventDate ? formatDate(b.eventDate) : "—"}
                                              </td>
                                              <td className="px-3 py-2" style={{ color: "var(--text-2)" }}>
                                                {b.eventLocation || "—"}
                                              </td>
                                              <td className="px-3 py-2 text-right font-mono font-semibold">
                                                {b.rentedDays}
                                              </td>
                                              <td className="px-3 py-2 text-right font-mono" style={{ color: "var(--text-2)" }}>
                                                {b.rawSqm.toLocaleString()} ㎡
                                              </td>
                                              <td className="px-3 py-2 text-right font-mono font-bold" style={{ color: "var(--accent)" }}>
                                                {b.rawSqm.toLocaleString()} × {b.rentedDays} = {b.totalSqm.toLocaleString()} ㎡
                                              </td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                  )}
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="rounded-lg border overflow-hidden" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
              <div className="px-4 py-3 border-b" style={{ borderColor: "var(--border)" }}>
                <div className="text-[12px] font-bold uppercase tracking-wider text-[var(--text-3)]">
                  Driver trips ({driverTripsReport.length})
                </div>
                <p className="text-[11px] text-zinc-500 mt-1">
                  Per-driver trip counts and total duration for the same period
                </p>
              </div>
              {loadingDriverTripsReport ? (
                <div className="px-4 py-10 text-center text-zinc-500 text-[11px]">
                  <RefreshCw className="h-4 w-4 animate-spin inline mr-2" />
                  Loading driver trips…
                </div>
              ) : driverTripsReport.length === 0 ? (
                <div className="px-4 py-10 text-center text-zinc-500 text-[11px]">
                  No driver trips found for this period.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[12px]">
                    <thead>
                      <tr className="border-b" style={{ borderColor: "var(--border)", background: "var(--surface-2)" }}>
                        <th className="px-4 py-2.5 label-eyebrow">Driver</th>
                        <th className="px-4 py-2.5 label-eyebrow">Email</th>
                        <th className="px-4 py-2.5 label-eyebrow text-right">Trips</th>
                        <th className="px-4 py-2.5 label-eyebrow text-right">Approved</th>
                        <th className="px-4 py-2.5 label-eyebrow text-right">Rejected</th>
                        <th className="px-4 py-2.5 label-eyebrow text-right">Pending</th>
                        <th className="px-4 py-2.5 label-eyebrow text-right">Duration</th>
                      </tr>
                    </thead>
                    <tbody>
                      {driverTripsReport.map((row) => {
                        const hours = Math.floor(row.totalDurationMinutes / 60);
                        const mins = row.totalDurationMinutes % 60;
                        const duration =
                          row.totalDurationMinutes < 60
                            ? `${row.totalDurationMinutes}m`
                            : mins
                              ? `${hours}h ${mins}m`
                              : `${hours}h`;
                        return (
                          <tr key={row.driverUserId} className="border-b last:border-0" style={{ borderColor: "var(--border)" }}>
                            <td className="px-4 py-3 font-semibold">{row.name}</td>
                            <td className="px-4 py-3 text-zinc-400 font-mono text-[11px]">{row.email || "—"}</td>
                            <td className="px-4 py-3 text-right font-mono font-bold">{row.tripsCount}</td>
                            <td className="px-4 py-3 text-right font-mono" style={{ color: "#30A46C" }}>{row.approvedCount}</td>
                            <td className="px-4 py-3 text-right font-mono" style={{ color: "#E54666" }}>{row.rejectedCount}</td>
                            <td className="px-4 py-3 text-right font-mono" style={{ color: "#E8A030" }}>{row.pendingCount}</td>
                            <td className="px-4 py-3 text-right font-mono font-bold">{duration}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
