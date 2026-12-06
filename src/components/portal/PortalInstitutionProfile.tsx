import { formatDate, formatDateTime } from "@/lib/date-format";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, Download, FilePlus2, Plus, Send, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useLang } from "@/lib/lang-context";
import { ALL_ORGS } from "@/lib/org-registry";
import { at } from "@/lib/access/text";
import { loadInstitutionProfileData, stageInstitutionChanges, deleteInstitutionListItem, signInstitutionAttachment, type InstitutionProfileData, type InstitutionProfileRow } from "@/lib/institutions/institution.functions";
import { loadSubmissionData, transitionSubmission } from "@/lib/submissions/submissions.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ExportMenu } from "@/components/export/ExportMenu";
import { buildInstitutionProfileDoc } from "@/lib/export/reports/institution-profile";
import { toast } from "sonner";
import { formatInstitutionValue } from "@/lib/institutions/presentation";

type ListTable = "org_licenses" | "org_social_links" | "org_branches" | "org_memberships" | "org_accreditations";
type FieldConfig = { key: string; ar: string; en: string; type?: "text" | "number" | "date" | "textarea" | "select"; options?: [string, string, string][] };
type StageRow = { table: "institutions" | ListTable; action: "insert" | "update" | "deactivate"; row: Record<string, unknown>; reason?: string };

const IDENTITY: FieldConfig[] = [
  { key: "official_name_ar", ar: "الاسم الرسمي بالعربية", en: "Official Arabic name" },
  { key: "official_name_en", ar: "الاسم الرسمي بالإنجليزية", en: "Official English name" },
  { key: "founded_on", ar: "تاريخ التأسيس", en: "Foundation date", type: "date" },
  { key: "headquarters_address", ar: "عنوان المقر الرئيسي", en: "Headquarters address" },
  { key: "website", ar: "الموقع الإلكتروني", en: "Website" },
  { key: "fields_of_work_other", ar: "مجال عمل آخر", en: "Other field of work" },
];
const LEADERSHIP: FieldConfig[] = [
  { key: "exec_name_ar", ar: "المدير التنفيذي — الاسم الثلاثي بالعربية", en: "Executive director — full Arabic name" },
  { key: "exec_name_en", ar: "المدير التنفيذي — الاسم الثلاثي بالإنجليزية", en: "Executive director — full English name" },
  { key: "exec_phone", ar: "رقم التواصل الرسمي", en: "Official phone" },
  { key: "exec_email", ar: "البريد الرسمي", en: "Official email" },
  { key: "deputy_name_ar", ar: "نائب المدير — الاسم الثلاثي بالعربية", en: "Deputy — full Arabic name" },
  { key: "deputy_name_en", ar: "نائب المدير — الاسم الثلاثي بالإنجليزية", en: "Deputy — full English name" },
  { key: "deputy_phone", ar: "رقم النائب الرسمي", en: "Deputy official phone" },
  { key: "deputy_email", ar: "بريد النائب الرسمي", en: "Deputy official email" },
];
const CAPACITY: FieldConfig[] = [
  { key: "staff_male", ar: "إجمالي الموظفين — ذكور", en: "Total male staff", type: "number" },
  { key: "staff_female", ar: "إجمالي الموظفين — إناث", en: "Total female staff", type: "number" },
  { key: "hq_staff_male", ar: "موظفو المقر — ذكور", en: "HQ male staff", type: "number" },
  { key: "hq_staff_female", ar: "موظفو المقر — إناث", en: "HQ female staff", type: "number" },
  { key: "operating_budget_3yr", ar: "الميزانية التشغيلية — متوسط آخر 3 سنوات ($)", en: "Operating budget — last 3-year average ($)", type: "number" },
  { key: "branches_summary", ar: "نبذة الفروع والكيانات التابعة", en: "Branches and affiliates summary", type: "textarea" },
  { key: "distinction_area", ar: "مجال التميز", en: "Area of distinction", type: "textarea" },
];
const LIST_FIELDS: Record<ListTable, FieldConfig[]> = {
  org_licenses: [
    { key: "license_number", ar: "رقم الترخيص", en: "License number" }, { key: "issuing_authority", ar: "جهة الإصدار", en: "Issuer" },
    { key: "issued_on", ar: "تاريخ الإصدار", en: "Issued on", type: "date" }, { key: "expires_on", ar: "تاريخ الصلاحية", en: "Expires on", type: "date" },
  ],
  org_social_links: [
    { key: "platform", ar: "المنصة", en: "Platform", type: "select", options: [["facebook","فيسبوك","Facebook"],["x","إكس","X"],["linkedin","لينكدإن","LinkedIn"],["youtube","يوتيوب","YouTube"],["instagram","إنستغرام","Instagram"],["tiktok","تيك توك","TikTok"],["telegram","تيليغرام","Telegram"],["whatsapp","واتساب","WhatsApp"],["other","أخرى","Other"]] },
    { key: "url", ar: "الرابط", en: "URL" },
  ],
  org_branches: [
    { key: "name", ar: "الاسم", en: "Name" },
    { key: "kind", ar: "النوع", en: "Type", type: "select", options: [["branch","فرع","Branch"],["office","مكتب","Office"],["college","كلية","College"],["center","مركز","Center"],["school","مدرسة","School"],["affiliate","كيان تابع","Affiliate"]] },
    { key: "location", ar: "الموقع", en: "Location" }, { key: "staff_count", ar: "عدد الموظفين", en: "Staff count", type: "number" }, { key: "notes", ar: "ملاحظات", en: "Notes" },
  ],
  org_memberships: [
    { key: "name", ar: "الاسم", en: "Name" },
    { key: "kind", ar: "النوع", en: "Type", type: "select", options: [["union","اتحاد","Union"],["council","مجلس","Council"],["network","شبكة","Network"],["other","أخرى","Other"]] },
    { key: "joined_year", ar: "سنة الانضمام", en: "Joined year", type: "number" },
  ],
  org_accreditations: [
    { key: "name", ar: "اسم الاعتماد", en: "Accreditation name" }, { key: "issuing_authority", ar: "الجهة المانحة", en: "Issuer" },
    { key: "issued_on", ar: "تاريخ الإصدار", en: "Issued on", type: "date" }, { key: "expires_on", ar: "تاريخ الصلاحية", en: "Expires on", type: "date" },
  ],
};
const LIST_TITLE: Record<ListTable, [string, string]> = {
  org_licenses: ["التراخيص", "Licenses"], org_social_links: ["روابط التواصل الاجتماعي", "Social links"], org_branches: ["الفروع والكيانات", "Branches and affiliates"],
  org_memberships: ["العضويات", "Memberships"], org_accreditations: ["الاعتمادات", "Accreditations"],
};
const valueChanged = (a: unknown, b: unknown) => JSON.stringify(a ?? null) !== JSON.stringify(b ?? null);

