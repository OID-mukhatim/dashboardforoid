import { formatDate, formatDateTime } from "@/lib/date-format";
import { useState } from "react";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { perfQueryOptions } from "@/components/perf/PerformanceSection";
import { ActualsEntry } from "@/components/perf/ActualsEntry";
import { REPORT_SECTIONS } from "@/components/reports/registry";
import { RowsEditor } from "@/components/reports/RowsEditor";
import { COLUMNS } from "@/components/reports/sections";
import { CorrectionDialog } from "@/components/reports/CorrectionDialog";
import { ExportMenu } from "@/components/export/ExportMenu";
import { buildReportSections, DEFAULT_ANNUAL_STATS, REPORT_PERIODS, type InitiativeLite, type ReportPeriod, type ReportSnapshot } from "@/lib/reports/build";
import { buildComprehensiveDoc } from "@/lib/export/reports/comprehensive";
import { saveReportContent } from "@/lib/reports/reports.functions";
import { requestPerfCorrection, submitPerfDocument } from "@/lib/perf/documents.functions";
import { loadSubmissionData } from "@/lib/submissions/submissions.functions";
import { useAuth } from "@/hooks/use-auth";
import { useLang } from "@/lib/lang-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Send } from "lucide-react";
import { ALL_ORGS } from "@/lib/org-registry";
import { formatReportNumber } from "@/lib/reports/presentation";
import { DocumentSubmissionDetail } from "./DocumentSubmissionDetail";

