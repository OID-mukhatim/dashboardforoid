import { QUARTERS, type SavedReport } from "./types";
import { reportData, isOverdue } from "./engine";
import { quarterEnd } from "../reports/integration";
import type { LiveAlert } from "../alerts-core";
export function financeAlerts(
  reports: SavedReport[],
  orgs: { id: string; nameAr: string; nameEn: string }[],
  activeYears: Record<string, number>,
  fiscal: Record<string, string>,
  today: string,
  lang: string,
): LiveAlert[] {
  const ar = lang === "ar",
    out: LiveAlert[] = [];
  for (const org of orgs) {
    const name = ar ? org.nameAr : org.nameEn,
      year = activeYears[org.id] ?? new Date(today).getUTCFullYear(),
      mine = reports.filter((r) => r.org_id === org.id && r.fiscal_year === year);
    for (const q of QUARTERS) {
      const days = Math.floor(
        (Date.parse(today) - quarterEnd(fiscal[org.id] ?? "calendar", year, q).getTime()) /
          86400000,
      );
      if (days > 30 && !mine.some((r) => r.quarter === q && r.status === "approved"))
        out.push({
          id: `finance-late-${org.id}-${year}-${q}`,
          org_id: org.id,
          section: "finance/reports",
          severity: "warning",
          title: ar ? `تقرير مالي متأخر — ${name}` : `Late financial report — ${name}`,
          message: ar
            ? `${q} ${year}: انتهى الربع منذ ${days} يوماً ولم يُعتمد التقرير.`
            : `${q} ${year}: the quarter ended ${days} days ago and the report is not approved.`,
        });
    }
    // Historical totals stay frozen; outstanding dates are evaluated against today's date for live alerts.
    for (const r of mine) {
      const d = reportData(r);
      for (const kind of ["receivables", "payables"] as const)
        for (const row of d[kind]) {
          if (
            !isOverdue(
              row.due_date,
              row.status,
              kind === "receivables" ? "collected" : "paid",
              today,
            )
          )
            continue;
          out.push({
            id: `finance-overdue-${r.id}-${kind}-${row.seq}-${row.due_date}`,
            org_id: org.id,
            section: "finance/reports",
            severity: "warning",
            title: ar
              ? `${kind === "receivables" ? "مستحق" : "التزام"} متأخر — ${name}`
              : `Overdue ${kind === "receivables" ? "receivable" : "payable"} — ${name}`,
            message: `${r.quarter} · ${"project_entity" in row ? row.project_entity : row.creditor} · ${row.amount ?? 0} $ · ${row.due_date}`,
          });
        }
    }
  }
  return out;
}