export function PortalInstitutionProfile({ orgId }: { orgId: string }) {
  return <InstitutionProfileView orgId={orgId} portal />;
}

export function InstitutionProfileView({ orgId, portal = false }: { orgId: string; portal?: boolean }) {
  const { lang } = useLang(); const ar = lang === "ar"; const { role, active, isAdmin, user, canEnterSection } = useAuth(); const qc = useQueryClient();
  const load = useServerFn(loadInstitutionProfileData); const stage = useServerFn(stageInstitutionChanges); const remove = useServerFn(deleteInstitutionListItem); const sign = useServerFn(signInstitutionAttachment);
  const loadSubs = useServerFn(loadSubmissionData); const transition = useServerFn(transitionSubmission);
  const { data } = useQuery({ queryKey: ["institution-profile-data", user?.id], queryFn: () => load(), enabled: active });
  const { data: subs } = useQuery({ queryKey: ["submission-data", user?.id], queryFn: () => loadSubs(), enabled: active && portal });
  const profile = data?.institutions.find((r) => r.id === orgId);
  const [draft, setDraft] = useState<Record<string, unknown>>({}); const [structureFile, setStructureFile] = useState<File | null>(null); const [busy, setBusy] = useState(false);
  useEffect(() => { if (profile) setDraft(profile); }, [profile]);
  const request = subs?.submissions.find((s) => s.module === "institution_profile" && s.org_id === orgId && s.status !== "approved");
  const items = useMemo(() => subs?.items.filter((i) => i.submission_id === request?.id) ?? [], [subs, request]);
  const pendingProfile = items.find((i) => i.table_name === "institutions")?.payload as Record<string, unknown> | undefined;
  const locked = request && ["submitted", "reviewed"].includes(request.status);
  const canEdit = portal && canEnterSection("portal.profile") && (role === "org_manager" || role === "org_entry") && !locked;
  const org = ALL_ORGS.find((o) => o.id === orgId);
  const orgName = org ? (ar ? org.nameAr : org.nameEn) : orgId;
  async function refresh() { await Promise.all([qc.invalidateQueries({ queryKey: ["institution-profile-data"] }), qc.invalidateQueries({ queryKey: ["submission-data"] })]); }
  async function run(work: () => Promise<unknown>) { setBusy(true); try { await work(); await refresh(); toast.success(at(lang, "sub.done")); } catch (e) { toast.error(e instanceof Error ? e.message : "error"); throw e; } finally { setBusy(false); } }
  async function upload(file: File, submissionId: string) {
    const path = `${orgId}/${submissionId}/${crypto.randomUUID()}-${file.name.replace(/[\\/]/g, "-")}`;
    const stored = await supabase.storage.from("institution-profile").upload(path, file);
    if (stored.error) throw new Error(stored.error.message);
    const registered = await supabase.from("org_profile_attachments").insert({ org_id: orgId, submission_id: submissionId, file_path: path, file_name: file.name });
    if (registered.error) throw new Error(registered.error.message);
    return path;
  }
  async function stageRows(rows: StageRow[], file?: File | null) {
    const staged = await stage({ data: { orgId, rows: rows as never } });
    if (file) {
      const path = await upload(file, staged.id);
      const first = rows[0];
      if (first) await stage({ data: { orgId, rows: [{ ...first, row: { ...first.row, ...(first.table === "institutions" ? { org_structure_attachment: path } : { attachment_path: path }) } }] as never } });
    }
    return staged.id;
  }
  async function saveProfile() {
    if (!profile) return;
    const row = Object.fromEntries(Object.entries(draft).filter(([key, value]) => key !== "id" && key !== "updated_at" && valueChanged(value, profile[key])));
    if (!Object.keys(row).length && !structureFile) return;
    await run(async () => { await stageRows([{ table: "institutions", action: "update", row }], structureFile); setStructureFile(null); });
  }
  async function openAttachment(path: unknown) {
    if (!path) return;
    try { const signed = await sign({ data: { path: String(path) } }); window.open(signed.url, "_blank", "noopener,noreferrer"); }
    catch (e) { toast.error(e instanceof Error ? e.message : "error"); }
  }
  if (!data || !profile) return <p className="py-12 text-center text-muted-foreground">{ar ? "جارٍ تحميل الاستمارة…" : "Loading profile…"}</p>;
  const staffTotal = Number(draft.staff_total ?? profile.staff_total ?? 0);
  const branchStaff = profile.branch_staff_total;
  const sections: [string, string, FieldConfig[]][] = [
    ["الهوية والبيانات القانونية", "Identity and legal information", IDENTITY],
    ["القيادة والتواصل — الإدارة التنفيذية فقط", "Leadership and contact — executive management only", LEADERSHIP],
    ["القدرات البشرية والتشغيلية", "Human and operational capacity", CAPACITY],
  ];
  return <div className="space-y-7" data-testid="institution-profile-form">
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
      <div><h2 className="text-2xl font-bold">{at(lang, "portal.profile")}</h2><p className="text-sm text-muted-foreground">{orgName} · {ar ? "سجل واحد يحدّث عند الحاجة" : "One living record updated when needed"}</p></div>
      <ExportMenu build={() => buildInstitutionProfileDoc({ data, orgId, orgName })}/>
    </header>
    {portal && <section className="flex flex-wrap items-center gap-3 border-y border-border py-3"><strong>{at(lang, "sub.current_request")}:</strong><span>{request ? at(lang, `sub.status.${request.status as "draft"}`) : at(lang, "sub.noRequest")}</span>{request?.return_note && <span className="text-warning">{request.return_note}</span>}{canEnterSection("portal.profile") && role === "org_manager" && request && !locked && <Button disabled={busy || !items.length} onClick={() => run(() => transition({ data: { id: request.id, action: "submit", note: "", itemNotes: {}, resolutions: {} } }))}><Send size={16}/>{at(lang, "sub.send")}</Button>}</section>}
    {sections.map(([arTitle, enTitle, fields], sectionIndex) => <section className="space-y-4" key={enTitle} data-section={sectionIndex + 1}>
      <h3 className="text-lg font-semibold border-b border-border pb-2">{sectionIndex + 1}. {ar ? arTitle : enTitle}</h3>
      <div className="grid gap-4 md:grid-cols-2">
        {fields.map((field) => <ProfileField key={field.key} field={field} value={draft[field.key]} proposed={pendingProfile?.[field.key]} pending={!!pendingProfile && field.key in pendingProfile} readOnly={!canEdit || busy} onChange={(value) => setDraft((d) => ({ ...d, [field.key]: value }))}/>) }
      </div>
      {sectionIndex === 0 && <>
        <label className="block text-sm font-medium">{ar ? "مجالات العمل" : "Fields of work"}</label>
        <div className="flex flex-wrap gap-4">{([["humanitarian","إنساني","Humanitarian"],["educational","تعليمي","Educational"],["university","جامعي","University"]] as const).map(([value, a, e]) => <label className="flex items-center gap-2 text-sm" key={value}><input type="checkbox" disabled={!canEdit || busy} checked={Array.isArray(draft.fields_of_work) && (draft.fields_of_work as string[]).includes(value)} onChange={(event) => { const current = Array.isArray(draft.fields_of_work) ? draft.fields_of_work as string[] : []; setDraft((d) => ({ ...d, fields_of_work: event.target.checked ? [...current, value] : current.filter((x) => x !== value) })); }}/>{ar ? a : e}</label>)}</div>
      </>}
      {sectionIndex === 2 && <div className="grid gap-4 md:grid-cols-3 border-y border-border py-4 text-sm">
        <p><span className="text-muted-foreground">{ar ? "إجمالي الموظفين" : "Total staff"}</span><br/><strong className="text-xl tabular-nums">{staffTotal}</strong></p>
        <p><span className="text-muted-foreground">{ar ? "موظفو الفروع" : "Branch staff"}</span><br/><strong className="text-xl tabular-nums">{branchStaff ?? "—"}</strong></p>
        <p><span className="text-muted-foreground">{ar ? "آخر تحديث معتمد" : "Last approved update"}</span><br/>{profile.staff_updated_at ? formatDate(String(profile.staff_updated_at)) : "—"}</p>
        <label className="grid gap-1">{ar ? "حالة الهيكل التنظيمي" : "Organization structure status"}<select disabled={!canEdit || busy} className="h-10 border border-input rounded-md bg-background px-2" value={String(draft.org_structure_status ?? "none")} onChange={(e) => setDraft((d) => ({ ...d, org_structure_status: e.target.value }))}><option value="approved_updated">{ar ? "معتمد ومحدّث" : "Approved and updated"}</option><option value="updating">{ar ? "قيد التحديث" : "Updating"}</option><option value="none">{ar ? "غير موجود" : "Not available"}</option></select></label>
        <div className="grid gap-1 text-sm"><span>{ar ? "مرفق الهيكل" : "Structure attachment"}</span><FilePicker file={structureFile} disabled={!canEdit || busy} onChange={setStructureFile}/></div>
        {!!profile.org_structure_attachment && <Button variant="outline" onClick={() => openAttachment(profile.org_structure_attachment)}><Download size={16}/>{ar ? "فتح المرفق المعتمد" : "Open approved attachment"}</Button>}
      </div>}
    </section>)}
    {canEdit && <Button disabled={busy} onClick={saveProfile}><Check size={16}/>{ar ? "حفظ التعديلات كمسودة" : "Save changes to draft"}</Button>}
    <section className="space-y-4"><h3 className="text-lg font-semibold border-b border-border pb-2">4. {ar ? "القدرات الاستراتيجية والتنافسية" : "Strategic and competitive capacity"}</h3><p className="text-sm"><strong>{ar ? "الشراكات الفاعلة / الإجمالي" : "Active / total partnerships"}:</strong> {data.partnershipCounts[orgId]?.active ?? 0} / {data.partnershipCounts[orgId]?.total ?? 0} <span className="text-muted-foreground">({ar ? "محسوب من السجل" : "calculated from the register"})</span></p></section>
    {(["org_licenses", "org_social_links", "org_branches", "org_memberships", "org_accreditations"] as ListTable[]).map((table) => <ListEditor key={table} table={table} rows={(data[table] as InstitutionProfileRow[]).filter((r) => r.org_id === orgId)} items={items.filter((i) => i.table_name === table)} canEdit={!!canEdit} isAdmin={!portal && isAdmin} busy={busy} onStage={(rows, file) => run(() => stageRows(rows, file))} onDelete={(id) => run(() => remove({ data: { table, id } }))} onOpen={openAttachment}/>) }
    {busy && <p role="status" className="text-sm">{ar ? "جارٍ الحفظ…" : "Saving…"}</p>}
  </div>;
}

