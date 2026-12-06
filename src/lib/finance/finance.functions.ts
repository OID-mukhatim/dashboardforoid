import { requireSection } from "@/lib/access/section-middleware";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { financeSchema } from "./schema";
import { snapshot, reportData } from "./engine";
export const loadFinance = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth, requireSection("finance", "portal.finance", false)])
  .handler(async ({ context }) => {
    const { readFinance } = await import("./data.server");
    return JSON.stringify(await readFinance(context.supabase));
  });
export const saveFinance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, requireSection("finance", "portal.finance", true)])
  .inputValidator((d: unknown) =>
    z.object({ report: financeSchema, revision: z.string().nullable() }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const report={...data.report,
      lines:data.report.lines.map((row,i,rows)=>({...row,seq:rows.slice(0,i+1).filter(r=>r.section===row.section).length})),
      cash:data.report.cash.map((row,i)=>({...row,seq:i+1})),
      receivables:data.report.receivables.map((row,i)=>({...row,seq:i+1})),
      payables:data.report.payables.map((row,i)=>({...row,seq:i+1})),
      notes:data.report.notes.map((row,i)=>({...row,seq:i+1})),
    };
    const r = await context.supabase.rpc("save_fin_report", {
      p_data: report as never,
      p_revision: data.revision as string,
    });
    if (r.error) throw new Error(r.error.message);
    return { id: r.data };
  });
export const transitionFinance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, requireSection("finance", "portal.finance", true)])
  .inputValidator((d: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        approve: z.boolean(),
        revision: z.string(),
        reason: z.string().max(2000).nullable(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { readFinance, cleanFinance } = await import("./data.server");
    const all = await readFinance(context.supabase),
      report = all.reports.find((r) => r.id === data.id);
    if (!report) throw new Error("report_missing");
    if (report.updated_at !== data.revision) throw new Error("stale_report");
    const frozen = data.approve
      ? snapshot(
          cleanFinance(report),
          all.reports
            .filter((r) => r.org_id === report.org_id && r.fiscal_year === report.fiscal_year)
            .map(reportData),
        )
      : null;
    const r = await context.supabase.rpc("transition_fin_report", {
      p_id: data.id,
      p_approve: data.approve,
      p_revision: data.revision,
      p_snapshot: frozen as never,
      p_reason: data.reason as string,
    });
    if (r.error) throw new Error(r.error.message);
    return { ok: true };
  });
export const archiveAdvisor = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, requireSection("finance/advisor", null, true)])
  .inputValidator((d: unknown) =>
    z.object({ archived: z.boolean(), reason: z.string().max(2000).nullable() }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const r = await context.supabase.rpc("set_fin_advisor_archive", {
      p_archived: data.archived,
      p_reason: data.reason as string,
    });
    if (r.error) throw new Error(r.error.message);
    return { ok: true };
  });
const importInput = z.object({
  uploadId: z.string().uuid(),
  year: z.number().int().min(2000).max(2100).optional(),
  decisions: z.record(z.string(), z.string()).default({}),
});
async function preview(
  context: {
    supabase: import("@supabase/supabase-js").SupabaseClient<
      import("@/integrations/supabase/types").Database
    >;
    userId: string;
  },
  data: z.infer<typeof importInput>,
) {
  const { assertEditor } = await import("../uploads.functions");
  const { data: importAccount } = await context.supabase.from("user_roles").select("role").eq("user_id", context.userId).maybeSingle();
  if (importAccount?.role === "org_manager" || importAccount?.role === "org_entry") throw new Error("organization_import_forbidden");
  await assertEditor(context, ["admin", "staff", "developer"]);
  const { readFinance } = await import("./data.server");
  const all = await readFinance(context.supabase);
  const u = await context.supabase.from("uploads").select("*").eq("id", data.uploadId).single();
  if (u.error || u.data.data_type !== "التقرير المالي الربعي") throw new Error("invalid_upload");
  const file = await context.supabase.storage.from("uploads").download(u.data.file_path);
  if (file.error || !file.data) throw new Error("file_unavailable");
  if (file.data.size > 10 * 1024 * 1024) throw new Error("file_too_large");
  const { parseFinance, partnerSuggestions } = await import("./parser");
  const p = parseFinance(new Uint8Array(await file.data.arrayBuffer()), data.year);
  const { ORG_FISCAL_YEAR } = await import("../org-registry");
  p.data.fiscal_type = ORG_FISCAL_YEAR[p.data.org_id] ?? "calendar";
  const approvedQ1 = all.reports.find((r) => r.org_id === p.data.org_id && r.fiscal_year === p.data.fiscal_year && r.quarter === "Q1" && r.status === "approved");
  if (p.data.quarter !== "Q1" && approvedQ1?.annual_budget !== null && approvedQ1) {
    if (p.data.annual_budget !== approvedQ1.annual_budget) p.warnings.push("annual_budget_q1_locked");
    p.data.annual_budget = approvedQ1.annual_budget;
  }
  const candidates = partnerSuggestions(p.data, all.partners);
  for (const candidate of candidates) {
    const choice = data.decisions[candidate.key];
    if (choice === undefined) continue;
    if (choice && !all.partners.some((p) => p.id === choice)) throw new Error("invalid_partner");
    const [section, seq] = candidate.key.split(":");
    const rows =
      section === "revenue"
        ? p.data.lines.filter((l) => l.section === "revenue")
        : p.data.receivables;
    const row = rows.find((r) => r.seq === Number(seq));
    if (row) row.partner_id = choice || null;
  }
  const report = all.reports.find(
    (r) =>
      r.org_id === p.data.org_id &&
      r.fiscal_year === p.data.fiscal_year &&
      r.quarter === p.data.quarter,
  );
  if (report?.status === "approved") p.errors.push("approved_report");
  const valid = financeSchema.safeParse(p.data);
  if (!valid.success)
    p.errors.push(...valid.error.issues.map((i) => `invalid_field:${i.path.join(".")}`));
  return {
    ...p,
    candidates: candidates.filter((c) => data.decisions[c.key] === undefined),
    revision: report?.updated_at ?? null,
    source_upload_id: u.data.id,
  };
}
export const previewFinanceImport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, requireSection("finance", "portal.finance", true)])
  .inputValidator((d: unknown) => importInput.parse(d))
  .handler(async ({ context, data }) => JSON.stringify(await preview(context, data)));
export const commitFinanceImport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, requireSection("finance", "portal.finance", true)])
  .inputValidator((d: unknown) => importInput.extend({ revision: z.string().nullable() }).parse(d))
  .handler(async ({ context, data }) => {
    const p = await preview(context, data);
    if (p.errors.length || p.candidates.length) throw new Error("unresolved_preview");
    if (p.revision !== data.revision) throw new Error("stale_preview");
    const r = await context.supabase.rpc("save_fin_report", {
      p_data: { ...p.data, source_upload_id: p.source_upload_id } as never,
      p_revision: p.revision as string,
    });
    if (r.error) throw new Error(r.error.message);
    const { data: account } = await context.supabase.from("user_roles").select("role").eq("user_id", context.userId).maybeSingle();
    if (account?.role === "staff") {
      const submitted = await context.supabase.rpc("submit_office_fin_report", { p_record: r.data });
      if (submitted.error) throw new Error(submitted.error.message);
    }
    return { id: r.data };
  });
