import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { loadPartnerships } from "@/lib/partnerships/partnerships.functions";
import { loadSubmissionData, stageRows, transitionSubmission } from "@/lib/submissions/submissions.functions";
import { dueItems, reviewFlags } from "@/lib/partnerships/engine";
import { issueLabel } from "@/lib/partnerships/ui-text";
import { TABLES, type Dataset, type Row, type TableName } from "@/lib/partnerships/types";
import { RecordTable, fieldTitle } from "@/components/partnerships/RecordTable";
import { EditorDialog } from "@/components/partnerships/EditorDialog";
import { ImportPanel } from "@/components/partnerships/ImportPanel";
import { SubmissionDetail } from "./SubmissionDetail";
import { NotificationBell } from "./NotificationBell";
import { useAuth } from "@/hooks/use-auth";
import { useLang } from "@/lib/lang-context";
import { at } from "@/lib/access/text";
import { Button } from "@/components/ui/button";
import { LogOut, Plus } from "lucide-react";
import { toast } from "sonner";

const TABS: [TableName | "review" | "history", Parameters<typeof at>[1]][] = [["partnerships","portal.partnerships"],["partners","portal.partners"],["partnership_followups","portal.followups"],["partnership_results","portal.results"],["partnership_assessments","portal.assessments"],["review","portal.review"],["history","sub.history"]];

