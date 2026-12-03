import { ALL_ORGS } from "@/lib/org-registry";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useLang } from "@/lib/lang-context";
import { at } from "@/lib/access/text";
import { generatePerfReminders } from "@/lib/perf/documents.functions";
import { NotificationBell } from "./NotificationBell";
import { PortalPartnerships } from "./PortalPartnerships";
import { PortalHome } from "./PortalHome";
import { PortalPlan } from "./PortalPlan";
import { PortalActivities } from "./PortalActivities";
import { PortalReports } from "./PortalReports";
import { PortalFinance } from "./PortalFinance";
import { PortalInstitutionProfile } from "./PortalInstitutionProfile";
import { Button } from "@/components/ui/button";
import { LogOut } from "lucide-react";

const TABS = [["home","portal.home"],["profile","portal.profile"],["partnerships","portal.partnerships"],["plan","portal.plan"],["activities","portal.activities"],["reports","portal.reports"],["finance","portal.finance"]] as const;
type Tab = typeof TABS[number][0];
export function PortalPage() {
  const { lang, dir, setLang } = useLang(); const t = (k: Parameters<typeof at>[1]) => at(lang, k);
  const { profile, active, user } = useAuth(); const orgId = profile?.org_id ?? "";
  const [tab, setTab] = useState<Tab>("home"); const qc = useQueryClient(); const navigate = useNavigate(); const remind = useServerFn(generatePerfReminders);
  const { data: org } = useQuery({ queryKey: ["portal-org", orgId], enabled: !!orgId, queryFn: async () => (await supabase.from("organizations").select("name_ar,name_en").eq("id", orgId).maybeSingle()).data });
  useQuery({ queryKey: ["perf-reminders", user?.id], queryFn: () => remind({ data: {} }), enabled: active && !!orgId, staleTime: 60 * 60 * 1000 });
  return <div dir={dir} className="min-h-screen bg-background"><header className="header-grad text-primary-foreground px-4 md:px-8 py-4 flex flex-wrap justify-between items-center gap-3"><div><p className="text-sm opacity-75">{t("nav.portal")}</p><h1 className="text-xl font-bold">{org ? (lang === "ar" ? org.name_ar : org.name_en) : (() => { const o = ALL_ORGS.find(x => x.id === orgId); return o ? (lang === "ar" ? o.nameAr : o.nameEn) : ""; })()}</h1></div><div className="flex items-center gap-2"><Button size="sm" variant="ghost" onClick={() => setLang(lang === "ar" ? "en" : "ar")}>{lang === "ar" ? "English" : "العربية"}</Button><NotificationBell/><Button size="icon" variant="ghost" aria-label={lang === "ar" ? "خروج" : "Sign out"} onClick={async () => { await supabase.auth.signOut(); qc.clear(); navigate({ to: "/auth" }); }}><LogOut size={18}/></Button></div></header>
    <main className="max-w-7xl mx-auto p-4 md:p-8 space-y-6"><nav role="tablist" aria-label={t("nav.portal")} className="flex gap-1 overflow-x-auto border-b border-border pb-2">{TABS.map(([key,label]) => <Button key={key} role="tab" aria-selected={tab === key} variant={tab === key ? "secondary" : "ghost"} onClick={() => setTab(key)}>{t(label)}</Button>)}</nav>
      {tab === "home" && <PortalHome orgId={orgId}/>} {tab === "profile" && <PortalInstitutionProfile orgId={orgId}/>} {tab === "partnerships" && <PortalPartnerships orgId={orgId}/>} {tab === "plan" && <PortalPlan orgId={orgId}/>} {tab === "activities" && <PortalActivities orgId={orgId}/>} {tab === "reports" && <PortalReports orgId={orgId}/>} {tab === "finance" && <PortalFinance orgId={orgId}/>}
    </main></div>;
}
