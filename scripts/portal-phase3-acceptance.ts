/* Development-only phase 3 acceptance. Uses real role sessions and cleans all TESTORG artifacts. */
import { cleanupTestNotifications } from './test-cleanup';
import { createClient } from '@supabase/supabase-js';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import * as XLSX from 'xlsx';
import { parseFinance } from '../src/lib/finance/parser';
import { emptyReport, QUARTERS, type FinanceData } from '../src/lib/finance/types';
import { snapshot, reportData, selectFinance, calculate } from '../src/lib/finance/engine';
import { financeAlerts } from '../src/lib/finance/alerts';
import { readDashboardSnapshot } from '../src/lib/dashboard-snapshot.server';
import { readFinance } from '../src/lib/finance/data.server';
import { reviewerAction, visibleReviewerChanges } from '../src/lib/submissions/reviewer-changes';

const RUN_STARTED_AT = new Date().toISOString();
const url = process.env['SUPABASE_URL'] ?? '';
const key = process.env['SUPABASE_PUBLISHABLE_KEY'] ?? process.env['VITE_SUPABASE_PUBLISHABLE_KEY'] ?? '';
const service = createClient(url, process.env['SUPABASE_SERVICE_ROLE_KEY'] ?? '', { auth: { persistSession: false, autoRefreshToken: false } });
const emails = { admin:'test-admin@oid-test.local', staff:'test-staff@oid-test.local', developer:'test-developer@oid-test.local', viewer:'test-viewer@oid-test.local', manager:'test-org-manager@oid-test.local', entry:'test-org-entry@oid-test.local' } as const;
type Role = keyof typeof emails;
type Client = ReturnType<typeof createClient>;
const clients = {} as Record<Role, Client>; const ids = {} as Record<Role, string>; const passwords: Record<string,string> = {};
const results: { check:string; passed:boolean; detail?:unknown }[] = [];
const record = (check:string, passed:boolean, detail?:unknown) => { results.push({check,passed,detail}); console.log(passed?'PASS':'FAIL',check,detail??''); if(!passed) throw new Error(`${check}: ${String(detail??'')}`); };
const ok = <T>(r:{data:T;error:unknown}):T => { if(r.error) throw r.error; return r.data; };
const rejected = async (check:string, work:()=>Promise<unknown>) => { try { const r:any = await work(); record(check, !!r?.error, r?.error?.message ?? 'operation succeeded'); } catch(e) { record(check,true,e instanceof Error?e.message:String(e)); } };
const capture = (role:Role, path:string, output:string, tab?:string, scrollText?:string) => {
  if (process.env['PHASE3_CAPTURE'] !== '1') return;
  const config = `/tmp/browser/phase3-${output.replace(/[^a-z0-9]+/gi,'-')}.json`;
  const versionedOutput = output.replace(/\.png$/,'-v2.png');
  writeFileSync(config,JSON.stringify({email:emails[role],password:passwords[emails[role]],path,output:versionedOutput,tab,scrollText}));
  execFileSync('python3',['/tmp/browser/phase3/capture_state.py',config],{stdio:'inherit'});
};
const fixture = readFileSync('/mnt/user-uploads/project/اختبار-التقرير-المالي-ZF-Q1.xlsx');
function financeWorkbook(quarter='Q1', budget?:number) {
  const wb = XLSX.read(fixture,{type:'buffer',cellFormula:true});
  const org = ok0Org(); if(!org) throw new Error('TESTORG missing');
  wb.Sheets['الربعي Quarterly']!['B4'] = {t:'s',v:`${org.name_ar} ${org.name_en}`};
  wb.Sheets['الربعي Quarterly']!['C4'] = {t:'s',v:quarter};
  if(budget!==undefined) wb.Sheets['الربعي Quarterly']!['F4'] = {t:'n',v:budget};
  return XLSX.write(wb,{type:'buffer',bookType:'xlsx'}) as Buffer;
}
let cachedOrg:{name_ar:string;name_en:string}|null = null;
function ok0Org(){return cachedOrg;}
let q1Id=''; let q2Id=''; let profileSub=''; let attachmentPath=''; let q2UploadedPath=''; let originalTestInstitution:Record<string,unknown>|null = null; let institutionExisted=false; let membershipId=''; let licenseId=''; let staffOfficeSub='';
const testTables = ['org_licenses','org_social_links','org_branches','org_memberships','org_accreditations'] as const;

