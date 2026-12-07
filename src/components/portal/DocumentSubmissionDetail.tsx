import { formatDate, formatDateTime, displayDateValue } from "@/lib/date-format";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import type { Submission } from "./SubmissionDetail";
import { displayValue } from "./SubmissionDetail";
import { loadSubmissionData, transitionSubmission } from "@/lib/submissions/submissions.functions";
import { approvePerfDocument, loadReviewerChanges, resolvePerfCorrection } from "@/lib/perf/documents.functions";
import { loadPerfData } from "@/lib/perf/imports.functions";
import { loadReportExtras } from "@/lib/reports/reports.functions";
import { buildReportSections, type InitiativeLite, type ReportPeriod } from "@/lib/reports/build";
import { buildComprehensiveDoc } from "@/lib/export/reports/comprehensive";
import { selectFinance, snapshot, reportData } from "@/lib/finance/engine";
import { loadFinance, transitionFinance } from "@/lib/finance/finance.functions";
import { correctFinanceBudget } from "@/lib/institutions/institution.functions";
import type { FinanceData } from "@/lib/finance/types";
import { financialPeriod, partnershipSummary } from "@/lib/partnerships/report";
import type { Dataset as PartnershipDataset } from "@/lib/partnerships/types";
import type { SavedReport } from "@/lib/finance/types";
import { useAuth } from "@/hooks/use-auth";
import { useLang } from "@/lib/lang-context";
import { at } from "@/lib/access/text";
import { financeReviewerValue, reviewerAction, reviewerFieldLabel, reviewerGroupTitle, visibleReviewerChanges } from "@/lib/submissions/reviewer-changes";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

const jsonRecord = (value: unknown) => (value && typeof value === "object" && !Array.isArray(value) ? value : {}) as Record<string, unknown>;

