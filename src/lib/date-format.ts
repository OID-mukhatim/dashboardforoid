/** Presentation only: persisted ISO dates and calculation operands remain unchanged. */
export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return "—";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split("-");
    return `${day}-${month}-${year}`;
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return [String(date.getDate()).padStart(2, "0"), String(date.getMonth() + 1).padStart(2, "0"), date.getFullYear()].join("-");
}
export function formatDateTime(value: string | Date | null | undefined, lang = "ar"): string {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const suffix = date.getHours() < 12 ? lang === "ar" ? "ص" : "AM" : lang === "ar" ? "م" : "PM";
  return `${formatDate(date)}، ${String(date.getHours() % 12 || 12).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")} ${suffix}`;
}
export function displayDateValue(value: string, lang = "ar"): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return formatDate(value);
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) return formatDateTime(value, lang);
  return value;
}
export function formatDatesInText(value: string, lang = "ar"): string {
  if (/^(https?:|www\.)/.test(value)) return value;
  return value.replace(/\b\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?)?\b/g, date => displayDateValue(date, lang));
}
export function parseDateInput(value: string, datetime = false): string | null {
  if (!value.trim()) return "";
  const match = /^(\d{2})-(\d{2})-(\d{4})(?:[،, ]+([0-2]\d):([0-5]\d))?$/.exec(value.trim());
  if (!match || (datetime && !match[4])) return null;
  const day = Number(match[1]), month = Number(match[2]), year = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day || Number(match[4] ?? 0) > 23) return null;
  return `${match[3]}-${match[2]}-${match[1]}${datetime ? `T${match[4]}:${match[5]}` : ""}`;
}
export function dateInputDisplay(value: string, datetime = false): string {
  const date = value.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return value;
  return `${formatDate(date)}${datetime && value.length > 10 ? `, ${value.slice(11, 16)}` : ""}`;
}