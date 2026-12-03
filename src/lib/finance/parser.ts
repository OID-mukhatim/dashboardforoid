import * as XLSX from "xlsx";
import { workbookInfo } from "./workbook";
import { normalizeLabel, calculate } from "./engine";
import {
  FUNDING,
  RECEIVABLE_STATUS,
  PAYABLE_STATUS,
  STANDARD,
  type FinanceData,
  type Quarter,
  type PartnerLite,
} from "./types";
import { matchOrganization } from "../org-aliases";
const text = (v: unknown) => String(v ?? "").trim() || null;
export function parseFinance(bytes: Uint8Array, year?: number) {
  const w = workbookInfo(bytes),
    errors: string[] = [],
    warnings: string[] = [],
    get = w.get;
  const num = (v: unknown, ref: string) => {
    if (v === null || v === "") return null;
    const n = typeof v === "number" ? v : Number(String(v).replace(/[,\s$]/g, ""));
    if (!Number.isFinite(n)) {
      errors.push(`invalid_number:${ref}`);
      return null;
    }
    return n;
  };
  const date = (v: unknown, ref: string) => {
    if (v === null || v === "") return null;
    if (typeof v === "number") {
      const d = XLSX.SSF.parse_date_code(v);
      if (d) return `${d.y}-${String(d.m).padStart(2, "0")}-${String(d.d).padStart(2, "0")}`;
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(v))) return String(v);
    errors.push(`invalid_date:${ref}`);
    return null;
  };
  const option = (v: unknown, group: Record<string, [string, string]>, ref: string) => {
    const s = text(v);
    if (!s) return null;
    const n = normalizeLabel(s),
      key = Object.keys(group).find((k) => {
        const pair = group[k];
        return (
          pair &&
          (n === normalizeLabel(pair.join(" ")) || pair.some((x) => n === normalizeLabel(x)))
        );
      });
    if (!key) errors.push(`invalid_list:${ref}:${s}`);
    return key ?? null;
  };
  const org = matchOrganization(get("B4")),
    fiscalYear = num(get("G4"), "G4") ?? year,
    quarter = text(get("C4"));
  if (!org) errors.push("unknown_organization");
  if (!fiscalYear) errors.push("missing_year");
  if (!/^Q[1-4]$/.test(quarter ?? "")) errors.push("invalid_quarter");
  const data: FinanceData = {
    org_id: org?.id ?? "",
    fiscal_year: fiscalYear ?? 0,
    quarter: (quarter ?? "Q1") as Quarter,
    fiscal_type: "calendar",
    prepared_by: text(get("D4")),
    reviewed_by: text(get("E4")),
    institution_approved_by: null,
    annual_budget: num(get("F4"), "F4"),
    lines: [],
    cash: [],
    receivables: [],
    payables: [],
    notes: [],
  };
  for (const section of ["revenue", "operational", "project"] as const) {
    const range = w.ranges[section];
    for (let r = range.start; r <= range.end; r++) {
      const label = text(get(`B${r}`)),
        planned = num(get(`C${r}`), `C${r}`),
        actual = num(get(`D${r}`), `D${r}`);
      if (!label && planned === null && actual === null) continue;
      const standard_key =
        section === "operational"
          ? (Object.keys(STANDARD).find(
              (k) => normalizeLabel(STANDARD[k] ?? "") === normalizeLabel(label ?? ""),
            ) ?? null)
          : null;
      data.lines.push({
        section,
        seq: data.lines.filter((l) => l.section === section).length + 1,
        label: label ?? "",
        standard_key,
        partner_id: null,
        funding_type: section === "revenue" ? option(get(`G${r}`), FUNDING, `G${r}`) : null,
        planned,
        actual,
      });
    }
  }
  for (let r = w.ranges.cash.start; r <= w.ranges.cash.end; r++) {
    if (!["B", "C", "D", "E", "F"].some((c) => get(`${c}${r}`) !== null)) continue;
    data.cash.push({
      seq: data.cash.length + 1,
      bank_name: text(get(`B${r}`)) ?? "",
      account_no: text(get(`C${r}`)),
      opening: num(get(`D${r}`), `D${r}`),
      deposits: num(get(`E${r}`), `E${r}`),
      withdrawals: num(get(`F${r}`), `F${r}`),
    });
  }
  for (const kind of ["receivables", "payables"] as const)
    for (let r = w.ranges[kind].start; r <= w.ranges[kind].end; r++) {
      if (!["B", "C", "D", "E", "F"].some((c) => get(`${c}${r}`) !== null)) continue;
      const amount = num(get(`D${r}`), `D${r}`),
        due_date = date(get(`E${r}`), `E${r}`);
      if (kind === "receivables")
        data.receivables.push({
          seq: data.receivables.length + 1,
          project_entity: text(get(`B${r}`)),
          donor_name: text(get(`C${r}`)),
          partner_id: null,
          amount,
          due_date,
          status: (option(get(`F${r}`), RECEIVABLE_STATUS, `F${r}`) ?? "pending") as
            | "pending"
            | "partial"
            | "collected",
        });
      else
        data.payables.push({
          seq: data.payables.length + 1,
          creditor: text(get(`B${r}`)),
          description: text(get(`C${r}`)),
          amount,
          due_date,
          status: (option(get(`F${r}`), PAYABLE_STATUS, `F${r}`) ?? "unpaid") as
            | "unpaid"
            | "partial"
            | "paid",
        });
    }
  for (let r = w.notes.start; r <= w.notes.end; r++) {
    const challenge = text(get(`B${r}`)),
      action = text(get(`D${r}`)),
      recommendation = text(get(`F${r}`));
    if (challenge || action || recommendation)
      data.notes.push({ seq: data.notes.length + 1, challenge, action, recommendation });
  }
  // Versioned metadata only restores non-column partner links when the visible identity matches.
  const raw = w.book.Sheets["_OID_FIN"]?.["A1"]?.v;
  if (typeof raw === "string") {
    try {
      const meta = JSON.parse(raw) as {
        version: number;
        org_id: string;
        fiscal_year: number;
        quarter: string;
        lines: FinanceData["lines"];
        receivables: FinanceData["receivables"];
      };
      if (
        meta.version === 1 &&
        meta.org_id === data.org_id &&
        meta.fiscal_year === data.fiscal_year &&
        meta.quarter === data.quarter
      ) {
        for (const l of data.lines)
          l.partner_id =
            meta.lines.find(
              (m) => m.seq === l.seq && m.section === l.section && m.label === l.label,
            )?.partner_id ?? null;
        for (const r of data.receivables)
          r.partner_id =
            meta.receivables.find((m) => m.seq === r.seq && m.donor_name === r.donor_name)
              ?.partner_id ?? null;
      }
    } catch {
      warnings.push("invalid_metadata");
    }
  }
  const result = calculate(data),
    cached: { field: string; file: number | null; computed: number }[] = [];
  const refs: Record<string, number> = {
    C8: result.revenue.planned,
    D8: result.revenue.actual,
    E8: result.revenue.difference,
    C9: result.operational.planned,
    D9: result.operational.actual,
    C10: result.project.planned,
    D10: result.project.actual,
    C11: result.expenditure.planned,
    D11: result.expenditure.actual,
    C12: result.net.planned,
    D12: result.net.actual,
    E12: result.net.difference,
    D13: result.closing,
    D14: result.receivables,
    D15: result.payables,
  };
  for (const [field, computed] of Object.entries(refs)) {
    const value = get(field);
    const file = typeof value === "number" ? value : null;
    cached.push({ field, file, computed });
    if (file !== null && Math.abs(file - computed) > 0.000001)
      warnings.push(`cached_difference:${field}`);
  }
  return { data, errors, warnings, cached };
}
export function partnerSuggestions(data: FinanceData, partners: PartnerLite[]) {
  const candidates: { key: string; label: string; matches: PartnerLite[] }[] = [];
  for (const [section, rows] of [
    ["revenue", data.lines.filter((l) => l.section === "revenue")],
    ["receivables", data.receivables],
  ] as const)
    for (const r of rows) {
      const label = "label" in r ? r.label : (r.donor_name ?? "");
      if (!label || r.partner_id) continue;
      const n = normalizeLabel(label);
      const matches = partners.filter((p) =>
        [p.name_ar, p.name_en, ...p.aliases].some((v) => v && normalizeLabel(v) === n),
      );
      if (matches.length) candidates.push({ key: `${section}:${r.seq}`, label, matches });
    }
  return candidates;
}
