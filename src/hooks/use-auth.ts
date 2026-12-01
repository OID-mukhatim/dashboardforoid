import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { User } from "@supabase/supabase-js";
import { isOrgRole, isProfileActive, type AppRole, type Profile } from "@/lib/access/roles";

export type { AppRole } from "@/lib/access/roles";

export function useAuth() {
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

  const hasRole = (r: AppRole) => role === r;
  const isAdmin = role === "admin";
  const isStaff = role === "staff";
  const isDeveloper = role === "developer";
  const isViewer = role === "viewer";
  const isOrgUser = isOrgRole(role);
  const isEditor = isAdmin || isStaff || isDeveloper;
  const profileReady = !loading && (!user || profileQuery.isSuccess || profileQuery.isError);

  return { user, loading, roles, role, profile, active, profileReady, hasRole, isAdmin, isStaff, isDeveloper, isViewer, isOrgUser, isEditor };
}
