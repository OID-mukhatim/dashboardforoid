import { createFileRoute, Link, useNavigate, Outlet, useLocation } from "@tanstack/react-router";
import { OrgsGate } from "@/lib/use-organizations";
import { useState, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Target, Handshake, Home, FileText, Radar as RadarIcon, Landmark, TrendingUp, Building, Rocket, Upload, Download, FileBarChart, LogOut, Shield, Building2, Languages, ListChecks } from "lucide-react";
import { useLang } from "@/lib/lang-context";
import type { Lang } from "@/lib/i18n";
import { generateExecutiveReport } from "@/lib/oid-report-generator";
import { computeProfileFromLive, type InstitutionProfile } from "@/lib/oid-composite";
import { ORGS, GAP_AXES, type OrgId } from "@/lib/oid-data";
import { useDashboardSnapshotQuery, getLiveGapValue } from "./sections/_shared";
import { ScrollText, Building as BuildingIcon } from "lucide-react";
import { InstitutionProfileDrawer } from "@/components/oid/InstitutionProfileDrawer";
import { useLiveTimeline } from "@/lib/timeline-live";
import { useTaskRequest } from "@/lib/tasks-store";
import { useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { loadSectionOrder, saveSectionOrder } from "@/lib/dashboard.functions";
import { AccessGate, NoAccess } from "@/components/portal/AccessGate";
import { NotificationBell } from "@/components/portal/NotificationBell";
import { canSeeSection, canSeeSubmissions } from "@/lib/access/roles";
import { at } from "@/lib/access/text";
import type { ReactNode } from "react";
import { PortalFrame } from "@/components/portal/PortalFrame";
import { InstitutionOfficeSection } from "@/components/portal/InstitutionOfficeSection";

const isFinancePath = (p: string) => p === "/finance" || p.startsWith("/finance/");

export const Route = createFileRoute("/_authenticated/_shell")({
  component: Shell,
});

type SectionId =
  | "dashboard" | "kpis" | "reports" | "activities" | "gaps" | "governance"
  | "financial" | "finance" | "partnerships" | "profiles" | "initiatives" | "office" | "upload" | "terminology" | "audit" | "organizations" | "users";
type FinanceSectionId = "finance/reports" | "finance/audit" | "finance/advisor";

type NavItem = { id: SectionId | FinanceSectionId; label: string; icon: any; adminOnly?: boolean };

const buildNav = (t: (p: string) => string): { group: string; items: NavItem[] }[] => [
  { group: t("nav.groupLeadership"), items: [
    { id: "dashboard", label: t("nav.dashboard"), icon: Home },
    { id: "kpis", label: t("nav.kpis"), icon: Target },
    { id: "reports", label: t("nav.reports"), icon: FileText },
    { id: "activities", label: t("nav.activities"), icon: ListChecks },
  ]},
  { group: t("nav.groupAssessment"), items: [
    { id: "gaps", label: t("nav.gaps"), icon: RadarIcon },
    { id: "governance", label: t("nav.governance"), icon: Landmark },
    { id: "finance", label: t("nav.financial"), icon: TrendingUp },
    { id: "partnerships", label: t("nav.partnerships"), icon: Handshake },
  ]},
  { group: t("nav.groupOrgs"), items: [
    { id: "profiles", label: t("nav.profiles"), icon: Building },
    { id: "initiatives", label: t("nav.initiatives"), icon: Rocket },
    { id: "office", label: t("nav.office"), icon: Building2 },
  ]},
  { group: t("nav.groupTools"), items: [
    { id: "users", label: t("header.users"), icon: Shield, adminOnly: true },
    { id: "upload", label: t("nav.upload"), icon: Upload },
    { id: "terminology", label: t("nav.terminology"), icon: Languages, adminOnly: true },
    { id: "audit", label: t("nav.audit"), icon: ScrollText, adminOnly: true },
    { id: "organizations", label: t("nav.organizations"), icon: BuildingIcon, adminOnly: true },
  ]},
];

export function Shell({ children }: { children?: ReactNode } = {}) {
  const { dir } = useLang();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const financePage = isFinancePath(pathname);
  const section = (financePage ? "finance" : pathname.split("/")[1] || "dashboard") as SectionId | FinanceSectionId;
  const go = (s: SectionId | FinanceSectionId) => navigate({ to: `/${s}` as "/dashboard" });
  useLiveTimeline();
  const { pending } = useTaskRequest();
  useEffect(() => { if (pending && section !== "office") navigate({ to: "/office" }); }, [pending]);
  const { role, isOrgUser, canReadSection, sectionsReady } = useAuth();
  const sectionId = pathname.split("/")[1] || "dashboard";
  const accessKey = pathname.startsWith("/finance/advisor") ? "finance/advisor" : pathname.startsWith("/finance/audit") ? "finance/audit" : financePage ? "finance" : sectionId;
  const allowed = sectionsReady && canReadSection(accessKey);
  if (isOrgUser) return <AccessGate portal><PortalFrame current={accessKey}>{allowed ? children ?? <InstitutionOfficeSection section={accessKey}/> : <NoAccess/>}</PortalFrame></AccessGate>;
  return (
    <AccessGate>
    <OrgsGate>
      <div className={`min-h-screen bg-background flex flex-col ${section === "partnerships" ? "partnership-workspace" : ""}`} dir={dir}>
        <Header onNavigate={go} />
        <div className="flex flex-1">
          <Sidebar current={section} onChange={go} />
          <main className={`flex-1 min-w-0 overflow-x-hidden ${financePage ? "p-3 md:p-6" : "p-6"}`}>
            {allowed ? children ?? <Outlet /> : sectionsReady ? <NoAccess /> : null}
          </main>
        </div>
        <InstitutionProfileDrawer />
      </div>
    </OrgsGate>
    </AccessGate>
  );
}

/* ========================= Language toggle ========================= */
function LanguageToggle() {
  const { lang, setLang } = useLang();
  return (
    <div className="flex items-center gap-1 p-0.5 rounded-lg bg-white/10 border border-white/20">
      {(["ar", "en"] as Lang[]).map((l) => (
        <button
          key={l}
          onClick={() => setLang(l)}
          className={`px-2.5 py-1 rounded-md text-xs transition ${
            lang === l ? "bg-white text-primary font-bold" : "text-white/70 hover:text-white"
          }`}
        >
          {l === "ar" ? "عربي" : "English"}
        </button>
      ))}
    </div>
  );
}

/* ============================== Header ============================== */
function Header({ onNavigate }: { onNavigate: (s: SectionId) => void }) {
  const { isAdmin } = useAuth();
  const { t } = useLang();
  const navigate = useNavigate();
  const financePage = isFinancePath(useLocation().pathname);
  // بروفايلات حيّة من Supabase (نفس مصدر لوحة القيادة) لتقرير مطابق تماماً.
  const { data: snap } = useDashboardSnapshotQuery();
  const liveProfiles = useMemo(() => {
    const out = {} as Record<OrgId, InstitutionProfile>;
    for (const o of ORGS) {
      const m = snap?.matrix?.[o.id];
      const k = snap?.kpi?.[o.id];
      out[o.id] = computeProfileFromLive(o.id, {
        gapAvg: m?.gapAvg ?? null,
        govScore: m?.govScore ?? null,
        kpiScorePct: k?.weightedAvgPct ?? null,
        finScore: m?.finScore ?? null,
      });
    }
    return out;
  }, [snap]);
  // قيم محاور الفجوات الحية لكل مؤسسة (لمصفوفة النضج في التقرير)
  const liveGaps = useMemo(() => {
    const out = {} as Record<OrgId, (number | null)[]>;
    for (const o of ORGS) out[o.id] = GAP_AXES.map((ax) => getLiveGapValue(snap, o.id, ax));
    return out;
  }, [snap]);
  async function signOut() {
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <header className="header-grad text-white shadow-lg">
      <div className={`flex items-center justify-between px-6 py-4 ${financePage?'max-md:flex-wrap max-md:gap-3 max-md:px-3':''}`}>
        <div>
          <h1 className="text-xl font-bold tracking-tight">{t("header.office")}</h1>
          <p className="text-lg text-white/80 font-serif mt-0.5">{t("header.officeEn")}</p>
        </div>
        <div className={`flex items-center gap-3 ${financePage?'max-md:flex-wrap max-md:gap-2 max-md:max-w-full':''}`}>
          <LanguageToggle />
          {isAdmin && (
            <Link to="/users" className="p-2 rounded-lg hover:bg-white/15 transition" title={t("header.users")}>
              <Shield size={18} />
            </Link>
          )}
          <span className="text-xs px-2 py-1 rounded-md bg-white/15 border border-white/20">v1.0 — 2026</span>
          <IconBtn icon={Download} label={t("header.exportPDF")} onClick={() => window.print()} />
          <button
            onClick={() => generateExecutiveReport("Q2", 2026, liveProfiles, liveGaps)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white/15 hover:bg-white/25 text-white text-xs font-medium transition"
            title={t("header.execReport")}
          >
            <FileBarChart size={16} />
            <span>{t("header.execReport")}</span>
          </button>
          <NotificationBell />
          <button onClick={signOut} className="p-2 rounded-lg hover:bg-white/15 transition" title={t("header.signOut")}>
            <LogOut size={18} />
          </button>
        </div>
      </div>
    </header>
  );
}
function IconBtn({ icon: Icon, label, badge, onClick }: any) {
  return (
    <button onClick={onClick} className="relative p-2 rounded-lg hover:bg-white/15 transition" title={label}>
      <Icon size={18} />
      {badge ? <span className="absolute -top-0.5 -left-0.5 text-[10px] bg-danger text-white rounded-full w-4 h-4 flex items-center justify-center font-bold">{badge}</span> : null}
    </button>
  );
}

/* ============================== Sidebar ============================== */
// Layout = array of groups (by index in buildNav), each an ordered list of section ids.
// Persisted as flat array with group markers: ["@0","dashboard",...,"@1",...]
type Layout = string[][];
const defaultLayout = (): Layout => buildNav((x) => x).map((g) => g.items.map((i) => i.id));
// Sections removed from the sidebar; saved orders still contain them.
const LEGACY_LAYOUT_IDS = new Set(["financial", "finance/reports", "finance/audit", "finance/advisor"]);
const serialize = (l: Layout) => l.flatMap((ids, gi) => [`@${gi}`, ...ids]);
function parseLayout(saved: string[] | null): Layout {
  const def = defaultLayout();
  const all = def.flat();
  if (!saved || saved.length === 0) return def;
  saved = saved
    .map((s) => (s === "quarterly" ? "activities" : s))
    .filter((s) => !LEGACY_LAYOUT_IDS.has(s));
  const out: Layout = def.map(() => []);
  if (saved.some((s) => s.startsWith("@"))) {
    let gi = -1;
    for (const s of saved) {
      // A marker for a group that no longer exists is ignored: the previous group stays.
      if (s.startsWith("@")) { const n = Number(s.slice(1)); if (n >= 0 && n < out.length) gi = n; continue; }
      if (gi >= 0 && all.includes(s) && !out.flat().includes(s)) out[gi].push(s);
    }
  } else {
    def.forEach((ids, gi) => { out[gi] = [...ids].sort((a, b) => (saved.indexOf(a) + 1 || 999) - (saved.indexOf(b) + 1 || 999)); });
  }
  const placed = out.flat();
  def.forEach((ids, gi) => ids.forEach((id) => { if (!placed.includes(id)) out[gi].push(id); }));
  return out;
}

function Sidebar({ current, onChange }: { current: SectionId | FinanceSectionId; onChange: (s: SectionId | FinanceSectionId)=>void }) {
  const { t, isRTL } = useLang();
  const { isAdmin, role, canReadSection } = useAuth();
  const { lang } = useLang();
  const nav = buildNav(t);
  const itemsById = new Map(nav.flatMap((g) => g.items).map((i) => [i.id as string, i]));
  const [layout, setLayout] = useState<Layout>(defaultLayout);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [dragOverGroup, setDragOverGroup] = useState<number | null>(null);
  const loadFn = useServerFn(loadSectionOrder);
  const saveFn = useServerFn(saveSectionOrder);

  useEffect(() => {
    if (!isAdmin) { setLayout(defaultLayout()); return; }
    loadFn().then((saved) => setLayout(parseLayout(saved))).catch(() => {});
  }, [isAdmin]);

  const reset = () => { setDraggingId(null); setDragOverId(null); setDragOverGroup(null); };

  const moveTo = (gi: number, targetId: string | null) => {
    const from = draggingId;
    reset();
    if (!isAdmin || !from || from === targetId) return;
    const next = layout.map((ids) => ids.filter((x) => x !== from));
    if (targetId) {
      const pos = next[gi].indexOf(targetId);
      const sameGroupDown = layout[gi].indexOf(from) !== -1 && layout[gi].indexOf(from) < layout[gi].indexOf(targetId);
      next[gi].splice(pos + (sameGroupDown ? 1 : 0), 0, from);
    } else next[gi].push(from);
    setLayout(next);
    saveFn({ data: { sections: serialize(next) } }).catch(() => toast.error("Error"));
  };

  return (
    <aside className={`w-[248px] shrink-0 text-white ${current === "finance" ? "hidden md:block" : ""}`} style={{ background: "var(--sidebar-bg)" }}>
      <div className="p-4 space-y-5">
        {nav.map((g, gi) => {
          const items = (layout[gi] ?? []).map((id) => itemsById.get(id)).filter((it):it is NavItem => !!it && canReadSection(it.id));
          if (!items.length) return null;
          const groupOver = dragOverGroup === gi && !dragOverId;
          return (
          <div
            key={g.group}
            onDragOver={(e) => { if (!isAdmin || !draggingId) return; e.preventDefault(); setDragOverGroup(gi); }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragOverGroup(null); }}
            onDrop={(e) => { e.preventDefault(); moveTo(gi, null); }}
            className="rounded-md"
            style={groupOver ? { outline: "1px dashed #a8d5b5", background: "rgba(168,213,181,0.06)" } : undefined}
          >
            <div className="text-[11px] uppercase tracking-wider text-white/50 mb-2 px-2">{g.group}</div>
            <nav className="space-y-1 min-h-[8px]">
              {items.map((it) => {
                const active = current === it.id;
                const isDragging = draggingId === it.id;
                const isOver = dragOverId === it.id && draggingId !== it.id;
                return (
                  <button
                    key={it.id}
                    draggable={isAdmin}
                    onDragStart={(e) => { if (!isAdmin) return; e.dataTransfer.effectAllowed = "move"; setDraggingId(it.id); }}
                    onDragOver={(e) => { if (!isAdmin || !draggingId) return; e.preventDefault(); e.stopPropagation(); setDragOverGroup(gi); if (it.id !== draggingId) setDragOverId(it.id); }}
                    onDragLeave={() => setDragOverId((x) => (x === it.id ? null : x))}
                    onDrop={(e) => { e.preventDefault(); e.stopPropagation(); moveTo(gi, it.id); }}
                    onDragEnd={reset}
                    onClick={() => onChange(it.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2 rounded-md text-sm transition select-none ${isRTL ? "text-right" : "text-left"} ${
                      active ? "text-white font-medium" : "text-white/75 hover:bg-white/5"
                    } ${isAdmin ? "cursor-grab active:cursor-grabbing" : ""}`}
                    style={{
                      ...(active ? { background: "var(--sidebar-active)", ...(isRTL ? { borderRight: "3px solid #a8d5b5" } : { borderLeft: "3px solid #a8d5b5" }) } : isOver ? { background: "rgba(168,213,181,0.15)" } : {}),
                      borderTop: isOver ? "2px solid #a8d5b5" : "2px solid transparent",
                      opacity: isDragging ? 0.4 : 1,
                    }}
                  >
                    {isAdmin && <span className="text-white/25 text-xs shrink-0" aria-hidden>⠿</span>}
                    <it.icon size={16} />
                    <span className="flex-1">{it.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        );})}
        {canReadSection("submissions") && <button onClick={() => onChange("submissions" as SectionId)} className={`w-full flex items-center gap-3 px-3 py-2 rounded-md text-sm ${current === ("submissions" as SectionId) ? "text-white font-medium bg-white/10" : "text-white/75 hover:bg-white/5"}`}><ListChecks size={16}/><span>{at(lang, "nav.submissions")}</span></button>}
      </div>
    </aside>
  );
}
