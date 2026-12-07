import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const id = z.string().uuid();
const documentType = z.enum(["kpi_goals", "kpi_matrix", "quarterly_report", "annual_report", "fin_report"]);

export const submitPerfDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ module: documentType, recordId: id }).parse(d))
  .handler(async ({ data, context }) => {
    const r = await context.supabase.rpc("submit_perf_document", { p_module: data.module, p_record: data.recordId });
    if (r.error) throw new Error(r.error.message);
    return { id: r.data };
  });

export const approvePerfDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id, snapshot: z.record(z.string(), z.unknown()).optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const r = await context.supabase.rpc("approve_perf_document", { p_id: data.id, p_snapshot: (data.snapshot ?? null) as never });
    if (r.error) throw new Error(r.error.message);
    return { id: r.data };
  });

export const approveWholePerfPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ planId: id }).parse(d))
  .handler(async ({ data, context }) => {
    const r = await context.supabase.rpc("admin_approve_perf_plan", { p_plan: data.planId });
    if (r.error) throw new Error(r.error.message);
    return { ok: true };
  });

export const requestPerfCorrection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ reportId: id, reason: z.string().trim().min(10).max(2000) }).parse(d))
  .handler(async ({ data, context }) => {
    const r = await context.supabase.rpc("request_perf_correction", { p_report: data.reportId, p_reason: data.reason });
    if (r.error) throw new Error(r.error.message);
    return { id: r.data };
  });

export const resolvePerfCorrection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id, decision: z.enum(["corrected", "reopened", "rejected"]), note: z.string().trim().min(1).max(2000) }).parse(d))
  .handler(async ({ data, context }) => {
    const r = await context.supabase.rpc("resolve_correction_request", { p_id: data.id, p_decision: data.decision, p_note: data.note });
    if (r.error) throw new Error(r.error.message);
    return { ok: true };
  });

export const loadReviewerChanges = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id }).parse(d))
  .handler(async ({ data, context }) => {
    const r = await context.supabase.rpc("submission_reviewer_changes", { p_id: data.id });
    if (r.error) throw new Error(r.error.message);
    const {readActorNames}=await import("../actor-names.server");
    const names=await readActorNames((r.data??[]).map(c=>c.changed_by));
    return (r.data??[]).map(c=>({...c,changed_by_name:names[c.changed_by]??c.changed_by_name}));
  });

export const generatePerfReminders = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ today: z.string().date().optional() }).optional().parse(d))
  .handler(async ({ data, context }) => {
    const { data: account } = await context.supabase.from("user_roles").select("role,is_active,expires_at").eq("user_id", context.userId).maybeSingle();
    if (!account?.is_active || (account.expires_at && Date.parse(account.expires_at) <= Date.now())) throw new Error("account_inactive");
    // A specific date is an administrator test tool; routine page-entry reminders run through the server only.
    if (data?.today && account.role !== "admin") throw new Error("forbidden");
    const db = data?.today ? context.supabase : (await import("@/integrations/supabase/client.server")).supabaseAdmin;
    const r = await db.rpc("generate_perf_reminders", { ...(data?.today ? { p_today: data.today } : {}) });
    if (r.error) throw new Error(r.error.message);
    const phase3 = await db.rpc("generate_phase3_reminders", { ...(data?.today ? { p_today: data.today } : {}) });
    if (phase3.error) throw new Error(phase3.error.message);
    const phase4 = await db.rpc("generate_phase4_reminders", { ...(data?.today ? { p_today: data.today } : {}) });
    if (phase4.error) throw new Error(phase4.error.message);
    return { generated: (r.data ?? 0) + (phase3.data ?? 0) + (phase4.data ?? 0) };
  });
