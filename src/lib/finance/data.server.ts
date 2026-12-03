import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { SavedReport, FinanceData } from "./types";
export async function readFinance(sb: SupabaseClient<Database>) {
  await (await import("../org-registry.server")).loadOrgRegistry(sb);
  const [reports, lines, cash, receivables, payables, notes, state, partners, years, events] =
    await Promise.all([
      sb.from("fin_reports").select("*"),
      sb.from("fin_lines").select("*").order("seq"),
      sb.from("fin_cash").select("*").order("seq"),
      sb.from("fin_receivables").select("*").order("seq"),
      sb.from("fin_payables").select("*").order("seq"),
      sb.from("fin_notes").select("*").order("seq"),
      sb.from("fin_advisor_state").select("*").single(),
      sb.from("partners").select("id,name_ar,name_en,aliases"),
      sb.from("org_active_years").select("*"),
      sb.from("fin_report_events").select("*").order("changed_at", { ascending: false }),
    ]);
  for (const r of [
    reports,
    lines,
    cash,
    receivables,
    payables,
    notes,
    state,
    partners,
    years,
    events,
  ])
    if (r.error) throw new Error(r.error.message);
  const {readActorNames}=await import("../actor-names.server");
  const users=await readActorNames((reports.data??[]).flatMap(r=>[r.approved_by,r.prepared_by,r.reviewed_by]));
  const clean = <T extends { id: string; report_id: string }>(rows: T[], rid: string) =>
    rows.filter((r) => r.report_id === rid).map(({ id, report_id, ...r }) => r);
  return {
    users,
    reports: (reports.data ?? []).map((r) => ({
      ...r,
      lines: clean(lines.data ?? [], r.id),
      cash: clean(cash.data ?? [], r.id),
      receivables: clean(receivables.data ?? [], r.id),
      payables: clean(payables.data ?? [], r.id),
      notes: clean(notes.data ?? [], r.id),
    })) as unknown as SavedReport[],
    advisor: state.data,
    partners: partners.data ?? [],
    activeYears: Object.fromEntries((years.data ?? []).map((r) => [r.org_id, r.active_year])),
    events: events.data ?? [],
  };
}
export function cleanFinance(data: FinanceData) {
  return {
    org_id: data.org_id,
    fiscal_year: data.fiscal_year,
    quarter: data.quarter,
    fiscal_type: data.fiscal_type,
    prepared_by: data.prepared_by,
    reviewed_by: data.reviewed_by,
    institution_approved_by: data.institution_approved_by,
    annual_budget: data.annual_budget,
    lines: data.lines,
    cash: data.cash,
    receivables: data.receivables,
    payables: data.payables,
    notes: data.notes,
  };
}
