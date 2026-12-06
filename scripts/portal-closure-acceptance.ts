/* Real-session closure checks. Test artifacts stay in TESTORG and are removed in finally. */
import {createClient} from '@supabase/supabase-js';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {defaultSections,SECTION_KEYS} from '../src/lib/access/sections';
import {emptyReport} from '../src/lib/finance/types';
const url=process.env['SUPABASE_URL']??'',key=process.env['SUPABASE_PUBLISHABLE_KEY']??process.env['VITE_SUPABASE_PUBLISHABLE_KEY']??'';
const service=createClient(url,process.env['SUPABASE_SERVICE_ROLE_KEY']??'',{auth:{persistSession:false}});
const credentials=JSON.parse(readFileSync('/tmp/browser/portal-test-credentials.json','utf8')) as Record<string,string>;
const clients:Record<string,ReturnType<typeof createClient>>={},ids:Record<string,string>={};
const results:{check:string;passed:boolean;detail?:string}[]=[];
const check=(name:string,pass:boolean,detail?:string)=>{results.push({check:name,passed:pass,...(detail?{detail}:{})});console.log(pass?'PASS':'FAIL',name);if(!pass)throw new Error(name);};
const ok=<T>(r:{data:T;error:unknown}):T=>{if(r.error)throw r.error;return r.data;};
const roles={'admin':'admin','staff':'staff','viewer':'viewer','developer':'developer','org-manager':'org_manager','org-entry':'org_entry'} as const;
for(const role of Object.keys(roles)){
 const c=createClient(url,key,{auth:{persistSession:false}}),email=`test-${role}@oid-test.local`;const pass=credentials[email];if(!pass)throw new Error('credentials_missing');
 const sign=ok(await c.auth.signInWithPassword({email,password:pass}));if(!sign.user)throw new Error('session_missing');clients[role]=c;ids[role]=sign.user.id;
}
const admin=clients['admin'],entry=clients['org-entry'],manager=clients['org-manager'],staff=clients['staff'],viewer=clients['viewer'];
if(!admin||!entry||!manager||!staff||!viewer)throw new Error('sessions_missing');
const oldAccess=ok(await service.from('user_section_access').select('*').in('user_id',Object.values(ids)));
const beforeYear=ok(await service.from('org_active_years').select('*').eq('org_id','TESTORG').maybeSingle());
const gid=randomUUID(),notification=randomUUID();let reportId='';
try{
 for(const [name,role] of Object.entries(roles)) {const id=ids[name];if(id)ok(await admin.rpc('save_user_sections',{p_user:id,p_sections:defaultSections(role)}));}
 const ownStaff=ids['staff'];if(!ownStaff)throw new Error('missing_staff');
 for(const [table,payload] of [
  ['gap_scores',{id:gid,org_id:'TESTORG',domain_index:0,domain_name:'closure',score:3,period:'closure'}],
  ['governance_policies',{id:gid,org_id:'TESTORG',policy_id:'closure-policy',status:'approved',note:'closure'}],
  ['org_active_years',{org_id:'TESTORG',active_year:2099,fiscal_type:'calendar'}],
  ['section_order',{user_id:ownStaff,sections:['dashboard']}],
 ] as const){
  const denied=await staff.from(table).upsert(payload as never);check(`staff cannot write ${table}`,!!denied.error);
 }
 const gap=await admin.from('gap_scores').insert({id:gid,org_id:'TESTORG',domain_index:0,domain_name:'closure',score:3,period:'closure'});check('admin gap accepted',!gap.error);
 const gov=await admin.from('governance_policies').insert({id:gid,org_id:'TESTORG',policy_id:'closure-policy',status:'approved',note:'closure'});check('admin governance accepted',!gov.error);
 const year=await admin.from('org_active_years').upsert({org_id:'TESTORG',active_year:beforeYear?.active_year??2026,fiscal_type:beforeYear?.fiscal_type??'calendar'});check('admin active-year accepted without changing its value',!year.error);
 const order=await admin.from('section_order').upsert({user_id:ids['admin'],sections:['@0','dashboard']},{onConflict:'user_id'});check('admin own section order accepted',!order.error);
 const onlyFinance=Object.fromEntries(SECTION_KEYS.map(k=>[k,k==='portal.finance'?'entry':'hidden']));
 const entryId=ids['org-entry'];if(!entryId)throw new Error('missing_entry');ok(await admin.rpc('save_user_sections',{p_user:entryId,p_sections:onlyFinance}));
 reportId=ok(await entry.rpc('save_fin_report',{p_data:emptyReport('TESTORG',2098,'Q1','calendar'),p_revision:null}));check('finance-only institution entry creates financial draft',!!reportId);
 const staged=await entry.rpc('stage_submission_rows',{p_org:'TESTORG',p_rows:[{table:'partnerships',row:{id:randomUUID(),org_id:'TESTORG',status:'active'}}]});check('finance-only institution cannot stage a partnership',!!staged.error);
 const ps=ok(await entry.from('partnerships').select('*'));check('hidden partnerships read returns no rows',ps.length===0);
 const profile=await entry.rpc('stage_institution_profile',{p_org:'TESTORG',p_rows:[{table:'institutions',row:{exec_name_ar:'denied'}}]});check('hidden institution profile cannot stage',!!profile.error);
 const send=await entry.rpc('submit_perf_document',{p_module:'fin_report',p_record:reportId});check('institution entry cannot send even with finance entry',!!send.error);
 const managerId=ids['org-manager'];if(!managerId)throw new Error('missing_manager');
 ok(await admin.rpc('save_user_sections',{p_user:managerId,p_sections:{...defaultSections('org_manager'),governance:'read'}}));
 const rawGov=ok(await manager.from('governance_policies').select('*'));check('office governance table not opened directly to institutions',rawGov.length===0);
 const writeGov=await manager.from('governance_policies').insert({org_id:'TESTORG',policy_id:'bad',status:'approved'});check('institution governance read cannot write',!!writeGov.error);
 const viewId=ids['viewer'];if(!viewId)throw new Error('missing_viewer');const invalid=await admin.rpc('save_user_sections',{p_user:viewId,p_sections:{finance:'entry'}});check('viewer entry rejected by database validator',!!invalid.error);
 ok(await admin.rpc('save_user_sections',{p_user:ownStaff,p_sections:{...defaultSections('staff'),partnerships:'hidden'}}));
 const staffAccess=ok(await staff.rpc('my_section_access')) as Record<string,string>;check('staff hidden partnerships read from authoritative access',staffAccess['partnerships']==='hidden');
 const locked=await admin.rpc('save_user_sections',{p_user:ownStaff,p_sections:{users:'read'}});check('locked staff users permission rejected',!!locked.error);
 const external=await staff.rpc('save_user_sections',{p_user:viewId,p_sections:{finance:'read'}});check('non-admin cannot edit account sections',!!external.error);
 const adminId=ids['admin'];if(!adminId)throw new Error('missing_admin');
 ok(await service.from('notifications').insert({id:notification,user_id:ownStaff,org_id:'TESTORG',type:'submission_approved',title:'notif.submission_approved',params:{orgId:'TESTORG'},link:'/submissions'}));
 const tamper=await staff.from('notifications').update({title:'tampered'}).eq('id',notification);check('notification non-read_at mutation rejected',!!tamper.error);
 const read=await staff.from('notifications').update({read_at:new Date().toISOString()}).eq('id',notification);check('active user may mark own notification read',!read.error);
 ok(await service.from('user_roles').update({is_active:false}).eq('user_id',ownStaff));
 const inactive=await staff.rpc('mark_notifications_read');check('inactive session cannot mark all read',!!inactive.error);
 ok(await service.from('user_roles').update({is_active:true}).eq('user_id',ownStaff));
 // API read policy stays role-based for office accounts; application/server section guards are tested separately in browser.
}finally{
 if(reportId)ok(await service.from('fin_reports').delete().eq('id',reportId));
 ok(await service.from('submissions').delete().eq('org_id','TESTORG').eq('module','partnerships').eq('status','draft'));
 ok(await service.from('gap_scores').delete().eq('id',gid));ok(await service.from('governance_policies').delete().eq('id',gid));
 ok(await service.from('notifications').delete().eq('id',notification));
 if(beforeYear)ok(await service.from('org_active_years').upsert(beforeYear));else ok(await service.from('org_active_years').delete().eq('org_id','TESTORG'));
 for(const r of oldAccess)ok(await service.from('user_section_access').upsert(r,{onConflict:'user_id,section_key'}));
 mkdirSync('/tmp/browser/closure',{recursive:true});writeFileSync('/tmp/browser/closure/database-matrix.json',JSON.stringify(results,null,2));
}
console.log(`${results.length}/${results.length} passed`);
