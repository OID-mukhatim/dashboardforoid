import { useState } from "react";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, Download, Plus, Save, Send } from "lucide-react";
import { financeQueryOptions } from "@/lib/finance/query";
import { emptyReport, QUARTERS, type FinanceData, type Period } from "@/lib/finance/types";
import { reportData, selectFinance, snapshot } from "@/lib/finance/engine";
import { saveFinance } from "@/lib/finance/finance.functions";
import { submitPerfDocument, requestPerfCorrection } from "@/lib/perf/documents.functions";
import { loadSubmissionData } from "@/lib/submissions/submissions.functions";
import { exportFinanceTemplate } from "@/lib/finance/export";
import { buildFinanceDoc } from "@/lib/export/reports/finance";
import { downloadBytes } from "@/lib/export/deliver";
import { ExportMenu } from "@/components/export/ExportMenu";
import { FinanceSummary } from "@/components/finance/FinanceSummary";
import { ReportTables } from "@/components/finance/ReportTables";
import { CorrectionDialog } from "@/components/reports/CorrectionDialog";
import { DocumentSubmissionDetail } from "./DocumentSubmissionDetail";
import { useAuth } from "@/hooks/use-auth";
import { useLang } from "@/lib/lang-context";
import { ALL_ORGS } from "@/lib/org-registry";
import { at } from "@/lib/access/text";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export function PortalFinance({ orgId }: { orgId: string }) {
  const { data } = useSuspenseQuery(financeQueryOptions); const { lang, dir } = useLang(); const ar = lang === "ar";
  const { role, active, user, canEnterSection } = useAuth(); const qc = useQueryClient(); const save = useServerFn(saveFinance); const submit = useServerFn(submitPerfDocument); const request = useServerFn(requestPerfCorrection); const load = useServerFn(loadSubmissionData);
  const { data: subs } = useQuery({ queryKey: ["submission-data", user?.id], queryFn: () => load(), enabled: active });
  const [year, setYear] = useState(data.activeYears[orgId] ?? new Date().getFullYear()); const [period, setPeriod] = useState<Period>("Q1");
  const [draft, setDraft] = useState<FinanceData | null>(null); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(""); const [correcting, setCorrecting] = useState(false);
  const current = data.reports.find((r) => r.org_id === orgId && r.fiscal_year === year && r.quarter === period);
  const doc = subs?.submissions.find((s) => s.module === "fin_report" && s.record_id === current?.id);
  const locked = doc && ["submitted", "reviewed"].includes(doc.status);
  const approvedQ1 = data.reports.find((r) => r.org_id === orgId && r.fiscal_year === year && r.quarter === "Q1" && r.status === "approved");
  const budgetLocked = period !== "Q1" && period !== "annual" && !!approvedQ1;
  const canEdit = canEnterSection("portal.finance") && (role === "org_manager" || role === "org_entry") && period !== "annual" && current?.status !== "approved" && !locked;
  const annualApproved = QUARTERS.every((q) => data.reports.some((r) => r.org_id === orgId && r.fiscal_year === year && r.quarter === q && r.status === "approved"));
  const approvedOnly = data.reports.filter((r) => r.status === "approved");
  const base = selectFinance(period === "annual" ? approvedOnly : data.reports, orgId, year, period);
  const selected = draft ? snapshot(draft, [...data.reports.filter((r) => r.org_id === orgId && r.fiscal_year === year && r.quarter !== period).map(reportData), draft]) : base;
  const org = ALL_ORGS.find((o) => o.id === orgId); const fiscal = org?.fiscalType ?? "calendar";
  function reset() { setDraft(null); setMsg(""); }
  async function refresh() { await Promise.all([qc.invalidateQueries({ queryKey: ["finance-data"] }), qc.invalidateQueries({ queryKey: ["submission-data"] })]); }
  async function act(work: () => Promise<unknown>) { setBusy(true); setMsg(""); try { await work(); await refresh(); setMsg(ar ? "تم" : "Done"); } catch (e) { setMsg(e instanceof Error ? e.message : "error"); toast.error(e instanceof Error ? e.message : "error"); } finally { setBusy(false); } }
  async function saveDraft() { if (!draft) return current?.id; const result = await save({ data: { report: draft as never, revision: current?.updated_at ?? null } }); return result.id; }
  const editData = selected?.data;
  return <div dir={dir} className="space-y-5" data-testid="portal-finance">
    <header className="flex flex-wrap justify-between items-start gap-3 border-b border-border pb-4"><div><h2 className="text-2xl font-bold">{at(lang, "portal.finance")}</h2><p className="text-sm text-muted-foreground">{ar ? "إدخال ربعي ومسار مراجعة واعتماد؛ السنوي يولد من النسخ المعتمدة" : "Quarterly entry, review and approval; annual reporting reads approved snapshots"}</p></div><div className="flex flex-wrap gap-2">{selected && <ExportMenu build={() => buildFinanceDoc({ snapshot: selected, orgName: org ? (ar ? org.nameAr : org.nameEn) : orgId, period, users: data.users, approvedBy: selected.data.institution_approved_by ?? (current?.approved_by ? data.users[current.approved_by] : null), approvedAt: current?.approved_at ?? null })}/>}<Button variant="outline" size="sm" disabled={busy} onClick={() => act(async () => { const r = await fetch("/templates/financial-quarterly-2027.xlsx"); if (!r.ok) throw new Error("template_unavailable"); const bytes = new Uint8Array(await r.arrayBuffer()); downloadBytes(selected ? exportFinanceTemplate(bytes, selected.data) : bytes, `OID-${orgId}-${year}-${period}-التقرير-المالي.xlsx`, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"); })}><Download size={16}/>{selected ? (ar ? "تنزيل النموذج معبأً" : "Download filled template") : (ar ? "تنزيل النموذج" : "Download template")}</Button></div></header>
    <div className="flex flex-wrap gap-3 items-end"><label className="grid gap-1 text-sm">{ar ? "السنة المالية" : "Fiscal year"}<input aria-label={ar ? "السنة المالية" : "Fiscal year"} type="number" className="h-10 w-32 border border-input rounded-md bg-background px-2" value={year} onChange={(e) => { setYear(Number(e.target.value)); reset(); }}/></label><label className="grid gap-1 text-sm">{ar ? "الفترة" : "Period"}<select aria-label={ar ? "الفترة المالية" : "Financial period"} className="h-10 border border-input rounded-md bg-background px-2" value={period} onChange={(e) => { setPeriod(e.target.value as Period); reset(); }}>{[...QUARTERS, "annual"].map((p) => <option key={p} value={p}>{p === "annual" ? (ar ? "السنوي" : "Annual") : p}</option>)}</select></label><span className="pb-2 text-sm font-semibold">{period === "annual" ? (annualApproved ? at(lang, "sub.status.approved") : at(lang, "portal.incompleteApproval")) : current?.status === "approved" ? at(lang, "sub.status.approved") : locked ? at(lang, `sub.status.${doc?.status as "submitted"}`) : doc?.status === "returned" ? at(lang, "sub.status.returned") : at(lang, "sub.status.draft")}</span></div>
    {doc?.return_note && <p className="border-s-4 border-warning bg-muted p-3 whitespace-pre-wrap">{doc.return_note}</p>}
    <div className="flex flex-wrap gap-2">{canEdit && !editData && <Button onClick={() => setDraft(emptyReport(orgId, year, period as (typeof QUARTERS)[number], fiscal))}><Plus size={16}/>{ar ? "تقرير مالي جديد" : "New financial report"}</Button>}{canEdit && draft && <Button disabled={busy} onClick={() => act(async () => { await saveDraft(); setDraft(null); })}><Save size={16}/>{ar ? "حفظ المسودة" : "Save draft"}</Button>}{canEnterSection("portal.finance") && role === "org_manager" && period !== "annual" && current?.status !== "approved" && <Button disabled={busy || !!locked} onClick={() => act(async () => { const id = await saveDraft(); if (id) await submit({ data: { module: "fin_report", recordId: id } }); })}><Send size={16}/>{ar ? "إرسال التقرير" : "Submit report"}</Button>}{canEnterSection("portal.finance") && role === "org_manager" && current?.status === "approved" && period !== "annual" && <Button variant="outline" onClick={() => setCorrecting(true)}>{at(lang, "portal.requestCorrection")}</Button>}</div>
    {budgetLocked && <p role="note" className="text-sm text-muted-foreground">{ar ? `الموازنة السنوية مقفلة بقيمة Q1 المعتمد: ${Number(approvedQ1?.annual_budget ?? 0).toLocaleString("en-US")}$` : `Annual budget is locked to approved Q1: $${Number(approvedQ1?.annual_budget ?? 0).toLocaleString("en-US")}`}</p>}
    {msg && <p role="status" className="text-sm">{msg}</p>}
    {editData && <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4 border-y border-border py-4">{([["prepared_by","معدّ التقرير","Prepared by"],["reviewed_by","مراجعه في المؤسسة","Institution reviewer"],["institution_approved_by","معتمده في المؤسسة","Institution approver"],["annual_budget","الموازنة السنوية ($)","Annual budget ($)"]] as const).map(([key,a,e]) => <label className="grid gap-1 text-sm" key={key}>{ar ? a : e}<input aria-label={ar ? a : e} type={key === "annual_budget" ? "number" : "text"} readOnly={!canEdit || busy || (key === "annual_budget" && budgetLocked)} className="h-10 border border-input rounded-md bg-background px-2 read-only:bg-muted" value={String(editData[key] ?? "")} onChange={(e) => setDraft({ ...editData, [key]: key === "annual_budget" ? (e.target.value === "" ? null : Number(e.target.value)) : e.target.value || null })}/></label>)}</div>}
    <FinanceSummary data={selected}/>
    {period === "annual" && !annualApproved && <p role="note" className="text-warning">{at(lang, "portal.incompleteApproval")}</p>}
    {selected && <ReportTables data={selected.data} partners={data.partners} asOf={selected.asOf} {...(canEdit && !busy ? { onChange: setDraft } : {})}/>} 
    {doc && <details className="border-t border-border pt-4"><summary className="cursor-pointer font-semibold">{ar ? "الطلب وتعديلات المراجِع" : "Request and reviewer changes"}</summary><DocumentSubmissionDetail submission={doc} readOnly/></details>}
    <CorrectionDialog open={correcting} title={ar ? "طلب تصحيح التقرير المالي" : "Request financial report correction"} description={ar ? "اكتب سبب التصحيح (10 أحرف على الأقل). سيصل الرد بإشعار." : "Write the reason (at least 10 characters). The decision will arrive as a notification."} onCancel={() => setCorrecting(false)} onConfirm={(reason) => { setCorrecting(false); if (current) act(() => request({ data: { reportId: current.id, reason } })); }}/>
  </div>;
}
