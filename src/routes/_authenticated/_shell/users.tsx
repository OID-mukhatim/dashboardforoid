import { formatDate, formatDateTime } from "@/lib/date-format";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listUsers, createUser, updateUserProfile, setUserActive, resetUserPassword } from "@/lib/users.functions";
import { useAuth } from "@/hooks/use-auth";
import { ROLES, ROLE_LABELS, isOrgRole, accountStatus, type AppRole } from "@/lib/access/roles";
import { at } from "@/lib/access/text";
import { useLang } from "@/lib/lang-context";
import { loadOrganizations } from "@/lib/orgs.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Plus, Pencil, KeyRound, Ban, CheckCircle, Copy, ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { SectionAccessEditor } from "@/components/portal/SectionAccessEditor";
import { defaultSections, type SectionMap } from "@/lib/access/sections";

export const Route = createFileRoute("/_authenticated/_shell/users")({
  head: () => ({ meta: [
    { title: "إدارة المستخدمين | OID" }, { name: "description", content: "حسابات مكتب الإشراف والتطوير المؤسسي وصلاحيات بوابة المؤسسات." },
    { property: "og:title", content: "إدارة المستخدمين | OID" }, { property: "og:description", content: "إدارة الحسابات والأدوار وتواريخ الانتهاء." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }), component: UsersPage,
});

type Account = Awaited<ReturnType<typeof listUsers>>[number];
type Form = { display_name: string; email: string; role: AppRole; org_id: string; preferred_lang: "ar" | "en"; expires_at: string; sections: SectionMap };
const blank: Form = { display_name: "", email: "", role: "viewer", org_id: "", preferred_lang: "ar", expires_at: "", sections: defaultSections("viewer") };
const selectClass = "h-10 rounded-md border border-input bg-background px-3 text-sm";

function UsersPage() {
  const { isAdmin, user, profileReady } = useAuth();
  const { lang, dir } = useLang(); const t = (k: Parameters<typeof at>[1]) => at(lang, k);
  const qc = useQueryClient(); const list = useServerFn(listUsers), create = useServerFn(createUser), update = useServerFn(updateUserProfile), active = useServerFn(setUserActive), reset = useServerFn(resetUserPassword);
  const { data: users = [], error } = useQuery({ queryKey: ["admin-users"], queryFn: () => list(), enabled: isAdmin });
  const { data: orgs = [] } = useQuery({ queryKey: ["account-orgs"], queryFn: () => loadOrganizations(), enabled: isAdmin });
  const [roleFilter, setRoleFilter] = useState(""); const [orgFilter, setOrgFilter] = useState("");
  const [form, setForm] = useState<Form | null>(null); const [target, setTarget] = useState<Account | null>(null);
  const [password, setPassword] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const orgName = (id: string | null) => { const o = orgs.find(o => o.id === id); return o ? (lang === "ar" ? o.name_ar : o.name_en) : "—"; };
  const run = async (fn: () => Promise<unknown>) => { setBusy(true); try { await fn(); await qc.invalidateQueries({ queryKey: ["admin-users"] }); await qc.invalidateQueries({ queryKey: ["my-roles"] }); } catch (e) { toast.error(e instanceof Error && e.message.includes("self_lockout") ? t("acc.selfLock") : lang === "ar" ? "تعذّر حفظ التغيير" : "Could not save change"); } finally { setBusy(false); } };
  if (!profileReady) return null;
  if (!isAdmin) return <div dir={dir} className="p-6"><h1>{t("noAccess.title")}</h1><Link to="/">{t("noAccess.home")}</Link></div>;
  return <main dir={dir} className="mx-auto max-w-7xl p-4 md:p-8 space-y-6">
    <div className="flex flex-wrap justify-between gap-4"><div><Link to="/dashboard" className="text-primary text-sm inline-flex gap-1 items-center"><ArrowRight size={14}/>{t("acc.back")}</Link><h1 className="text-2xl font-bold mt-2">{t("acc.title")}</h1></div><Button onClick={() => { setTarget(null); setForm({ ...blank }); }}><Plus size={16}/>{t("acc.new")}</Button></div>
    <div className="flex flex-wrap gap-3"><label className="flex items-center gap-2 text-sm">{t("acc.role")}<select className={selectClass} value={roleFilter} onChange={e => setRoleFilter(e.target.value)}><option value="">{t("acc.all")}</option>{ROLES.map(r => <option key={r} value={r}>{ROLE_LABELS[r][lang]}</option>)}</select></label><label className="flex items-center gap-2 text-sm">{t("acc.org")}<select className={selectClass} value={orgFilter} onChange={e => setOrgFilter(e.target.value)}><option value="">{t("acc.all")}</option>{orgs.map(o => <option key={o.id} value={o.id}>{orgName(o.id)}</option>)}</select></label></div>
    {error && <p className="text-destructive">{lang === "ar" ? "تعذّر تحميل الحسابات" : "Could not load accounts"}</p>}
    <div className="overflow-x-auto"><table className="oid-table min-w-[1000px] w-full"><thead><tr>{["acc.name","acc.email","acc.role","acc.org","acc.status","acc.expires","acc.lastLogin"].map(k => <th key={k}>{t(k as Parameters<typeof at>[1])}</th>)}<th/></tr></thead><tbody>{users.filter(u => (!roleFilter || u.role === roleFilter) && (!orgFilter || u.org_id === orgFilter)).map(u => <tr key={u.id}><td>{u.display_name ?? "—"}</td><td dir="ltr">{u.email}</td><td>{u.role ? ROLE_LABELS[u.role][lang] : "—"}</td><td>{orgName(u.org_id)}</td><td>{t(`acc.${accountStatus(u)}`)}</td><td>{u.expires_at ? formatDate(u.expires_at) : "—"}</td><td>{u.last_sign_in_at ? formatDateTime(u.last_sign_in_at, lang) : t("acc.never")}</td><td><div className="flex gap-1"><Button size="icon" variant="ghost" title={t("acc.edit")} aria-label={t("acc.edit")} disabled={busy} onClick={() => { setTarget(u); setForm({ display_name: u.display_name ?? "", email: u.email, role: u.role ?? "viewer", org_id: u.org_id ?? "", preferred_lang: u.preferred_lang === "en" ? "en" : "ar", expires_at: u.expires_at?.slice(0,16) ?? "", sections: { ...defaultSections(u.role ?? "viewer"), ...u.sections } }); }}><Pencil size={16}/></Button><Button size="icon" variant="ghost" title={t("acc.resetPwd")} aria-label={t("acc.resetPwd")} disabled={busy} onClick={() => { if (confirm(`${t("acc.resetPwd")} — ${u.email}?`)) void run(async () => { const r = await reset({ data: { userId: u.id } }); setPassword(r.password); }); }}><KeyRound size={16}/></Button><Button size="icon" variant="ghost" title={u.is_active ? t("acc.disable") : t("acc.enable")} aria-label={u.is_active ? t("acc.disable") : t("acc.enable")} disabled={busy || u.id === user?.id} onClick={() => void run(() => active({ data: { userId: u.id, active: !u.is_active } }))}>{u.is_active ? <Ban size={16}/> : <CheckCircle size={16}/>}</Button></div></td></tr>)}</tbody></table></div>
    <Dialog open={!!form} onOpenChange={o => { if (!o) setForm(null); }}><DialogContent dir={dir} className="max-h-[90vh] overflow-y-auto sm:max-w-3xl"><DialogHeader><DialogTitle>{target ? t("acc.edit") : t("acc.new")}</DialogTitle></DialogHeader>{form && <form className="space-y-4" onSubmit={e => { e.preventDefault(); void run(async () => { const profile = { display_name: form.display_name, role: form.role, org_id: isOrgRole(form.role) ? form.org_id : null, preferred_lang: form.preferred_lang, expires_at: form.expires_at ? new Date(form.expires_at).toISOString() : null }; if (target) await update({ data: { userId: target.id, profile, sections: form.sections } }); else { const r = await create({ data: { email: form.email, profile, sections: form.sections } }); setPassword(r.password); } setForm(null); }); }}>
      <label className="block text-sm space-y-1">{t("acc.name")}<Input required value={form.display_name} onChange={e => setForm({ ...form, display_name: e.target.value })}/></label><label className="block text-sm space-y-1">{t("acc.email")}<Input type="email" dir="ltr" required disabled={!!target} value={form.email} onChange={e => setForm({ ...form, email: e.target.value })}/></label>
      <label className="block text-sm space-y-1">{t("acc.role")}<select className={`${selectClass} w-full`} value={form.role} onChange={e => { const role = e.target.value as AppRole; setForm({ ...form, role, org_id: "", sections: defaultSections(role) }); }}>{ROLES.map(r => <option key={r} value={r}>{ROLE_LABELS[r][lang]}</option>)}</select></label>
      {isOrgRole(form.role) && <label className="block text-sm space-y-1">{t("acc.org")}<select className={`${selectClass} w-full`} required value={form.org_id} onChange={e => setForm({ ...form, org_id: e.target.value })}><option value="">—</option>{orgs.filter(o => o.status === "active").map(o => <option key={o.id} value={o.id}>{orgName(o.id)}</option>)}</select></label>}
      <label className="block text-sm space-y-1">{t("acc.lang")}<select className={`${selectClass} w-full`} value={form.preferred_lang} onChange={e => setForm({ ...form, preferred_lang: e.target.value as "ar" | "en" })}><option value="ar">العربية</option><option value="en">English</option></select></label>
      <label className="block text-sm space-y-1">{t("acc.expires")}<Input type="datetime-local" dir="ltr" required={form.role === "developer"} value={form.expires_at} onChange={e => setForm({ ...form, expires_at: e.target.value })}/></label>
      <SectionAccessEditor role={form.role} value={form.sections} onChange={sections => setForm({ ...form, sections })}/>
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setForm(null)}>{t("acc.cancel")}</Button><Button disabled={busy}>{target ? t("acc.save") : t("acc.create")}</Button></div>
    </form>}</DialogContent></Dialog>
    <Dialog open={!!password} onOpenChange={o => { if (!o) setPassword(null); }}><DialogContent dir={dir}><DialogHeader><DialogTitle>{t("acc.resetPwd")}</DialogTitle></DialogHeader><p>{t("acc.tempPwd")}</p><Input dir="ltr" readOnly value={password ?? ""}/><div className="flex justify-end gap-2"><Button variant="outline" onClick={async () => { await navigator.clipboard.writeText(password ?? ""); toast.success(t("acc.copied")); }}><Copy size={16}/>{t("acc.copy")}</Button><Button onClick={() => setPassword(null)}>{t("acc.close")}</Button></div></DialogContent></Dialog>
  </main>;
}