function FilePicker({ file, disabled = false, onChange }: { file: File | null; disabled?: boolean; onChange: (file: File | null) => void }) {
  const { lang } = useLang(); const ar = lang === "ar"; const input = useRef<HTMLInputElement>(null);
  return <div className="flex flex-wrap items-center gap-2"><input ref={input} className="sr-only" type="file" disabled={disabled} accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx" onChange={(event) => onChange(event.target.files?.[0] ?? null)}/><Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => input.current?.click()}>{ar ? "اختيار ملف" : "Choose file"}</Button><span className="text-xs text-muted-foreground">{file?.name ?? (ar ? "لم يُختر ملف" : "No file chosen")}</span></div>;
}

function ProfileField({ field, value, proposed, pending, readOnly, onChange }: { field: FieldConfig; value: unknown; proposed: unknown; pending: boolean; readOnly: boolean; onChange: (value: unknown) => void }) {
  const { lang } = useLang(); const ar = lang === "ar";
  return <label className={`grid gap-1 text-sm ${field.type === "textarea" ? "md:col-span-2" : ""}`}><span className="flex flex-wrap items-center gap-2">{ar ? field.ar : field.en}{pending && <span className="text-xs text-warning">{at(lang, "sub.pendingBadge")}: {formatInstitutionValue("institutions", field.key, proposed, lang)}</span>}</span>{field.type === "textarea" ? <Textarea readOnly={readOnly} value={String(value ?? "")} onChange={(e) => onChange(e.target.value || null)}/> : field.type === "select" ? <select disabled={readOnly} className="h-10 rounded-md border border-input bg-background px-2" value={String(value ?? "")} onChange={(e) => onChange(e.target.value || null)}><option value="">—</option>{field.options?.map(([v,a,e]) => <option key={v} value={v}>{ar ? a : e}</option>)}</select> : <Input readOnly={readOnly} type={field.type ?? "text"} value={String(value ?? "")} onChange={(e) => onChange(field.type === "number" ? (e.target.value === "" ? null : Number(e.target.value)) : e.target.value || null)}/>}</label>;
}

