import { useState } from "react";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { perfQueryOptions } from "@/components/perf/PerformanceSection";
import { EditableMatrix } from "@/components/perf/EditableMatrix";
import { IndicatorCard } from "@/components/perf/IndicatorCard";
import { ExportTemplateButton } from "@/components/perf/ExportTemplateButton";
import { createPerfPlan } from "@/lib/perf/editor.functions";
import { submitPerfDocument } from "@/lib/perf/documents.functions";
import { loadSubmissionData } from "@/lib/submissions/submissions.functions";
import { useAuth } from "@/hooks/use-auth";
import { useLang } from "@/lib/lang-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Plus, Send } from "lucide-react";
import { toast } from "sonner";

export function PortalPlan({ orgId }: { orgId: string }) {
  const { data } = useSuspenseQuery(perfQueryOptions);
  const { lang } = useLang(); const ar = lang === "ar";
  const { role, user, active, canEnterSection } = useAuth(); const qc = useQueryClient();
  const load = useServerFn(loadSubmissionData); const create = useServerFn(createPerfPlan); const submit = useServerFn(submitPerfDocument);
  const { data: subs } = useQuery({ queryKey: ["submission-data", user?.id], queryFn: () => load(), enabled: active });
  const plans = data.plans.filter(p => p.org_id === orgId);
  const [year, setYear] = useState(String(plans[0]?.plan_year ?? data.activeYears[orgId] ?? new Date().getFullYear()));
  const [newYear, setNewYear] = useState(Number(year)); const [card, setCard] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const plan = plans.find(p => String(p.plan_year) === year);
  const kpis = data.kpis.filter(k => k.plan_id === plan?.id);
  const module = plan?.status === "draft" ? "kpi_goals" : plan?.status === "objectives_approved" ? "kpi_matrix" : null;
  const doc = subs?.submissions.find(s => s.record_id === plan?.id && s.module === module && s.status !== "approved");
  const locked = doc && ["submitted", "reviewed"].includes(doc.status);
  const editor = canEnterSection("portal.plan") && (role === "org_manager" || role === "org_entry") && !locked && plan?.status !== "matrix_approved";
  const step = !plan ? 0 : plan.status === "draft" ? (locked ? 1 : 0) : plan.status === "objectives_approved" ? (locked ? 4 : 3) : 5;
  const steps = ar ? ["مسودة الأهداف", "بانتظار المكتب", "الأهداف معتمدة", "مسودة المصفوفة", "بانتظار المكتب", "معتمدة"] : ["Goals draft", "At the office", "Goals approved", "Matrix draft", "At the office", "Approved"];
  async function refresh() { await Promise.all([qc.invalidateQueries({ queryKey: ["perf-data"] }), qc.invalidateQueries({ queryKey: ["submission-data"] })]); }
  return <div className="space-y-6">
    <div className="flex flex-wrap items-end gap-3"><label className="text-sm grid gap-1">{ar ? "السنة" : "Year"}<select aria-label={ar ? "السنة" : "Year"} className="h-10 rounded-md border border-input bg-background px-3" value={year} onChange={e => setYear(e.target.value)}>{(plans.length ? plans.map(p => p.plan_year) : [Number(year)]).map(y => <option key={y} value={y}>{y}</option>)}</select></label>{canEnterSection("portal.plan") && !plan && <><Input className="w-32" type="number" aria-label={ar ? "سنة جديدة" : "New year"} value={newYear} onChange={e => setNewYear(Number(e.target.value))}/><Button disabled={busy} onClick={async () => { setBusy(true); try { await create({ data: { orgId, year: newYear } }); setYear(String(newYear)); await refresh(); } catch (e) { toast.error(e instanceof Error ? e.message : "error"); } finally { setBusy(false); } }}><Plus size={16}/>{ar ? "إنشاء الخطة" : "Create plan"}</Button></>}</div>
    <ol className="grid sm:grid-cols-6 gap-2" aria-label={ar ? "خطوات الخطة" : "Plan steps"}>{steps.map((label, i) => <li key={label} className={`rounded-md border px-2 py-3 text-center text-xs ${i === step ? "border-primary bg-accent font-semibold" : i < step ? "border-primary/40" : "text-muted-foreground"}`}>{i + 1}. {label}</li>)}</ol>
    {doc?.return_note && <p className="border-s-4 border-warning bg-muted p-3 whitespace-pre-wrap">{doc.return_note}</p>}
    {!plan ? <p className="py-10 text-center text-muted-foreground">{ar ? "أنشئ خطة السنة للبدء" : "Create the year plan to begin"}</p> : <>
      <div className="flex flex-wrap gap-2"><ExportTemplateButton input={{ plan, orgName: orgId, orgAbbr: orgId, period: "Q2", kpis, activities: data.activities.filter(a => a.plan_id === plan.id), report: data.reports.find(r => r.plan_id === plan.id && r.period === "Q2") }}/>{canEnterSection("portal.plan") && role === "org_manager" && module && <Button disabled={busy || !!locked} onClick={async () => { setBusy(true); try { await submit({ data: { module, recordId: plan.id } }); await refresh(); toast.success(ar ? "أُرسلت الوثيقة" : "Document submitted"); } catch (e) { toast.error(e instanceof Error ? e.message : "error"); } finally { setBusy(false); } }}><Send size={16}/>{module === "kpi_goals" ? (ar ? "إرسال الأهداف" : "Submit goals") : (ar ? "إرسال المصفوفة" : "Submit matrix")}</Button>}</div>
      {locked && <p role="status" className="text-warning">{ar ? "الوثيقة لدى المكتب؛ التعديل متاح للمراجع فقط" : "The document is at the office; only the reviewer can edit"}</p>}
      <EditableMatrix key={plan.id} plan={plan} kpis={kpis} period="Q2" editor={editor} onCard={setCard}/>
      {card && kpis.find(k => k.id === card) && <IndicatorCard key={card} kpi={kpis.find(k => k.id === card)!} plan={plan} editor={canEnterSection("portal.plan") && (role === "org_manager" || role === "org_entry") && !locked} close={() => setCard(null)} users={data.users}/>} 
      <details className="border-t border-border pt-4" open={!kpis.length}><summary className="cursor-pointer font-semibold mb-4">{ar ? "تنزيل القالب" : "Download the template"}</summary><p className="text-sm text-muted-foreground mb-3">{ar ? "عبّئ القالب وأرسله إلى المكتب؛ الاستيراد متاح للمكتب فقط." : "Fill in the template and send it to the office; importing is office-only."}</p></details>
    </>}
  </div>;
}