try {
  cachedOrg = ok(await service.from('organizations').select('name_ar,name_en').eq('id','TESTORG').single());
  const users = ok(await service.auth.admin.listUsers({perPage:1000})).users;
  for(const role of Object.keys(emails) as Role[]) {
    const u = users.find(x=>x.email===emails[role]); if(!u) throw new Error(`missing ${emails[role]}`); ids[role]=u.id;
    const password=randomBytes(32).toString('base64url'); passwords[emails[role]]=password;
    ok(await service.auth.admin.updateUserById(u.id,{password,ban_duration:'none'}));
    ok(await service.from('user_roles').update({is_active:true,must_change_password:false,org_id:role==='manager'||role==='entry'?'TESTORG':null,expires_at:role==='developer'?new Date(Date.now()+30*864e5).toISOString():null}).eq('user_id',u.id));
    const c=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}}); clients[role]=c;
    const sign=await c.auth.signInWithPassword({email:emails[role],password}); if(sign.error) throw sign.error;
  }
  mkdirSync('/tmp/browser',{recursive:true}); writeFileSync('/tmp/browser/portal-test-credentials.json',JSON.stringify(passwords));
  ok(await service.from('submissions').delete().eq('org_id','TESTORG'));
  const staleFins = ok(await service.from('fin_reports').select('id,status,updated_at').eq('org_id','TESTORG').eq('fiscal_year',2099));
  for (const fin of staleFins) {
    if (fin.status === 'approved') ok(await clients.admin.rpc('transition_fin_report',{p_id:fin.id,p_approve:false,p_revision:fin.updated_at,p_reason:'تنظيف بقايا اختبار المرحلة الثالثة'}));
    ok(await service.from('fin_reports').delete().eq('id',fin.id));
  }
  ok(await service.from('org_active_years').upsert({org_id:'TESTORG',active_year:2099,fiscal_type:'calendar'}));

  await rejected('org_manager partnership import rejected in database',()=>clients.manager.rpc('commit_partnership_import',{p_payload:{partnerships:[]},p_revision:'x',p_upload:null}));
  await rejected('org_entry partnership import rejected in database',()=>clients.entry.rpc('commit_partnership_import',{p_payload:{partnerships:[]},p_revision:'x',p_upload:null}));
  await rejected('org_manager performance import rejected in database',()=>clients.manager.rpc('commit_perf_import',{p_org:'TESTORG',p_year:2099,p_upload:null,p_payload:{},p_allow_definitions:false,p_revision:null}));
  await rejected('org_entry performance import rejected in database',()=>clients.entry.rpc('commit_perf_import',{p_org:'TESTORG',p_year:2099,p_upload:null,p_payload:{},p_allow_definitions:false,p_revision:null}));
  const importReport = {...emptyReport('TESTORG',2099,'Q1','calendar'),source_upload_id:randomUUID()};
  await rejected('org_manager financial import rejected in database',()=>clients.manager.rpc('save_fin_report',{p_data:importReport,p_revision:null}));
  await rejected('org_entry financial import rejected in database',()=>clients.entry.rpc('save_fin_report',{p_data:importReport,p_revision:null}));
  await rejected('organization cannot create an import upload row',()=>clients.entry.from('uploads').insert({file_name:'forbidden.xlsx',file_path:'forbidden.xlsx',data_type:'نموذج الشراكات 2027',org_id:'TESTORG',period:'الكل',status:'preview'}));

  // Idempotent financial reminders before the reports are sent.
  ok(await clients.admin.rpc('generate_phase3_reminders',{p_today:'2099-07-23'}));
  ok(await clients.admin.rpc('generate_phase3_reminders',{p_today:'2099-07-23'}));
  const financeNotes = ok(await clients.manager.from('notifications').select('dedupe_key').like('dedupe_key','finance:TESTORG:2099:%'));
  record('financial reminders arrive once per institution/period/type',new Set(financeNotes.map(n=>n.dedupe_key)).size===financeNotes.length&&financeNotes.length===4,financeNotes.map(n=>n.dedupe_key));

  const parsed = parseFinance(new Uint8Array(financeWorkbook()),2099).data;
  parsed.org_id='TESTORG'; parsed.fiscal_year=2099; parsed.fiscal_type='calendar'; parsed.institution_approved_by='معتمد المؤسسة التجريبية';
  let changed = false;
  if (parsed.receivables[0]) parsed.receivables[0] = { ...parsed.receivables[0], due_date: '2020-01-01', status: 'pending' };
  else parsed.receivables.push({seq:1,project_entity:'اختبار متأخر',donor_name:'مانح اختبار',partner_id:null,amount:100,due_date:'2020-01-01',status:'pending'});
  q1Id = ok(await clients.entry.rpc('save_fin_report',{p_data:parsed,p_revision:null}));
  record('org_entry enters Q1 from the financial fixture',!!q1Id,q1Id);
  capture('entry','/portal','/mnt/documents/OID-Phase3-Finance-Draft.png','التقارير المالية');
  await rejected('org_entry cannot submit financial report',()=>clients.entry.rpc('submit_perf_document',{p_module:'fin_report',p_record:q1Id}));
  const finSub = ok(await clients.manager.rpc('submit_perf_document',{p_module:'fin_report',p_record:q1Id}));
  await rejected('organization editing locks while financial report is at office',()=>clients.entry.rpc('save_fin_report',{p_data:parsed,p_revision:null}));

  const partner = ok(await service.from('partners').select('id').limit(1).single());
  const staffRevision = ok(await clients.staff.from('fin_reports').select('updated_at').eq('id',q1Id).single()).updated_at;
  const reviewedData = structuredClone(parsed) as FinanceData;
  if (!reviewedData.cash[0]) throw new Error('fixture cash row missing');
  reviewedData.cash[0].opening = (reviewedData.cash[0].opening ?? 0) + 1;
  const firstRevenue = reviewedData.lines.find(l=>l.section==='revenue');
  if(!firstRevenue) throw new Error('fixture revenue row missing');
  firstRevenue.partner_id=partner.id;
  reviewedData.lines.push({seq:Math.max(0,...reviewedData.lines.filter(l=>l.section==='operational').map(l=>l.seq))+1,section:'operational',label:'مصروف مراجعة اختباري',standard_key:null,partner_id:null,funding_type:null,planned:100,actual:80});
  ok(await clients.staff.rpc('save_fin_report',{p_data:reviewedData,p_revision:staffRevision})); changed=true;
  ok(await clients.staff.rpc('review_submission',{p_id:finSub}));
  const reviewTimeChanges = ok(await clients.staff.rpc('submission_reviewer_changes',{p_id:finSub}));
  const reviewDisplay = visibleReviewerChanges(reviewTimeChanges as never[]);
  record('exactly three reviewer changes: cash opening, partner link and added expense',reviewDisplay.length===3&&reviewDisplay.some(c=>c.table_name==='fin_cash'&&c.display_fields.length===1&&c.display_fields[0]==='opening')&&reviewDisplay.some(c=>c.table_name==='fin_lines'&&c.display_fields.length===1&&c.display_fields[0]==='partner_id')&&reviewDisplay.some(c=>c.table_name==='fin_lines'&&reviewerAction(c)==='insert'&&c.display_fields.includes('label')),reviewDisplay.map(c=>({table:c.table_name,action:reviewerAction(c),fields:c.display_fields})));
  capture('staff',`/submissions/${finSub}`,'/mnt/documents/OID-Phase3-Finance-Review.png');
  const currentForApproval = ok(await clients.admin.from('fin_reports').select('*').eq('id',q1Id).single());
  const clean:FinanceData={org_id:currentForApproval.org_id,fiscal_year:currentForApproval.fiscal_year,quarter:currentForApproval.quarter,fiscal_type:currentForApproval.fiscal_type,prepared_by:currentForApproval.prepared_by,reviewed_by:currentForApproval.reviewed_by,institution_approved_by:currentForApproval.institution_approved_by,annual_budget:currentForApproval.annual_budget,lines:reviewedData.lines,cash:reviewedData.cash,receivables:reviewedData.receivables,payables:reviewedData.payables,notes:reviewedData.notes};
  ok(await clients.admin.rpc('approve_perf_document',{p_id:finSub,p_snapshot:snapshot(clean,[clean])}));
  const approved = ok(await clients.admin.from('fin_reports').select('*').eq('id',q1Id).single());
  const result = approved.snapshot.result;
  capture('manager','/portal','/mnt/documents/OID-Phase3-Finance-Approved.png','التقارير المالية');
  record('approved financial totals include exactly the three review edits',result.revenue.planned===120000&&result.revenue.actual===89000&&result.expenditure.planned===116100&&result.expenditure.actual===105380&&result.net.actual===-16380&&result.closing===38701,result);
  record('approved execution to date includes the added expense',Math.abs(approved.snapshot.toDate.expenditure*100-26.345)<0.0001,approved.snapshot.toDate);
  const adminChanges = ok(await clients.admin.rpc('submission_reviewer_changes',{p_id:finSub}));
  const orgChanges = ok(await clients.manager.rpc('submission_reviewer_changes',{p_id:finSub}));
  record('the same three reviewer changes remain visible to admin and institution',changed&&visibleReviewerChanges(adminChanges as never[]).length===3&&visibleReviewerChanges(orgChanges as never[]).length===3,visibleReviewerChanges(adminChanges as never[]).map(c=>({table:c.table_name,fields:c.display_fields})));

  const q2Wrong = {...emptyReport('TESTORG',2099,'Q2','calendar'),annual_budget:999999};
  q2Id = ok(await clients.entry.rpc('save_fin_report',{p_data:q2Wrong,p_revision:null}));
  const q2Saved = ok(await clients.entry.from('fin_reports').select('annual_budget').eq('id',q2Id).single());
  record('Q2 retains approved Q1 budget despite different input',Number(q2Saved.annual_budget)===Number(parsed.annual_budget),{q1:parsed.annual_budget,q2:q2Saved.annual_budget});
  const q2Bytes = financeWorkbook('Q2',999999); const q2Path=`finance/${randomUUID()}.xlsx`; q2UploadedPath=q2Path;
  const q2Stored = await clients.staff.storage.from('uploads').upload(q2Path,q2Bytes); if(q2Stored.error)throw q2Stored.error;
  const q2Upload = ok(await clients.staff.from('uploads').insert({file_name:'staff-q2.xlsx',file_path:q2Path,file_size:q2Bytes.length,data_type:'التقرير المالي الربعي',org_id:'TESTORG',period:'الكل',status:'preview'}).select('id').single());
  const q2Imported = {...parseFinance(new Uint8Array(q2Bytes),2099).data,org_id:'TESTORG',fiscal_year:2099,source_upload_id:q2Upload.id};
  const q2Revision = ok(await clients.staff.from('fin_reports').select('updated_at').eq('id',q2Id).single()).updated_at;
  ok(await clients.staff.rpc('save_fin_report',{p_data:q2Imported,p_revision:q2Revision}));
  staffOfficeSub = ok(await clients.staff.rpc('submit_office_fin_report',{p_record:q2Id}));
  const officeOrigin = ok(await clients.admin.from('submissions').select('origin,status').eq('id',staffOfficeSub).single());
  const q2ImportedBudget = ok(await clients.staff.from('fin_reports').select('annual_budget').eq('id',q2Id).single());
  record('staff financial import accepted as office request and Q1 budget retained',officeOrigin.origin==='office'&&officeOrigin.status==='reviewed'&&Number(q2ImportedBudget.annual_budget)===Number(parsed.annual_budget),officeOrigin);
  await rejected('staff cannot change approved Q1 budget',()=>clients.staff.rpc('correct_fin_report',{p_report:q1Id,p_value:500000,p_reason:'تغيير موازنة معتمدة للاختبار'}));
  const correctionSub = ok(await clients.manager.rpc('request_perf_correction',{p_report:q1Id,p_reason:'طلب تصحيح موازنة الربع الأول بعد الاعتماد'}));
  ok(await clients.admin.rpc('correct_fin_report',{p_report:q1Id,p_value:parsed.annual_budget,p_reason:'توثيق تصحيح الموازنة دون تغيير قيمتها'}));
  ok(await clients.admin.rpc('resolve_correction_request',{p_id:correctionSub,p_decision:'corrected',p_note:'تم التصحيح وتوثيق السبب للمؤسسة'}));

  let annual = selectFinance((await readFinance(clients.admin as never)).reports,'TESTORG',2099,'annual');
  record('annual report incomplete before four approved quarters',!!annual&&annual.missing.length>0,annual?.missing);
  for(const q of ['Q2','Q3','Q4'] as const) {
    let id = q==='Q2'?q2Id:'';
    const data = q==='Q2'?ok(await clients.admin.from('fin_reports').select('*').eq('id',id).single()):{...emptyReport('TESTORG',2099,q,'calendar'),annual_budget:parsed.annual_budget};
    if(!id) id=ok(await clients.admin.rpc('save_fin_report',{p_data:data,p_revision:null}));
    const full = ok(await clients.admin.from('fin_reports').select('*').eq('id',id).single());
    const d:FinanceData={org_id:'TESTORG',fiscal_year:2099,quarter:q,fiscal_type:'calendar',prepared_by:full.prepared_by,reviewed_by:full.reviewed_by,institution_approved_by:full.institution_approved_by,annual_budget:full.annual_budget,lines:q==='Q2'?q2Imported.lines:data.lines,cash:q==='Q2'?q2Imported.cash:data.cash,receivables:q==='Q2'?q2Imported.receivables:[],payables:q==='Q2'?q2Imported.payables:[],notes:q==='Q2'?q2Imported.notes:[]};
    ok(await clients.admin.rpc('transition_fin_report',{p_id:id,p_approve:true,p_revision:full.updated_at,p_snapshot:snapshot(d,[d]),p_reason:null}));
  }
  const approvedRows = (await readFinance(clients.admin as never)).reports.filter(r=>r.org_id==='TESTORG'&&r.fiscal_year===2099&&r.status==='approved');
  annual = selectFinance(approvedRows,'TESTORG',2099,'annual');
  record('annual report automatically complete after four approvals',approvedRows.length===4&&annual?.missing.length===0,annual?.missing);
  const officeOverdue = financeAlerts(approvedRows,[{id:'TESTORG',nameAr:'اختبار',nameEn:'Test'}],{TESTORG:2099},{TESTORG:'calendar'},'2099-12-31','ar');
  const orgOverdueNotes = ok(await clients.manager.from('notifications').select('id').ilike('type','%overdue%'));
  record('overdue alerts stay with office and never become institution notifications',officeOverdue.some(a=>a.id.startsWith('finance-overdue-'))&&orgOverdueNotes.length===0,officeOverdue.map(a=>a.id));

  // Expanded institution profile workflow.
  const existingInstitution = await service.from('institutions').select('*').eq('id','TESTORG').maybeSingle();
  institutionExisted=!!existingInstitution.data; originalTestInstitution=existingInstitution.data??null;
  if(!institutionExisted) ok(await service.from('institutions').insert({id:'TESTORG',name_ar:'مؤسسة تجريبية',name_en:'Test Institution',official_name_ar:'مؤسسة تجريبية',official_name_en:'Test Institution',org_structure_status:'updating',staff_updated_at:'2024-01-01T00:00:00Z'}));
  else ok(await service.from('institutions').update({org_structure_status:'updating',staff_updated_at:'2024-01-01T00:00:00Z'}).eq('id','TESTORG'));
  const membership = ok(await service.from('org_memberships').insert({org_id:'TESTORG',name:'عضوية اختبار',kind:'network',joined_year:2020}).select('id').single()); membershipId=membership.id;
  licenseId=randomUUID();
  const rows = [
    {table:'institutions',action:'update',row:{exec_name_ar:'مدير تجريبي معدل',staff_male:10,staff_female:5,hq_staff_male:4,hq_staff_female:3,org_structure_status:'updating',fields_of_work:['humanitarian','educational']}},
    {table:'org_licenses',action:'insert',row:{id:licenseId,license_number:'LIC-2099',issuing_authority:'جهة الاختبار',expires_on:'2099-06-30'}},
    {table:'org_memberships',action:'deactivate',row:{id:membershipId},reason:'إيقاف عضوية تجريبية بطلب المؤسسة'},
  ];
  profileSub = ok(await clients.entry.rpc('stage_institution_profile',{p_org:'TESTORG',p_rows:rows}));
  record('org_entry stages executive, license and membership changes',!!profileSub,profileSub);
  await rejected('org_entry cannot submit institution profile request',()=>clients.entry.rpc('submit_submission',{p_id:profileSub}));
  attachmentPath=`TESTORG/${profileSub}/${randomUUID()}-license.pdf`;
  const stored=await clients.entry.storage.from('institution-profile').upload(attachmentPath,new TextEncoder().encode('%PDF-1.4\n% test\n'),{contentType:'application/pdf'}); if(stored.error)throw stored.error;
  ok(await clients.entry.from('org_profile_attachments').insert({org_id:'TESTORG',submission_id:profileSub,file_path:attachmentPath,file_name:'license.pdf'}));
  ok(await clients.entry.rpc('stage_institution_profile',{p_org:'TESTORG',p_rows:[{table:'org_licenses',action:'insert',row:{id:licenseId,attachment_path:attachmentPath}}]}));
  ok(await clients.manager.rpc('submit_submission',{p_id:profileSub}));
  ok(await clients.staff.rpc('review_submission',{p_id:profileSub}));
  capture('staff',`/submissions/${profileSub}`,'/mnt/documents/OID-Phase3-Profile-Review.png');
  await rejected('staff cannot approve institution profile request',()=>clients.staff.rpc('approve_submission',{p_id:profileSub,p_resolutions:{}}));
  const approvedProfile=ok(await clients.admin.rpc('approve_submission',{p_id:profileSub,p_resolutions:{}})); record('admin applies institution profile request',approvedProfile.status==='approved',approvedProfile);
  capture('manager','/portal','/mnt/documents/OID-Phase3-Profile-Approved.png','البيانات المؤسسية');
  capture('manager','/portal','/mnt/documents/OID-Phase3-Profile-Lists.png','البيانات المؤسسية','القدرات الاستراتيجية والتنافسية');
  const updatedInstitution=ok(await clients.manager.from('institutions').select('*').eq('id','TESTORG').single());
  const savedLicense=ok(await clients.manager.from('org_licenses').select('*').eq('id',licenseId).single());
  const savedMembership=ok(await clients.manager.from('org_memberships').select('*').eq('id',membershipId).single());
  record('approved executive/license/deactivation and staff totals applied',updatedInstitution.exec_name_ar==='مدير تجريبي معدل'&&updatedInstitution.staff_total===15&&updatedInstitution.branch_staff_total===8&&savedLicense.attachment_path===attachmentPath&&savedMembership.is_active===false,{staff:updatedInstitution.staff_total,branches:updatedInstitution.branch_staff_total});
  const attachment = ok(await clients.admin.from('org_profile_attachments').select('approved').eq('file_path',attachmentPath).single()); record('pending attachment becomes approved with request',attachment.approved===true);
  const orgDelete = await clients.manager.from('org_licenses').delete().eq('id',licenseId);
  const licenseAfterOrgDelete = ok(await service.from('org_licenses').select('id').eq('id',licenseId));
  record('organization cannot physically delete list item',!!orgDelete.error||licenseAfterOrgDelete.length===1,{error:orgDelete.error?.message,remaining:licenseAfterOrgDelete.length});
  await rejected('developer cannot read attachment',()=>clients.developer.storage.from('institution-profile').download(attachmentPath));
  const developerContacts = await clients.developer.from('institutions').select('exec_phone,exec_email').eq('id','TESTORG');
  record('developer cannot read unmasked contacts directly',!!developerContacts.error||(developerContacts.data?.length??0)===0,{error:developerContacts.error?.message,visibleRows:developerContacts.data?.length??0});
  ok(await service.from('user_roles').update({org_id:'HAMDI'}).eq('user_id',ids.manager));
  await rejected('other institution cannot read attachment',()=>clients.manager.storage.from('institution-profile').download(attachmentPath));
  ok(await service.from('user_roles').update({org_id:'TESTORG'}).eq('user_id',ids.manager));

  ok(await clients.admin.rpc('generate_phase3_reminders',{p_today:'2099-05-01'}));
  ok(await clients.admin.rpc('generate_phase3_reminders',{p_today:'2099-05-01'}));
  const profileNotes = ok(await clients.manager.from('notifications').select('dedupe_key,type').like('dedupe_key','profile:TESTORG:%'));
  record('license/structure/staff reminders are idempotent',profileNotes.some(n=>n.type==='profile_expiring')&&profileNotes.some(n=>n.type==='profile_structure_updating')&&profileNotes.some(n=>n.type==='profile_staff_stale')&&new Set(profileNotes.map(n=>n.dedupe_key)).size===profileNotes.length,profileNotes);
  ok(await clients.admin.from('org_memberships').delete().eq('id',membershipId));
  record('admin alone can physically delete a list item',ok(await service.from('org_memberships').select('id').eq('id',membershipId)).length===0);

  const migrated = ok(await service.from('institutions').select('id,name_ar,name_en,official_name_ar,official_name_en,address,headquarters_address,budget,operating_budget_3yr,branches,branches_summary').in('id',['HAMDI','KAFI','TAYO','ZAD','ZF','ZUST']));
  record('all six institution records migrated without field loss',migrated.length===6&&migrated.every(r=>(r.id==='HAMDI'?r.official_name_ar==='منظمة حمدي للتنمية':r.official_name_ar===r.name_ar)&&r.official_name_en===r.name_en&&r.headquarters_address===r.address&&Number(r.operating_budget_3yr)===Number(r.budget)&&r.branches_summary===r.branches),migrated.map(r=>r.id));
  const dash = await readDashboardSnapshot();
  const header = dash.header?.institutions??[];
  record('dashboard active KPI total equals approved matrix sum',dash.totals.kpisCount===header.reduce((s,i)=>s+i.kpis_count,0)&&!header.some(i=>i.id==='TESTORG'),{total:dash.totals.kpisCount,header:header.map(i=>[i.id,i.kpis_count])});
  record('dashboard beneficiaries and budgets use typed approved sources',header.every(i=>i.beneficiaries===null||typeof i.beneficiaries==='number')&&header.every(i=>i.budget_source===null||i.budget_source==='q1'||i.budget_source==='profile'),header);
  const roleHeaders = [] as {role:Role;header:unknown}[];
  for (const role of ['admin','staff','developer','viewer'] as const) roleHeaders.push({role,header:(await readDashboardSnapshot(clients[role] as never)).header});
  record('dashboard header identical for all four office roles',roleHeaders.every(r=>JSON.stringify(r.header)===JSON.stringify(roleHeaders[0]?.header)),roleHeaders.map(r=>r.role));
  capture('admin','/dashboard','/mnt/documents/OID-Phase3-Dashboard-Header.png');
} catch(e) {
  if(!results.some(r=>!r.passed)) results.push({check:'runner',passed:false,detail:e instanceof Error?e.message:String(e)});
  console.error(e);
} finally {
  await cleanupTestNotifications(service as never,RUN_STARTED_AT);
  if(attachmentPath) await service.storage.from('institution-profile').remove([attachmentPath]);
  if(q2UploadedPath){await service.storage.from('uploads').remove([q2UploadedPath]);await service.from('uploads').delete().eq('file_path',q2UploadedPath);}
  await service.from('org_profile_attachments').delete().eq('org_id','TESTORG');
  for(const table of testTables) await service.from(table).delete().eq('org_id','TESTORG');
  await service.from('submissions').delete().eq('org_id','TESTORG');
  if(clients.admin){
    const fins=await service.from('fin_reports').select('id,status,updated_at').eq('org_id','TESTORG').eq('fiscal_year',2099);
    for(const fin of fins.data??[]){if(fin.status==='approved')await clients.admin.rpc('transition_fin_report',{p_id:fin.id,p_approve:false,p_revision:fin.updated_at,p_reason:'تنظيف بيانات اختبار المرحلة الثالثة'});await service.from('fin_reports').delete().eq('id',fin.id);}
  }
  if(institutionExisted&&originalTestInstitution) await service.from('institutions').update(originalTestInstitution).eq('id','TESTORG');
  else await service.from('institutions').delete().eq('id','TESTORG');
  for(const role of Object.keys(emails) as Role[]){if(!ids[role])continue;await service.from('user_roles').update({is_active:false,org_id:role==='manager'||role==='entry'?'TESTORG':null}).eq('user_id',ids[role]);await service.auth.admin.updateUserById(ids[role],{ban_duration:'876000h'});}
  const summary={generated_at:new Date().toISOString(),passed:results.filter(r=>r.passed).length,failed:results.filter(r=>!r.passed).length,results};
  writeFileSync('/mnt/documents/OID-Portal-Phase3-Test-Matrix-v2.json',JSON.stringify(summary,null,2));
  console.log(`MATRIX ${summary.passed} passed / ${summary.failed} failed`);
}
if(results.some(r=>!r.passed))process.exitCode=1;
