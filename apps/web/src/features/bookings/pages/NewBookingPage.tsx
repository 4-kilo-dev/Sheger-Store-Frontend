import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowLeft, Building2, MapPin, Calendar, User, Phone,
  CheckCircle2, Save, Wrench, MessageSquare,
} from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { createBookingApi, getCustomFieldDefinitionsApi, type GeocodeStatus } from "@/features/bookings/services/bookings.api";
import { VenueLocationField } from "@/features/dispatch/components/VenueLocationField";
import { DatePicker } from "@/components/ui/date-picker";
import { EthTimeSelect } from "@/components/ui/eth-time-select";
import { useCalendarSystem, useDateFormatter } from "@/context/CalendarSystemContext";

const _Route = createFileRoute("/bookings/new")({
  head: () => ({
    meta: [
      { title: "New Booking · Vortex Visual" },
      { name: "description", content: "Create a new LED screen rental booking." },
    ],
  }),
  component: NewBooking,
});

const STEPS = [
  { k: "client", label: "Client", icon: Building2 },
  { k: "venue", label: "Venue & Date", icon: MapPin },
  { k: "intake", label: "Intake Requirements", icon: Wrench },
  { k: "review", label: "Review", icon: CheckCircle2 },
] as const;

export function NewBooking() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { formatDateTime } = useDateFormatter();
  const { calendarSystem } = useCalendarSystem();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState({
    client: "", contactPerson: "", contactPhone: "",
    venue: "",
    eventLat: null as number | null,
    eventLng: null as number | null,
    geocodeStatus: null as GeocodeStatus | null,
    assemblyDate: "", assemblyEnd: "",
    eventDate: "",
    dismantleDate: "", disassemblyEnd: "",
    rentedDays: 1,
    size: "",
    arrangement: "",
    notes: "",
    customFields: {} as Record<string, any>,
  });
  const set = (k: keyof typeof form, v: any) => setForm((f) => ({ ...f, [k]: v }));

  const { data: customFieldDefs = [] } = useQuery({
    queryKey: ["custom-field-definitions"],
    queryFn: getCustomFieldDefinitionsApi,
  });

  const getStepErrors = (stepIndex: number) => {
    const errors: string[] = [];
    if (stepIndex === 0) {
      if (!form.client.trim()) {
        errors.push("Client / Organization is required");
      }
      if (/[a-zA-Z]/.test(form.contactPhone)) {
        errors.push("Phone number cannot contain letters");
      }
    }
    if (stepIndex === 1) {
      if (!form.venue.trim()) {
        errors.push("Venue / Location is required");
      }
      if (!form.assemblyDate) {
        errors.push("Assembly Date & Time is required");
      } else {
        const assembly = new Date(form.assemblyDate);
        const now = new Date();
        if (assembly.getTime() < now.getTime() - 15 * 60 * 1000) {
          errors.push("Assembly Date & Time cannot be in the past");
        }
      }
      if (!form.eventDate) {
        errors.push("Event Date & Time is required");
      } else if (form.assemblyDate) {
        const assembly = new Date(form.assemblyDate);
        const event = new Date(form.eventDate);
        if (event.getTime() < assembly.getTime()) {
          errors.push("Event Date & Time cannot be earlier than Assembly Date & Time");
        }
      }
      if (!form.dismantleDate) {
        errors.push("Dismantle Date & Time is required");
      } else if (form.assemblyDate) {
        const assembly = new Date(form.assemblyDate);
        const dismantle = new Date(form.dismantleDate);
        if (dismantle.getTime() < assembly.getTime()) {
          errors.push("Dismantle Date & Time cannot be earlier than Assembly Date & Time");
        }
      }
      if (form.assemblyEnd && form.assemblyDate) {
        const assembly = new Date(form.assemblyDate);
        const assemblyEnd = new Date(form.assemblyEnd);
        if (assemblyEnd.getTime() < assembly.getTime()) {
          errors.push("Assembly End cannot be earlier than Assembly Start");
        }
      }
      if (form.disassemblyEnd && form.dismantleDate) {
        const dismantle = new Date(form.dismantleDate);
        const disassemblyEnd = new Date(form.disassemblyEnd);
        if (disassemblyEnd.getTime() < dismantle.getTime()) {
          errors.push("Disassembly End cannot be earlier than Dismantle Start");
        }
      }
      if (!form.rentedDays || form.rentedDays < 1) {
        errors.push("Number of days must be at least 1");
      }
    }
    return errors;
  };

  const getDateTimeParts = (dateTimeStr: string) => {
    if (!dateTimeStr) return { date: "", time: "12:00" };
    const parts = dateTimeStr.split("T");
    return {
      date: parts[0] || "",
      time: parts[1] ? parts[1].slice(0, 5) : "12:00"
    };
  };

  const mergeDateTime = (date: string, time: string) => {
    if (!date) return "";
    return `${date}T${time || "12:00"}`;
  };

  const { mutate: createBooking, isPending } = useMutation({
    mutationFn: createBookingApi,
    onSuccess: (data: any) => {
      toast.success("Booking created successfully!");
      queryClient.invalidateQueries({ queryKey: ["bookings"] });
      if (data?.code) {
        navigate({ to: "/bookings/$code", params: { code: data.code } });
      } else {
        navigate({ to: "/bookings" });
      }
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to create booking");
    },
  });

  return (
    <AppShell>
      <div className="mb-4 flex items-center justify-between">
        <Link to="/bookings" className="flex items-center gap-2 text-[12px] font-semibold transition hover:opacity-80" style={{ color: "var(--text-2)" }}>
          <ArrowLeft className="h-3.5 w-3.5" />
          Cancel & return to Bookings
        </Link>
        <div className="text-[11px]" style={{ color: "var(--text-3)" }}>
          New Booking Draft
        </div>
      </div>

      <div className="mb-5">
        <h1 className="text-[22px] font-bold tracking-tight">New Booking</h1>
        <p className="text-[12px]" style={{ color: "var(--text-2)" }}>
          Step {step + 1} of {STEPS.length} — {STEPS[step].label}
        </p>
      </div>

      {/* Step pills */}
      <div className="mb-6 grid grid-cols-2 sm:grid-cols-4 gap-2">
        {STEPS.map((s, i) => {
          const done = i < step;
          const active = i === step;
          return (
            <button
              key={s.k}
              onClick={() => i <= step && setStep(i)}
              className="flex items-center gap-2 rounded-md border px-3 py-2.5 text-left transition"
              style={{
                borderColor: active ? "var(--accent)" : "var(--border)",
                background: active ? "color-mix(in oklab, var(--accent) 10%, transparent)" : "var(--surface)",
                opacity: i > step ? 0.55 : 1,
              }}
            >
              <div
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold"
                style={{
                  background: done ? "var(--accent)" : active ? "var(--surface-2)" : "transparent",
                  color: done ? "var(--accent-foreground)" : active ? "var(--accent)" : "var(--text-3)",
                  border: active ? `1px solid var(--accent)` : `1px solid var(--border)`,
                }}
              >
                {done ? "✓" : i + 1}
              </div>
              <div className="hidden xl:block">
                <div className="text-[9px] font-bold uppercase tracking-wider" style={{ color: active ? "var(--accent)" : "var(--text-3)" }}>
                  Step {i + 1}
                </div>
                <div className="text-[11px] font-semibold">{s.label}</div>
              </div>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 rounded-lg border p-4 sm:p-6" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
          {/* Step 0: Client */}
          {step === 0 && (
            <Group title="Client Information" icon={Building2}>
              <Field label="Client / Organization">
                <input value={form.client} onChange={(e) => set("client", e.target.value)} placeholder="e.g. Sheraton Addis" className={inputCls} />
              </Field>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Contact Person" icon={User}>
                  <input value={form.contactPerson} onChange={(e) => set("contactPerson", e.target.value)} placeholder="Full name" className={inputCls} />
                </Field>
                <Field label="Phone" icon={Phone}>
                  <input 
                    value={form.contactPhone} 
                    onChange={(e) => set("contactPhone", e.target.value)} 
                    placeholder="+251 9.. ... ...." 
                    className={`${inputCls} ${/[a-zA-Z]/.test(form.contactPhone) ? "border-destructive focus:border-destructive" : ""}`} 
                  />
                  {/[a-zA-Z]/.test(form.contactPhone) && (
                    <p className="text-[11px] mt-1" style={{ color: "var(--destructive)" }}>
                      Phone number cannot contain letters
                    </p>
                  )}
                </Field>
              </div>
            </Group>
          )}

          {/* Step 1: Venue & Date */}
          {step === 1 && (
            <Group title="Venue & Date" icon={MapPin}>
              <Field label="Venue / Location">
                <VenueLocationField
                  venue={form.venue}
                  lat={form.eventLat}
                  lng={form.eventLng}
                  geocodeStatus={form.geocodeStatus}
                  onChange={(next) =>
                    setForm((f) => ({
                      ...f,
                      venue: next.venue,
                      eventLat: next.lat,
                      eventLng: next.lng,
                      geocodeStatus: next.geocodeStatus,
                    }))
                  }
                  placeholder="e.g. Millennium Hall"
                  inputClassName={inputCls}
                />
              </Field>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {/* Assembly */}
                <div className="space-y-4 rounded-md border p-3.5" style={{ borderColor: "var(--border)", background: "var(--surface-2)" }}>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent)] flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5" />
                    Assembly Start
                  </div>
                  <div className="space-y-3">
                    <Field label="Assembly Date">
                      <DatePicker 
                        value={getDateTimeParts(form.assemblyDate).date} 
                        onChange={(d) => set("assemblyDate", mergeDateTime(d, getDateTimeParts(form.assemblyDate).time))} 
                        minDate={new Date()}
                      />
                    </Field>
                    <Field label="Assembly Time">
                      {calendarSystem === "ethiopic" ? (
                        <EthTimeSelect
                          value={getDateTimeParts(form.assemblyDate).time}
                          onChange={(t) =>
                            set(
                              "assemblyDate",
                              mergeDateTime(getDateTimeParts(form.assemblyDate).date, t),
                            )
                          }
                        />
                      ) : (
                        <input
                          type="time"
                          value={getDateTimeParts(form.assemblyDate).time}
                          onChange={(e) =>
                            set(
                              "assemblyDate",
                              mergeDateTime(
                                getDateTimeParts(form.assemblyDate).date,
                                e.target.value,
                              ),
                            )
                          }
                          className={inputCls}
                        />
                      )}
                    </Field>
                    <div className="border-t pt-3 space-y-2" style={{ borderColor: "var(--border)" }}>
                      <div className="text-[10px] font-semibold" style={{ color: "var(--text-3)" }}>
                        Assembly End (optional — used for dispatch duration)
                      </div>
                      <DatePicker
                        value={getDateTimeParts(form.assemblyEnd).date}
                        onChange={(d) =>
                          set(
                            "assemblyEnd",
                            d
                              ? mergeDateTime(d, getDateTimeParts(form.assemblyEnd).time)
                              : "",
                          )
                        }
                        minDate={form.assemblyDate ? new Date(form.assemblyDate) : new Date()}
                      />
                      {calendarSystem === "ethiopic" ? (
                        <EthTimeSelect
                          value={getDateTimeParts(form.assemblyEnd).time}
                          onChange={(t) =>
                            set(
                              "assemblyEnd",
                              mergeDateTime(
                                getDateTimeParts(form.assemblyEnd).date ||
                                  getDateTimeParts(form.assemblyDate).date,
                                t,
                              ),
                            )
                          }
                        />
                      ) : (
                        <input
                          type="time"
                          value={getDateTimeParts(form.assemblyEnd).time}
                          onChange={(e) =>
                            set(
                              "assemblyEnd",
                              mergeDateTime(
                                getDateTimeParts(form.assemblyEnd).date ||
                                  getDateTimeParts(form.assemblyDate).date,
                                e.target.value,
                              ),
                            )
                          }
                          className={inputCls}
                        />
                      )}
                    </div>
                  </div>
                </div>

                {/* Event */}
                <div className="space-y-4 rounded-md border p-3.5" style={{ borderColor: "var(--border)", background: "var(--surface-2)" }}>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent)] flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5" />
                    Event Start
                  </div>
                  <div className="space-y-3">
                    <Field label="Event Date">
                      <DatePicker 
                        value={getDateTimeParts(form.eventDate).date} 
                        onChange={(d) => set("eventDate", mergeDateTime(d, getDateTimeParts(form.eventDate).time))} 
                        minDate={form.assemblyDate ? new Date(form.assemblyDate) : new Date()}
                      />
                    </Field>
                    <Field label="Event Time">
                      {calendarSystem === "ethiopic" ? (
                        <EthTimeSelect
                          value={getDateTimeParts(form.eventDate).time}
                          onChange={(t) =>
                            set(
                              "eventDate",
                              mergeDateTime(getDateTimeParts(form.eventDate).date, t),
                            )
                          }
                        />
                      ) : (
                        <input
                          type="time"
                          value={getDateTimeParts(form.eventDate).time}
                          onChange={(e) =>
                            set(
                              "eventDate",
                              mergeDateTime(getDateTimeParts(form.eventDate).date, e.target.value),
                            )
                          }
                          className={inputCls}
                        />
                      )}
                    </Field>
                  </div>
                </div>

                {/* Dismantle */}
                <div className="space-y-4 rounded-md border p-3.5" style={{ borderColor: "var(--border)", background: "var(--surface-2)" }}>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent)] flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5" />
                    Dismantle Start
                  </div>
                  <div className="space-y-3">
                    <Field label="Dismantle Date">
                      <DatePicker 
                        value={getDateTimeParts(form.dismantleDate).date} 
                        onChange={(d) => set("dismantleDate", mergeDateTime(d, getDateTimeParts(form.dismantleDate).time))} 
                        minDate={form.assemblyDate ? new Date(form.assemblyDate) : new Date()}
                      />
                    </Field>
                    <Field label="Dismantle Time">
                      {calendarSystem === "ethiopic" ? (
                        <EthTimeSelect
                          value={getDateTimeParts(form.dismantleDate).time}
                          onChange={(t) =>
                            set(
                              "dismantleDate",
                              mergeDateTime(getDateTimeParts(form.dismantleDate).date, t),
                            )
                          }
                        />
                      ) : (
                        <input
                          type="time"
                          value={getDateTimeParts(form.dismantleDate).time}
                          onChange={(e) =>
                            set(
                              "dismantleDate",
                              mergeDateTime(
                                getDateTimeParts(form.dismantleDate).date,
                                e.target.value,
                              ),
                            )
                          }
                          className={inputCls}
                        />
                      )}
                    </Field>
                    <div className="border-t pt-3 space-y-2" style={{ borderColor: "var(--border)" }}>
                      <div className="text-[10px] font-semibold" style={{ color: "var(--text-3)" }}>
                        Disassembly End (optional — used for dispatch duration)
                      </div>
                      <DatePicker
                        value={getDateTimeParts(form.disassemblyEnd).date}
                        onChange={(d) =>
                          set(
                            "disassemblyEnd",
                            d
                              ? mergeDateTime(d, getDateTimeParts(form.disassemblyEnd).time)
                              : "",
                          )
                        }
                        minDate={form.dismantleDate ? new Date(form.dismantleDate) : new Date()}
                      />
                      {calendarSystem === "ethiopic" ? (
                        <EthTimeSelect
                          value={getDateTimeParts(form.disassemblyEnd).time}
                          onChange={(t) =>
                            set(
                              "disassemblyEnd",
                              mergeDateTime(
                                getDateTimeParts(form.disassemblyEnd).date ||
                                  getDateTimeParts(form.dismantleDate).date,
                                t,
                              ),
                            )
                          }
                        />
                      ) : (
                        <input
                          type="time"
                          value={getDateTimeParts(form.disassemblyEnd).time}
                          onChange={(e) =>
                            set(
                              "disassemblyEnd",
                              mergeDateTime(
                                getDateTimeParts(form.disassemblyEnd).date ||
                                  getDateTimeParts(form.dismantleDate).date,
                                e.target.value,
                              ),
                            )
                          }
                          className={inputCls}
                        />
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <Field label="Number of Days">
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={form.rentedDays || ""}
                  onChange={(e) => set("rentedDays", parseInt(e.target.value, 10) || 0)}
                  placeholder="e.g. 3"
                  className={inputCls}
                />
              </Field>
              <p className="text-[11px]" style={{ color: "var(--text-3)" }}>
                Billable rental days for pricing (used with screen size × daily rate at confirm).
              </p>

              {getStepErrors(1).length > 0 && (
                <div className="mt-2 rounded p-2.5 text-[11px] border" style={{ color: "var(--destructive)", backgroundColor: "color-mix(in oklab, var(--destructive) 8%, transparent)", borderColor: "color-mix(in oklab, var(--destructive) 20%, transparent)" }}>
                  <div className="font-bold mb-1">Validation Errors:</div>
                  <ul className="list-disc list-inside space-y-0.5">
                    {getStepErrors(1).map((err, idx) => (
                      <li key={idx}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}
            </Group>
          )}

          {/* Step 2: Intake Requirements */}
          {step === 2 && (
            <Group title="Intake Requirements" icon={Wrench}>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Field label="Screen Size (sqm)">
                  <input
                    type="number"
                    min={0}
                    step={0.1}
                    value={form.size}
                    onChange={(e) => set("size", e.target.value)}
                    placeholder="e.g. 48"
                    className={inputCls}
                  />
                </Field>
                <Field label="Arrangement">
                  <input
                    value={form.arrangement}
                    onChange={(e) => set("arrangement", e.target.value)}
                    placeholder="e.g. 4wx3h"
                    className={inputCls}
                  />
                </Field>
              </div>



              {/* Dynamic Custom Fields */}
              {customFieldDefs.length > 0 && (
                <div className="border-t pt-4 mt-4 space-y-4" style={{ borderColor: "var(--border)" }}>
                  <div className="text-[12px] font-bold uppercase tracking-wider text-[var(--text-3)] mb-2">
                    Additional Specifications & Options
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {customFieldDefs.map((def: any) => {
                      const rawFieldValue = form.customFields[def.key];
                      const value =
                        rawFieldValue ??
                        (def.type === "boolean" ? false : def.type === "multi_select" ? [] : "");

                      const setCustomField = (val: any) => {
                        setForm((f) => ({
                          ...f,
                          customFields: {
                            ...f.customFields,
                            [def.key]: val,
                          },
                        }));
                      };

                      return (
                        <Field key={def.id} label={`${def.name}${def.required ? " *" : ""}`}>
                          {def.type === "boolean" ? (
                            <select
                              value={value ? "true" : "false"}
                              onChange={(e) => setCustomField(e.target.value === "true")}
                              className={inputCls}
                            >
                              <option value="false">No</option>
                              <option value="true">Yes</option>
                            </select>
                          ) : def.type === "enum" ? (
                            <select
                              value={typeof value === "string" ? value : ""}
                              onChange={(e) => setCustomField(e.target.value)}
                              className={inputCls}
                            >
                              <option value="">-- Select --</option>
                              {def.options?.map((opt: string) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          ) : def.type === "multi_select" ? (
                            <div
                              className="flex flex-wrap gap-2 mt-1 p-2 rounded border bg-[var(--surface-2)]"
                              style={{ borderColor: "var(--border)" }}
                            >
                              {def.options?.map((opt: string) => {
                                const selectedValues = Array.isArray(rawFieldValue)
                                  ? rawFieldValue
                                  : typeof rawFieldValue === "string" && rawFieldValue
                                  ? [rawFieldValue]
                                  : [];
                                const checked = selectedValues.includes(opt);
                                return (
                                  <label key={opt} className="flex items-center gap-1.5 text-[11px] cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => {
                                        const nextArr = checked
                                          ? selectedValues.filter((x) => x !== opt)
                                          : [...selectedValues, opt];
                                        setCustomField(nextArr);
                                      }}
                                    />
                                    {opt}
                                  </label>
                                );
                              })}
                            </div>
                          ) : def.type === "date" ? (
                            <input
                              type="date"
                              value={value ? String(value).slice(0, 10) : ""}
                              onChange={(e) => setCustomField(e.target.value)}
                              className={inputCls}
                            />
                          ) : def.type === "number" ? (
                            <input
                              type="number"
                              value={value}
                              onChange={(e) => setCustomField(parseFloat(e.target.value) || 0)}
                              className={inputCls}
                            />
                          ) : (
                            <input
                              type="text"
                              value={value}
                              onChange={(e) => setCustomField(e.target.value)}
                              className={inputCls}
                            />
                          )}
                        </Field>
                      );
                    })}
                  </div>
                </div>
              )}

              <Field label="Intake Notes / Client Guidance" icon={MessageSquare}>
                <textarea
                  value={form.notes}
                  onChange={(e) => set("notes", e.target.value)}
                  placeholder="e.g. Client wants wide stage setup, curve layout if possible."
                  rows={4}
                  className="h-auto w-full rounded-md border bg-[var(--surface-2)] p-3 text-[13px] outline-none placeholder:text-[var(--text-3)] focus:border-[var(--accent)]"
                  style={{ borderColor: "var(--border)" }}
                />
              </Field>
            </Group>
          )}

          {/* Step 3: Review */}
          {step === 3 && (
            <Group title="Review & Confirm" icon={CheckCircle2}>
              <div className="space-y-1 rounded-md border p-4" style={{ borderColor: "var(--border)", background: "var(--surface-2)" }}>
                {[
                  ["Client", form.client || "—"],
                  ["Contact", `${form.contactPerson || "—"} · ${form.contactPhone || "—"}`],
                  ["Venue", form.venue || "—"],
                  ["Assembly Date", form.assemblyDate ? formatDateTime(form.assemblyDate) : "—"],
                  ["Event Date", form.eventDate ? formatDateTime(form.eventDate) : "—"],
                  ["Dismantle Date", form.dismantleDate ? formatDateTime(form.dismantleDate) : "—"],
                  ["Number of Days", form.rentedDays > 0 ? String(form.rentedDays) : "—"],
                  ["Screen Size (sqm)", form.size ? `${form.size} sqm` : "—"],
                  ["Arrangement", form.arrangement || "—"],

                  ["Intake Notes", form.notes || "—"],
                  ...Object.entries(form.customFields).map(([key, val]) => {
                    const def = customFieldDefs.find((d: any) => d.key === key);
                    const label = def ? def.name : key;
                    let displayVal = val;
                    if (Array.isArray(val)) displayVal = val.join(", ");
                    else if (typeof val === "boolean") displayVal = val ? "Yes" : "No";
                    return [label, String(displayVal || "—")];
                  }),
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between border-b py-1.5 text-[12px] last:border-0" style={{ borderColor: "var(--border)" }}>
                    <span className="uppercase tracking-wider" style={{ color: "var(--text-3)" }}>{k}</span>
                    <span className="font-semibold text-right max-w-[60%]">{v}</span>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-[11px]" style={{ color: "var(--text-3)" }}>
                On confirm, the booking will be created with status <strong style={{ color: "var(--color-status-reserved)" }}>RESERVED</strong> (Draft). The Chief Technical Officer will review requirements and allocate specific inventory pools.
              </p>
            </Group>
          )}

          <div className="mt-6 flex items-center justify-between border-t pt-4" style={{ borderColor: "var(--border)" }}>
            <button
              disabled={step === 0}
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              className="rounded-md border px-4 py-2 text-[12px] font-semibold disabled:opacity-40"
              style={{ borderColor: "var(--border)", color: "var(--text-2)" }}
            >
              ← Previous
            </button>
            {step < STEPS.length - 1 ? (
              <button
                disabled={getStepErrors(step).length > 0}
                onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}
                className="rounded-md px-4 py-2 text-[12px] font-semibold disabled:opacity-40"
                style={{ background: "var(--accent)", color: "var(--accent-foreground)" }}
              >
                Continue →
              </button>
            ) : (
              <button
                onClick={() => createBooking(form)}
                disabled={isPending}
                className="flex items-center gap-1.5 rounded-md px-5 py-2 text-[12px] font-bold disabled:opacity-50"
                style={{ background: "var(--accent)", color: "var(--accent-foreground)" }}
              >
                <Save className="h-3.5 w-3.5" />
                {isPending ? "Creating..." : "Confirm & Create Booking"}
              </button>
            )}
          </div>
        </div>

        <aside className="lg:col-span-4">
          <div className="sticky top-20 rounded-lg border p-4" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
            <div className="label-eyebrow mb-3">Booking Preview</div>
            <div className="rounded-md border p-3" style={{ borderColor: "var(--border)", background: "var(--surface-2)" }}>
              <div className="font-mono text-[20px] font-bold" style={{ color: "var(--accent)" }}>SB-DRAFT</div>
              <div className="mt-1 text-[13px] font-semibold">{form.client || ""}</div>
              <div className="text-[11px]" style={{ color: "var(--text-2)" }}>{form.venue || ""}</div>
              <div className="mt-3 grid grid-cols-2 gap-2 border-t pt-3 text-[11px]" style={{ borderColor: "var(--border)" }}>
                <div>
                  <div className="uppercase tracking-wider" style={{ color: "var(--text-3)" }}>Assembly</div>
                  <div className="font-mono font-semibold">{form.assemblyDate ? formatDateTime(form.assemblyDate) : "—"}</div>
                </div>
                <div>
                  <div className="uppercase tracking-wider" style={{ color: "var(--text-3)" }}>Event</div>
                  <div className="font-mono font-semibold">{form.eventDate ? formatDateTime(form.eventDate) : "—"}</div>
                </div>
                <div className="col-span-2">
                  <div className="uppercase tracking-wider" style={{ color: "var(--text-3)" }}>Number of Days</div>
                  <div className="font-semibold">{form.rentedDays > 0 ? form.rentedDays : "—"}</div>
                </div>
                <div className="col-span-2">
                  <div className="uppercase tracking-wider" style={{ color: "var(--text-3)" }}>Number of Days</div>
                  <div className="font-semibold">{form.rentedDays > 0 ? form.rentedDays : "—"}</div>
                </div>
                <div className="col-span-2">
                  <div className="uppercase tracking-wider" style={{ color: "var(--text-3)" }}>Screen Size</div>
                  <div className="font-semibold">{form.size ? `${form.size} sqm` : "—"}</div>
                </div>
                <div className="col-span-2">
                  <div className="uppercase tracking-wider" style={{ color: "var(--text-3)" }}>Arrangement</div>
                  <div className="font-semibold">{form.arrangement || "—"}</div>
                </div>
              </div>
            </div>
            <p className="mt-3 text-[10px] leading-relaxed" style={{ color: "var(--text-3)" }}>
              Initial intake gathers date and location requirements. Specific screen configuration and pricing will be allocated during technical review.
            </p>
          </div>
        </aside>
      </div>
    </AppShell>
  );
}

const inputCls = "h-10 w-full rounded-md border bg-[var(--surface-2)] px-3 text-[13px] outline-none placeholder:text-[var(--text-3)] focus:border-[var(--accent)]";

function Group({ title, icon: I, children }: { title: string; icon: any; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-4 flex items-center gap-2 border-b pb-3" style={{ borderColor: "var(--border)" }}>
        <I className="h-4 w-4" style={{ color: "var(--accent)" }} />
        <h2 className="text-[14px] font-bold">{title}</h2>
      </div>
      <div className="space-y-4">{children}</div>
    </div>
  );
}

function Field({ label, icon: I, children }: { label: string; icon?: any; children: React.ReactNode }) {
  return (
    <label className="block">
      <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider" style={{ color: "var(--text-3)" }}>
        {I && <I className="h-3 w-3" />}
        {label}
      </div>
      <div style={{ borderColor: "var(--border)" }}>{children}</div>
    </label>
  );
}