export function PortalReports({ orgId }: { orgId: string }) {
  const { data } = useSuspenseQuery(perfQueryOptions); const { lang, dir } = useLang(); const ar = lang === "ar";
  const { role, user, active, canEnterSection } = useAuth(); const qc = useQueryClient();
  const save = useServerFn(saveReportContent), submit = useServerFn(submitPerfDocument), request = useServerFn(requestPerfCorrection), load = useServerFn(loadSubmissionData);
  const { data: subs } = useQuery({ queryKey: ["submission-data", user?.id], queryFn: () => load(), enabled: active });
  const { data: initiatives = [] } = useQuery({ queryKey: ["portal-initiatives", orgId], queryFn: async () => (await supabase.from("initiatives").select("id,title,domain,priority,status,timeline,org_ids")).data ?? [] });
  const plans = data.plans.filter(p => p.org_id === orgId);
  const [year, setYear] = useState(String(plans[0]?.plan_year ?? data.activeYears[orgId] ?? new Date().getFullYear()));
  const [period, setPeriod] = useState<ReportPeriod>("Q1"); const [exec, setExec] = useState<string | null>(null); const [planned, setPlanned] = useState<number | null>(null);
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(""); const [correcting, setCorrecting] = useState(false);
  const plan = plans.find(p => String(p.plan_year) === year); const kpis = data.kpis.filter(k => k.plan_id === plan?.id);
  const report = data.reports.find(r => r.plan_id === plan?.id && r.period === period); const approved = report?.status === "approved";
  const module = period === "annual" ? "annual_report" : "quarterly_report";
  const doc = subs?.submissions.find(s => s.record_id === report?.id && s.module === module);
  const locked = doc && ["submitted", "reviewed"].includes(doc.status);
  const canEdit = canEnterSection("portal.reports") && (role === "org_manager" || role === "org_entry") && plan?.status === "matrix_approved" && !approved && !locked;
  const live: ReportSnapshot | null = plan ? buildReportSections({ plan, kpis, report, period, activities: data.activities.filter(a => a.plan_id === plan.id), initiatives: initiatives as InitiativeLite[] }) : null;
  const snap = (approved ? report?.snapshot as ReportSnapshot : live) ?? null;
  async function refresh() { await Promise.all([qc.invalidateQueries({ queryKey: ["perf-data"] }), qc.invalidateQueries({ queryKey: ["submission-data"] })]); }
  async function saveField(values: Record<string, unknown>) { if (!plan) throw new Error("no_plan"); const r = await save({ data: { planId: plan.id, period, values } as never }); await refresh(); return r.id; }
  async function act(work: () => Promise<unknown>) { setBusy(true); setMsg(""); try { await work(); await refresh(); setMsg(ar ? "تم" : "Done"); } catch (e) { setMsg(e instanceof Error ? e.message : "error"); } finally { setBusy(false); } }
  const kpiOptions = kpis.flatMap(k => k.id ? [{ value: k.id, label: `${k.code} · ${k.name}` }] : []);
  return <div dir={dir} className="space-y-6">
    <div className="flex flex-wrap gap-3"><label className="grid gap-1 text-sm">{ar ? "السنة" : "Year"}<select className="h-10 rounded-md border border-input bg-background px-3" value={year} onChange={e => setYear(e.target.value)}>{(plans.length ? plans.map(p => p.plan_year) : [Number(year)]).map(y => <option key={y}>{y}</option>)}</select></label><label className="grid gap-1 text-sm">{ar ? "التقرير" : "Report"}<select className="h-10 rounded-md border border-input bg-background px-3" value={period} onChange={e => { setPeriod(e.target.value as ReportPeriod); setExec(null); }}>{REPORT_PERIODS.map(p => <option key={p} value={p}>{p === "annual" ? (ar ? "سنوي" : "Annual") : p}</option>)}</select></label>{plan && <ExportMenu periods={{ value: period, options: REPORT_PERIODS.map(p => ({ value: p, label: p })) }} build={({ period: p }) => { const per = p as ReportPeriod; const rep = data.reports.find(r => r.plan_id === plan.id && r.period === per); const docLive = buildReportSections({ plan, kpis, report: rep, period: per, activities: data.activities.filter(a => a.plan_id === plan.id), initiatives: initiatives as InitiativeLite[] }); return buildComprehensiveDoc({ plan, period: per, report: rep, live: docLive, org: { id: orgId, nameAr: ALL_ORGS.find(o => o.id === orgId)?.nameAr ?? orgId }, yearLabel: String(plan.plan_year), users: data.users }); }}/>}</div>
    {!plan || !snap ? <p className="py-12 text-center text-muted-foreground">{ar ? "لا توجد خطة للسنة" : "No plan for this year"}</p> : <>
      <header className="border-y border-border py-4 flex flex-wrap gap-5 text-sm"><strong>{period === "annual" ? (ar ? "التقرير السنوي" : "Annual report") : period}</strong><span>{approved ? (ar ? "معتمد" : "Approved") : locked ? (ar ? "لدى المكتب" : "At the office") : doc?.status === "returned" ? (ar ? "مُعاد" : "Returned") : (ar ? "مسودة" : "Draft")}</span>{report?.approved_at && <span>{formatDateTime(report.approved_at, lang)}</span>}</header>
      {doc?.return_note && <p className="border-s-4 border-warning bg-muted p-3 whitespace-pre-wrap">{doc.return_note}</p>}
      <div className="flex flex-wrap gap-2">{canEnterSection("portal.reports") && role === "org_manager" && !approved && <Button disabled={busy || !!locked || plan.status !== "matrix_approved"} onClick={() => act(async () => { const id = report?.id ?? await saveField({}); await submit({ data: { module, recordId: id } }); })}><Send size={16}/>{ar ? "إرسال التقرير" : "Submit report"}</Button>}{canEnterSection("portal.reports") && role === "org_manager" && approved && report?.id && <Button variant="outline" onClick={() => setCorrecting(true)}>{ar ? "طلب تصحيح" : "Request correction"}</Button>}</div>
      {msg && <p role="status" className="text-sm">{msg}</p>}
      {period !== "annual" && !approved && <section className="space-y-2"><h2 className="font-semibold text-lg">{ar ? "منجز مؤشرات الربع" : "Quarterly KPI actuals"}</h2><ActualsEntry key={`${plan.id}-${period}`} plan={plan} kpis={approved ? kpis.map(k => ({ ...k, [`${period.toLowerCase()}_actual`]: snap.kpi?.kpis.find(x => x.code === k.code)?.displayAchieved ?? null })) : kpis} period={period} editor={canEdit}/></section>}
      <section className="space-y-2"><label className="font-semibold" htmlFor="planned-beneficiaries">{ar ? "المستفيدون المخطط لهم" : "Planned beneficiaries"}</label>{canEdit ? <Input id="planned-beneficiaries" type="number" className="max-w-xs" disabled={!canEdit || busy} value={planned ?? report?.planned_beneficiaries ?? ""} onChange={e => setPlanned(e.target.value === "" ? null : Number(e.target.value))}/> : <p className="tabular-nums">{formatReportNumber(approved ? snap.operational?.beneficiaries.planned : report?.planned_beneficiaries)}</p>}{canEdit && <Button size="sm" disabled={busy || planned === null} onClick={() => act(() => saveField({ planned_beneficiaries: planned }))}>{ar ? "حفظ" : "Save"}</Button>}</section>
      {REPORT_SECTIONS.filter(s => !s.only || s.only(period)).map((s, i) => { const d = s.collect(snap); return <section key={s.id} className="space-y-2" data-section={s.id}><h2 className="font-semibold text-lg">{i + 1}. {ar ? s.title[0] : s.title[1]}</h2>
        {s.narrative === "executive_summary" ? canEdit ? <div className="space-y-2"><Textarea aria-label={s.title[0]} rows={5} value={exec ?? (d as string | null) ?? ""} onChange={e => setExec(e.target.value)}/><Button size="sm" disabled={busy || exec === null} onClick={() => act(async () => { await saveField({ executive_summary: exec }); setExec(null); })}>{ar ? "حفظ" : "Save"}</Button></div> : <p className="whitespace-pre-wrap text-sm">{d as string || (ar ? "لا توجد بيانات" : "No data")}</p>
        : s.narrative === "office_comment" ? <p className="whitespace-pre-wrap text-sm border-s-4 border-primary ps-3">{d as string || (ar ? "لا يوجد تعليق" : "No office comment")}</p>
        : s.narrative ? <RowsEditor key={`${report?.id}-${s.id}-${approved}-${locked}`} busy={busy} columns={s.narrative === "achievements" ? COLUMNS.achievements.map(c => c.key === "kpi_id" ? { ...c, options: kpiOptions } : c) : COLUMNS[s.narrative as keyof typeof COLUMNS]} rows={(d as any[]) ?? []} seed={s.narrative === "annual_stats" ? DEFAULT_ANNUAL_STATS.map(category => ({ category })) : undefined} onSave={canEdit ? rows => act(() => saveField({ [s.narrative as string]: rows })) : undefined}/>
        : s.render?.(d, lang)}
      </section>; })}
      {doc && <details className="border-t border-border pt-4"><summary className="cursor-pointer font-semibold">{ar ? "الطلب وتعديلات المراجِع" : "Request and reviewer changes"}</summary><DocumentSubmissionDetail submission={doc} readOnly/></details>}
    </>}
    <CorrectionDialog open={correcting} title={ar ? "طلب تصحيح التقرير" : "Request report correction"} description={ar ? "اكتب سبب التصحيح (10 أحرف على الأقل). سيصل الرد بإشعار." : "Write the reason (at least 10 characters). The decision will arrive as a notification."} onCancel={() => setCorrecting(false)} onConfirm={reason => { setCorrecting(false); const reportId = report?.id; if (reportId) act(() => request({ data: { reportId, reason } })); }}/>
  </div>;
}
