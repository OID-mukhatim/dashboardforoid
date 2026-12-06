import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { type SectionMap } from "./sections";

const officeSections = z.enum(["dashboard", "gaps", "governance", "finance", "finance/advisor", "finance/audit", "partnerships", "profiles", "initiatives", "office", "kpis", "activities", "reports"]);
/** Separate owner-scoped approved read path; never widens office-table RLS. */
export const loadInstitutionOfficeSection = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ section: officeSections }).parse(input))
  .handler(async ({ context, data }) => {
    const { data: account, error } = await context.supabase.from("user_roles").select("role,org_id,is_active,expires_at").eq("user_id", context.userId).single();
    if (error || !account.org_id || !account.is_active || (account.expires_at && Date.parse(account.expires_at) <= Date.now()) || !["org_manager", "org_entry"].includes(account.role)) throw new Error("forbidden");
    const { data: access, error: accessError } = await context.supabase.rpc("my_section_access");
    if (accessError || (access as SectionMap)[data.section] !== "read") throw new Error("section_access_denied");
    const { supabaseAdmin: sb } = await import("@/integrations/supabase/client.server");
    const org = account.org_id;
    let records: Record<string, unknown>[] = [];
    if (data.section === "governance") {
      const result = await sb.from("governance_policies").select("policy_id,status,note,updated_at").eq("org_id", org);
      if (result.error) throw result.error; records = result.data;
    } else if (data.section === "gaps") {
      const result = await sb.from("gap_scores").select("domain_name,score,period,note,updated_at").eq("org_id", org);
      if (result.error) throw result.error; records = result.data;
    } else if (data.section === "partnerships") {
      const result = await sb.from("partnerships").select("code,status,start_date,end_date,partner_id").eq("org_id", org);
      if (result.error) throw result.error; records = result.data;
    } else if (["finance", "dashboard"].includes(data.section)) {
      const result = await sb.from("fin_reports").select("fiscal_year,quarter,status,annual_budget,approved_at").eq("org_id", org).eq("status", "approved");
      if (result.error) throw result.error; records = result.data;
    } else if (["kpis", "activities", "reports"].includes(data.section)) {
      const plans = await sb.from("perf_plans").select("id,plan_year,status").eq("org_id", org).eq("status", "matrix_approved");
      if (plans.error) throw plans.error;
      if (data.section === "kpis") records = plans.data;
      else if (plans.data.length) {
        const result = await sb.from("perf_reports").select("period,approved_at,snapshot").in("plan_id", plans.data.map(p => p.id)).eq("status", "approved");
        if (result.error) throw result.error;
        records = result.data.map(r => ({ period: r.period, approved_at: r.approved_at, snapshot: r.snapshot }));
      }
    } else if (data.section === "profiles") {
      const result = await sb.from("institutions").select("official_name_ar,official_name_en,staff_total,headquarters_address,website,updated_at").eq("id", org);
      if (result.error) throw result.error; records = result.data;
    } else if (data.section === "initiatives") {
      const result = await sb.from("initiatives").select("title,domain,status,priority,timeline").contains("org_ids", [org]).eq("status", "approved");
      if (result.error) throw result.error; records = result.data;
    }
    // Sections with no institution-owned approved source return no data rather than office-wide records.
    return JSON.stringify(records);
  });