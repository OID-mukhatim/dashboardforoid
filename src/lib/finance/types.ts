export const QUARTERS = ["Q1", "Q2", "Q3", "Q4"] as const;
export type Quarter = (typeof QUARTERS)[number];
export type Period = Quarter | "annual";
export type Amount = number | null;
export type Line = {
  id?: string | null;
  seq: number;
  section: "revenue" | "operational" | "project";
  label: string;
  standard_key: string | null;
  partner_id: string | null;
  funding_type: string | null;
  planned: Amount;
  actual: Amount;
};
export type Cash = {
  id?: string | null;
  seq: number;
  bank_name: string;
  account_no: string | null;
  opening: Amount;
  deposits: Amount;
  withdrawals: Amount;
  closing_override?: Amount;
};
export type Receivable = {
  id?: string | null;
  seq: number;
  project_entity: string | null;
  donor_name: string | null;
  partner_id: string | null;
  amount: Amount;
  due_date: string | null;
  status: "pending" | "partial" | "collected";
};
export type Payable = {
  id?: string | null;
  seq: number;
  creditor: string | null;
  description: string | null;
  amount: Amount;
  due_date: string | null;
  status: "unpaid" | "partial" | "paid";
};
export type Note = {
  id?: string | null;
  seq: number;
  challenge: string | null;
  action: string | null;
  recommendation: string | null;
};
export type FinanceData = {
  org_id: string;
  fiscal_year: number;
  quarter: Quarter;
  fiscal_type: "calendar" | "academic";
  prepared_by: string | null;
  reviewed_by: string | null;
  institution_approved_by: string | null;
  annual_budget: Amount;
  lines: Line[];
  cash: Cash[];
  receivables: Receivable[];
  payables: Payable[];
  notes: Note[];
};
export type SavedReport = FinanceData & {
  id: string;
  status: "draft" | "approved";
  approved_by: string | null;
  approved_at: string | null;
  updated_at: string;
  snapshot: FinanceSnapshot | null;
};
export type Totals = { planned: number; actual: number; difference: number; ratio: number | null };
export type Result = {
  revenue: Totals;
  operational: Totals;
  project: Totals;
  expenditure: Totals;
  net: Totals;
  opening: number;
  deposits: number;
  withdrawals: number;
  closing: number;
  receivables: number;
  payables: number;
  overdueReceivables: number;
  overduePayables: number;
};
export type FinanceSnapshot = {
  data: FinanceData;
  result: Result;
  toDate: { revenue: number | null; expenditure: number | null };
  asOf: string;
  missing: Quarter[];
};
export type PartnerLite = {
  id: string;
  name_ar: string | null;
  name_en: string | null;
  aliases: string[];
};
export const FUNDING: Record<string, [string, string]> = {
  restricted: ["مقيّد بمشروع", "Restricted (Project)"],
  unrestricted: ["غير مقيّد", "Unrestricted"],
  self_generated: ["إيرادات ذاتية", "Self-generated"],
  endowment: ["وقف", "Endowment"],
};
export const RECEIVABLE_STATUS: Record<string, [string, string]> = {
  pending: ["لم يُحصَّل", "Pending"],
  partial: ["محصّل جزئياً", "Partially Collected"],
  collected: ["محصّل", "Collected"],
};
export const PAYABLE_STATUS: Record<string, [string, string]> = {
  unpaid: ["لم يُسدَّد", "Unpaid"],
  partial: ["مسدَّد جزئياً", "Partially Paid"],
  paid: ["مسدَّد", "Paid"],
};
export const STANDARD: Record<string, string> = {
  salaries: "الرواتب والأجور Staff Salaries",
  rent_utilities: "الإيجار والمرافق Rent & Utilities",
  communication: "الاتصالات والإنترنت Communication",
  admin: "المصاريف الإدارية Admin. Expenses",
  travel: "السفر والتنقل Travel & Transport",
  training: "التدريب وبناء القدرات Training & Capacity",
};
export function emptyReport(
  org_id: string,
  fiscal_year: number,
  quarter: Quarter,
  fiscal_type: FinanceData["fiscal_type"],
): FinanceData {
  return {
    org_id,
    fiscal_year,
    quarter,
    fiscal_type,
    prepared_by: null,
    reviewed_by: null,
    institution_approved_by: null,
    annual_budget: null,
    lines: Object.entries(STANDARD).map(([standard_key, label], i) => ({
      seq: i + 1,
      section: "operational",
      label,
      standard_key,
      partner_id: null,
      funding_type: null,
      planned: null,
      actual: null,
    })),
    cash: [],
    receivables: [],
    payables: [],
    notes: [],
  };
}
