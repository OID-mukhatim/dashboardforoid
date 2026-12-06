import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { User } from "@supabase/supabase-js";
import { isOrgRole, isProfileActive, type AppRole, type Profile } from "@/lib/access/roles";
import { useLocation } from "@tanstack/react-router";
import { effectiveSection, pathSection, type SectionMap } from "@/lib/access/sections";

export type { AppRole } from "@/lib/access/roles";

export function useAuth() {
  const location = useLocation();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      setUser(session?.user ?? null);
    });
    supabase.auth.getUser().then(({ data }) => {
      setUser(data.user ?? null);
      setLoading(false);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const profileQuery = useQuery({
    queryKey: ["my-roles", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<Profile | null> => {
      const { data, error } = await supabase
        .from("user_roles")
        .select("role, org_id, is_active, expires_at, must_change_password, display_name, preferred_lang")
        .eq("user_id", user?.id ?? "")
        .maybeSingle();
      if (error) throw error;
      return (data as Profile | null) ?? null;
    },
  });
  const profile = profileQuery.data ?? null;
  const active = isProfileActive(profile);
  const role: AppRole | null = active ? profile?.role ?? null : null;
  const roles: AppRole[] = role ? [role] : [];
  const sectionsQuery = useQuery({
    queryKey: ["my-sections", user?.id], enabled: !!user && active,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("my_section_access");
      if (error) throw error;
      return data as SectionMap;
    },
  });
  const sectionAccess = (key: string) => effectiveSection(role, sectionsQuery.data ?? {}, key);
  const canReadSection = (key: string) => sectionAccess(key) !== "hidden";
  const canEnterSection = (key: string) => sectionAccess(key) === "entry";

  const hasRole = (r: AppRole) => role === r;
  const isAdmin = role === "admin";
  const isStaff = role === "staff";
  const isDeveloper = role === "developer";
  const isViewer = role === "viewer";
  const isOrgUser = isOrgRole(role);
  const currentKey = pathSection(location.pathname, location.searchStr, isOrgUser);
  const isEditor = (isAdmin || isStaff || isDeveloper) && (!currentKey || canEnterSection(currentKey));
  const profileReady = !loading && (!user || profileQuery.isSuccess || profileQuery.isError);

  return { user, loading, roles, role, profile, active, profileReady, hasRole, isAdmin, isStaff, isDeveloper, isViewer, isOrgUser, isEditor, sectionAccess, canReadSection, canEnterSection, sectionsReady: isAdmin || sectionsQuery.isSuccess };
}
