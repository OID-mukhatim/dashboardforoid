/* Sandbox-only acceptance for extraction approval and approved-only scoring. Never imported by application code. */
import { cleanupTestNotifications } from './test-cleanup';
import { createClient } from '@supabase/supabase-js';
import { readFileSync, writeFileSync } from 'node:fs';
import { readDashboardSnapshot } from '../src/lib/dashboard-snapshot.server';
import { computeProfileFromLive } from '../src/lib/oid-composite';
import { ORGS } from '../src/lib/org-registry';
const RUN_STARTED_AT = new Date().toISOString();
const url = process.env['SUPABASE_URL'] ?? '';
const key = process.env['SUPABASE_PUBLISHABLE_KEY'] ?? process.env['VITE_SUPABASE_PUBLISHABLE_KEY'] ?? '';
const service = createClient(url, process.env['SUPABASE_SERVICE_ROLE_KEY'] ?? '', { auth: { persistSession: false } });
const passwords = JSON.parse(readFileSync('/tmp/browser/portal-test-credentials.json', 'utf8')) as Record<string, string>;
const results: { check: string; passed: boolean; detail?: unknown }[] = [];
const assert = (check: string, passed: boolean, detail?: unknown) => { results.push({ check, passed, detail }); console.log(passed ? 'PASS' : 'FAIL', check, detail ?? ''); };
const ok = <T>(r: { data: T; error: unknown }): T => { if (r.error) throw r.error; return r.data; };
const sign = async (role: string) => { const c = createClient(url, key, { auth: { persistSession: false } }); ok(await c.auth.signInWithPassword({ email: `test-${role}@oid-test.local`, password: passwords[`test-${role}@oid-test.local`]! })); return c; };
const scores = async () => { const s = await readDashboardSnapshot(); return Object.fromEntries(ORGS.map((o) => { const m = s.matrix[o.id]; const k = s.kpi?.[o.id]; const p = computeProfileFromLive(o.id, { gapAvg: m?.gapAvg ?? null, govScore: m?.govScore ?? null, kpiScorePct: k?.weightedAvgPct ?? null, finScore: m?.finScore ?? null }); return [o.id, { composite: p.compositeScore, gap: m?.gapAvg ?? null, gov: m?.govScore ?? null, fin: m?.finScore ?? null, kpi: k?.weightedAvgScore ?? null }]; })); };
const [admin, staff, developer] = [await sign('admin'), await sign('staff'), await sign('developer')];
let uploadId: string | null = null; let finId: string | null = null;
try {
  const base = await scores();
  // 1) Draft financial report for the test institution changes nothing
  const fin = ok(await service.from('financial_reports').insert({ org_id: 'TESTORG', plan_year: 2099, quarter: 'Q1', approved_budget: 1000, actual_spending: 10, status: 'draft' }).select('id').single());
  finId = fin.id;
  assert('draft financial report for test institution changes no number', JSON.stringify(await scores()) === JSON.stringify(base));
  // 2) Staff upload → pending, outside the calculation
  const up = ok(await staff.from('uploads').insert({ file_name: 'اختبار-اعتماد-استخراج.xlsx', file_path: 'tests/extraction-approval.xlsx', data_type: 'الفجوات', org_id: 'HAMDI', period: '2099', status: 'processed' }).select('id, uploaded_by').single());
  uploadId = up.id;
  ok(await service.from('document_extractions').insert({ upload_id: up.id, kind: 'institutional_matrix', entity_code: 'HAMDI', file_path: 'tests/extraction-approval.xlsx', file_name: 'اختبار-اعتماد-استخراج.xlsx', payload: { gaps: { 'مجال اختبار': 5 }, gov: 5 } }));
  const row = ok(await service.from('document_extractions').select('approval_status, approved_by').eq('upload_id', up.id).single());
  assert('staff upload enters pending_approval', row.approval_status === 'pending_approval' && row.approved_by === null, row);
  assert('pending extraction is outside the calculation', JSON.stringify(await scores()) === JSON.stringify(base));
  const adminNote = ok(await service.from('notifications').select('id').eq('dedupe_key', `extraction_pending:${up.id}`));
  assert('administrator notified of pending extraction', adminNote.length > 0, adminNote.length);
  // 3) Only the administrator decides, enforced in the database
  assert('staff cannot approve', !!(await staff.rpc('set_extraction_approval', { p_upload: up.id, p_decision: 'approve', p_reason: '' })).error);
  assert('developer cannot approve', !!(await developer.rpc('set_extraction_approval', { p_upload: up.id, p_decision: 'approve', p_reason: '' })).error);
  assert('admin cannot edit approval columns directly', !!(await admin.from('document_extractions').update({ approval_status: 'approved' }).eq('upload_id', up.id)).error);
  // 4) Approval brings it into the calculation
  ok(await admin.rpc('set_extraction_approval', { p_upload: up.id, p_decision: 'approve', p_reason: '' }));
  const approved = await scores();
  assert('approving a pending extraction enters the calculation', JSON.stringify(approved['HAMDI']) !== JSON.stringify(base['HAMDI']) || approved['HAMDI']?.gap !== base['HAMDI']?.gap, { before: base['HAMDI'], after: approved['HAMDI'] });
  assert('uploader notified of approval', ok(await service.from('notifications').select('id').eq('user_id', up.uploaded_by).eq('type', 'extraction_approved')).length > 0);
  // 5) Withdrawal needs a written reason and leaves the calculation again
  assert('withdrawal without reason refused', !!(await admin.rpc('set_extraction_approval', { p_upload: up.id, p_decision: 'revoke', p_reason: 'قصير' })).error);
  assert('staff cannot withdraw', !!(await staff.rpc('set_extraction_approval', { p_upload: up.id, p_decision: 'revoke', p_reason: 'سبب كافٍ للتراجع عن الاعتماد' })).error);
  ok(await admin.rpc('set_extraction_approval', { p_upload: up.id, p_decision: 'revoke', p_reason: 'تراجع اختباري عن اعتماد الاستخراج' }));
  assert('withdrawn extraction leaves the calculation', JSON.stringify(await scores()) === JSON.stringify(base));
  const audit = ok(await service.from('audit_log').select('changed_fields').eq('table_name', 'document_extractions').gte('changed_at', RUN_STARTED_AT));
  assert('approval and withdrawal recorded in the change log', audit.length >= 2, audit.length);
  // 6) Admin upload is approved automatically
  const up2 = ok(await admin.from('uploads').insert({ file_name: 'اختبار-مدير.xlsx', file_path: 'tests/admin.xlsx', data_type: 'الفجوات', org_id: 'TESTORG', period: '2099', status: 'processed' }).select('id').single());
  ok(await service.from('document_extractions').insert({ upload_id: up2.id, kind: 'document', entity_code: 'TESTORG', file_path: 'tests/admin.xlsx', file_name: 'اختبار-مدير.xlsx' }));
  const r2 = ok(await service.from('document_extractions').select('approval_status, approved_by').eq('upload_id', up2.id).single());
  assert('admin upload approved automatically by the administrator', r2.approval_status === 'approved' && !!r2.approved_by, r2);
  await service.from('document_extractions').delete().eq('upload_id', up2.id); await service.from('uploads').delete().eq('id', up2.id);
} catch (e) { assert('runner', false, e instanceof Error ? e.message : String(e)); }
finally {
  if (uploadId) { await service.from('document_extractions').delete().eq('upload_id', uploadId); await service.from('uploads').delete().eq('id', uploadId); }
  if (finId) await service.from('financial_reports').delete().eq('id', finId);
  await cleanupTestNotifications(service as never, RUN_STARTED_AT);
  await service.from('notifications').delete().gte('created_at', RUN_STARTED_AT).like('type', 'extraction_%');
  writeFileSync('/mnt/documents/OID-Extraction-Approval-Test-v2.json', JSON.stringify({ passed: results.filter((r) => r.passed).length, failed: results.filter((r) => !r.passed).length, results }, null, 2));
}
