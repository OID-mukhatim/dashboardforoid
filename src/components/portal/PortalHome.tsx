import { formatDate, formatDateTime, displayDateValue } from "@/lib/date-format";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { perfQueryOptions } from "@/components/perf/PerformanceSection";
import { loadSubmissionData } from "@/lib/submissions/submissions.functions";
import { useAuth } from "@/hooks/use-auth";
import { useLang } from "@/lib/lang-context";
import { optionLabel } from "@/lib/perf/dictionary";
import { at, type AccessKey } from "@/lib/access/text";
import type { ReportSnapshot } from "@/lib/reports/build";
import { financeQueryOptions } from "@/lib/finance/query";
import { financeNumber, financePercent } from "@/components/finance/FinanceSummary";

export function PortalHome({ orgId }: { orgId: string }) {
  const { data } = useSuspenseQuery(perfQueryOptions);
  const { data: finance } = useQuery(financeQueryOptions);
  const { lang } = useLang(); const ar = lang === "ar";
  const { user, active } = useAuth(); const load = useServerFn(loadSubmissionData);
  const { data: subs } = useQuery({ queryKey: ["submission-data", user?.id], queryFn: () => load(), enabled: active });
  const approved = data.reports.filter(r => r.plan_id && data.plans.some(p => p.id === r.plan_id && p.org_id === orgId) && r.status === "approved" && r.snapshot).sort((a, b) => String(b.approved_at).localeCompare(String(a.approved_at)));
  const latest = approved[0]; const snap = latest?.snapshot as ReportSnapshot | undefined;
  const open = (subs?.submissions ?? []).filter(s => ["submitted", "reviewed", "returned"].includes(s.status));
  const latestFinance = finance?.reports.filter(r => r.org_id === orgId && r.status === "approved" && r.snapshot).sort((a, b) => String(b.approved_at).localeCompare(String(a.approved_at)))[0];
  const finSnap = latestFinance?.snapshot;
  return <div className="space-y-6">
    {!latest || !snap?.kpi ? <p className="py-12 text-center text-muted-foreground">{ar ? "لا توجد تقارير معتمدة بعد" : "No approved reports yet"}</p> : <>
      <section className="grid sm:grid-cols-4 gap-4">
        <div className="border-b-2 border-primary py-3"><p className="text-sm text-muted-foreground">{ar ? "آخر تقرير معتمد" : "Latest approved report"}</p><strong className="text-2xl">{latest.period}</strong></div>
        <div className="border-b-2 border-primary py-3"><p className="text-sm text-muted-foreground">{ar ? "الدرجة الإجمالية" : "Overall score"}</p><strong className="text-2xl tabular-nums">{snap.kpi.overall?.toFixed(2) ?? "—"}%</strong></div>
        <div className="border-b-2 border-primary py-3"><p className="text-sm text-muted-foreground">{ar ? "التقييم" : "Rating"}</p><strong className="text-2xl">{snap.kpi.overallRating ? optionLabel("rating", snap.kpi.overallRating, lang) : "—"}</strong></div>
        <div className="border-b-2 border-primary py-3"><p className="text-sm text-muted-foreground">{ar ? "اكتمال البيانات" : "Data completeness"}</p><strong className="text-2xl tabular-nums">{snap.kpi.completeness === null ? "—" : `${(snap.kpi.completeness * 100).toFixed(2)}%`}</strong></div>
      </section>
      <section><h2 className="font-semibold mb-3">{ar ? "درجات المناظير" : "Perspective scores"}</h2><div className="grid sm:grid-cols-4 gap-3">{snap.kpi.perspectives.map(p => <div key={p.id} className="border border-border rounded-md p-4"><strong>{optionLabel("perspective", p.id, lang)}</strong><p className="text-2xl tabular-nums">{p.pct?.toFixed(2) ?? "—"}%</p></div>)}</div></section>
      <section><h2 className="font-semibold mb-3">{ar ? "مسار الدرجة عبر الأرباع المعتمدة" : "Score across approved quarters"}</h2><table className="oid-table w-full"><thead><tr><th>{ar ? "الفترة" : "Period"}</th><th>{ar ? "الدرجة" : "Score"}</th><th>{ar ? "اكتمال البيانات" : "Completeness"}</th></tr></thead><tbody>{approved.filter(r => r.period !== "annual").reverse().map(r => { const k = (r.snapshot as ReportSnapshot).kpi; return <tr key={r.id}><td>{r.period}</td><td>{k?.overall?.toFixed(2) ?? "—"}%</td><td>{k?.completeness == null ? "—" : `${(k.completeness * 100).toFixed(2)}%`}</td></tr>; })}</tbody></table></section>
    </>}
    {finSnap && <section className="border-y border-border py-4 space-y-3" data-testid="latest-approved-finance"><h2 className="font-semibold">{ar ? "ملخص آخر تقرير مالي معتمد" : "Latest approved financial report"} · {latestFinance?.quarter} {latestFinance?.fiscal_year}</h2><div className="grid sm:grid-cols-5 gap-3">{[[ar ? "الإيرادات" : "Revenue", financeNumber(finSnap.result.revenue.actual)],[ar ? "المصروفات" : "Expenditure", financeNumber(finSnap.result.expenditure.actual)],[ar ? "الصافي" : "Net", financeNumber(finSnap.result.net.actual)],[ar ? "الرصيد الختامي" : "Closing balance", financeNumber(finSnap.result.closing)],[ar ? "التنفيذ حتى تاريخه" : "Execution to date", financePercent(finSnap.toDate.expenditure)]].map(([label,value]) => <div key={String(label)}><p className="text-xs text-muted-foreground">{label}</p><strong className="text-lg tabular-nums" dir="ltr">{value}</strong></div>)}</div></section>}
    <section><h2 className="font-semibold mb-3">{ar ? "الطلبات الجارية" : "Open requests"}</h2>{open.length ? <ul className="space-y-2">{open.map(s => <li key={s.id} className="border-b border-border py-2 flex justify-between gap-3"><span>{at(lang, `sub.module.${s.module}` as AccessKey)}</span><span className="text-sm text-muted-foreground">{at(lang, `sub.status.${s.status}` as AccessKey)} · {s.submitted_at ? formatDate(s.submitted_at) : "—"}</span></li>)}</ul> : <p className="text-muted-foreground">{ar ? "لا توجد طلبات جارية" : "No open requests"}</p>}</section>
  </div>;
}
