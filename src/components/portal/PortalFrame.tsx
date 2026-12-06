import type { ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { useLang } from "@/lib/lang-context";
import { supabase } from "@/integrations/supabase/client";
import { SECTION_KEYS, SECTION_LABELS } from "@/lib/access/sections";
import { Button } from "@/components/ui/button";
import { NotificationBell } from "./NotificationBell";
import { LogOut } from "lucide-react";

export function PortalFrame({ children, current = "portal.home" }: { children: ReactNode; current?: string }) {
  const { lang, dir, setLang } = useLang(); const { profile, canReadSection, sectionsReady } = useAuth();
  const orgId = profile?.org_id ?? ""; const navigate = useNavigate(); const qc = useQueryClient();
  const { data: org } = useQuery({ queryKey: ["portal-org", orgId], enabled: !!orgId, queryFn: async () => (await supabase.from("organizations").select("name_ar,name_en").eq("id", orgId).maybeSingle()).data });
  return <div dir={dir} className="min-h-screen bg-background">
    <header className="header-grad text-primary-foreground px-4 md:px-8 py-4 flex flex-wrap justify-between items-center gap-3"><div><p className="text-sm opacity-75">{lang === "ar" ? "بوابة المؤسسة" : "Institution portal"}</p><h1 className="text-xl font-bold">{org ? lang === "ar" ? org.name_ar : org.name_en : ""}</h1></div><div className="flex items-center gap-2"><Button size="sm" variant="ghost" onClick={() => setLang(lang === "ar" ? "en" : "ar")}>{lang === "ar" ? "English" : "العربية"}</Button><NotificationBell/><Button size="icon" variant="ghost" aria-label={lang === "ar" ? "خروج" : "Sign out"} onClick={async () => { await supabase.auth.signOut(); qc.clear(); await navigate({ to: "/auth" }); }}><LogOut size={18}/></Button></div></header>
    <div className="flex flex-col md:flex-row">
      <nav aria-label={lang === "ar" ? "أقسام البوابة" : "Portal sections"} className="flex md:block md:w-60 shrink-0 overflow-x-auto border-e border-b border-border p-3 space-y-1">
        {sectionsReady && SECTION_KEYS.filter(key => canReadSection(key)).map(key => {
          const cls = `block whitespace-nowrap px-3 py-2 text-sm rounded-md ${key === current ? "bg-secondary font-semibold" : "text-muted-foreground"}`;
          if (key.startsWith("portal.")) return <Link key={key} className={cls} to="/portal" search={{ tab: key.slice(7) as "home" }}>{SECTION_LABELS[key][lang]}</Link>;
          if (key === "notifications") return <Link key={key} className={cls} to="/notifications" search={{ page: 1 }}>{SECTION_LABELS[key][lang]}</Link>;
          return <Link key={key} className={cls} to={`/${key}` as "/governance"}>{SECTION_LABELS[key][lang]}</Link>;
        })}
      </nav>
      <main className="min-w-0 flex-1 max-w-7xl mx-auto w-full p-4 md:p-8">{children}</main>
    </div>
  </div>;
}