export function DocumentSubmissionDetail({ submission: s, readOnly = false }: { submission: Submission; readOnly?: boolean }) {
  const { lang } = useLang(); const ar = lang === "ar"; const t = (k: Parameters<typeof at>[1]) => at(lang, k);
  const { isAdmin, role } = useAuth(); const office = role === "admin" || role === "staff" || role === "developer";
  const qc = useQueryClient(); const transition = useServerFn(transitionSubmission), approve = useServerFn(approvePerfDocument), resolve = useServerFn(resolvePerfCorrection);
  const actorFn = useServerFn(loadSubmissionData);
  const {data:actors}=useQuery({queryKey:["submission-data"],queryFn:()=>actorFn()});
  const changesFn = useServerFn(loadReviewerChanges); const perfFn = useServerFn(loadPerfData); const extrasFn = useServerFn(loadReportExtras);
  const { data: changes = [] } = useQuery({ queryKey: ["reviewer-changes", s.id], queryFn: () => changesFn({ data: { id: s.id } }) });
  const visibleChanges = visibleReviewerChanges(changes);
  const isReport = s.module === "quarterly_report" || s.module === "annual_report";
  const isFinance = s.module === "fin_report";
  const financeFn = useServerFn(loadFinance);
  const { data: finance } = useQuery({ queryKey: ["finance-data"], queryFn: async () => JSON.parse(await financeFn()) as import("@/lib/finance/query").FinanceWorkspace, enabled: office && (isFinance || s.module === "correction_request") });
  const finCorrection = s.module === "correction_request" ? finance?.reports.find(r => r.id === s.record_id) : undefined;
  const correctBudget = useServerFn(correctFinanceBudget); const transitionFin = useServerFn(transitionFinance);
  const [budgetCorrection, setBudgetCorrection] = useState("");
  const { data: perf } = useQuery({ queryKey: ["perf-data"], queryFn: () => perfFn(), enabled: isAdmin && isReport });
  const { data: extras } = useQuery({ queryKey: ["report-extras"], queryFn: () => extrasFn(), enabled: isAdmin && isReport });
  const [note, setNote] = useState(""); const [busy, setBusy] = useState(false);
  const moduleKey = `sub.module.${s.module}` as Parameters<typeof at>[1];
  const documentLink = isFinance || finCorrection ? "/finance" : isReport || s.module === "correction_request" ? "/reports" : "/kpis";
  function renderChangeValue(value: unknown, field: string, table: string): React.ReactNode {
    const financeValue = financeReviewerValue(value, field, table, lang, finance?.partners ?? []);
    if (financeValue !== undefined) return financeValue;
    if (value == null) return "—";
    if (typeof value === "string" && ["created_by", "approved_by", "changed_by", "submitted_by"].includes(field)) return actors?.users[value] ?? "—";
    if (Array.isArray(value)) return <ul className="space-y-2">{value.map((row, i) => <li key={i}>{row && typeof row === "object" ? Object.entries(row).filter(([k]) => !["id", "plan_id", "kpi_id"].includes(k)).map(([k, v]) => <p key={k}><strong>{reviewerFieldLabel(table, k, lang)}: </strong>{displayValue(v, k, lang)}</p>) : String(row)}</li>)}</ul>;
    return displayValue(value, field, lang);
  }
  async function refresh() { await Promise.all([qc.invalidateQueries({ queryKey: ["submission-data"] }), qc.invalidateQueries({ queryKey: ["perf-data"] }), qc.invalidateQueries({ queryKey: ["reviewer-changes", s.id] })]); }
  async function run(work: () => Promise<unknown>) { setBusy(true); try { await work(); await refresh(); toast.success(t("sub.done")); } catch (e) { toast.error(e instanceof Error ? e.message : "error"); } finally { setBusy(false); } }
  async function approveDocument() {
    if (isFinance) {
      const report = finance?.reports.find(r => r.id === s.record_id);
      if (!report || !finance) throw new Error("document_unavailable");
      const data: FinanceData = { org_id: report.org_id, fiscal_year: report.fiscal_year, quarter: report.quarter, fiscal_type: report.fiscal_type, prepared_by: report.prepared_by, reviewed_by: report.reviewed_by, institution_approved_by: report.institution_approved_by, annual_budget: report.annual_budget, lines: report.lines, cash: report.cash, receivables: report.receivables, payables: report.payables, notes: report.notes };
      const frozen = snapshot(data, finance.reports.filter(r => r.org_id === report.org_id && r.fiscal_year === report.fiscal_year).map(reportData));
      return run(() => approve({ data: { id: s.id, snapshot: frozen as never } }));
    }
    if (!isReport) return run(() => approve({ data: { id: s.id } }));
    const report = perf?.reports.find(r => r.id === s.record_id); const plan = perf?.plans.find(p => p.id === report?.plan_id);
    if (!report || !plan || !perf || !extras) throw new Error("document_unavailable");
    const period = report.period as ReportPeriod; const kpis = perf.kpis.filter(k => k.plan_id === plan.id);
    const financeData: SavedReport[] = extras.financeJson ? JSON.parse(extras.financeJson) : [];
    const partnerships: PartnershipDataset | null = extras.partnershipsJson ? JSON.parse(extras.partnershipsJson) : null;
    const live = buildReportSections({ plan, kpis, report, period, financial: selectFinance(financeData, plan.org_id, plan.plan_year, period), ...(partnerships ? { partnerships: partnershipSummary(partnerships, plan.org_id, financialPeriod(plan.plan_year, plan.fiscal_type, period).from, financialPeriod(plan.plan_year, plan.fiscal_type, period).to) } : {}), activities: perf.activities.filter(a => a.plan_id === plan.id), initiatives: extras.initiatives as InitiativeLite[] });
    // Validate the same document shape used by the three-format export engine before freezing it.
    buildComprehensiveDoc({ plan, period, report, live, org: { id: plan.org_id, nameAr: plan.org_id }, yearLabel: String(plan.plan_year), users: perf.users });
    await run(() => approve({ data: { id: s.id, snapshot: live as never } }));
  }
  return <section className="space-y-5">
    <div className="flex flex-wrap items-center gap-3"><strong>{t(moduleKey)}</strong><span>{t(`sub.status.${s.status as "submitted"}`)}</span><Link to={documentLink} className="text-primary underline">{t("portal.document")}</Link></div>
    {s.return_note && <p className="border-s-4 border-warning bg-muted p-3 whitespace-pre-wrap">{s.return_note}</p>}
    {s.request_note && <section><h2 className="font-semibold">{t("portal.correctionReason")}</h2><p className="whitespace-pre-wrap">{s.request_note}</p></section>}
    {s.response_note && <section><h2 className="font-semibold">{t("portal.response")}</h2><p className="whitespace-pre-wrap">{s.response_note}</p><p className="text-sm text-muted-foreground">{s.resolution ? t(`sub.resolution.${s.resolution}` as Parameters<typeof at>[1]) : "—"}</p></section>}
    <section className="space-y-3">
      <h2 className="font-semibold">{t("portal.reviewerChanges")}</h2>
      {!visibleChanges.length ? <p className="text-sm text-muted-foreground">{ar ? "لا توجد تعديلات مراجعة" : "No reviewer changes"}</p> : visibleChanges.map((c, i) => {
        const title = reviewerGroupTitle(c, lang);
        const actionLabel = reviewerAction(c) === "insert" ? t("sub.rowAdded") : reviewerAction(c) === "delete" ? t("sub.rowDeleted") : null;
        return <div key={`${c.record_id}-${i}`} data-testid="reviewer-change" className="border-b border-border pb-3 space-y-2">
          <div className="flex flex-wrap items-center gap-2">{title && <h3 className="font-semibold">{title}</h3>}{actionLabel && <span className="rounded bg-muted px-2 py-1 text-xs">{actionLabel}</span>}</div>
          <p className="text-sm text-muted-foreground">{c.changed_by_name} · {formatDateTime(c.changed_at, lang)}</p>
          <table className="oid-table w-full mt-2"><thead><tr><th>{ar ? "الحقل" : "Field"}</th><th>{t("sub.before")}</th><th>{t("sub.after")}</th></tr></thead><tbody>
            {c.display_fields.map(field => <tr key={field}><td>{reviewerFieldLabel(c.table_name, field, lang)}</td><td>{renderChangeValue(jsonRecord(c.old_data)[field], field, c.table_name)}</td><td>{renderChangeValue(jsonRecord(c.new_data)[field], field, c.table_name)}</td></tr>)}
          </tbody></table>
        </div>;
      })}
    </section>
    {!readOnly && office && ["submitted", "reviewed"].includes(s.status) && s.module !== "correction_request" && <div className="space-y-3"><label className="grid gap-1 text-sm">{t("sub.returnNote")}<Textarea value={note} onChange={e => setNote(e.target.value)}/></label><div className="flex flex-wrap gap-2">{(s.status === "submitted" || isAdmin) && <Button variant="outline" disabled={busy || !note.trim()} onClick={() => run(() => transition({ data: { id: s.id, action: "return", note, itemNotes: {}, resolutions: {} } }))}>{t("sub.return")}</Button>}{s.status === "submitted" && <Button variant="secondary" disabled={busy} onClick={() => run(() => transition({ data: { id: s.id, action: "review", note: "", itemNotes: {}, resolutions: {} } }))}>{t("sub.markReviewed")}</Button>}{isAdmin && <Button disabled={busy || (isReport && (!perf || !extras)) || (isFinance && !finance)} onClick={approveDocument}>{t("sub.approve")}</Button>}</div></div>}
    {!readOnly && isAdmin && s.module === "correction_request" && ["submitted", "reviewed"].includes(s.status) && <div className="space-y-3">{finCorrection && <label className="grid gap-1 text-sm">{ar ? "الموازنة السنوية المصححة ($)" : "Corrected annual budget ($)"}<input type="number" className="h-10 max-w-xs border border-input rounded-md bg-background px-2" value={budgetCorrection || String(finCorrection.annual_budget ?? "")} onChange={e => setBudgetCorrection(e.target.value)}/></label>}<label className="grid gap-1 text-sm">{t("portal.response")}<Textarea value={note} onChange={e => setNote(e.target.value)}/></label><div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy || !note.trim()} onClick={() => run(() => resolve({ data: { id: s.id, decision: "rejected", note } }))}>{ar ? "رفض الطلب" : "Reject request"}</Button><Button variant="secondary" disabled={busy || !note.trim() || (finCorrection && !Number(budgetCorrection || finCorrection.annual_budget))} onClick={() => run(async () => { if (finCorrection) await correctBudget({ data: { reportId: finCorrection.id, value: Number(budgetCorrection || finCorrection.annual_budget), reason: note } }); await resolve({ data: { id: s.id, decision: "corrected", note } }); })}>{ar ? "إغلاق بعد التصحيح" : "Close after correction"}</Button><Button disabled={busy || !note.trim()} onClick={() => run(async () => { if (finCorrection) await transitionFin({ data: { id: finCorrection.id, approve: false, revision: finCorrection.updated_at, reason: note } }); await resolve({ data: { id: s.id, decision: "reopened", note } }); })}>{ar ? "إغلاق بعد إعادة الفتح" : "Close after reopening"}</Button></div></div>}
  </section>;
}