export function PortalPage() {
  const { lang, dir, setLang } = useLang(); const t = (k: Parameters<typeof at>[1]) => at(lang, k);
  const { profile, role, active, user } = useAuth(); const orgId = profile?.org_id ?? "";
  const qc = useQueryClient(); const navigate = useNavigate();
  const loadP = useServerFn(loadPartnerships), loadS = useServerFn(loadSubmissionData), stage = useServerFn(stageRows), transition = useServerFn(transitionSubmission);
  const { data: raw } = useQuery({ queryKey: ["portal-data", user?.id], queryFn: async () => JSON.parse(await loadP()) as Dataset, enabled: active });
  const { data: subs } = useQuery({ queryKey: ["submission-data", user?.id], queryFn: () => loadS(), enabled: active });
  const { data: org } = useQuery({ queryKey: ["portal-org", orgId], enabled: !!orgId, queryFn: async () => (await supabase.from("organizations").select("name_ar,name_en").eq("id", orgId).maybeSingle()).data });
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("partnerships");
  const [edit, setEdit] = useState<{ table: TableName; row: Row | null } | null>(null);
  const [importing, setImporting] = useState(false);
  const open = subs?.submissions.find(s => s.origin === "org" && s.status !== "approved" && (s.status === "draft" || s.status === "returned" || s.status === "submitted" || s.status === "reviewed"));
  const items = subs?.items.filter(i => i.submission_id === open?.id) ?? [];
  const locked = open && (open.status === "submitted" || open.status === "reviewed");
  const pending = useMemo(() => new Map(items.map(i => [i.record_id ?? i.new_id ?? "", i])), [items]);
  const data = useMemo<Dataset | null>(() => {
    if (!raw) return null;
    const d = { ...raw } as Dataset;
    for (const tname of TABLES) {
      const list = [...(d[tname] as Row[])].map(r => pending.has(r.id) && pending.get(r.id)?.table_name === tname ? { ...r, ...(pending.get(r.id)?.payload as object), __pending: true } : r);
      for (const i of items) if (i.action === "insert" && i.table_name === tname) list.push({ ...(i.payload as object), id: i.new_id ?? "", review_flags: [], __pending: true } as Row);
      (d as Record<TableName, Row[]>)[tname] = list;
    }
    return d;
  }, [raw, items, pending]);
  const today = new Date().toISOString().slice(0, 10);
  const due = data ? dueItems(data, today) : [];
  const flagged = data ? (["partnerships","partners","partnership_followups","partnership_results","partnership_assessments"] as TableName[]).flatMap(tn => (data[tn] as Row[]).flatMap(r => reviewFlags(r).map(f => ({ tn, r, f })))) : [];
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ["portal-data"] }), qc.invalidateQueries({ queryKey: ["submission-data"] })]);
  const err = (e: unknown) => toast.error(e instanceof Error && e.message.includes("submission_at_office") ? t("sub.atOffice") : lang === "ar" ? "تعذّر الحفظ" : "Could not save");
  const statusKey = !open ? "sub.noRequest" : open.status === "submitted" ? "sub.status.submitted" : open.status === "reviewed" ? "sub.status.submitted" : open.status === "returned" ? "sub.status.returned" : "sub.status.draft";
  const rows = !data ? [] : tab === "partnerships" || tab === "partners" || TABLES.includes(tab as TableName) ? (data[tab as TableName] as Row[]) : [];
  return <div dir={dir} className="min-h-screen bg-background">
    <header className="header-grad text-white px-4 md:px-8 py-4 flex flex-wrap justify-between items-center gap-3"><div><p className="text-sm text-white/75">{t("nav.portal")}</p><h1 className="text-xl font-bold">{org ? (lang === "ar" ? org.name_ar : org.name_en) : orgId}</h1></div><div className="flex items-center gap-2"><Button size="sm" variant="ghost" className="text-white" onClick={() => setLang(lang === "ar" ? "en" : "ar")}>{lang === "ar" ? "English" : "العربية"}</Button><NotificationBell/><Button size="icon" variant="ghost" className="text-white" aria-label={lang === "ar" ? "خروج" : "Sign out"} onClick={async () => { await supabase.auth.signOut(); qc.clear(); navigate({ to: "/auth" }); }}><LogOut size={18}/></Button></div></header>
    <main className="max-w-7xl mx-auto p-4 md:p-8 space-y-6">
      <section className="grid sm:grid-cols-3 gap-4">{[["portal.active", data?.partnerships.filter(p => ["active","ongoing"].includes(p.status)).length ?? 0],["portal.expiring", due.filter(d => d.kind === "expiry").length],["portal.dueAssessments", due.filter(d => d.kind === "assessment").length]].map(([k,v]) => <div key={k as string} className="border-b-2 border-primary py-3"><p className="text-sm text-muted-foreground">{t(k as Parameters<typeof at>[1])}</p><strong className="text-3xl tabular-nums">{v as number}</strong></div>)}</section>
      <section className="flex flex-wrap items-center gap-3 border-y border-border py-4"><strong>{t("sub.current_request")}:</strong><span>{t(statusKey as Parameters<typeof at>[1])}</span>{open?.return_note && <span className="text-warning whitespace-pre-wrap">{open.return_note}</span>}<span className="text-sm text-muted-foreground">{items.length} {t("sub.items")}</span>{role === "org_manager" && open && !locked && <Button disabled={!items.length} onClick={async () => { try { await transition({ data: { id: open.id, action: "submit", note: "", itemNotes: {}, resolutions: {} } }); await refresh(); toast.success(t("sub.done")); } catch (e) { err(e); } }}>{t("sub.send")}</Button>}</section>
      <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={!!locked} onClick={() => setImporting(v => !v)}>{t("portal.upload")}</Button>{!locked && TABLES.includes(tab as TableName) && <Button onClick={() => setEdit({ table: tab as TableName, row: null })}><Plus size={16}/>{tab === "partnerships" ? t("portal.addPartnership") : t("portal.add")}</Button>}</div>
      {locked && <p role="status" className="text-warning">{t("sub.atOffice")}</p>}
      {importing && !locked && <ImportPanel mode="2027" initialOrg={orgId} lockedOrg/>}
      <nav role="tablist" className="flex gap-1 overflow-x-auto border-b border-border pb-2">{TABS.map(([k,l]) => <Button key={k} role="tab" aria-selected={tab === k} size="sm" variant={tab === k ? "secondary" : "ghost"} onClick={() => setTab(k)}>{t(l)}</Button>)}</nav>
      {data && TABLES.includes(tab as TableName) && <><RecordTable table={tab as TableName} rows={rows} data={data} {...(!locked ? { onEdit: (r: Row) => setEdit({ table: tab as TableName, row: r }) } : {})}/>{rows.some(r => r["__pending"]) && <p className="text-sm text-warning">{t("sub.pendingBadge")}: {rows.filter(r => r["__pending"]).length}</p>}</>}
      {tab === "review" && <ul className="space-y-2">{!flagged.length && <li className="text-muted-foreground">{t("portal.noFlags")}</li>}{flagged.map(({ tn, r, f }, i) => <li key={`${r.id}-${i}`} className="border-b border-border py-2"><strong>{fieldTitle(f.field, lang)}</strong>: {issueLabel(f.issue, lang)} — <span className="text-muted-foreground">{tn.replace("partnership_","")} · {String(r["code"] ?? r["name_ar"] ?? r["project"] ?? "")}</span></li>)}</ul>}
      {tab === "history" && <div className="space-y-6">{(subs?.submissions ?? []).map(s => <details key={s.id} className="border-b border-border pb-3"><summary className="cursor-pointer">{new Date(s.created_at).toLocaleDateString(lang)} · {t(`sub.status.${s.status as "draft"}`)}</summary><SubmissionDetail submission={s} items={subs?.items.filter(i => i.submission_id === s.id) ?? []} readOnly/></details>)}</div>}
      {edit && data && <EditorDialog table={edit.table} row={edit.row} data={data} orgId={orgId} onClose={() => setEdit(null)} onSave={async r => { try { await stage({ data: { orgId, rows: r.map(x => ({ table: x.table, row: Object.fromEntries(Object.entries(x.row).filter(([k]) => k !== "__pending")) })) } }); await refresh(); toast.success(t("sub.done")); } catch (e) { err(e); throw e; } }}/>}
    </main>
  </div>;
}
