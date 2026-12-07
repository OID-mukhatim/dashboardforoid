import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { buildLiveAlerts, reportAlertItems } from "./alerts-core";

export const loadAlerts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ lang: z.enum(["ar", "en"]) }).parse(data))
  .handler(async ({ data, context }) => {
    await (await import("./org-registry.server")).loadOrgRegistry(context.supabase);
    const { readDashboardSnapshot } = await import("./dashboard-snapshot.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [snapshot, institutions, accreditations, gaps, plans, reports, years] = await Promise.all([
      readDashboardSnapshot(context.supabase),
      supabaseAdmin.from("institutions").select("id, name_ar, name_en, license_expiry"),
      supabaseAdmin.from("org_accreditations").select("id,org_id,name,expires_on").eq("is_active", true),
      context.supabase.from("gap_scores").select("org_id, domain_index, domain_name, score, period, updated_at"),
      context.supabase.from("perf_plans").select("id, org_id, plan_year, fiscal_type"),
      context.supabase.from("perf_reports").select("plan_id, period, status, approved_at, snapshot"),
      context.supabase.from("org_active_years").select("org_id, active_year"),
    ]);
    if (institutions.error) throw institutions.error;
    if (accreditations.error) throw accreditations.error;
    if (gaps.error) throw gaps.error;
    const { data: role, error: roleError } = await context.supabase.from("user_roles").select("role,org_id,is_active,expires_at").eq("user_id",context.userId).single();
    if(roleError || !role.is_active || (role.expires_at && Date.parse(role.expires_at)<=Date.now())) throw new Error("account_inactive");
    const ownOrg = ["org_manager","org_entry"].includes(role.role) ? role.org_id : null;
    // Institution users receive their scoped stored reminders; every live alert below is office-internal.
    if (ownOrg || role.role === "developer") return [];
    const { activeOrgIds } = await import("./org-registry");
    const active = new Set(ownOrg ? [ownOrg] : activeOrgIds());
    const { reportAlerts } = await import("./reports/integration");
    const { ORGS } = await import("./org-registry");
    const {data: ownOrganization} = ownOrg ? await context.supabase.from("organizations").select("id,name_ar,name_en,fiscal_type").eq("id",ownOrg).single() : {data:null};
    const alertOrgs = ownOrganization ? [{id:ownOrganization.id,nameAr:ownOrganization.name_ar,nameEn:ownOrganization.name_en}] : ORGS;
    const names = new Map(alertOrgs.map((o) => [o.id, data.lang === "ar" ? o.nameAr : o.nameEn]));
    const extra = reportAlertItems(reportAlerts({
      plans: plans.data ?? [], reports: (reports.data ?? []) as never, activeOrgIds: [...active], now: new Date(),
      activeYears: Object.fromEntries((years.data ?? []).map((r) => [r.org_id, r.active_year])),
    }), names, data.lang);
    const { readPartnerships } = await import("./partnerships/data.server");
    const { partnershipAlerts } = await import("./partnerships/report");
    const partnershipItems = partnershipAlerts(await readPartnerships(context.supabase), new Date().toISOString().slice(0,10), data.lang);
    const {readFinance}=await import('./finance/data.server');
    const {financeAlerts}=await import('./finance/alerts');
    const {ORG_FISCAL_YEAR}=await import('./org-registry');
    const finance = ownOrg ? await (async()=>{
      const r=await context.supabase.rpc("my_finance_alert_source");if(r.error)throw r.error;
      return {reports:r.data as unknown as import("./finance/types").SavedReport[],activeYears:Object.fromEntries((years.data??[]).map(r=>[r.org_id,r.active_year]))};
    })() : await readFinance(context.supabase);
    const financeItems = financeAlerts(finance.reports,alertOrgs,finance.activeYears,ownOrganization ? {[ownOrganization.id]:ownOrganization.fiscal_type} : ORG_FISCAL_YEAR,new Date().toISOString().slice(0,10),data.lang);
    return [...buildLiveAlerts((institutions.data ?? []).filter((r) => active.has(r.id)), (gaps.data ?? []).filter((g) => active.has(g.org_id)), snapshot.matrix, data.lang, new Date().toISOString().slice(0, 10), (accreditations.data ?? []).filter((a) => active.has(a.org_id))), ...extra, ...partnershipItems,
      ...financeItems.filter((a) => !ownOrg || !a.id.startsWith("finance-overdue-"))].filter(a=>active.has(a.org_id));
  });