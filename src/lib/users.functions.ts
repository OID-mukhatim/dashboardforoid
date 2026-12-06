import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ROLES } from "@/lib/access/roles";
import { ACCESS_LEVELS, defaultSections, validateSections, type SectionMap } from "@/lib/access/sections";

const sectionsInput = z.record(z.enum(ACCESS_LEVELS)).optional();
function accountSections(role: typeof ROLES[number], sections?: SectionMap) {
  const value = { ...defaultSections(role), ...sections };
  if (!validateSections(role, value)) throw new Error("section_access_not_allowed");
  return value;
}

const BAN = "876000h";
const profileInput = z.object({
  display_name: z.string().trim().min(1).max(120),
  role: z.enum(ROLES),
  org_id: z.string().trim().min(1).nullable(),
  preferred_lang: z.enum(["ar", "en"]),
  expires_at: z.string().datetime({ offset: true }).nullable(),
}).superRefine((v, ctx) => {
  const orgRole = v.role === "org_manager" || v.role === "org_entry";
  if (orgRole && !v.org_id) ctx.addIssue({ code: "custom", message: "org_required", path: ["org_id"] });
  if (!orgRole && v.org_id) ctx.addIssue({ code: "custom", message: "org_not_allowed", path: ["org_id"] });
  if (v.role === "developer" && !v.expires_at) ctx.addIssue({ code: "custom", message: "expiry_required", path: ["expires_at"] });
});

export const listUsers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { assertAdmin } = await import("@/lib/access/admin.server");
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: users, error } = await supabaseAdmin.auth.admin.listUsers({ perPage: 500 });
    if (error) throw error;
    const { data: profiles } = await supabaseAdmin.from("user_roles").select("*");
    const { data: accessRows, error: accessError } = await context.supabase.from("user_section_access").select("user_id,section_key,access");
    if (accessError) throw accessError;
    const byUser = new Map((profiles ?? []).map((p: any) => [p.user_id, p]));
    return users.users.map((u) => {
      const p: any = byUser.get(u.id) ?? {};
      return {
        id: u.id, email: u.email ?? "", created_at: u.created_at, last_sign_in_at: u.last_sign_in_at ?? null,
        role: (ROLES.find(r => r === p.role) ?? null), org_id: p.org_id ?? null, display_name: p.display_name ?? null,
        is_active: p.is_active ?? false, expires_at: p.expires_at ?? null, preferred_lang: p.preferred_lang ?? "ar",
        sections: Object.fromEntries((accessRows ?? []).filter(a => a.user_id === u.id).map(a => [a.section_key, a.access])) as SectionMap,
      };
    });
  });

export const createUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ email: z.string().trim().email(), profile: profileInput, sections: sectionsInput }).parse(input))
  .handler(async ({ data, context }) => {
    const { assertAdmin, tempPassword } = await import("@/lib/access/admin.server");
    await assertAdmin(context.supabase, context.userId);
    const sections = accountSections(data.profile.role, data.sections as SectionMap | undefined);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const password = tempPassword();
    const { data: created, error } = await supabaseAdmin.auth.admin.createUser({ email: data.email, password, email_confirm: true });
    if (error) throw new Error(error.message);
    if (!created.user) throw new Error("account_creation_failed");
    const { error: rErr } = await context.supabase.from("user_roles").insert({
      user_id: created.user.id, ...data.profile, is_active: true, must_change_password: true, created_by: context.userId,
    });
    if (rErr) { await supabaseAdmin.auth.admin.deleteUser(created.user.id); throw new Error(rErr.message); }
    const access = await context.supabase.rpc("save_user_sections", { p_user: created.user.id, p_sections: sections as never });
    if (access.error) { await supabaseAdmin.auth.admin.updateUserById(created.user.id, { ban_duration: BAN }); await context.supabase.from("user_roles").update({ is_active: false }).eq("user_id", created.user.id); throw access.error; }
    return { id: created.user.id, password };
  });

export const updateUserProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ userId: z.string().uuid(), profile: profileInput, sections: sectionsInput }).parse(input))
  .handler(async ({ data, context }) => {
    const { assertAdmin } = await import("@/lib/access/admin.server");
    await assertAdmin(context.supabase, context.userId);
    if (data.userId === context.userId && (data.profile.role !== "admin" || data.profile.expires_at)) throw new Error("self_lockout");
    const sections = accountSections(data.profile.role, data.sections as SectionMap | undefined);
    // written with the admin's own session so database rules and the change log apply
    const { error } = await context.supabase.from("user_roles").update(data.profile).eq("user_id", data.userId);
    if (error) throw new Error(error.message);
    const access = await context.supabase.rpc("save_user_sections", { p_user: data.userId, p_sections: sections as never });
    if (access.error) throw access.error;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const expired = data.profile.expires_at && new Date(data.profile.expires_at) <= new Date();
    const { data: row } = await supabaseAdmin.from("user_roles").select("is_active").eq("user_id", data.userId).maybeSingle();
    await supabaseAdmin.auth.admin.updateUserById(data.userId, { ban_duration: expired || !row?.is_active ? BAN : "none" });
    return { ok: true };
  });

export const setUserActive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ userId: z.string().uuid(), active: z.boolean() }).parse(input))
  .handler(async ({ data, context }) => {
    const { assertAdmin } = await import("@/lib/access/admin.server");
    await assertAdmin(context.supabase, context.userId);
    if (data.userId === context.userId) throw new Error("self_lockout");
    const { error } = await context.supabase.from("user_roles").update({ is_active: data.active }).eq("user_id", data.userId);
    if (error) throw new Error(error.message);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error: bErr } = await supabaseAdmin.auth.admin.updateUserById(data.userId, { ban_duration: data.active ? "none" : BAN });
    if (bErr) throw new Error(bErr.message);
    return { ok: true };
  });

export const resetUserPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ userId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { assertAdmin, tempPassword } = await import("@/lib/access/admin.server");
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const password = tempPassword();
    const { error } = await supabaseAdmin.auth.admin.updateUserById(data.userId, { password });
    if (error) throw new Error(error.message);
    await context.supabase.from("user_roles").update({ must_change_password: true }).eq("user_id", data.userId);
    return { password };
  });
