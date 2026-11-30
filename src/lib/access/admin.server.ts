import { isProfileActive } from "./roles";

/** Throws unless the caller is an active, unexpired admin. */
export async function assertAdmin(supabase: any, userId: string) {
  const { data, error } = await supabase
    .from("user_roles").select("role, is_active, expires_at").eq("user_id", userId).maybeSingle();
  if (error || !data || data.role !== "admin" || !isProfileActive(data)) throw new Error("Forbidden: admin role required");
}

/** Readable one-time password: 14 chars from an unambiguous alphabet. */
export function tempPassword(): string {
  const a = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = new Uint32Array(14);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => a[b % a.length]).join("") + "!7";
}
