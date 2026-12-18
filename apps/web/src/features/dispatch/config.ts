export const DISPATCH_URL = (import.meta.env.VITE_DISPATCH_URL ?? "")
  .trim()
  .replace(/\/+$/, "");

export const isDispatchEnabled = DISPATCH_URL.length > 0;

/** Today's date formatted as YYYY-MM-DD in Africa/Addis_Ababa (UTC+3). */
export function getAddisToday(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Addis_Ababa",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/** Build deep link: <DISPATCH_URL>/?date=YYYY-MM-DD */
export function buildDispatchUrl(date?: string): string {
  const target = date || getAddisToday();
  return `${DISPATCH_URL}/?date=${encodeURIComponent(target)}`;
}
