import { requireSection } from "@/lib/access/section-middleware";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const listTable = z.enum(["org_licenses", "org_social_links", "org_branches", "org_memberships", "org_accreditations"]);
const profileItem = z.object({
  table: z.enum(["institutions", ...listTable.options]),
  action: z.enum(["insert", "update", "deactivate"]),
  row: z.record(z.string(), z.unknown()),
  reason: z.string().max(2000).optional(),
});

export type InstitutionProfileRow = Record<string, any> & { id: string; org_id?: string };
export type InstitutionProfileData = {
  institutions: InstitutionProfileRow[];
  org_licenses: InstitutionProfileRow[];
  org_social_links: InstitutionProfileRow[];
  org_branches: InstitutionProfileRow[];
  org_memberships: InstitutionProfileRow[];
  org_accreditations: InstitutionProfileRow[];
  partnershipCounts: Record<string, { active: number; total: number }>;
};

function maskPhone(value: unknown) {
  const s = String(value ?? "");
  return s ? `${s.slice(0, 3)}•••••` : null;
}
function maskEmail(value: unknown) {
  const s = String(value ?? "");
  const at = s.indexOf("@");
  return at > 0 ? `${s.slice(0, 2)}••••@${s.slice(at + 1)}` : null;
}

export const loadInstitutionProfileData = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth, requireSection("profiles", "portal.profile", false)])
  .handler(async ({ context }) => {
    const { data: account, error } = await context.supabase
      .from("user_roles")
      .select("role,org_id,is_active,expires_at")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (error || !account?.is_active || (account.expires_at && Date.parse(account.expires_at) <= Date.now())) throw new Error("account_inactive");
    const role = account.role;
    const own = role === "org_manager" || role === "org_entry" ? account.org_id : null;
    const developer = role === "developer";
    const sb = developer
      ? (await import("@/integrations/supabase/client.server")).supabaseAdmin
      : context.supabase;
    const [institutions, licenses, social, branches, memberships, accreditations, partnerships] = await Promise.all([
      sb.from("institutions").select("*"),
      sb.from("org_licenses").select("*").order("created_at"),
      sb.from("org_social_links").select("*").order("created_at"),
      sb.from("org_branches").select("*").order("created_at"),
      sb.from("org_memberships").select("*").order("created_at"),
      sb.from("org_accreditations").select("*").order("created_at"),
      sb.from("partnerships").select("org_id,status").not("org_id", "is", null),
    ]);
    for (const r of [institutions, licenses, social, branches, memberships, accreditations, partnerships]) {
      if (r.error) throw new Error(r.error.message);
    }
    // Developers only work on the test institution, so their privileged read is pinned to it.
    const testOrgs = developer
      ? new Set(((await sb.from("organizations").select("id").eq("is_test", true)).data ?? []).map((o) => o.id as string))
      : null;
    const allowed = (orgId: string | null | undefined) => (own ? orgId === own : testOrgs ? testOrgs.has(String(orgId)) : true);
    const scope = <T extends { id?: string; org_id?: string | null }>(rows: T[] | null) =>
      (rows ?? []).filter((r) => allowed(r.org_id ?? r.id));
    const mask = (row: InstitutionProfileRow): InstitutionProfileRow => ({
      ...row,
      exec_phone: maskPhone(row.exec_phone),
      deputy_phone: maskPhone(row.deputy_phone),
      exec_email: maskEmail(row.exec_email),
      deputy_email: maskEmail(row.deputy_email),
      org_structure_attachment: null,
    });
    const maskList = (row: InstitutionProfileRow): InstitutionProfileRow => ({ ...row, attachment_path: null });
    const partnershipCounts: InstitutionProfileData["partnershipCounts"] = {};
    for (const p of partnerships.data ?? []) {
      if (!allowed(p.org_id)) continue;
      const id = String(p.org_id);
      const current = partnershipCounts[id] ?? { active: 0, total: 0 };
      current.total += 1;
      if (["active", "ongoing"].includes(p.status)) current.active += 1;
      partnershipCounts[id] = current;
    }
    const result: InstitutionProfileData = {
      institutions: scope(institutions.data as InstitutionProfileRow[]).map((r) => developer ? mask(r) : r),
      org_licenses: scope(licenses.data as InstitutionProfileRow[]).map((r) => developer ? maskList(r) : r),
      org_social_links: scope(social.data as InstitutionProfileRow[]),
      org_branches: scope(branches.data as InstitutionProfileRow[]),
      org_memberships: scope(memberships.data as InstitutionProfileRow[]),
      org_accreditations: scope(accreditations.data as InstitutionProfileRow[]).map((r) => developer ? maskList(r) : r),
      partnershipCounts,
    };
    return result;
  });

export const stageInstitutionChanges = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, requireSection("profiles", "portal.profile", true)])
  .inputValidator((d: unknown) => z.object({ orgId: z.string().min(1), rows: z.array(profileItem).min(1).max(50) }).parse(d))
  .handler(async ({ context, data }) => {
    const r = await context.supabase.rpc("stage_institution_profile", { p_org: data.orgId, p_rows: data.rows as never });
    if (r.error) throw new Error(r.error.message);
    return { id: r.data };
  });

export const deleteInstitutionListItem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, requireSection("profiles", null, true)])
  .inputValidator((d: unknown) => z.object({ table: listTable, id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    if (context.claims["role"] === "org_manager" || context.claims["role"] === "org_entry") throw new Error("forbidden");
    const r = await context.supabase.from(data.table).delete().eq("id", data.id);
    if (r.error) throw new Error(r.error.message);
    return { ok: true };
  });

export const signInstitutionAttachment = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth, requireSection("profiles", "portal.profile", false)])
  .inputValidator((d: unknown) => z.object({ path: z.string().min(1).max(1000) }).parse(d))
  .handler(async ({ context, data }) => {
    const r = await context.supabase.storage.from("institution-profile").createSignedUrl(data.path, 60);
    if (r.error) throw new Error(r.error.message);
    return { url: r.data.signedUrl };
  });

export const correctFinanceBudget = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, requireSection("finance", "portal.finance", true)])
  .inputValidator((d: unknown) => z.object({ reportId: z.string().uuid(), value: z.number().finite().nonnegative(), reason: z.string().trim().min(10).max(2000) }).parse(d))
  .handler(async ({ context, data }) => {
    const r = await context.supabase.rpc("correct_fin_report", { p_report: data.reportId, p_value: data.value, p_reason: data.reason });
    if (r.error) throw new Error(r.error.message);
    return { ok: true };
  });
