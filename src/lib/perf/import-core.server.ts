import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { parseTemplate } from "./parser";
import { normalize } from "./dictionary";
import { DEFINITION_FIELDS, definitionDiffs, validateMatrix, mergeActuals, type DefinitionDiff } from "./validation";
import { scorePlan } from "./engine";
import { partitionImportActivities, type QuarterState } from "./import-quarter-rules";
import type { KPI, ReportValue } from "./types";

const OPTIONAL_FIELDS = ["description", "department", "calculation_formula", "data_sources", "related_kpis", "enablers", "notes"] as const;
const ACTUAL_FIELDS = ["q1_actual", "q2_actual", "q3_actual", "q4_actual"] as const;
const MATRIX_FIELDS = ["measurement", "role", "unit", "polarity", "calc_method", "weight", "baseline", "annual_target", "q1_plan", "q2_plan", "q3_plan", "q4_plan"] as const;
const IDENTITY_FIELDS = ["perspective", "seq", "objective", "name", "code"] as const;
type RejectedRow = { code: string; field: string; reason: string; before: string | number | null; after: string | number | null };
const same = (a: unknown, b: unknown) => (a ?? null) === (b ?? null);
const value = (v: unknown): string | number | null => typeof v === "string" || typeof v === "number" ? v : null;

