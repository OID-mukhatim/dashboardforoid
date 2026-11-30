import {
  QUARTERS,
  type FinanceData,
  type FinanceSnapshot,
  type SavedReport,
  type Quarter,
  type Totals,
  type Line,
  type Cash,
} from "./types";
export const normalizeLabel = (s: string) =>
  s
    .normalize("NFKC")
    .replace(/[\u064B-\u065F\u0670ـ]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .toLowerCase();
export const sum = (xs: (number | null | undefined)[]) =>
  xs.reduce<number>((s, n) => s + (n ?? 0), 0);
export const ratio = (actual: number, planned: number | null) =>
  planned ? actual / planned : null;
export function lineTotals(lines: Line[], section: Line["section"]): Totals {
  const xs = lines.filter((l) => l.section === section),
    planned = sum(xs.map((l) => l.planned)),
    actual = sum(xs.map((l) => l.actual));
  return {
    planned,
    actual,
    difference: section === "revenue" ? actual - planned : planned - actual,
    ratio: ratio(actual, planned),
  };
}
export const closingCash = (c: Cash) =>
  c.closing_override !== undefined
    ? (c.closing_override ?? 0)
    : (c.opening ?? 0) + (c.deposits ?? 0) - (c.withdrawals ?? 0);
export function isOverdue(due: string | null, status: string, completed: string, asOf: string) {
  return !!due && due < asOf && status !== completed;
}
export function calculate(d: FinanceData, asOf = new Date().toISOString().slice(0, 10)) {
  const revenue = lineTotals(d.lines, "revenue"),
    operational = lineTotals(d.lines, "operational"),
    project = lineTotals(d.lines, "project");
  const planned = operational.planned + project.planned,
    actual = operational.actual + project.actual;
  const expenditure = {
    planned,
    actual,
    difference: planned - actual,
    ratio: ratio(actual, planned),
  };
  const np = revenue.planned - planned,
    na = revenue.actual - actual;
  return {
    revenue,
    operational,
    project,
    expenditure,
    net: { planned: np, actual: na, difference: na - np, ratio: null },
    opening: sum(d.cash.map((c) => c.opening)),
    deposits: sum(d.cash.map((c) => c.deposits)),
    withdrawals: sum(d.cash.map((c) => c.withdrawals)),
    closing: sum(d.cash.map(closingCash)),
    receivables: sum(d.receivables.map((r) => r.amount)),
    payables: sum(d.payables.map((r) => r.amount)),
    overdueReceivables: sum(
      d.receivables
        .filter((r) => isOverdue(r.due_date, r.status, "collected", asOf))
        .map((r) => r.amount),
    ),
    overduePayables: sum(
      d.payables.filter((r) => isOverdue(r.due_date, r.status, "paid", asOf)).map((r) => r.amount),
    ),
  };
}
export const reportData = (r: SavedReport): FinanceData =>
  r.status === "approved" && r.snapshot ? r.snapshot.data : r;
export function toDate(reports: FinanceData[], quarter: Quarter, budget: number | null) {
  const xs = reports.filter((r) => QUARTERS.indexOf(r.quarter) <= QUARTERS.indexOf(quarter));
  return {
    revenue: ratio(sum(xs.map((r) => lineTotals(r.lines, "revenue").actual)), budget),
    expenditure: ratio(
      sum(
        xs.map(
          (r) => lineTotals(r.lines, "operational").actual + lineTotals(r.lines, "project").actual,
        ),
      ),
      budget,
    ),
  };
}
export function annualReport(
  reports: FinanceData[],
): { data: FinanceData; missing: Quarter[] } | null {
  const sorted = [...reports].sort((a, b) => a.quarter.localeCompare(b.quarter)),
    last = sorted.at(-1);
  if (!last) return null;
  const missing = QUARTERS.filter((q) => !sorted.some((r) => r.quarter === q)),
    groups = new Map<string, Line>();
  for (const r of sorted)
    for (const l of r.lines) {
      const key = `${l.section}:${l.partner_id ?? l.standard_key ?? normalizeLabel(l.label)}:${l.section === "revenue" ? (l.funding_type ?? "") : ""}`;
      const old = groups.get(key);
      groups.set(
        key,
        old
          ? { ...old, planned: sum([old.planned, l.planned]), actual: sum([old.actual, l.actual]) }
          : { ...l },
      );
    }
  const first = sorted.find((r) => r.quarter === "Q1"),
    q4 = sorted.find((r) => r.quarter === "Q4");
  const cashKeys = new Map<string, Cash>();
  for (const r of sorted)
    for (const c of r.cash) {
      const key = normalizeLabel(c.bank_name) + ":" + (c.account_no ?? "");
      const old = cashKeys.get(key);
      cashKeys.set(key, {
        ...c,
        opening:
          first?.cash.find((x) => normalizeLabel(x.bank_name) + ":" + (x.account_no ?? "") === key)
            ?.opening ?? null,
        deposits: sum([old?.deposits, c.deposits]),
        withdrawals: sum([old?.withdrawals, c.withdrawals]),
      });
    }
  // Annual closing is Q4's actual balance, not the sum of quarterly closing balances.
  for (const [key, c] of cashKeys) {
    const end = q4?.cash.find(
      (x) => normalizeLabel(x.bank_name) + ":" + (x.account_no ?? "") === key,
    );
    cashKeys.set(key, { ...c, closing_override: end ? closingCash(end) : null });
  }
  return {
    data: {
      ...last,
      quarter: "Q4",
      lines: [...groups.values()].map((l, i) => ({ ...l, seq: i + 1 })),
      cash: [...cashKeys.values()].map((c, i) => ({ ...c, seq: i + 1 })),
      receivables: q4?.receivables ?? [],
      payables: q4?.payables ?? [],
      notes: sorted
        .flatMap((r) =>
          r.notes.map((n) => ({
            ...n,
            challenge: n.challenge ? `${r.quarter}: ${n.challenge}` : null,
          })),
        )
        .map((n, i) => ({ ...n, seq: i + 1 })),
    },
    missing,
  };
}
export function snapshot(
  data: FinanceData,
  reports: FinanceData[],
  asOf = new Date().toISOString().slice(0, 10),
  missing: Quarter[] = [],
): FinanceSnapshot {
  return {
    data,
    result: calculate(data, asOf),
    toDate: toDate(reports, data.quarter, data.annual_budget),
    asOf,
    missing,
  };
}
export function selectFinance(
  reports: SavedReport[],
  org: string,
  year: number,
  period: Quarter | "annual",
  asOf?: string,
): FinanceSnapshot | null {
  const mine = reports.filter((r) => r.org_id === org && r.fiscal_year === year),
    ds = mine.map(reportData);
  if (period === "annual") {
    const annual = annualReport(ds);
    return annual ? snapshot(annual.data, ds, asOf, annual.missing) : null;
  }
  const r = mine.find((x) => x.quarter === period);
  return r ? (r.status === "approved" && r.snapshot ? r.snapshot : snapshot(r, ds, asOf)) : null;
}
