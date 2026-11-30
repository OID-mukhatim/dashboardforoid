import { useLang } from "@/lib/lang-context";
import type { FinanceSnapshot } from "@/lib/finance/types";
export const financeNumber = (n: number | null | undefined) =>
  n == null
    ? "—"
    : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const financePercent = (n: number | null | undefined) =>
  n == null ? "—" : `${financeNumber(n * 100)}%`;
export function FinanceSummary({ data }: { data: FinanceSnapshot | null }) {
  const { lang } = useLang(),
    ar = lang === "ar";
  if (!data)
    return (
      <p className="text-sm text-muted-foreground">
        {ar ? "لا توجد بيانات مالية للفترة" : "No financial data for this period"}
      </p>
    );
  const r = data.result;
  const rows: [string, string, number | null, number, number | null, number | null][] = [
    [
      "الإيرادات الإجمالية",
      "Total revenue",
      r.revenue.planned,
      r.revenue.actual,
      r.revenue.difference,
      r.revenue.ratio,
    ],
    [
      "المصروفات التشغيلية",
      "Operational costs",
      r.operational.planned,
      r.operational.actual,
      r.operational.difference,
      r.operational.ratio,
    ],
    [
      "مصروفات المشاريع",
      "Project expenditure",
      r.project.planned,
      r.project.actual,
      r.project.difference,
      r.project.ratio,
    ],
    [
      "إجمالي المصروفات",
      "Total expenditure",
      r.expenditure.planned,
      r.expenditure.actual,
      r.expenditure.difference,
      r.expenditure.ratio,
    ],
    [
      "صافي الفائض / العجز",
      "Net surplus / deficit",
      r.net.planned,
      r.net.actual,
      r.net.difference,
      null,
    ],
    ["الرصيد النقدي الختامي", "Closing cash balance", null, r.closing, null, null],
    ["إجمالي المستحقات", "Total receivables", null, r.receivables, null, null],
    ["إجمالي الالتزامات", "Total payables", null, r.payables, null, null],
  ];
  return (
    <div className="space-y-4" data-testid="finance-summary">
      {data.missing.length > 0 && (
        <p className="text-destructive text-sm" role="note">
          {ar ? "التقرير السنوي ناقص:" : "Incomplete annual report:"} {data.missing.join("، ")}
        </p>
      )}
      <div className="overflow-x-auto">
        <table className="oid-table min-w-[600px]">
          <thead>
            <tr>
              {(ar
                ? ["البيان", "المخطط ($)", "الفعلي ($)", "الفرق ($)", "نسبة التنفيذ"]
                : ["Description", "Planned ($)", "Actual ($)", "Variance ($)", "Execution"]
              ).map((v) => (
                <th key={v}>{v}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(([a, e, p, v, d, rate]) => (
              <tr key={e}>
                <td>{ar ? a : e}</td>
                <td dir="ltr">{financeNumber(p)}</td>
                <td dir="ltr" className="font-semibold">
                  {financeNumber(v)}
                </td>
                <td dir="ltr">{financeNumber(d)}</td>
                <td dir="ltr">{financePercent(rate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 border-y border-border py-4">
        <div>
          <h3 className="text-sm font-medium">
            {ar
              ? "التنفيذ حتى تاريخه من الموازنة السنوية"
              : "Execution to date against annual budget"}
          </h3>
          <p className="text-sm mt-2">
            {ar ? "الإيرادات" : "Revenue"}:{" "}
            <strong dir="ltr">{financePercent(data.toDate.revenue)}</strong> ·{" "}
            {ar ? "المصروفات" : "Expenditure"}:{" "}
            <strong dir="ltr">{financePercent(data.toDate.expenditure)}</strong>
          </p>
        </div>
        <div>
          <h3 className="text-sm font-medium">{ar ? "المتأخرات" : "Overdue amounts"}</h3>
          <p className="text-sm mt-2">
            {ar ? "المستحقات" : "Receivables"}:{" "}
            <strong dir="ltr">{financeNumber(r.overdueReceivables)}</strong> ·{" "}
            {ar ? "الالتزامات" : "Payables"}:{" "}
            <strong dir="ltr">{financeNumber(r.overduePayables)}</strong>
          </p>
        </div>
      </div>
      <div className="space-y-2 border-t border-border pt-3">
        <h3 className="text-sm font-medium">{ar?'أكبر مصادر الإيرادات':'Largest revenue sources'}</h3>
        <ul className="grid gap-2 sm:grid-cols-2 text-sm">{[...data.data.lines].filter(l=>l.section==='revenue').sort((a,b)=>(b.actual??0)-(a.actual??0)).slice(0,5).map(l=><li key={l.seq} className="flex justify-between gap-3"><span>{l.label}</span><strong dir="ltr">{financeNumber(l.actual)}</strong></li>)}</ul>
      </div>
    </div>
  );
}