export async function buildPreview(
  sb: SupabaseClient<Database>,
  userId: string,
  input: { uploadId: string; year: number },
) {
  const { data: profile, error: profileError } = await sb
    .from("user_roles")
    .select("role,org_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (profileError || !profile || !["admin", "staff", "developer", "org_manager", "org_entry"].includes(profile.role))
    throw new Error("Forbidden");
  const { data: upload, error } = await sb
    .from("uploads")
    .select("file_path,file_size,data_type")
    .eq("id", input.uploadId)
    .single();
  if (error || !upload || upload.data_type !== "قالب متابعة الأداء") throw new Error("invalid_upload");
  if (Number(upload.file_size) > 10 * 1024 * 1024) throw new Error("file_too_large");
  const { data: file, error: fileError } = await sb.storage.from("uploads").download(upload.file_path);
  if (fileError || !file) throw new Error("file_unavailable");
  const { data: organizations, error: orgError } = await sb.from("organizations").select("*").eq("status", "active");
  if (orgError) throw new Error(orgError.message);
  const buffer = await file.arrayBuffer();
  const initial = parseTemplate(buffer, "PREVIEW");
  const name = normalize(initial.orgName);
  const org = organizations?.find((o) =>
    [o.id, o.abbr, o.name_ar, o.name_en, `${o.name_ar} ${o.name_en}`].some((v) => normalize(v) === name) ||
    o.aliases.some((a) => {
      try { return new RegExp(a, "i").test(initial.orgName); } catch { return false; }
    }),
  );
  if (!org) throw new Error("unknown_organization");
  if ((profile.role === "org_manager" || profile.role === "org_entry") && profile.org_id !== org.id)
    throw new Error("import_org_mismatch");
  if (profile.role === "developer" && !org.is_test) throw new Error("Forbidden");

  const parsed = parseTemplate(buffer, org.abbr || org.id);
  const originalKpis = parsed.kpis.map((k) => ({ ...k }));
  const { data: plan, error: planError } = await sb.from("perf_plans").select("*").eq("org_id", org.id).eq("plan_year", input.year).maybeSingle();
  if (planError) throw new Error(planError.message);
  let existing: KPI[] = [];
  let annualStatsDiff: { before: Record<string, ReportValue>[]; after: Record<string, ReportValue>[] } | null = null;
  const rejected: RejectedRow[] = [];
  const kept: { code: string; name: string }[] = [];
  let diffs: DefinitionDiff[] = [];
  let lockedQuarters = new Set<string>();
  const quarterStates = new Map<string, QuarterState>();

  if (plan) {
    const [{ data: rows, error: e }, { data: reports, error: re }] = await Promise.all([
      sb.from("perf_kpis").select("*").eq("plan_id", plan.id),
      sb.from("perf_reports").select("id,period,status,annual_stats").eq("plan_id", plan.id),
    ]);
    if (e) throw new Error(e.message);
    if (re) throw new Error(re.message);
    existing = (rows ?? []) as KPI[];
    const reportIds = (reports ?? []).map((r) => r.id);
    const recordIds = [plan.id, ...reportIds];
    const { data: documents, error: se } = await sb.from("submissions").select("module,record_id,status").in("record_id", recordIds).in("status", ["submitted", "reviewed"]);
    if (se) throw new Error(se.message);
    const planModule = plan.status === "draft" ? "kpi_goals" : plan.status === "objectives_approved" ? "kpi_matrix" : null;
    if (documents?.some((s) => s.record_id === plan.id && s.module === planModule)) throw new Error("document_at_office");
    const currentReport = reports?.find((r) => r.period === parsed.period);
    if (currentReport && documents?.some((s) => s.record_id === currentReport.id && s.module === "quarterly_report")) throw new Error("document_at_office");
    if (reports?.some(r => r.period === "annual" && r.status === "approved")) quarterStates.set("all", "approved");
    for (const r of reports ?? []) {
      if (r.status === "approved") quarterStates.set(r.period, "approved");
      else if (documents?.some(s => s.record_id === r.id && ["quarterly_report", "annual_report"].includes(s.module))) quarterStates.set(r.period, "submitted");
    }
    lockedQuarters = new Set((reports ?? []).filter((r) => r.status === "approved" && r.period === "annual").map(() => "all"));
    for (const r of reports ?? []) {
      if (r.period !== "annual" && (r.status === "approved" || documents?.some((s) => s.record_id === r.id && s.module === "quarterly_report"))) lockedQuarters.add(r.period);
    }
    const annual = reports?.find((r) => r.period === "annual");
    if (annual?.status === "approved" && (parsed.period as string) !== "annual" && parsed.report.annual_stats.length > 0) {
      annualStatsDiff = { before: (annual.annual_stats ?? []) as Record<string, ReportValue>[], after: parsed.report.annual_stats };
    }
  }

  const mappings = new Map<string, string>();
  const matched = new Map<string, KPI>();
  if (plan) {
    for (const k of parsed.kpis) {
      const originalCode = parsed.fileCodes[k.code];
      const match = existing.find((e) => e.code === originalCode) ?? existing.find((e) => e.code === k.code);
      if (match) {
        mappings.set(k.code, match.code);
        matched.set(k.code, match);
        k.code = match.code;
        k.id = match.id;
      } else if (originalCode && plan.status !== "draft") {
        mappings.set(k.code, originalCode);
        k.code = originalCode;
      }
    }
    for (const a of parsed.activities) if (a.kpi_code) a.kpi_code = mappings.get(a.kpi_code) ?? a.kpi_code;
    for (const a of parsed.report.achievements) if (a.kpi_code) a.kpi_code = mappings.get(String(a.kpi_code)) ?? a.kpi_code;
  }

  if (!plan || plan.status === "draft") {
    diffs = definitionDiffs(existing, parsed.kpis).filter((d) => d.field !== "removed");
    for (const old of existing) if (!parsed.kpis.some((k) => k.code === old.code)) kept.push({ code: old.code, name: old.name });
  } else {
    const accepted: KPI[] = [];
    for (const k of parsed.kpis) {
      const old = matched.get(k.code) ?? existing.find((e) => e.code === k.code);
      if (!old) {
        rejected.push({ code: k.code, field: "identity", reason: "identity_missing", before: null, after: k.name });
        continue;
      }
      const locked = plan.status === "objectives_approved" ? IDENTITY_FIELDS : DEFINITION_FIELDS;
      const lockedDiffs = locked.filter((field) => !same(old[field], k[field]));
      if (lockedDiffs.length) {
        for (const field of lockedDiffs) rejected.push({ code: k.code, field, reason: plan.status === "objectives_approved" ? "goals_locked" : "matrix_locked", before: value(old[field]), after: value(k[field]) });
        continue;
      }
      if (plan.status === "matrix_approved") {
        for (const [index, field] of ACTUAL_FIELDS.entries()) {
          const q = index + 1;
          if ((lockedQuarters.has("all") || lockedQuarters.has(`Q${q}`)) && !same(old[field], k[field])) {
            rejected.push({ code: k.code, field, reason: `quarter_${quarterStates.get(`Q${q}`) ?? quarterStates.get("all") ?? "approved"}:Q${q}`,  before: old[field], after: k[field] });
            k[field] = old[field];
          }
        }
      }
      accepted.push(k);
      const fields = plan.status === "objectives_approved" ? [...MATRIX_FIELDS, ...OPTIONAL_FIELDS] : [...ACTUAL_FIELDS, ...OPTIONAL_FIELDS];
      for (const field of fields) {
        if (!same(old[field], k[field])) diffs.push({ code: k.code, field, before: value(old[field]), after: value(k[field]) });
      }
    }
    parsed.kpis = accepted;
    for (const old of existing) if (!originalKpis.some((k) => (matched.get(k.code)?.code ?? k.code) === old.code)) kept.push({ code: old.code, name: old.name });
    const activityRows = partitionImportActivities(parsed.activities, plan.status, quarterStates);
    parsed.activities = activityRows.accepted;
    rejected.push(...activityRows.rejected);
    if (parsed.report.executive_summary || parsed.report.achievements.length || parsed.report.challenges.length || parsed.report.proposals.length || parsed.report.annual_stats.length)
      rejected.push({ code: parsed.period, field: "report", reason: "import_state_locked", before: null, after: parsed.period });
  }

  const validation = validateMatrix(originalKpis, parsed.activities);
  const errors = [...parsed.errors, ...validation.errors.filter((e) => !parsed.errors.some((p) => JSON.stringify(p) === JSON.stringify(e)))];
  Object.assign(parsed, { import_meta: { rejected: rejected.length } });
  return {
    org: { id: org.id, name_ar: org.name_ar, name_en: org.name_en, fiscal_type: org.fiscal_type },
    parsed,
    errors,
    warnings: parsed.warnings,
    diffs,
    rejected,
    kept,
    approved: plan?.status === "matrix_approved",
    annualStatsDiff,
    revision: plan?.updated_at ?? null,
    score: scorePlan(plan?.status === "matrix_approved" ? mergeActuals(existing, parsed.kpis) : originalKpis, parsed.period),
    definitionScore: scorePlan(originalKpis, parsed.period),
  };
}
