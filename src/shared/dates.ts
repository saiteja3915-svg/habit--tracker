import type { WeekStart } from "./types.js";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidTimeZone(tz: string): boolean {
  if (!tz || typeof tz !== "string") return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function isValidISODate(dateStr: string): boolean {
  if (!ISO_DATE_RE.test(dateStr)) return false;
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function getTodayInTimezone(timeZone: string, now: Date = new Date()): string {
  const safeTz = isValidTimeZone(timeZone) ? timeZone : "UTC";
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: safeTz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const year = parts.find((p) => p.type === "year")?.value ?? "1970";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

export function addDays(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  const yy = String(dt.getUTCFullYear()).padStart(4, "0");
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function diffDays(startStr: string, endStr: string): number {
  const [y1, m1, d1] = startStr.split("-").map(Number);
  const [y2, m2, d2] = endStr.split("-").map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / 86_400_000);
}

/**
 * Returns 0 for Sunday through 6 for Saturday.
 */
export function getWeekday(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function getDatesBetween(startStr: string, endStr: string): string[] {
  const dates: string[] = [];
  if (startStr > endStr) return dates;
  let cur = startStr;
  while (cur <= endStr) {
    dates.push(cur);
    cur = addDays(cur, 1);
  }
  return dates;
}

export function getWeekRange(
  anchorDate: string,
  weekStart: WeekStart
): { start: string; end: string; dates: string[] } {
  const wd = getWeekday(anchorDate); // 0=Sun..6=Sat
  const startDayNum = weekStart === "monday" ? 1 : 0;
  const offset = (wd - startDayNum + 7) % 7;
  const start = addDays(anchorDate, -offset);
  const end = addDays(start, 6);
  return { start, end, dates: getDatesBetween(start, end) };
}

export function getMonthRange(anchorDate: string): {
  start: string;
  end: string;
  dates: string[];
  year: number;
  month: number;
} {
  const [year, month] = anchorDate.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, "0");
  const start = `${year}-${mm}-01`;
  const end = `${year}-${mm}-${String(lastDay).padStart(2, "0")}`;
  return {
    start,
    end,
    dates: getDatesBetween(start, end),
    year,
    month,
  };
}

export function shiftMonth(anchorDate: string, deltaMonths: number): string {
  const [year, month] = anchorDate.split("-").map(Number);
  const dt = new Date(Date.UTC(year, month - 1 + deltaMonths, 1));
  const yy = String(dt.getUTCFullYear()).padStart(4, "0");
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  return `${yy}-${mm}-01`;
}

export function formatWeekdayShort(weekday: number): string {
  const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return names[weekday] ?? "";
}

export function formatDateReadable(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "long",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(dt);
}

export function formatDateShort(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
  }).format(dt);
}

export function formatMonthTitle(dateStr: string): string {
  const [y, m] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, 1));
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(dt);
}

export function formatWeekdaysList(weekdays: number[], scheduleType: "daily" | "weekdays"): string {
  if (scheduleType === "daily" || weekdays.length === 7) {
    return "Every day";
  }
  const ordered = [1, 2, 3, 4, 5, 6, 0].filter((d) => weekdays.includes(d));
  return ordered.map(formatWeekdayShort).join(", ");
}
