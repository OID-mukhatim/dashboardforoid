import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download } from "lucide-react";
import type { Submission } from "./SubmissionDetail";
import { transitionSubmission } from "@/lib/submissions/submissions.functions";
import { signInstitutionAttachment } from "@/lib/institutions/institution.functions";
import { useAuth } from "@/hooks/use-auth";
import { useLang } from "@/lib/lang-context";
import { at } from "@/lib/access/text";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

type Item = { id: string; table_name: string; action: string; payload: unknown; base_values: unknown; record_id: string | null; new_id: string | null; conflict: boolean };
const record = (value: unknown) => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const FIELD: Record<string, [string, string]> = {
  official_name_ar: ["الاسم الرسمي بالعربية", "Official Arabic name"], official_name_en: ["الاسم الرسمي بالإنجليزية", "Official English name"],
  exec_name_ar: ["المدير التنفيذي بالعربية", "Executive director in Arabic"], exec_name_en: ["المدير التنفيذي بالإنجليزية", "Executive director in English"],
  exec_phone: ["هاتف المدير", "Director phone"], exec_email: ["بريد المدير", "Director email"], deputy_name_ar: ["نائب المدير", "Deputy director"],
  license_number: ["رقم الترخيص", "License number"], issuing_authority: ["جهة الإصدار", "Issuer"], issued_on: ["تاريخ الإصدار", "Issued on"], expires_on: ["تاريخ الصلاحية", "Expires on"],
  attachment_path: ["المرفق", "Attachment"], org_structure_attachment: ["مرفق الهيكل", "Structure attachment"], is_active: ["الحالة", "Status"], deactivation_reason: ["سبب الإيقاف", "Deactivation reason"],
  staff_male: ["الموظفون الذكور", "Male staff"], staff_female: ["الموظفات", "Female staff"], hq_staff_male: ["موظفو المقر — ذكور", "HQ male staff"], hq_staff_female: ["موظفو المقر — إناث", "HQ female staff"],
  org_structure_status: ["حالة الهيكل التنظيمي", "Structure status"], operating_budget_3yr: ["الميزانية التشغيلية", "Operating budget"], branches_summary: ["نبذة الفروع", "Branches summary"], distinction_area: ["مجال التميز", "Area of distinction"],
  name: ["الاسم", "Name"], kind: ["النوع", "Type"], joined_year: ["سنة الانضمام", "Joined year"], platform: ["المنصة", "Platform"], url: ["الرابط", "URL"], location: ["الموقع", "Location"], staff_count: ["عدد الموظفين", "Staff count"], notes: ["ملاحظات", "Notes"],
};
const TABLE: Record<string, [string, string]> = { institutions: ["الاستمارة الرئيسية", "Main profile"], org_licenses: ["ترخيص", "License"], org_social_links: ["رابط اجتماعي", "Social link"], org_branches: ["فرع أو كيان", "Branch or affiliate"], org_memberships: ["عضوية", "Membership"], org_accreditations: ["اعتماد", "Accreditation"] };

export function InstitutionSubmissionDetail({ submission: s, items, readOnly = false }: { submission: Submission; items: Item[]; readOnly?: boolean }) {
  const { lang } = useLang(); const ar = lang === "ar"; const t = (k: Parameters<typeof at>[1]) => at(lang, k); const { role, isAdmin } = useAuth(); const office = role === "admin" || role === "staff" || role === "developer";
  const [note, setNote] = useState(""); const [busy, setBusy] = useState(false); const [resolutions, setResolutions] = useState<Record<string, Record<string, "current" | "proposed">>>({}); const qc = useQueryClient(); const transition = useServerFn(transitionSubmission); const sign = useServerFn(signInstitutionAttachment);
  async function run(action: "submit" | "review" | "return" | "approve") { setBusy(true); try { await transition({ data: { id: s.id, action, note, itemNotes: {}, resolutions } }); await qc.invalidateQueries({ queryKey: ["submission-data"] }); toast.success(t("sub.done")); } catch (e) { toast.error(e instanceof Error ? e.message : "error"); } finally { setBusy(false); } }
  async function open(path: string) { try { const r = await sign({ data: { path } }); window.open(r.url, "_blank", "noopener,noreferrer"); } catch (e) { toast.error(e instanceof Error ? e.message : "error"); } }
  function value(key: string, val: unknown) {
    if ((key === "attachment_path" || key === "org_structure_attachment") && typeof val === "string" && val) return <Button size="sm" variant="outline" onClick={() => open(val)}><Download size={14}/>{ar ? "فتح المرفق" : "Open attachment"}</Button>;
    if (Array.isArray(val)) return val.join("، ");
    if (typeof val === "boolean") return val ? (ar ? "نشط" : "Active") : (ar ? "موقوف" : "Inactive");
    return String(val ?? "—");
  }
  return <section className="space-y-5" data-testid="institution-submission-detail">
    <div className="flex flex-wrap items-center gap-3"><strong>{t("sub.module.institution_profile")}</strong><span>{t(`sub.status.${s.status as "submitted"}`)}</span></div>
    {s.return_note && <p className="border-s-4 border-warning bg-muted p-3 whitespace-pre-wrap">{s.return_note}</p>}
    <div className="space-y-4">{items.map((item) => { const payload = record(item.payload); const base = record(item.base_values); return <article key={item.id} className="border border-border rounded-md p-4 space-y-3"><header className="flex flex-wrap gap-2"><strong>{TABLE[item.table_name]?.[ar ? 0 : 1] ?? item.table_name}</strong><span className="text-sm text-muted-foreground">{item.action === "insert" ? t("sub.new") : item.action === "deactivate" ? (ar ? "طلب إيقاف" : "Deactivation") : t("acc.edit")}</span></header><table className="oid-table w-full"><thead><tr><th>{ar ? "الحقل" : "Field"}</th><th>{t("sub.before")}</th><th>{t("sub.after")}</th>{item.conflict && <th>{ar ? "حل التعارض" : "Resolve conflict"}</th>}</tr></thead><tbody>{Object.keys(payload).map((key) => <tr key={key}><td>{FIELD[key]?.[ar ? 0 : 1] ?? key}</td><td>{value(key, base[key])}</td><td>{value(key, payload[key])}</td>{item.conflict && <td><select aria-label={`${ar ? "حل التعارض" : "Resolve"} ${key}`} className="h-9 border border-input rounded-md bg-background px-2" value={resolutions[item.id]?.[key] ?? ""} onChange={(e) => setResolutions((r) => ({ ...r, [item.id]: { ...r[item.id], [key]: e.target.value as "current" | "proposed" } }))}><option value="">—</option><option value="current">{t("sub.keepCurrent")}</option><option value="proposed">{t("sub.takeProposed")}</option></select></td>}</tr>)}</tbody></table></article>; })}</div>
    {!readOnly && office && ["submitted", "reviewed"].includes(s.status) && <div className="space-y-3"><label className="grid gap-1 text-sm">{t("sub.returnNote")}<Textarea value={note} onChange={(e) => setNote(e.target.value)}/></label><div className="flex flex-wrap gap-2">{(s.status === "submitted" || isAdmin) && <Button variant="outline" disabled={busy || !note.trim()} onClick={() => run("return")}>{t("sub.return")}</Button>}{s.status === "submitted" && <Button variant="secondary" disabled={busy} onClick={() => run("review")}>{t("sub.markReviewed")}</Button>}{isAdmin && <Button disabled={busy} onClick={() => run("approve")}>{t("sub.approve")}</Button>}</div></div>}
  </section>;
}
