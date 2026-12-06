import { useState } from "react";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { perfQueryOptions } from "@/components/perf/PerformanceSection";
import { ActivitiesEditor } from "@/components/perf/ActivitiesEditor";
import { loadSubmissionData } from "@/lib/submissions/submissions.functions";
import { useAuth } from "@/hooks/use-auth";
import { useLang } from "@/lib/lang-context";
import type { Quarter } from "@/lib/perf/types";

export function PortalActivities({ orgId }: { orgId: string }) {
  const { data } = useSuspenseQuery(perfQueryOptions); const { lang } = useLang(); const ar = lang === "ar";
  const { role, user, active, canEnterSection } = useAuth(); const load = useServerFn(loadSubmissionData);
  const { data: subs } = useQuery({ queryKey: ["submission-data", user?.id], queryFn: () => load(), enabled: active });
  const plans = data.plans.filter(p => p.org_id === orgId);
  const [year, setYear] = useState(String(plans[0]?.plan_year ?? data.activeYears[orgId] ?? new Date().getFullYear())); const [period, setPeriod] = useState<Quarter>("Q1");
  const plan = plans.find(p => String(p.plan_year) === year); const report = data.reports.find(r => r.plan_id === plan?.id && r.period === period);
  const sent = subs?.submissions.some(s => s.record_id === report?.id && s.module === "quarterly_report" && ["submitted", "reviewed"].includes(s.status));
  const locked = report?.status === "approved" || data.reports.some(r => r.plan_id === plan?.id && r.period === "annual" && r.status === "approved") || sent;
  return <div className="space-y-5"><div className="flex flex-wrap gap-3"><label className="grid gap-1 text-sm">{ar ? "السنة" : "Year"}<select className="h-10 rounded-md border border-input bg-background px-3" value={year} onChange={e => setYear(e.target.value)}>{(plans.length ? plans.map(p => p.plan_year) : [Number(year)]).map(y => <option key={y}>{y}</option>)}</select></label><label className="grid gap-1 text-sm">{ar ? "الفترة" : "Period"}<select className="h-10 rounded-md border border-input bg-background px-3" value={period} onChange={e => setPeriod(e.target.value as Quarter)}>{["Q1","Q2","Q3","Q4"].map(q => <option key={q}>{q}</option>)}</select></label></div>
    {!plan ? <p className="py-12 text-center text-muted-foreground">{ar ? "لا توجد خطة للسنة" : "No plan for this year"}</p> : <><p className="text-sm text-muted-foreground">{locked ? (ar ? "الربع مقفل لأن تقريره مُرسل أو معتمد" : "This quarter is locked because its report is submitted or approved") : (ar ? "يمكن إضافة الأنشطة وتعديلها وحذفها حتى إرسال التقرير" : "Add, edit or delete activities until the report is submitted")}</p><ActivitiesEditor key={`${plan.id}-${period}`} plan={plan} kpis={plan.status === "matrix_approved" ? data.kpis.filter(k => k.plan_id === plan.id) : []} activities={data.activities.filter(a => a.plan_id === plan.id && a.quarter === period)} period={period} report={report} editor={canEnterSection("portal.activities") && (role === "org_manager" || role === "org_entry") && !locked}/></>}
  </div>;
}
