/* Development-only notification acceptance. Real role sessions; TESTORG only; never imported by the app. */
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { cleanupTestNotifications } from "./test-cleanup";
import { notificationBody, notificationTitle } from "../src/lib/notifications";
import { emptyReport } from "../src/lib/finance/types";

const RUN_STARTED_AT = new Date().toISOString();
const url = process.env["SUPABASE_URL"] ?? "";
const key = process.env["SUPABASE_PUBLISHABLE_KEY"] ?? process.env["VITE_SUPABASE_PUBLISHABLE_KEY"] ?? "";
const service = createClient(url, process.env["SUPABASE_SERVICE_ROLE_KEY"] ?? "", { auth: { persistSession: false, autoRefreshToken: false } });
const emails = {
  admin: "test-admin@oid-test.local", staff: "test-staff@oid-test.local", developer: "test-developer@oid-test.local",
  viewer: "test-viewer@oid-test.local", manager: "test-org-manager@oid-test.local", entry: "test-org-entry@oid-test.local",
} as const;
type Role = keyof typeof emails;
type Client = ReturnType<typeof createClient>;
const passwords = JSON.parse(readFileSync("/tmp/browser/portal-test-credentials.json", "utf8")) as Record<string, string>;
const clients = {} as Record<Role, Client>;
const ids = {} as Record<Role, string>;
const results: { check: string; passed: boolean; detail?: unknown }[] = [];
const createdPlans = new Set<string>();
const createdUploads = new Set<string>();
let realAdminId = "";
let originalInstitution: Record<string, unknown> | null = null;
let institutionExisted = false;
let attachmentPath = "";
let scenarioCounts: Record<string, number> = {};

const ok = <T,>(response: { data: T; error: unknown }): T => { if (response.error) throw response.error; return response.data; };
const check = (name: string, passed: boolean, detail?: unknown) => {
  results.push({ check: name, passed, detail });
  console.log(passed ? "PASS" : "FAIL", name, detail ?? "");
  if (!passed) throw new Error(`${name}: ${JSON.stringify(detail ?? "")}`);
};
const rolesFor = (rows: { user_id: string }[]) => Object.entries(ids).filter(([, id]) => rows.some((row) => row.user_id === id)).map(([role]) => role);
const notificationRows = async (keyPrefix: string) => ok(await service.from("notifications").select("*").like("dedupe_key", `${keyPrefix}%`));
const expectRecipients = async (name: string, keyPrefix: string, expected: Role[], linkPart?: string) => {
  const rows = await notificationRows(keyPrefix);
  const actual = rolesFor(rows).sort();
  check(name, rows.length === expected.length && JSON.stringify(actual) === JSON.stringify([...expected].sort()) && !rows.some((row) => row.user_id === realAdminId), { actual, count: rows.length, expected });
  if (rows[0]) {
    check(`${name}: direct link and structured parameters`, rows.every((row) => (row.type === "developer_expiring" || !!row.org_id) && !!row.params && (!linkPart || row.link?.includes(linkPart))), rows.map((row) => ({ link: row.link, org_id: row.org_id, params: row.params })));
    check(`${name}: Arabic and English text`, notificationTitle(rows[0], "ar") !== notificationTitle(rows[0], "en") && notificationBody(rows[0], "ar", [{ id: "TESTORG", name_ar: "المؤسسة التجريبية", name_en: "Test Institution" }]).length > 0 && notificationBody(rows[0], "en", [{ id: "TESTORG", name_ar: "المؤسسة التجريبية", name_en: "Test Institution" }]).length > 0);
  }
  return rows;
};
const makeSubmission = async (module: string, origin: "org" | "office" = "org") => {
  const creator = origin === "org" ? ids.manager : ids.staff;
  const submission = ok(await service.from("submissions").insert({ org_id: "TESTORG", module, origin, status: "draft", created_by: creator }).select("*").single());
  return submission;
};
const addPartnerNoop = async (submissionId: string, partner: { id: string; name_ar: string }) => {
  ok(await service.from("submission_items").insert({ submission_id: submissionId, table_name: "partners", record_id: partner.id, action: "update", payload: { name_ar: partner.name_ar }, base_values: { name_ar: partner.name_ar } }));
};
const seedPlanKpis = async (planId: string) => {
  ok(await service.from("perf_kpis").insert((["S", "P", "L", "F"] as const).map((perspective, index) => ({
    plan_id: planId, perspective, seq: 1, code: `TEST-${perspective}1`, objective: `هدف ${perspective}`, name: `مؤشر ${perspective}`,
    measurement: "pct", role: "leading", unit: "percent", polarity: "asc", calc_method: "annual", weight: 25,
    baseline: 0, annual_target: 100, q1_plan: 25, q2_plan: 50, q3_plan: 75, q4_plan: 100,
  }))));
};
const approveDocument = async (module: string, recordId: string, snapshot: Record<string, unknown> | null = null) => {
  const submissionId = ok(await clients.manager.rpc("submit_perf_document", { p_module: module, p_record: recordId }));
  await expectRecipients(`${module}: submitted to admin/staff only`, `submission:${submissionId}:submitted:`, ["admin", "staff"], `/submissions/${submissionId}`);
  ok(await clients.staff.rpc("review_submission", { p_id: submissionId }));
  await expectRecipients(`${module}: reviewed to admin only`, `submission:${submissionId}:reviewed:`, ["admin"]);
  ok(await clients.admin.rpc("approve_perf_document", { p_id: submissionId, p_snapshot: snapshot }));
  await expectRecipients(`${module}: approved to institution roles`, `submission:${submissionId}:submission_approved:`, ["manager", "entry"], "submission=");
  return submissionId;
};
const removeTestNotifications = async () => {
  await cleanupTestNotifications(service as never, RUN_STARTED_AT);
  if (realAdminId) await service.from("notifications").delete().eq("user_id", realAdminId).eq("org_id", "TESTORG");
};

