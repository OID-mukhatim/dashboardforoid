/* Sandbox-only diagnostics. Never imported by application code. */
import { cleanupTestNotifications } from './test-cleanup';
import { createClient } from '@supabase/supabase-js';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { readDashboardSnapshot } from '../src/lib/dashboard-snapshot.server';
import { computeProfileFromLive } from '../src/lib/oid-composite';
import { ORGS } from '../src/lib/org-registry';
import { scorePlan } from '../src/lib/perf/engine';
const RUN_STARTED_AT = new Date().toISOString();
const phase = process.argv[2] ?? 'before';
const url = process.env['SUPABASE_URL'] ?? '';
const key = process.env['SUPABASE_PUBLISHABLE_KEY'] ?? process.env['VITE_SUPABASE_PUBLISHABLE_KEY'] ?? '';
const service = createClient(url, process.env['SUPABASE_SERVICE_ROLE_KEY'] ?? '', {auth:{persistSession:false}});
const passwords = JSON.parse(readFileSync('/tmp/browser/portal-test-credentials.json','utf8')) as Record<string,string>;
const clients: Record<string, ReturnType<typeof createClient>> = {};
const checked = <T>(r: {data:T;error:unknown}):T => {if(r.error)throw r.error;return r.data;};
for(const role of ['admin','staff','developer','viewer']) {
  const sb=createClient(url,key,{auth:{persistSession:false}});
  const email=`test-${role}@oid-test.local`; const password=passwords[email]; if(!password)throw new Error('missing temporary session');
  checked(await sb.auth.signInWithPassword({email,password}));clients[role]=sb;
}
const comparison=[];
for(const [role,sb] of Object.entries(clients)) {
  const snapshot=await readDashboardSnapshot(sb as never);
  const profiles=ORGS.map(o=>{const m=snapshot.matrix[o.id];const k=snapshot.kpi?.[o.id];return {org:o.id,...computeProfileFromLive(o.id,{gapAvg:m?.gapAvg??null,govScore:m?.govScore??null,kpiScorePct:k?.weightedAvgPct??null,finScore:m?.finScore??null})};});
  comparison.push({role,source:snapshot,composites:profiles.map(p=>({org:p.org,score:p.compositeScore})),average:profiles.filter(p=>p.compositeScore!==null).reduce((s,p)=>s+(p.compositeScore??0),0)/profiles.filter(p=>p.compositeScore!==null).length});
}
const admin=clients['admin'];const staff=clients['staff'];if(!admin||!staff)throw new Error('missing clients');
const plan=checked(await admin.from('perf_plans').select('*').eq('org_id','TESTORG').eq('plan_year',2099).single());
const report=checked(await admin.from('perf_reports').select('*').eq('plan_id',plan.id).eq('period','Q2').single());
const kpi=checked(await admin.from('perf_kpis').select('*').eq('plan_id',plan.id).order('seq').limit(1).single());
const old=kpi.q2_actual;const changed=(Number(old)||0)+1;
const reason='اختبار أمان التصحيح قبل وبعد الإصلاح';
const args={p_plan:plan.id,p_period:'Q2',p_table:'perf_kpis',p_record:kpi.id,p_field:'q2_actual',p_value:changed,p_reason:reason};
let correction;
try {
  checked(await admin.rpc('perf_correct',args));
  const saved=checked(await admin.from('perf_kpis').select('*').eq('id',kpi.id).single());
  const frozen=checked(await admin.from('perf_reports').select('snapshot,status,approved_by').eq('id',report.id).single());
  const audit=checked(await admin.from('audit_log').select('old_data,new_data,changed_fields').eq('table_name','perf_kpis').eq('record_id',kpi.id).order('changed_at',{ascending:false}).limit(1).single());
  const correctionRow=checked(await admin.from('perf_corrections').select('old_value,new_value,reason').eq('record_id',kpi.id).order('changed_at',{ascending:false}).limit(1).single());
  const rows=checked(await admin.from('perf_kpis').select('*').eq('plan_id',plan.id));
  correction={value:saved.q2_actual,oldValue:old,correction:correctionRow,auditFields:audit.changed_fields,auditOld:audit.old_data?.q2_actual,auditNew:audit.new_data?.q2_actual,frozenUnchanged:JSON.stringify(frozen.snapshot)===JSON.stringify(report.snapshot),frozen,score:scorePlan(rows,'Q2')};
  if(saved.q2_actual!==changed||!correction.frozenUnchanged)throw new Error('correction outcome changed');
  for(const [name,client,patch] of [['table',admin,{p_table:'user_roles'}],['field',admin,{p_field:'weight'}],['staff',staff,{}]] as const) {
    const r=await client.rpc('perf_correct',{...args,...patch});if(!r.error)throw new Error(`${name} was not rejected`);
  }
} finally {checked(await admin.rpc('perf_correct',{...args,p_value:old,p_reason:'استعادة قيمة اختبار أمان التصحيح'}));}
mkdirSync('/tmp/browser/repairs',{recursive:true});
writeFileSync(`/tmp/browser/repairs/${phase}.json`,JSON.stringify({comparison,correction},null,2));
if(phase==='after') {
 const before=JSON.parse(readFileSync('/tmp/browser/repairs/before.json','utf8'));
 if(JSON.stringify(before.correction)!==JSON.stringify(correction))throw new Error('before/after correction mismatch');
 const office=comparison.filter(r=>r.role!=='viewer');if(office.some(r=>JSON.stringify(r.composites)!==JSON.stringify(office[0]?.composites)))throw new Error('office dashboard mismatch');
}
console.log(`${phase}: dashboard captured; valid correction, unchanged snapshot and invalid table/field/staff rejection verified`);
await cleanupTestNotifications(service as never, RUN_STARTED_AT);
