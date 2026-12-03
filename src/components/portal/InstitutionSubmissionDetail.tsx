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
import { formatInstitutionValue, institutionFieldLabel } from "@/lib/institutions/presentation";

type Item = { id: string; table_name: string; action: string; payload: unknown; base_values: unknown; record_id: string | null; new_id: string | null; conflict: boolean };
const record = (value: unknown) => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const TABLE: Record<string, [string, string]> = { institutions: ["الاستمارة الرئيسية", "Main profile"], org_licenses: ["ترخيص", "License"], org_social_links: ["رابط اجتماعي", "Social link"], org_branches: ["فرع أو كيان", "Branch or affiliate"], org_memberships: ["عضوية", "Membership"], org_accreditations: ["اعتماد", "Accreditation"] };

export function InstitutionSubmissionDetail({ submission: s, items, readOnly = false }: { submission: Submission; items: Item[]; readOnly?: boolean }) {
  const { lang } = useLang(); const ar = lang === "ar"; const t = (k: Parameters<typeof at>[1]) => at(lang, k); const { role, isAdmin } = useAuth(); const office = role === "admin" || role === "staff" || role === "developer";
  const [note, setNote] = useState(""); const [busy, setBusy] = useState(false); const [resolutions, setResolutions] = useState<Record<string, Record<string, "current" | "proposed">>>({}); const qc = useQueryClient(); const transition = useServerFn(transitionSubmission); const sign = useServerFn(signInstitutionAttachment);
  async function run(action: "submit" | "review" | "return" | "approve") { setBusy(true); try { await transition({ data: { id: s.id, action, note, itemNotes: {}, resolutions } }); await qc.invalidateQueries({ queryKey: ["submission-data"] }); toast.success(t("sub.done")); } catch (e) { toast.error(e instanceof Error ? e.message : "error"); } finally { setBusy(false); } }
  async function open(path: string) { try { const r = await sign({ data: { path } }); window.open(r.url, "_blank", "noopener,noreferrer"); } catch (e) { toast.error(e instanceof Error ? e.message : "error"); } }
  function value(table: string, key: string, val: unknown) {
    if ((key === "attachment_path" || key === "org_structure_attachment") && typeof val === "string" && val) return <Button size="sm" variant="outline" onClick={() => open(val)}><Download size={14}/>{ar ? "فتح المرفق" : "Open attachment"}</Button>;
    return formatInstitutionValue(table, key, val, lang);
  }
  return <section className="space-y-5" data-testid="institution-submission-detail">
    <div className="flex flex-wrap items-center gap-3"><strong>{t("sub.module.institution_profile")}</strong><span>{t(`sub.status.${s.status as "submitted"}`)}</span></div>
    {s.return_note && <p className="border-s-4 border-warning bg-muted p-3 whitespace-pre-wrap">{s.return_note}</p>}
    <div className="space-y-4">{items.map((item) => { const payload = record(item.payload); const base = record(item.base_values); return <article key={item.id} className="border border-border rounded-md p-4 space-y-3"><header className="flex flex-wrap gap-2"><strong>{TABLE[item.table_name]?.[ar ? 0 : 1] ?? item.table_name}</strong><span className="text-sm text-muted-foreground">{item.action === "insert" ? t("sub.new") : item.action === "deactivate" ? (ar ? "طلب إيقاف" : "Deactivation") : t("acc.edit")}</span></header><table className="oid-table w-full"><thead><tr><th>{ar ? "الحقل" : "Field"}</th><th>{t("sub.before")}</th><th>{t("sub.after")}</th>{item.conflict && <th>{ar ? "حل التعارض" : "Resolve conflict"}</th>}</tr></thead><tbody>{Object.keys(payload).filter((key) => !["id", "org_id"].includes(key) && (item.action === "insert" || JSON.stringify(payload[key] ?? null) !== JSON.stringify(base[key] ?? null))).map((key) => <tr key={key}><td>{institutionFieldLabel(key, lang)}</td><td>{value(item.table_name, key, base[key])}</td><td>{value(item.table_name, key, payload[key])}</td>{item.conflict && <td><select aria-label={`${ar ? "حل التعارض" : "Resolve"} ${key}`} className="h-9 border border-input rounded-md bg-background px-2" value={resolutions[item.id]?.[key] ?? ""} onChange={(e) => setResolutions((r) => ({ ...r, [item.id]: { ...r[item.id], [key]: e.target.value as "current" | "proposed" } }))}><option value="">—</option><option value="current">{t("sub.keepCurrent")}</option><option value="proposed">{t("sub.takeProposed")}</option></select></td>}</tr>)}</tbody></table></article>; })}</div>
    {!readOnly && office && ["submitted", "reviewed"].includes(s.status) && <div className="space-y-3"><label className="grid gap-1 text-sm">{t("sub.returnNote")}<Textarea value={note} onChange={(e) => setNote(e.target.value)}/></label><div className="flex flex-wrap gap-2">{(s.status === "submitted" || isAdmin) && <Button variant="outline" disabled={busy || !note.trim()} onClick={() => run("return")}>{t("sub.return")}</Button>}{s.status === "submitted" && <Button variant="secondary" disabled={busy} onClick={() => run("review")}>{t("sub.markReviewed")}</Button>}{isAdmin && <Button disabled={busy} onClick={() => run("approve")}>{t("sub.approve")}</Button>}</div></div>}
  </section>;
}
