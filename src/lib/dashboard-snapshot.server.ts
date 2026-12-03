import { govStatusScore, govAverage } from "./gov-likert";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type {
  DashboardSnapshot,
  LiveMatrixEntry,
  LiveKpiEntry,
  OrgCode,
} from "./dashboard.functions";
import { activeOrgIds } from "./org-registry";
import { loadOrgRegistry } from "./org-registry.server";
function emptyMatrix(): LiveMatrixEntry {
  return {
    gaps: {},
    gapAvg: null,
    govScore: null,
    govPct: null,
    finScore: null,
    maturity: null,
    source: null,
    sources: {},
  };
}
/**
 * «المعتمد فقط»: الحساب يُقرأ بعميل الخادم لا بصلاحيات المتصل، فيخرج الرقم نفسه لكل الأدوار.
 * المصادر: استخراجات approval_status='approved'، التقارير المالية status='approved'،
 * تقارير الأداء المعتمدة، والسجلات المباشرة للمكتب (gap_scores, governance_policies, institutions, partnerships).
 * المعامل caller يُستخدم فقط لإبقاء التوقيع؛ الصلاحية على رؤية اللوحة تُفحص في الدالة المصادقة.
 */
export async function readDashboardSnapshot(
  _caller?: SupabaseClient<Database>,
): Promise<DashboardSnapshot> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const sb = supabaseAdmin as SupabaseClient<Database>;
  await loadOrgRegistry(sb);
  const VALID_ORGS: OrgCode[] = activeOrgIds();

  // 2) Institutional matrix from document_extractions
  const { data: extractions, error: exErr } = await sb
    .from("document_extractions")
    .select("kind, entity_code, payload, created_at, file_name")
    .eq("kind", "institutional_matrix")
    .eq("approval_status", "approved")
    .order("created_at", { ascending: false });
  if (exErr) throw exErr;

  const matrix: Record<string, LiveMatrixEntry> = {};
  for (const code of VALID_ORGS) matrix[code] = emptyMatrix();

  // Merge across all matrix rows per org (most recent → oldest). For each
  // field, the latest non-null value wins; gaps maps are unioned with newer
  // keys overriding older ones. This lets the Gap, Governance and Networks
  // uploads each contribute their own slice of the institutional profile.
  for (const r of extractions ?? []) {
    const code = String(r.entity_code ?? "");
    if (!VALID_ORGS.includes(code as OrgCode)) continue;
    const p = (r.payload ?? {}) as {
      gaps?: Record<string, number>;
      gov?: number;
      fin?: number;
      maturity?: number;
    };
    const cur = matrix[code];
    if (p.gaps) {
      for (const [k, v] of Object.entries(p.gaps)) {
        if (typeof v === "number" && Number.isFinite(v) && !(k in cur.gaps)) cur.gaps[k] = v;
      }
    }
    if (cur.govScore === null && typeof p.gov === "number") cur.govScore = p.gov;
    if (cur.finScore === null && typeof p.fin === "number") cur.finScore = p.fin;
    if (cur.maturity === null && typeof p.maturity === "number") cur.maturity = p.maturity;
    cur.source = "extraction";
  }
  for (const code of VALID_ORGS) {
    const cur = matrix[code];
    const gapVals = Object.values(cur.gaps).filter(
      (v) => typeof v === "number" && Number.isFinite(v),
    );
    if (gapVals.length)
      cur.gapAvg = Math.round((gapVals.reduce((a, b) => a + b, 0) / gapVals.length) * 100) / 100;
  }

  // 2b) Live governance policies + gap scores tables take precedence
  const { data: govRows } = await sb
    .from("governance_policies")
    .select("org_id, status, updated_at");
  const { data: gapRows } = await sb
    .from("gap_scores")
    .select("org_id, domain_index, domain_name, score, period, updated_at")
    .order("updated_at", { ascending: false });

  for (const code of VALID_ORGS) {
    const cur = matrix[code];
    // سلم GOV_LIKERT المشترك؛ pending وغير المعروف يُستبعدان من البسط والمقام
    const orgPolicies = (govRows ?? []).filter(
      (p) => p.org_id === code && govStatusScore(p.status) !== null,
    );
    if (orgPolicies.length > 0) {
      const raw = govAverage(orgPolicies.map((p) => govStatusScore(p.status)))!;
      cur.govScore = Math.round(raw * 100) / 100;
      const latest = orgPolicies.reduce<string | null>(
        (m, p) => (p.updated_at && (!m || p.updated_at > m) ? p.updated_at : m),
        null,
      );
      cur.sources.governance = { label: "تحديث السياسات", updatedAt: latest };
    }
    // أحدث فترة للمؤسسة بحسب updated_at — لا فلترة بفترة ثابتة
    const orgGapRows = (gapRows ?? []).filter((g) => g.org_id === code);
    if (orgGapRows.length > 0) {
      const latestPeriod = orgGapRows[0].period as string; // مرتبة تنازلياً بـ updated_at
      const periodRows = orgGapRows.filter((g) => g.period === latestPeriod);
      for (const g of periodRows) {
        const n = Number(g.score);
        if (Number.isFinite(n)) cur.gaps[String(g.domain_name)] = n;
      }
      cur.gapAvg =
        Math.round(
          (periodRows.reduce((s, g) => s + Number(g.score), 0) / periodRows.length) * 100,
        ) / 100;
      cur.sources.gap = {
        label: `تقييم الفجوات — ${latestPeriod}`,
        updatedAt: orgGapRows[0].updated_at ?? null,
      };
    }
    if (cur.govScore !== null) cur.govPct = Math.round((cur.govScore / 5) * 100);
  }

  // 2c) Financial score — computed live, updates automatically with every upload:
  //   60% cumulative advisor progress across ALL monthly advisor reports
  //       (recency-weighted average of program-status points per report),
  //   40% budget execution rate from financial reports (actual / approved).
  //   If only one source exists for an org, it is used alone.
  const STATUS_PTS: Record<string, number> = { done: 5, inProgress: 3, delayed: 1.5, notYet: 1 };
  const { data: advRows } = await sb
    .from("advisor_snapshots")
    .select("period_order, done, program, updated_at, period")
    .eq("done", true)
    .order("period_order", { ascending: true });
  const { data: finRows } = await sb
    .from("financial_reports")
    .select("org_id, approved_budget, actual_spending, updated_at")
    .eq("status", "approved");
  for (const code of VALID_ORGS) {
    let wSum = 0,
      wxSum = 0,
      idx = 0;
    for (const r of advRows ?? []) {
      const rows = ((r.program ?? {}) as Record<string, { status?: string }[]>)[code];
      if (!Array.isArray(rows) || rows.length === 0) continue;
      const pts = rows.map((x) => STATUS_PTS[String(x.status)] ?? 0);
      const avg = pts.reduce((a, b) => a + b, 0) / pts.length;
      idx += 1; // older reports count, newer ones count more
      wSum += idx;
      wxSum += avg * idx;
    }
    const advisor = wSum > 0 ? wxSum / wSum : null;
    let appr = 0,
      act = 0;
    for (const f of finRows ?? []) {
      if (f.org_id !== code) continue;
      const a = Number(f.approved_budget),
        b = Number(f.actual_spending);
      if (Number.isFinite(a) && a > 0 && Number.isFinite(b)) {
        appr += a;
        act += b;
      }
    }
    let budget: number | null = null;
    if (appr > 0) {
      const ratio = act / appr;
      budget = ratio <= 1 ? 5 * ratio : Math.max(0, 5 - (ratio - 1) * 10); // overspending is penalised
    }
    const fin =
      advisor !== null && budget !== null ? advisor * 0.6 + budget * 0.4 : (advisor ?? budget);
    if (fin !== null) matrix[code].finScore = Math.round(fin * 100) / 100;
    // مصدر المكوّن المالي: أحدث تحديث بين تقارير المستشار والتقارير المالية
    const orgFin = (finRows ?? []).filter((f) => f.org_id === code);
    const latestAdv = (advRows ?? []).reduce<string | null>(
      (m, r) => (r.updated_at && (!m || r.updated_at > m) ? r.updated_at : m),
      null,
    );
    const latestFin = orgFin.reduce<string | null>(
      (m, f) => (f.updated_at && (!m || f.updated_at > m) ? f.updated_at : m),
      null,
    );
    const latest = [latestAdv, latestFin].filter(Boolean).sort().pop() ?? null;
    if (latest) {
      matrix[code].sources.financial = {
        label: latestAdv && latestAdv === latest ? "تقارير المستشار المالي" : "التقارير المالية",
        updatedAt: latest,
      };
    }
  }

  // شارات المصدر المتبقية: الفجوات من الاستخراجات (عند غياب gap_scores) والمؤشرات من ملفات الرفع
  for (const code of VALID_ORGS) {
    const cur = matrix[code];
    if (!cur.sources.gap && Object.keys(cur.gaps).length > 0) {
      const ex = (extractions ?? []).find((r) => String(r.entity_code ?? "") === code);
      cur.sources.gap = {
        label: ex?.file_name ?? "ملف البيانات المؤسسية",
        updatedAt: ex?.created_at ?? null,
      };
    }
  }

  // 3) totals: initiatives count + last upload timestamp (never throws)
  const { count: initiativesCount } = await sb
    .from("initiatives")
    .select("id", { count: "exact", head: true });
  const { data: lastUpload } = await sb
    .from("uploads")
    .select("created_at")
    .order("created_at", { ascending: false })
    .limit(1);

  // 4) KPI component: snapshot of the latest approved report in each org's active year
  const { kpiComponent } = await import("./reports/integration");
  const [plansRes, reportsRes, activeRes, matrixKpisRes, finQ1Res] = await Promise.all([
    sb.from("perf_plans").select("id, org_id, plan_year, fiscal_type, status"),
    sb.from("perf_reports").select("plan_id, period, status, approved_at, snapshot").eq("status", "approved"),
    sb.from("org_active_years").select("org_id, active_year"),
    sb.from("perf_kpis").select("plan_id"),
    sb.from("fin_reports").select("org_id, fiscal_year, annual_budget").eq("quarter", "Q1").eq("status", "approved"),
  ]);
  const activeYear = Object.fromEntries((activeRes.data ?? []).map((r) => [r.org_id, r.active_year]));
  const kpi: Record<string, LiveKpiEntry> = {};
  for (const code of VALID_ORGS) {
    const plan = (plansRes.data ?? []).find((p) => p.org_id === code && p.plan_year === activeYear[code]);
    const approvedMatrixCount = (matrixKpisRes.data ?? []).filter((k) => k.plan_id === plan?.id && plan?.status === "matrix_approved").length;
    const c = kpiComponent((reportsRes.data ?? []) as never, plan);
    kpi[code] = c
      ? { weightedAvgPct: c.score * 20, weightedAvgScore: c.score, count: approvedMatrixCount }
      : { weightedAvgPct: null, weightedAvgScore: null, count: approvedMatrixCount };
    if (c) {
      const label = c.period === "annual" ? "السنوي" : c.period;
      matrix[code].sources.kpi = { label: `تقرير ${label} المعتمد — ${c.approvedAt?.slice(0, 10) ?? ""}`, updatedAt: c.approvedAt };
    }
  }

  // رأس اللوحة: من السجلات المباشرة للمكتب، بالخادم نفسه
  const [instRes, partRes] = await Promise.all([
    sb.from("institutions").select("id, staff_total, operating_budget_3yr"),
    sb.from("partnerships").select("org_id, status").not("org_id", "is", null),
  ]);
  const headerInstitutions = (instRes.data ?? []).filter((i) => VALID_ORGS.includes(i.id)).map((inst) => {
    const year = activeYear[inst.id] ?? null;
    const q1 = (finQ1Res.data ?? []).find((r) => r.org_id === inst.id && r.fiscal_year === year);
    const plan = (plansRes.data ?? []).find((p) => p.org_id === inst.id && p.plan_year === year);
    const approvedReports = (reportsRes.data ?? []).filter((r) => r.plan_id === plan?.id);
    const latest = approvedReports.find((r) => r.period === "annual") ?? [...approvedReports].sort((a, b) => String(b.approved_at).localeCompare(String(a.approved_at)))[0];
    const operational = (latest?.snapshot as { operational?: { beneficiaries?: { achieved?: unknown } } } | null)?.operational;
    const achieved = operational?.beneficiaries?.achieved;
    const kpisCount = (matrixKpisRes.data ?? []).filter((k) => k.plan_id === plan?.id && plan?.status === "matrix_approved").length;
    return {
      id: inst.id,
      staff_total: inst.staff_total,
      budget: q1?.annual_budget ?? inst.operating_budget_3yr,
      budget_source: q1 ? "q1" as const : inst.operating_budget_3yr !== null ? "profile" as const : null,
      beneficiaries: typeof achieved === "number" && Number.isFinite(achieved) ? achieved : null,
      kpis_count: kpisCount,
      active_year: year,
    };
  });
  const snap: DashboardSnapshot = {
    matrix,
    kpi,
    header: {
      institutions: headerInstitutions,
      partnerships: (partRes.data ?? []).filter((p) => VALID_ORGS.includes(String(p.org_id))) as { org_id: string; status: string }[],
    },
    totals: {
      kpisCount: headerInstitutions.reduce((sum, inst) => sum + inst.kpis_count, 0),
      orgsWithKpis: headerInstitutions.filter((inst) => inst.kpis_count > 0).length,
      extractionsCount: (extractions ?? []).length,
      initiativesCount: initiativesCount ?? 0,
      lastUploadAt: lastUpload?.[0]?.created_at ?? null,
    },
    generatedAt: new Date().toISOString(),
  };
  return snap;
}
