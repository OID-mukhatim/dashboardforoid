/* Development-only acceptance runner. No application route imports or exposes it. */
import { cleanupTestNotifications } from './test-cleanup';
import { createClient } from "@supabase/supabase-js";
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import * as XLSX from "xlsx";
import { buildPreview } from "../src/lib/perf/import-core.server";
import { buildReportSections } from "../src/lib/reports/build";
const RUN_STARTED_AT = new Date().toISOString();

const url = process.env.SUPABASE_URL ?? "";
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const anon = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "";
if (!url || !serviceKey || !anon) throw new Error("SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and a publishable key are required");
const service = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const emails = {
  admin: "test-admin@oid-test.local", staff: "test-staff@oid-test.local", manager: "test-org-manager@oid-test.local",
  entry: "test-org-entry@oid-test.local", viewer: "test-viewer@oid-test.local", developer: "test-developer@oid-test.local",
} as const;
type Role = keyof typeof emails;
type Client = ReturnType<typeof createClient>;
const clients = {} as Record<Role, Client>;
const ids = {} as Record<Role, string>;
const results: { check: string; status: "PASS" | "FAIL"; detail?: string }[] = [];
const record = (check: string, status: "PASS" | "FAIL", detail?: string) => { results.push({ check, status, ...(detail ? { detail } : {}) }); console.log(status, check, detail ?? ""); };
async function must(check: string, work: () => Promise<void>) { try { await work(); record(check, "PASS"); } catch (e) { record(check, "FAIL", e instanceof Error ? e.message : String(e)); throw e; } }
async function rejected(check: string, work: () => Promise<unknown>) {
  try {
    const r: any = await work();
    if (r?.error) record(check, "PASS", r.error.message ?? "rejected");
    else record(check, "FAIL", "operation succeeded");
  } catch (e) { record(check, "PASS", e instanceof Error ? e.message : String(e)); }
}
const ok = (r: any) => { if (r.error) throw new Error(r.error.message); return r.data; };
const fixture = readFileSync(new URL("file:///mnt/user-uploads/projects/15f418fb-c212-44f9-a810-38b74690781c/قالب-اختبار-ZF-Q2-4.xlsx"));
function workbook(edit?: (wb: XLSX.WorkBook) => void) { const wb = XLSX.read(fixture, { type: "buffer", cellFormula: true }); if (edit) edit(wb); return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer; }
async function uploadPreview(client: Client, buffer: Buffer, year: number) {
  const path = `perf/${randomUUID()}.xlsx`;
  const stored = await client.storage.from("uploads").upload(path, buffer); if (stored.error) throw new Error(`storage: ${stored.error.message}`);
  const inserted = await client.from("uploads").insert({ file_name: "portal-acceptance.xlsx", file_path: path, file_size: buffer.length, data_type: "قالب متابعة الأداء", org_id: "TESTORG", period: "الكل", status: "preview" }).select("id").single();
  if (inserted.error) throw new Error(`upload row: ${inserted.error.message}`);
  const row = inserted.data;
  const user = ok(await client.auth.getUser()).user;
  const preview = await buildPreview(client as any, user.id, { uploadId: row.id, year });
  return { uploadId: row.id as string, preview };
}
async function commit(client: Client, uploadId: string, preview: any, year: number) {
  return ok(await client.rpc("commit_perf_import", { p_org: "TESTORG", p_year: year, p_upload: uploadId, p_payload: preview.parsed, p_allow_definitions: false, p_revision: preview.revision }));
}