function ListEditor({ table, rows, items, canEdit, isAdmin, busy, onStage, onDelete, onOpen }: { table: ListTable; rows: InstitutionProfileRow[]; items: { id: string; action: string; record_id: string | null; new_id: string | null; payload: unknown }[]; canEdit: boolean; isAdmin: boolean; busy: boolean; onStage: (rows: StageRow[], file?: File | null) => Promise<void>; onDelete: (id: string) => Promise<void>; onOpen: (path: unknown) => void }) {
  const { lang } = useLang(); const ar = lang === "ar"; const fields = LIST_FIELDS[table]; const [editing, setEditing] = useState<Record<string, unknown> | null>(null); const [file, setFile] = useState<File | null>(null); const [error, setError] = useState("");
  const pending = new Map(items.map((i) => [i.record_id ?? i.new_id ?? "", i]));
  const display = rows.map((row) => { const item = pending.get(row.id); return item ? { ...row, ...(item.payload as object), __pending: true, __action: item.action } : row; });
  for (const item of items) if (item.action === "insert" && item.new_id) display.push({ id: item.new_id, org_id: rows[0]?.org_id, ...(item.payload as object), is_active: true, __pending: true, __action: item.action });
  async function save() {
    if (!editing) return; setError("");
    const action = editing.id ? "update" : "insert";
    const allowed = [...fields.map((field) => field.key), "attachment_path"];
    const row = { ...Object.fromEntries(Object.entries(editing).filter(([key]) => allowed.includes(key))), id: editing.id ?? crypto.randomUUID() };
    try { await onStage([{ table, action, row }], file); setEditing(null); setFile(null); } catch (e) { setError(e instanceof Error ? e.message : "error"); }
  }
  return <section className="space-y-3 border-t border-border pt-5"><header className="flex items-center justify-between gap-3"><h3 className="font-semibold">{ar ? LIST_TITLE[table][0] : LIST_TITLE[table][1]}</h3>{canEdit && <Button size="sm" variant="outline" onClick={() => setEditing({})}><Plus size={16}/>{at(lang, "portal.add")}</Button>}</header>
    <div className="overflow-x-auto"><table className="oid-table w-full"><thead><tr>{fields.map((f) => <th key={f.key}>{ar ? f.ar : f.en}</th>)}<th>{at(lang, "acc.status")}</th><th>{ar ? "المرفق" : "Attachment"}</th>{(canEdit || isAdmin) && <th/>}</tr></thead><tbody>{display.map((row) => <tr key={row.id}>{fields.map((f) => <td key={f.key}>{formatInstitutionValue(table, f.key, row[f.key], lang)}</td>)}<td>{row.__pending ? at(lang, "sub.pendingBadge") : row.is_active === false ? (ar ? "موقوف" : "Inactive") : (ar ? "نشط" : "Active")}{row.__action === "deactivate" && ` · ${ar ? "طلب إيقاف" : "Deactivation requested"}`}</td><td>{row.attachment_path ? <Button variant="ghost" size="sm" onClick={() => onOpen(row.attachment_path)}><Download size={15}/></Button> : "—"}</td>{(canEdit || isAdmin) && <td className="flex gap-1">{canEdit && !row.__pending && <Button size="sm" variant="ghost" onClick={() => setEditing(row)}>{at(lang, "acc.edit")}</Button>}{canEdit && !row.__pending && row.is_active !== false && <Button size="sm" variant="ghost" onClick={() => { const reason = window.prompt(ar ? "سبب إيقاف البند" : "Reason for deactivation"); if (reason?.trim()) onStage([{ table, action: "deactivate", row: { id: row.id }, reason }]).catch(() => {}); }}>{ar ? "إيقاف" : "Deactivate"}</Button>}{isAdmin && <Button size="sm" variant="ghost" aria-label={`${ar ? "حذف" : "Delete"} ${row.id}`} onClick={() => { if (window.confirm(ar ? "حذف البند نهائياً؟" : "Permanently delete this item?")) onDelete(row.id).catch(() => {}); }}><Trash2 size={15}/></Button>}</td>}</tr>)}{!display.length && <tr><td colSpan={fields.length + 3} className="text-muted-foreground">{at(lang, "portal.empty")}</td></tr>}</tbody></table></div>
    {editing && <div className="grid gap-3 md:grid-cols-2 border border-border rounded-md p-4 bg-muted/20">{fields.map((f) => <ProfileField key={f.key} field={f} value={editing[f.key]} proposed={undefined} pending={false} readOnly={false} onChange={(value) => setEditing((d) => ({ ...d, [f.key]: value }))}/>) }{(table === "org_licenses" || table === "org_accreditations") && <div className="grid gap-1 text-sm"><span>{ar ? "مرفق" : "Attachment"}</span><FilePicker file={file} onChange={setFile}/></div>}{error && <p role="alert" className="text-destructive">{error}</p>}<div className="flex gap-2 md:col-span-2"><Button disabled={busy} onClick={save}><FilePlus2 size={16}/>{at(lang, "acc.save")}</Button><Button variant="outline" onClick={() => { setEditing(null); setFile(null); }}>{at(lang, "acc.cancel")}</Button></div></div>}
  </section>;
}