try {
  const users = ok(await service.auth.admin.listUsers({ perPage: 1000 })).users;
  realAdminId = users.find((user) => user.email === "mukhatim2@gmail.com")?.id ?? "";
  check("real administrator account identified for isolation checks", !!realAdminId);
  for (const role of Object.keys(emails) as Role[]) {
    const user = users.find((candidate) => candidate.email === emails[role]);
    if (!user) throw new Error(`missing ${emails[role]}`);
    ids[role] = user.id;
    ok(await service.from("user_roles").update({ is_active: true, must_change_password: false, org_id: role === "manager" || role === "entry" ? "TESTORG" : null }).eq("user_id", user.id));
    const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const signed = await client.auth.signInWithPassword({ email: emails[role], password: passwords[emails[role]] });
    if (signed.error) throw signed.error;
    clients[role] = client;
  }
  await removeTestNotifications();
  ok(await service.from("submissions").delete().eq("org_id", "TESTORG"));
  ok(await service.from("org_active_years").upsert({ org_id: "TESTORG", active_year: 2099, fiscal_type: "calendar" }));
  const partner = ok(await service.from("partners").select("id,name_ar").limit(1).single());

  // Every section uses the real database submit/review/return transitions.
  for (const module of ["partnerships", "institution_profile"]) {
    const submission = await makeSubmission(module);
    await addPartnerNoop(submission.id, partner);
    ok(await clients.manager.rpc("submit_submission", { p_id: submission.id }));
    await expectRecipients(`${module}: request submitted`, `submission:${submission.id}:submitted:`, ["admin", "staff"], `/submissions/${submission.id}`);
    ok(await clients.staff.rpc("review_submission", { p_id: submission.id }));
    await expectRecipients(`${module}: request reviewed`, `submission:${submission.id}:reviewed:`, ["admin"]);
    ok(await clients.admin.rpc("return_submission", { p_id: submission.id, p_note: "ملاحظة إعادة اختبارية كافية", p_item_notes: {} }));
    await expectRecipients(`${module}: request returned`, `submission:${submission.id}:submission_returned:`, ["manager", "entry"], "submission=");
    if (module === "partnerships") {
      ok(await clients.manager.rpc("submit_submission", { p_id: submission.id }));
      ok(await clients.admin.rpc("approve_submission", { p_id: submission.id, p_resolutions: {} }));
      await expectRecipients("partnerships: request approved", `submission:${submission.id}:submission_approved:`, ["manager", "entry"], "submission=");
    }
  }

  // Office-origin return/approval goes only to its creator; inactive creator gets nothing.
  const office = await makeSubmission("partnerships", "office");
  await addPartnerNoop(office.id, partner);
  ok(await clients.staff.rpc("submit_submission", { p_id: office.id }));
  ok(await service.from("user_roles").update({ is_active: false }).eq("user_id", ids.staff));
  ok(await clients.admin.rpc("return_submission", { p_id: office.id, p_note: "إعادة لمنشئ الطلب من المكتب", p_item_notes: {} }));
  await expectRecipients("disabled office creator receives no return notice", `submission:${office.id}:submission_returned:`, []);
  ok(await service.from("user_roles").update({ is_active: true }).eq("user_id", ids.staff));
  ok(await clients.staff.rpc("submit_submission", { p_id: office.id }));
  ok(await clients.admin.rpc("approve_submission", { p_id: office.id, p_resolutions: {} }));
  await expectRecipients("office approval returns to creator only", `submission:${office.id}:submission_approved:`, ["staff"], `/submissions/${office.id}`);

  // Periodic performance reminders and annual readiness.
  ok(await clients.admin.rpc("generate_perf_reminders", { p_today: "2099-07-23" }));
  const firstPerf = await notificationRows("perf:TESTORG:2099:");
  ok(await clients.admin.rpc("generate_perf_reminders", { p_today: "2099-07-23" }));
  const secondPerf = await notificationRows("perf:TESTORG:2099:");
  check("quarterly performance reminders are idempotent", firstPerf.length > 0 && secondPerf.length === firstPerf.length && new Set(secondPerf.map((row) => `${row.user_id}:${row.dedupe_key}`)).size === secondPerf.length, { before: firstPerf.length, after: secondPerf.length });
  await expectRecipients("quarterly performance ready recipients", "perf:TESTORG:2099:Q1:ready", ["manager", "entry"], "tab=reports");
  await expectRecipients("quarterly performance due recipients", "perf:TESTORG:2099:Q1:due", ["manager", "entry"], "period=Q1");

  // Two-stage plan, direct approval, quarterly and annual documents.
  const plan = ok(await service.from("perf_plans").insert({ org_id: "TESTORG", plan_year: 2099, fiscal_type: "calendar" }).select("id").single()); createdPlans.add(plan.id);
  await seedPlanKpis(plan.id);
  await approveDocument("kpi_goals", plan.id);
  await approveDocument("kpi_matrix", plan.id);
  const directPlan = ok(await service.from("perf_plans").insert({ org_id: "TESTORG", plan_year: 2096, fiscal_type: "calendar" }).select("id").single()); createdPlans.add(directPlan.id);
  await seedPlanKpis(directPlan.id);
  ok(await clients.admin.rpc("admin_approve_perf_plan", { p_plan: directPlan.id }));
  await expectRecipients("direct whole-plan approval", `plan:${directPlan.id}:approved:`, ["manager", "entry"], "tab=plan");

  const reportPlan = plan;
  const q1 = ok(await clients.entry.from("perf_reports").insert({ plan_id: reportPlan.id, period: "Q1", annual_stats: [], achievements: [], challenges: [], proposals: [] }).select("id").single());
  await approveDocument("quarterly_report", q1.id, { acceptance: true });
  const correction = ok(await clients.manager.rpc("request_perf_correction", { p_report: q1.id, p_reason: "طلب تصحيح اختباري بعد اعتماد التقرير" }));
  await expectRecipients("correction request to admin only", `submission:${correction}:correction_requested:`, ["admin"], `/submissions/${correction}`);
  ok(await clients.admin.rpc("resolve_correction_request", { p_id: correction, p_decision: "rejected", p_note: "رفض اختباري موثق بالسبب" }));
  await expectRecipients("correction response to institution roles", `submission:${correction}:correction_resolved:`, ["manager", "entry"], "submission=");

  ok(await service.from("perf_reports").insert({ plan_id: reportPlan.id, period: "Q4", status: "approved", snapshot: { acceptance: true } }));
  const annual = ok(await clients.entry.from("perf_reports").insert({ plan_id: reportPlan.id, period: "annual", annual_stats: [], achievements: [], challenges: [], proposals: [] }).select("id").single());
  ok(await clients.admin.rpc("generate_perf_reminders", { p_today: "2099-12-31" }));
  await expectRecipients("annual performance ready after approved Q4", "perf:TESTORG:2099:annual:ready", ["manager", "entry"], "period=annual");
  const annualBefore = await notificationRows("perf:TESTORG:2099:annual:ready");
  ok(await clients.admin.rpc("generate_perf_reminders", { p_today: "2099-12-31" }));
  check("annual reminder is idempotent", (await notificationRows("perf:TESTORG:2099:annual:ready")).length === annualBefore.length);
  await approveDocument("annual_report", annual.id, { acceptance: true });

  // Financial reminders and document approval.
  ok(await clients.admin.rpc("generate_phase3_reminders", { p_today: "2099-07-23" }));
  await expectRecipients("quarterly finance ready recipients", "finance:TESTORG:2099:Q1:ready", ["manager", "entry"], "tab=finance");
  await expectRecipients("quarterly finance due recipients", "finance:TESTORG:2099:Q1:due", ["manager", "entry"], "period=Q1");
  const financeBefore = await notificationRows("finance:TESTORG:2099:");
  ok(await clients.admin.rpc("generate_phase3_reminders", { p_today: "2099-07-23" }));
  check("quarterly finance reminders are idempotent", (await notificationRows("finance:TESTORG:2099:")).length === financeBefore.length);
  const finData = { ...emptyReport("TESTORG", 2099, "Q1", "calendar"), annual_budget: 1000 };
  const finId = ok(await clients.entry.rpc("save_fin_report", { p_data: finData, p_revision: null }));
  await approveDocument("fin_report", finId, { acceptance: true });

  // Institution profile expiry, structure, staff reminders.
  const existingInstitution = await service.from("institutions").select("*").eq("id", "TESTORG").maybeSingle();
  institutionExisted = !!existingInstitution.data;
  originalInstitution = existingInstitution.data ?? null;
  if (institutionExisted) ok(await service.from("institutions").update({ org_structure_status: "updating", staff_updated_at: "2024-01-01T00:00:00Z" }).eq("id", "TESTORG"));
  else ok(await service.from("institutions").insert({ id: "TESTORG", name_ar: "مؤسسة تجريبية", name_en: "Test Institution", org_structure_status: "updating", staff_updated_at: "2024-01-01T00:00:00Z" }));
  ok(await service.from("org_licenses").insert([
    { org_id: "TESTORG", license_number: "EXP-DAY", expires_on: "2099-05-01" },
    { org_id: "TESTORG", license_number: "EXP-SOON", expires_on: "2099-06-30" },
  ]));
  ok(await clients.admin.rpc("generate_phase3_reminders", { p_today: "2099-05-01" }));
  const licenseNotes = await notificationRows("profile:TESTORG:license:");
  check("license expiring and expiry-day notices reach institution roles only", licenseNotes.length === 4 && licenseNotes.every((row) => [ids.manager, ids.entry].includes(row.user_id)) && licenseNotes.some((row) => row.type === "profile_expiring") && licenseNotes.some((row) => row.type === "profile_expired") && licenseNotes.every((row) => row.link?.includes("tab=profile")), licenseNotes.map((row) => ({ type: row.type, user_id: row.user_id, link: row.link })));
  await expectRecipients("structure updating reminder", "profile:TESTORG:structure:", ["manager", "entry"], "tab=profile");
  await expectRecipients("annual staff-data reminder", "profile:TESTORG:staff:", ["manager", "entry"], "tab=profile");
  const profileBefore = await notificationRows("profile:TESTORG:");
  ok(await clients.admin.rpc("generate_phase3_reminders", { p_today: "2099-05-01" }));
  check("profile reminders are idempotent", (await notificationRows("profile:TESTORG:")).length === profileBefore.length);
  const expiryDayRows = ok(await service.from("notifications").select("type,params").like("dedupe_key", "profile:TESTORG:license:%"));
  check("expiry-day record uses expired not expiring", expiryDayRows.filter((row) => (row.params as Record<string, unknown>)["itemName"] === "EXP-DAY").every((row) => row.type === "profile_expired") && expiryDayRows.some((row) => (row.params as Record<string, unknown>)["itemName"] === "EXP-DAY" && row.type === "profile_expired"), expiryDayRows);

  // Developer expiry is generated in SQL and isolated to test admins.
  ok(await service.from("user_roles").update({ expires_at: "2099-05-05T12:00:00Z" }).eq("user_id", ids.developer));
  ok(await clients.admin.rpc("generate_phase4_reminders", { p_today: "2099-05-01" }));
  await expectRecipients("developer expiry to test admin only", `developer:${ids.developer}:expiring:`, ["admin"], "/users");
  const developerBefore = await notificationRows(`developer:${ids.developer}:expiring:`);
  ok(await clients.admin.rpc("generate_phase4_reminders", { p_today: "2099-05-01" }));
  check("developer expiry reminder is idempotent", (await notificationRows(`developer:${ids.developer}:expiring:`)).length === developerBefore.length);

  // Extraction pending and all three decisions to the uploader.
  const upload = ok(await clients.staff.from("uploads").insert({ file_name: "phase4-extraction.xlsx", file_path: `tests/${randomUUID()}.xlsx`, data_type: "الفجوات", org_id: "TESTORG", period: "2099", status: "processed" }).select("id,uploaded_by").single());
  createdUploads.add(upload.id);
  ok(await service.from("document_extractions").insert({ upload_id: upload.id, kind: "document", entity_code: "TESTORG", file_path: "tests/phase4.xlsx", file_name: "phase4-extraction.xlsx" }));
  await expectRecipients("pending extraction to test admin only", `extraction_pending:${upload.id}`, ["admin"], `upload=${upload.id}`);
  for (const [decision, type] of [["approve", "extraction_approved"], ["revoke", "extraction_revoked"], ["reject", "extraction_rejected"]] as const) {
    ok(await clients.admin.rpc("set_extraction_approval", { p_upload: upload.id, p_decision: decision, p_reason: decision === "approve" ? "" : "سبب اختباري كافٍ لقرار الاستخراج" }));
    await expectRecipients(`${type} to uploader only`, `extraction:${upload.id}:${decision}`, ["staff"], `upload=${upload.id}`);
  }

  // Opening marks read, ownership is enforced, and deleted targets return unavailable.
  const openRows = await notificationRows(`extraction:${upload.id}:approve`);
  const opened = ok(await clients.staff.rpc("open_notification", { p_id: openRows[0].id }));
  check("opening an available notification returns its direct link", opened.status === "available" && opened.link.includes(upload.id), opened);
  check("opening marks the notification read", !!ok(await service.from("notifications").select("read_at").eq("id", openRows[0].id).single()).read_at);
  const foreignOpen = ok(await clients.manager.rpc("open_notification", { p_id: openRows[0].id }));
  check("another user cannot open a private notification", foreignOpen.status === "unavailable", foreignOpen);
  const deleted = await makeSubmission("partnerships");
  await addPartnerNoop(deleted.id, partner);
  ok(await clients.manager.rpc("submit_submission", { p_id: deleted.id }));
  const deletedNotice = (await notificationRows(`submission:${deleted.id}:submitted:`)).find((row) => row.user_id === ids.admin);
  ok(await service.from("submissions").delete().eq("id", deleted.id));
  const unavailable = ok(await clients.admin.rpc("open_notification", { p_id: deletedNotice.id }));
  check("deleted target reports unavailable instead of an error", unavailable.status === "unavailable", unavailable);

  // Clean scenario: six-role full cycle and exact notification counts.
  await removeTestNotifications();
  ok(await service.from("submissions").delete().eq("org_id", "TESTORG"));
  const scenarioPlan = ok(await service.from("perf_plans").insert({ org_id: "TESTORG", plan_year: 2095, fiscal_type: "calendar" }).select("id").single()); createdPlans.add(scenarioPlan.id);
  await seedPlanKpis(scenarioPlan.id);
  for (const module of ["kpi_goals", "kpi_matrix"]) {
    const submissionId = ok(await clients.manager.rpc("submit_perf_document", { p_module: module, p_record: scenarioPlan.id }));
    ok(await clients.staff.rpc("review_submission", { p_id: submissionId }));
    ok(await clients.admin.rpc("approve_perf_document", { p_id: submissionId, p_snapshot: null }));
  }
  const scenarioQ1 = ok(await clients.entry.from("perf_reports").insert({ plan_id: scenarioPlan.id, period: "Q1", annual_stats: [], achievements: [], challenges: [], proposals: [] }).select("id").single());
  const scenarioPerfSub = ok(await clients.manager.rpc("submit_perf_document", { p_module: "quarterly_report", p_record: scenarioQ1.id }));
  ok(await clients.staff.rpc("review_submission", { p_id: scenarioPerfSub }));
  ok(await clients.admin.rpc("approve_perf_document", { p_id: scenarioPerfSub, p_snapshot: { acceptance: true } }));
  const scenarioFin = ok(await clients.entry.rpc("save_fin_report", { p_data: { ...emptyReport("TESTORG", 2095, "Q1", "calendar"), annual_budget: 1000 }, p_revision: null }));
  const scenarioFinSub = ok(await clients.manager.rpc("submit_perf_document", { p_module: "fin_report", p_record: scenarioFin }));
  ok(await clients.staff.rpc("review_submission", { p_id: scenarioFinSub }));
  ok(await clients.admin.rpc("approve_perf_document", { p_id: scenarioFinSub, p_snapshot: { acceptance: true } }));

  const profileSub = ok(await clients.entry.rpc("stage_institution_profile", { p_org: "TESTORG", p_rows: [{ table: "institutions", action: "update", row: { distinction_area: "اختبار دورة الإشعارات" } }] }));
  attachmentPath = `TESTORG/${profileSub}/${randomUUID()}-profile.pdf`;
  const stored = await clients.entry.storage.from("institution-profile").upload(attachmentPath, new TextEncoder().encode("%PDF-1.4\n% test\n"), { contentType: "application/pdf" });
  if (stored.error) throw stored.error;
  ok(await clients.entry.from("org_profile_attachments").insert({ org_id: "TESTORG", submission_id: profileSub, file_path: attachmentPath, file_name: "profile.pdf" }));
  ok(await clients.manager.rpc("submit_submission", { p_id: profileSub }));
  ok(await clients.staff.rpc("review_submission", { p_id: profileSub }));
  ok(await clients.admin.rpc("approve_submission", { p_id: profileSub, p_resolutions: {} }));

  const partnershipSub = await makeSubmission("partnerships");
  await addPartnerNoop(partnershipSub.id, partner);
  ok(await clients.manager.rpc("submit_submission", { p_id: partnershipSub.id }));
  ok(await clients.staff.rpc("review_submission", { p_id: partnershipSub.id }));
  ok(await clients.admin.rpc("approve_submission", { p_id: partnershipSub.id, p_resolutions: {} }));
  const scenarioCorrection = ok(await clients.manager.rpc("request_perf_correction", { p_report: scenarioQ1.id, p_reason: "طلب تصحيح ضمن دورة القبول الكاملة" }));
  ok(await clients.admin.rpc("resolve_correction_request", { p_id: scenarioCorrection, p_decision: "rejected", p_note: "اكتمل اختبار الرد على طلب التصحيح" }));

  const scenarioRows = ok(await service.from("notifications").select("user_id,type").in("user_id", Object.values(ids)));
  scenarioCounts = Object.fromEntries((Object.keys(emails) as Role[]).map((role) => [role, scenarioRows.filter((row) => row.user_id === ids[role]).length]));
  check("full-cycle notification counts match all six roles", scenarioCounts.admin === 13 && scenarioCounts.staff === 6 && scenarioCounts.manager === 7 && scenarioCounts.entry === 7 && scenarioCounts.developer === 0 && scenarioCounts.viewer === 0, scenarioCounts);
  check("no test-institution notification reached the real administrator", !realAdminId || ok(await service.from("notifications").select("id").eq("user_id", realAdminId).eq("org_id", "TESTORG")).length === 0);
} catch (error) {
  if (!results.some((result) => !result.passed)) results.push({ check: "runner", passed: false, detail: error instanceof Error ? error.message : String(error) });
  console.error(error);
} finally {
  const summary = {
    generated_at: new Date().toISOString(),
    passed: results.filter((result) => result.passed).length,
    failed: results.filter((result) => !result.passed).length,
    scenario_counts: scenarioCounts,
    results,
  };
  writeFileSync("/mnt/documents/OID-Portal-Phase4-Notification-Matrix.json", JSON.stringify(summary, null, 2));
  await removeTestNotifications();
  if (attachmentPath) await service.storage.from("institution-profile").remove([attachmentPath]);
  await service.from("org_profile_attachments").delete().eq("org_id", "TESTORG");
  await service.from("org_licenses").delete().eq("org_id", "TESTORG");
  await service.from("submissions").delete().eq("org_id", "TESTORG");
  for (const uploadId of createdUploads) {
    await service.from("document_extractions").delete().eq("upload_id", uploadId);
    await service.from("uploads").delete().eq("id", uploadId);
  }
  if (clients.admin) {
    const fins = await service.from("fin_reports").select("id,status,updated_at").eq("org_id", "TESTORG").in("fiscal_year", [2095, 2099]);
    for (const fin of fins.data ?? []) {
      if (fin.status === "approved") await clients.admin.rpc("transition_fin_report", { p_id: fin.id, p_approve: false, p_revision: fin.updated_at, p_reason: "تنظيف اختبار إشعارات المرحلة الرابعة" });
      await service.from("fin_reports").delete().eq("id", fin.id);
    }
  }
  for (const planId of createdPlans) await service.from("perf_plans").delete().eq("id", planId);
  if (institutionExisted && originalInstitution) await service.from("institutions").update(originalInstitution).eq("id", "TESTORG");
  else if (!institutionExisted) await service.from("institutions").delete().eq("id", "TESTORG");
  await service.from("user_roles").update({ expires_at: new Date(Date.now() + 30 * 864e5).toISOString() }).eq("user_id", ids.developer);
  console.log(`MATRIX ${summary.passed} passed / ${summary.failed} failed`);
}
if (results.some((result) => !result.passed)) process.exitCode = 1;
