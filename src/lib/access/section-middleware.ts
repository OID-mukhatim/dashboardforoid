import { createMiddleware } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { type SectionKey, type SectionMap } from "./sections";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

export async function assertSection(sb: SupabaseClient<Database>, office: SectionKey, portal: SectionKey | null = null, entry = false) {
  const { data: permissions, error } = await sb.rpc("my_section_access");
  if (error) throw error;
  const sections = permissions as SectionMap;
  const { data: account } = await sb.from("user_roles").select("role").single();
  // own row is the only non-admin row readable; admins need no section restriction
  if (account?.role === "admin") return;
  const org = account?.role === "org_manager" || account?.role === "org_entry";
  const key = org ? portal : office;
  const access = key ? sections[key] : "hidden";
  if (!access || access === "hidden" || (entry && access !== "entry")) throw new Error("section_access_denied");
}
export function requireSection(office: SectionKey, portal: SectionKey | null = null, entry = false) {
  return createMiddleware({ type: "function" }).middleware([requireSupabaseAuth]).server(async ({ context, next }) => {
    // The permissions RPC validates the active identity in the database.
    const { data: rows, error } = await context.supabase.from("user_roles").select("role").eq("user_id", context.userId).single();
    if (error) throw error;
    if (rows.role !== "admin") {
      const { data, error: accessError } = await context.supabase.rpc("my_section_access");
      if (accessError) throw accessError;
      const key = rows.role === "org_manager" || rows.role === "org_entry" ? portal : office;
      const access = key ? (data as SectionMap)[key] : "hidden";
      if (!access || access === "hidden" || (entry && access !== "entry")) throw new Error("section_access_denied");
    }
    return next();
  });
}