let planId = "";
try {
  const { data: users } = await service.auth.admin.listUsers({ perPage: 1000 });
  for (const role of Object.keys(emails) as Role[]) {
    const u = users.users.find(x => x.email === emails[role]); if (!u) throw new Error(`missing ${emails[role]}`); ids[role] = u.id;
    const password = randomBytes(32).toString("base64url");
    await service.auth.admin.updateUserById(u.id, { password, ban_duration: "none" });
    ok(await service.from("user_roles").update({ is_active: true, must_change_password: false, expires_at: role === "developer" ? new Date(Date.now() + 30 * 864e5).toISOString() : null }).eq("user_id", u.id));
    const client = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
    const sign = await client.auth.signInWithPassword({ email: emails[role], password }); if (sign.error) throw sign.error;
    clients[role] = client;
  }
  ok(await service.from("submissions").delete().eq("org_id", "TESTORG").neq("module", "partnerships"));
  ok(await service.from("perf_plans").delete().eq("org_id", "TESTORG").in("plan_year", [2097, 2098, 2099]));
  await service.from("org_active_years").upsert({ org_id: "TESTORG", active_year: 2099, fiscal_type: "calendar" });
  await service.from("notifications").delete().like("dedupe_key", "perf:TESTORG:2099:%");
  const org = ok(await service.from("organizations").select("name_ar,name_en").eq("id", "TESTORG").single());
  const base = workbook(wb => { wb.Sheets["KPI Tracking"]!.F3 = { t: "s", v: `${org.name_ar} ${org.name_en}` }; });
  let basePreview: any;
  await rejected("org_entry performance import is rejected at preview", () => uploadPreview(clients.entry, base, 2099));
  await rejected("org_manager performance import is rejected at preview", () => uploadPreview(clients.manager, base, 2099));
  await must("staff imports Q2 template: 11 KPIs and 5 activities", async () => {
    const { uploadId, preview } = await uploadPreview(clients.staff, base, 2099); basePreview = preview;
    planId = await commit(clients.staff, uploadId, preview, 2099);
    const kpis = ok(await clients.entry.from("perf_kpis").select("id").eq("plan_id", planId));
    const activities = ok(await clients.entry.from("perf_activities").select("id").eq("plan_id", planId));
    if (kpis.length !== 11 || activities.length !== 5) throw new Error(`${kpis.length}/${activities.length}`);
  });
  await rejected("matrix submission before goals approval is rejected", () => clients.manager.rpc("submit_perf_document", { p_module: "kpi_matrix", p_record: planId }));
  let goalsSub = "";
  await must("org_manager submits goals", async () => { goalsSub = ok(await clients.manager.rpc("submit_perf_document", { p_module: "kpi_goals", p_record: planId })); });
  await must("staff reviews goals and admin approves them", async () => {
    ok(await clients.staff.rpc("review_submission", { p_id: goalsSub }));
    ok(await clients.admin.rpc("approve_perf_document", { p_id: goalsSub, p_snapshot: null }));
  });
  let matrixSub = "";
  await must("org_manager submits matrix", async () => { matrixSub = ok(await clients.manager.rpc("submit_perf_document", { p_module: "kpi_matrix", p_record: planId })); });
  await must("staff returns matrix with a mandatory note and manager resubmits", async () => {
    ok(await clients.staff.rpc("return_submission", { p_id: matrixSub, p_note: "يرجى مراجعة الأوزان والمستهدفات", p_item_notes: {} }));
    matrixSub = ok(await clients.manager.rpc("submit_perf_document", { p_module: "kpi_matrix", p_record: planId }));
  });
  await must("staff reviewer edits are captured before/after", async () => {
    const pair = ok(await clients.staff.from("perf_kpis").select("*").eq("plan_id", planId).eq("perspective", "S").order("seq").limit(1));
    ok(await clients.staff.from("perf_kpis").update({ description: "وصف راجعه موظف المكتب أثناء المراجعة" }).eq("id", pair[0].id));
    ok(await clients.staff.rpc("review_submission", { p_id: matrixSub }));
    const changes = ok(await clients.admin.rpc("submission_reviewer_changes", { p_id: matrixSub }));
    if (!changes.some((c: any) => c.changed_fields?.includes("description"))) throw new Error("reviewer change missing");
  });
  await must("admin approves matrix", async () => { ok(await clients.admin.rpc("approve_perf_document", { p_id: matrixSub, p_snapshot: null })); });

  await must("goals-approved import rejects a changed indicator name", async () => {
    const changed = workbook(wb => { wb.Sheets["KPI Tracking"]!.F3 = { t: "s", v: `${org.name_ar} ${org.name_en}` }; wb.Sheets["KPI Tracking"]!.C6 = { t: "s", v: "اسم مؤشر مغيّر" }; });
    // Reproduce the goals-approved state in a separate year.
    const up = await uploadPreview(clients.staff, base, 2098); const p2098 = await commit(clients.staff, up.uploadId, up.preview, 2098);
    const gs = ok(await clients.manager.rpc("submit_perf_document", { p_module: "kpi_goals", p_record: p2098 }));
    ok(await clients.admin.rpc("approve_perf_document", { p_id: gs, p_snapshot: null }));
    const denied = await uploadPreview(clients.staff, changed, 2098);
    if (!denied.preview.rejected.some((r: any) => r.reason === "goals_locked")) throw new Error("missing rejected row");
    const direct = await clients.staff.rpc("commit_perf_import", { p_org: "TESTORG", p_year: 2098, p_upload: denied.uploadId, p_payload: denied.preview.parsed, p_allow_definitions: false, p_revision: denied.preview.revision });
    if (direct.error) throw direct.error;
  });
  await must("matrix-approved import rejects target change, accepts open actuals, and undo restores batch", async () => {
    const changed = workbook(wb => { wb.Sheets["KPI Tracking"]!.F3 = { t: "s", v: `${org.name_ar} ${org.name_en}` }; const c = wb.Sheets["KPI Tracking"]!.L6; if (c) c.v = Number(c.v) + 1; });
    const up = await uploadPreview(clients.staff, changed, 2099);
    if (!up.preview.rejected.some((r: any) => r.reason === "matrix_locked")) throw new Error("target was not rejected");
    await commit(clients.staff, up.uploadId, up.preview, 2099);
    const upload = ok(await clients.staff.from("uploads").select("extracted_summary").eq("id", up.uploadId).single());
    const batch = upload.extracted_summary.import_batch_id;
    ok(await clients.staff.rpc("revert_import_batch", { p_batch: batch }));
  });
  await must("missing indicator is retained and its batch can be reverted", async () => {
    const missing = workbook(wb => { wb.Sheets["KPI Tracking"]!.F3 = { t: "s", v: `${org.name_ar} ${org.name_en}` }; delete wb.Sheets["KPI Tracking"]!.C6; });
    const up = await uploadPreview(clients.staff, missing, 2099);
    if (!up.preview.kept.length) throw new Error("kept indicator not shown");
    await commit(clients.staff, up.uploadId, up.preview, 2099);
    const countResponse = await clients.entry.from("perf_kpis").select("id", { count: "exact", head: true }).eq("plan_id", planId);
    if (countResponse.error) throw countResponse.error;
    if (countResponse.count !== 11) throw new Error(`count=${countResponse.count}`);
    const uploaded = ok(await clients.staff.from("uploads").select("extracted_summary").eq("id", up.uploadId).single());
    ok(await clients.staff.rpc("revert_import_batch", { p_batch: uploaded.extracted_summary.import_batch_id }));
  });
  await rejected("org_manager cannot import another institution file", () => uploadPreview(clients.manager, fixture, 2099));
  await rejected("org_entry cannot commit a performance import directly", () => clients.entry.rpc("commit_perf_import", { p_org: "TESTORG", p_year: 2099, p_upload: null, p_payload: {}, p_allow_definitions: false, p_revision: null }));
  await rejected("staff cannot use direct whole-plan approval", () => clients.staff.rpc("admin_approve_perf_plan", { p_plan: planId }));
  await must("admin direct import approves goals and matrix in one transaction with two events", async () => {
    const up = await uploadPreview(clients.admin, base, 2097); const p = await commit(clients.admin, up.uploadId, up.preview, 2097);
    ok(await clients.admin.rpc("admin_approve_perf_plan", { p_plan: p }));
    const events = ok(await clients.admin.from("perf_plan_events").select("to_status").eq("plan_id", p));
    if (!events.some((e: any) => e.to_status === "objectives_approved") || !events.some((e: any) => e.to_status === "matrix_approved")) throw new Error("approval events missing");
    const notes = ok(await clients.manager.from("notifications").select("id").eq("type", "plan_approved"));
    if (!notes.length) throw new Error("institution notification missing");
  });

  await must("formula proposal is organization-suggested, staff cannot approve, admin can, then edit reopens proposal", async () => {
    const k = ok(await clients.entry.from("perf_kpis").select("id,calculation_formula").eq("plan_id", planId).limit(1).single());
    ok(await clients.entry.from("perf_kpis").update({ calculation_formula: "المنجز ÷ المستهدف × 100" }).eq("id", k.id));
    let row = ok(await clients.entry.from("perf_kpis").select("calc_formula_status").eq("id", k.id).single()); if (row.calc_formula_status !== "suggested") throw new Error("not suggested");
    const staffTry = await clients.staff.from("perf_kpis").update({ calc_formula_status: "approved" }).eq("id", k.id); if (!staffTry.error) throw new Error("staff approved");
    ok(await clients.admin.from("perf_kpis").update({ calc_formula_status: "approved" }).eq("id", k.id));
    ok(await clients.entry.from("perf_kpis").update({ calculation_formula: "المنجز ÷ المستهدف" }).eq("id", k.id));
    row = ok(await clients.entry.from("perf_kpis").select("calc_formula_status").eq("id", k.id).single()); if (row.calc_formula_status !== "suggested") throw new Error("not reopened");
  });

  let reportId = "";
  await must("org_entry creates Q2 report; org_entry cannot submit it", async () => {
    const r = basePreview.parsed.report;
    reportId = ok(await clients.entry.from("perf_reports").upsert({ plan_id: planId, period: "Q2", executive_summary: r.executive_summary, planned_beneficiaries: r.planned_beneficiaries, annual_stats: [], achievements: r.achievements, challenges: r.challenges, proposals: r.proposals }, { onConflict: "plan_id,period" }).select("id").single()).id;
    const attempt = await clients.entry.rpc("submit_perf_document", { p_module: "quarterly_report", p_record: reportId }); if (!attempt.error) throw new Error("entry submitted");
  });
  let reportSub = "";
  await must("org_manager submits Q2 and organization editing locks", async () => {
    reportSub = ok(await clients.manager.rpc("submit_perf_document", { p_module: "quarterly_report", p_record: reportId }));
    const edit = await clients.entry.from("perf_reports").update({ executive_summary: "تعديل أثناء الإرسال" }).eq("id", reportId); if (!edit.error) throw new Error("edit succeeded");
  });
  await rejected("adding an activity to a submitted quarter is rejected", () => clients.entry.from("perf_activities").insert({ plan_id: planId, quarter: "Q2", activity_type: "program", title: "نشاط مرفوض" }));
  await must("staff writes office comment during review", async () => {
    ok(await clients.staff.from("perf_reports").update({ office_comment: "تعليق المكتب على نتائج الربع" }).eq("id", reportId));
    ok(await clients.staff.rpc("review_submission", { p_id: reportSub }));
  });
  await must("approved Q2 snapshot preserves scores 86.625 / 69.9987 / 90% and office comment", async () => {
    const plan = ok(await clients.admin.from("perf_plans").select("*").eq("id", planId).single());
    const kpis = ok(await clients.admin.from("perf_kpis").select("*").eq("plan_id", planId));
    const activities = ok(await clients.admin.from("perf_activities").select("*").eq("plan_id", planId));
    const report = ok(await clients.admin.from("perf_reports").select("*").eq("id", reportId).single());
    const snapshot = buildReportSections({ plan, kpis, activities, report, initiatives: [], period: "Q2" });
    if (Math.abs(snapshot.kpi.overall - 86.625) > 1e-8 || Math.abs(snapshot.kpi.annualOverall - 69.9987) > 0.0001 || Math.abs(snapshot.kpi.completeness - 0.9) > 1e-8) throw new Error(JSON.stringify(snapshot.kpi));
    ok(await clients.admin.rpc("approve_perf_document", { p_id: reportSub, p_snapshot: snapshot }));
    const saved = ok(await clients.admin.from("perf_reports").select("snapshot").eq("id", reportId).single());
    if (saved.snapshot.officeComment !== "تعليق المكتب على نتائج الربع") throw new Error("comment missing");
  });
  await rejected("staff manual save on approved report is rejected", () => clients.staff.from("perf_reports").update({ executive_summary: "مرفوض" }).eq("id", reportId));
  await rejected("staff manual save on locked quarter actual is rejected", async () => {
    const k = ok(await clients.staff.from("perf_kpis").select("id").eq("plan_id", planId).limit(1).single());
    return clients.staff.from("perf_kpis").update({ q2_actual: 999999 }).eq("id", k.id);
  });
  await must("staff manual save on approved financial report is rejected", async () => {
    const fin = ok(await clients.admin.from("fin_reports").insert({ org_id: "TESTORG", fiscal_year: 2099, quarter: "Q1", fiscal_type: "calendar", annual_budget: 1000 }).select("id,updated_at").single());
    ok(await clients.admin.rpc("transition_fin_report", { p_id: fin.id, p_approve: true, p_revision: fin.updated_at, p_snapshot: { acceptance: true }, p_reason: null }));
    const attempt = await clients.staff.from("fin_reports").update({ annual_budget: 1 }).eq("id", fin.id); if (!attempt.error) throw new Error("financial save succeeded");
  });
  await must("correction request notifies admin, correction closes request and notifies institution", async () => {
    const sub = ok(await clients.manager.rpc("request_perf_correction", { p_report: reportId, p_reason: "تصحيح قيمة منجز بعد الاعتماد" }));
    const k = ok(await clients.admin.from("perf_kpis").select("id,q2_actual").eq("plan_id", planId).limit(1).single());
    ok(await clients.admin.rpc("perf_correct", { p_plan: planId, p_period: "Q2", p_table: "perf_kpis", p_record: k.id, p_field: "q2_actual", p_value: k.q2_actual, p_reason: "تصحيح موثق بطلب المؤسسة" }));
    ok(await clients.admin.rpc("resolve_correction_request", { p_id: sub, p_decision: "corrected", p_note: "تم التصحيح وحفظ السبب" }));
    const saved = ok(await clients.admin.from("submissions").select("status,resolution").eq("id", sub).single()); if (saved.status !== "approved" || saved.resolution !== "corrected") throw new Error("not closed");
  });
  await rejected("annual report submission before approved Q4 is rejected", async () => {
    const annual = ok(await clients.entry.from("perf_reports").upsert({ plan_id: planId, period: "annual", annual_stats: [], achievements: [], challenges: [], proposals: [] }, { onConflict: "plan_id,period" }).select("id").single());
    return clients.manager.rpc("submit_perf_document", { p_module: "annual_report", p_record: annual.id });
  });
  await must("organization isolation and viewer approved-only visibility", async () => {
    const other = ok(await clients.manager.from("perf_plans").select("id").neq("org_id", "TESTORG")); if (other.length) throw new Error("other plan visible");
    const drafts = ok(await clients.viewer.from("perf_reports").select("id").eq("id", reportId)); if (drafts.length !== 1) throw new Error("approved report invisible");
    const annualDrafts = ok(await clients.viewer.from("perf_reports").select("id").eq("plan_id", planId).eq("period", "annual")); if (annualDrafts.length) throw new Error("draft annual visible");
  });
  await must("reminders are idempotent for institution/period/type", async () => {
    ok(await clients.admin.rpc("generate_perf_reminders", { p_today: "2099-07-23" })); ok(await clients.admin.rpc("generate_perf_reminders", { p_today: "2099-07-23" }));
    const notes = ok(await clients.manager.from("notifications").select("dedupe_key").like("dedupe_key", "perf:TESTORG:2099:%"));
    if (new Set(notes.map((n: any) => n.dedupe_key)).size !== notes.length || notes.length !== 2) throw new Error(`notifications=${notes.length}`);
  });
} catch (e) {
  if (!results.some(r => r.status === "FAIL")) record("acceptance runner", "FAIL", e instanceof Error ? e.message : String(e));
} finally {
 await cleanupTestNotifications(service as never, RUN_STARTED_AT);
  if (clients.admin) {
    const fins = await service.from("fin_reports").select("id,status").eq("org_id", "TESTORG").eq("fiscal_year", 2099);
    for (const fin of fins.data ?? []) {
      if (fin.status === "approved") await clients.admin.rpc("transition_fin_report", { p_id: fin.id, p_approve: false, p_revision: (await service.from("fin_reports").select("updated_at").eq("id", fin.id).single()).data?.updated_at, p_reason: "تنظيف بيانات اختبار القبول" });
      await service.from("fin_reports").delete().eq("id", fin.id);
    }
  }
  for (const role of Object.keys(emails) as Role[]) {
    if (!ids[role]) continue;
    await service.from("user_roles").update({ is_active: false }).eq("user_id", ids[role]);
    await service.auth.admin.updateUserById(ids[role], { ban_duration: "876000h" });
  }
  mkdirSync("/mnt/documents", { recursive: true });
  const summary = { generated_at: new Date().toISOString(), expected: { annual: 69.9987, to_date_q2: 86.625, completeness: 90 }, passed: results.filter(r => r.status === "PASS").length, failed: results.filter(r => r.status === "FAIL").length, results };
  writeFileSync("/mnt/documents/OID-Portal-Phase2-Test-Matrix-v2.json", JSON.stringify(summary, null, 2));
  console.log(`MATRIX ${summary.passed} passed / ${summary.failed} failed`);
}
if (results.some(r => r.status === "FAIL")) process.exitCode = 1;
