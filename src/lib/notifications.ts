import type { Database } from "@/integrations/supabase/types";
import { ACCESS_TEXT_KEYS, at, type AccessKey } from "./access/text";
import { displayDateValue } from "./date-format";

export type NotificationRow = Database["public"]["Tables"]["notifications"]["Row"];
export type NotificationOrg = { id: string; name_ar: string; name_en: string };

export const NOTIFICATION_TYPES = [
  "submission_submitted",
  "submission_reviewed",
  "submission_returned",
  "submission_approved",
  "plan_approved",
  "correction_requested",
  "correction_resolved",
  "extraction_pending",
  "extraction_approved",
  "extraction_rejected",
  "extraction_revoked",
  "developer_expiring",
  "report_ready",
  "report_due",
  "annual_report_ready",
  "finance_report_ready",
  "finance_report_due",
  "profile_expiring",
  "profile_expired",
  "profile_structure_updating",
  "profile_staff_stale",
] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

type NotificationTextRow = Pick<NotificationRow, "type" | "title" | "body" | "params" | "org_id">;
type Params = Record<string, unknown>;

const text = (value: unknown) => (typeof value === "string" || typeof value === "number" ? String(value) : "");
const translated = (lang: "ar" | "en", key: string) => {
  const candidate = key as AccessKey;
  return ACCESS_TEXT_KEYS.includes(candidate) ? at(lang, candidate) : key;
};

export function notificationTitle(row: NotificationTextRow, lang: "ar" | "en") {
  return translated(lang, `notif.${row.type}`) || row.title;
}

export function notificationBody(row: NotificationTextRow, lang: "ar" | "en", organizations: NotificationOrg[] = []) {
  const params = (row.params ?? {}) as Params;
  const orgId = text(params["orgId"]) || text(row.org_id);
  const organization = organizations.find((org) => org.id === orgId);
  const orgName = organization ? (lang === "ar" ? organization.name_ar : organization.name_en) : orgId;
  const module = text(params["module"]);
  const moduleName = module ? translated(lang, `sub.module.${module}`) : "";
  const period = text(params["period"]);
  const periodName = period === "annual" ? translated(lang, "sub.module.annual_report") : period;
  const year = text(params["year"]);
  const fileName = text(params["fileName"]);
  const itemName = text(params["itemName"]);
  const kind = text(params["kind"]);
  const rawExpiry = text(params["expiryDate"]);
  const expiryDate = rawExpiry ? `\u2066${displayDateValue(rawExpiry, lang)}\u2069` : "";
  const resolution = text(params["resolution"]);
  const parts: string[] = [];

  if (row.type.startsWith("submission_") || row.type === "plan_approved" || row.type.startsWith("correction_")) {
    parts.push(orgName, moduleName);
    if (resolution) parts.push(translated(lang, `sub.resolution.${resolution}`));
  } else if (row.type.startsWith("extraction_")) {
    parts.push(fileName, orgName);
  } else if (row.type === "developer_expiring") {
    parts.push(text(params["accountName"]), expiryDate);
  } else if (row.type.includes("report_") || row.type === "report_due") {
    parts.push(orgName, year, periodName);
  } else if (row.type.startsWith("profile_")) {
    parts.push(orgName, itemName, kind ? translated(lang, `notif.kind.${kind}`) : "", expiryDate || displayDateValue(text(params["lastUpdated"]), lang));
  } else {
    parts.push(text(params["body"]) || row.body || "");
  }

  const result = parts.filter(Boolean).join(" · ");
  if (result) return result;
  let legacy = row.body ?? "";
  for (const org of organizations) legacy = legacy.split(org.id).join(lang === "ar" ? org.name_ar : org.name_en);
  return legacy;
}
