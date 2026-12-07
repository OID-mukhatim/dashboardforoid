import { displayDateValue } from "../date-format";
import { at, type AccessKey } from "../access/text";
import { fieldLabel } from "../perf/ui-text";
import type { PartnerLite } from "../finance/types";

export type ReviewerChange = {
  table_name: string;
  record_id: string | null;
  action?: string;
  changed_fields: string[] | null;
  old_data: unknown;
  new_data: unknown;
};

const record = (value: unknown) => value && typeof value === "object" && !Array.isArray(value)
  ? value as Record<string, unknown>
  : {};
const TECHNICAL = new Set(["snapshot", "approved_at", "approved_by", "status", "updated_at", "submission_id", "record_id", "id", "plan_id", "report_id", "created_at", "org_id"]);
const FINANCE_TABLES = new Set(["fin_lines", "fin_cash", "fin_receivables", "fin_payables", "fin_notes"]);
const FINANCE_FIELDS = new Set([
  "account_no", "bank_name", "opening", "deposits", "withdrawals", "planned", "actual", "label", "funding_type", "partner_id",
  "amount", "due_date", "project_entity", "donor_name", "creditor", "description", "challenge", "action", "recommendation", "standard_key", "section", "seq",
]);

export function reviewerAction(change: ReviewerChange) {
  if (change.action) return change.action;
  if (change.old_data === null || change.old_data === undefined) return "insert";
  if (change.new_data === null || change.new_data === undefined) return "delete";
  return "update";
}

export function reviewerFields(change: ReviewerChange) {
  if (change.table_name.endsWith("_events")) return [];
  const action = reviewerAction(change);
  const data = record(action === "delete" ? change.old_data : change.new_data);
  const fields = action === "update"
    ? change.changed_fields ?? []
    : Object.keys(data).filter((key) => data[key] !== null && data[key] !== "");
  return fields.filter((field) => {
    if (TECHNICAL.has(field)) return false;
    if (action !== "update" && FINANCE_TABLES.has(change.table_name) && (field === "seq" || field === "section")) return false;
    if (action === "update" && JSON.stringify(record(change.old_data)[field] ?? null) === JSON.stringify(record(change.new_data)[field] ?? null)) return false;
    return true;
  });
}

export function visibleReviewerChanges<T extends ReviewerChange>(changes: T[]) {
  return changes.map((change) => ({ ...change, display_fields: reviewerFields(change) })).filter((change) => change.display_fields.length > 0);
}

export function reviewerFieldLabel(table: string, field: string, lang: "ar" | "en") {
  if (FINANCE_TABLES.has(table) && FINANCE_FIELDS.has(field)) return at(lang, `finance.field.${field}` as AccessKey);
  return fieldLabel(field, lang);
}

export function reviewerGroupTitle(change: ReviewerChange, lang: "ar" | "en") {
  if (!FINANCE_TABLES.has(change.table_name)) return null;
  const data = { ...record(change.old_data), ...record(change.new_data) };
  const section = change.table_name === "fin_lines"
    ? at(lang, `finance.section.${String(data.section ?? "project")}` as AccessKey)
    : at(lang, `finance.section.${change.table_name}` as AccessKey);
  const name = data.bank_name ?? data.label ?? data.project_entity ?? data.donor_name ?? data.creditor ?? data.challenge;
  return `${section} — ${String(name ?? (lang === "ar" ? `السطر ${String(data.seq ?? "")}` : `Row ${String(data.seq ?? "")}`))}`;
}

export function financeReviewerValue(
  value: unknown,
  field: string,
  table: string,
  lang: "ar" | "en",
  partners: PartnerLite[],
): string | undefined {
  if (!FINANCE_TABLES.has(table)) return undefined;
  if (value === null || value === undefined || value === "") return "—";
  if (field === "partner_id") {
    const partner = partners.find((item) => item.id === value);
    return (lang === "ar" ? partner?.name_ar ?? partner?.name_en : partner?.name_en ?? partner?.name_ar) ?? String(value);
  }
  if (field === "funding_type" || field === "status" || field === "section" || field === "standard_key") {
    const key = `finance.value.${String(value)}` as AccessKey;
    return at(lang, key);
  }
  if (typeof value === "object") return JSON.stringify(value);
  return displayDateValue(String(value), lang);
}
