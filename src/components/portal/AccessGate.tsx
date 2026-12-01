import type { ReactNode } from "react";
import { useEffect } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useLang } from "@/lib/lang-context";
import { at } from "@/lib/access/text";
import { PasswordChange } from "./PasswordChange";
export function NoAccess() { const { lang, dir } = useLang(); return <main dir={dir} className="p-10 text-center space-y-3"><h1 className="text-2xl font-bold">{at(lang,"noAccess.title")}</h1><p>{at(lang,"noAccess.body")}</p><Link to="/" className="text-primary underline">{at(lang,"noAccess.home")}</Link></main>; }
/** Signs out inactive accounts, forces first-login password change, and keeps institution users inside the portal. */
export function AccessGate({ children, portal = false }: { children: ReactNode; portal?: boolean }) {
  const { profileReady, active, profile, isOrgUser, user } = useAuth(); const nav = useNavigate(); const qc = useQueryClient();
  useEffect(() => { if (profileReady && user && !active) { void supabase.auth.signOut().then(() => { qc.clear(); nav({ to: "/auth", replace: true }); }); } }, [profileReady, active, user]);
  if (!profileReady || !active) return null;
  if (profile?.must_change_password) return <PasswordChange/>;
  if (portal !== isOrgUser) return <NoAccess/>;
  return <>{children}</>;
}
