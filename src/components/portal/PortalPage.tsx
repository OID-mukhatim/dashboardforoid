import { ALL_ORGS } from "@/lib/org-registry";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useLang } from "@/lib/lang-context";
import { at } from "@/lib/access/text";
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
import { PortalFrame } from "./PortalFrame";
import { NoAccess } from "./AccessGate";

const TABS = [["home","portal.home"],["profile","portal.profile"],["partnerships","portal.partnerships"],["plan","portal.plan"],["activities","portal.activities"],["reports","portal.reports"],["finance","portal.finance"]] as const;
type Tab = typeof TABS[number][0];
const portalRoute = getRouteApi("/_authenticated/portal");
export function PortalPage() {
  const { lang, dir, setLang } = useLang(); const t = (k: Parameters<typeof at>[1]) => at(lang, k);
  const { profile, user, canReadSection, sectionsReady } = useAuth(); const orgId = profile?.org_id ?? "";
  const search = portalRoute.useSearch();
  const requestedTab = TABS.some(([key]) => key === search.tab) ? search.tab as Tab : "home";
  const [tab, setTab] = useState<Tab>(requestedTab); const qc = useQueryClient(); const navigate = useNavigate();
  useEffect(() => setTab(requestedTab), [requestedTab]);
  const { data: org } = useQuery({ queryKey: ["portal-org", orgId], enabled: !!orgId, queryFn: async () => (await supabase.from("organizations").select("name_ar,name_en").eq("id", orgId).maybeSingle()).data });
  return <PortalFrame current={`portal.${tab}`}><div className="space-y-6">
    {!sectionsReady ? null : !canReadSection(`portal.${tab}`) ? <NoAccess/> : <>
      {tab === "home" && <PortalHome orgId={orgId}/>} {tab === "profile" && <PortalInstitutionProfile orgId={orgId}/>} {tab === "partnerships" && <PortalPartnerships orgId={orgId}/>} {tab === "plan" && <PortalPlan orgId={orgId}/>} {tab === "activities" && <PortalActivities orgId={orgId}/>} {tab === "reports" && <PortalReports orgId={orgId}/>} {tab === "finance" && <PortalFinance orgId={orgId}/>}
    </>}</div></PortalFrame>;
}
