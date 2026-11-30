import { useQuery } from "@tanstack/react-query";
import { financeQueryOptions } from "@/lib/finance/query";
import { reportData } from "@/lib/finance/engine";
import { useLang } from "@/lib/lang-context";
import { ORGS } from "@/lib/org-registry";
import { financeNumber } from "./FinanceSummary";
export function PartnerRevenue({ partnerId }: { partnerId: string }) {
  const { data } = useQuery(financeQueryOptions),
    { lang } = useLang(),
    ar = lang === "ar";
  const rows = (data?.reports ?? []).flatMap((r) => {
    const lines = reportData(r).lines.filter(
      (l) => l.section === "revenue" && l.partner_id === partnerId,
    );
    return lines.length
      ? [
          {
            org: r.org_id,
            year: r.fiscal_year,
            quarter: r.quarter,
            planned: lines.reduce((s, l) => s + (l.planned ?? 0), 0),
            actual: lines.reduce((s, l) => s + (l.actual ?? 0), 0),
          },
        ]
      : [];
  });
  return (
    <section className="space-y-3 border-t border-border pt-4">
      <h3 className="font-semibold">
        {ar ? "الإيرادات من هذا الشريك" : "Revenue from this partner"}
      </h3>
      <div className="overflow-x-auto">
        <table className="oid-table">
          <thead>
            <tr>
              {(ar
                ? ["المؤسسة", "السنة", "الفترة", "المخطط ($)", "الفعلي ($)"]
                : ["Institution", "Year", "Period", "Planned ($)", "Actual ($)"]
              ).map((v) => (
                <th key={v}>{v}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td>{ORGS.find((o) => o.id === r.org)?.[ar ? "nameAr" : "nameEn"] ?? r.org}</td>
                <td>{r.year}</td>
                <td>{r.quarter}</td>
                <td>{financeNumber(r.planned)}</td>
                <td>{financeNumber(r.actual)}</td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={5} className="text-muted-foreground">
                  {ar ? "لا توجد إيرادات مرتبطة بهذا الشريك" : "No revenue linked to this partner"}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
