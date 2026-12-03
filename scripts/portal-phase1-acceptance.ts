/* Development-only acceptance. No application import or server endpoint. */
import { cleanupTestNotifications } from './test-cleanup';
import { createClient } from '@supabase/supabase-js';
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
const RUN_STARTED_AT = new Date().toISOString();
const url=process.env['SUPABASE_URL']??'',key=process.env['SUPABASE_PUBLISHABLE_KEY']??process.env['VITE_SUPABASE_PUBLISHABLE_KEY']??'';
const service=createClient(url,process.env['SUPABASE_SERVICE_ROLE_KEY']??'',{auth:{persistSession:false}});
const roles=['admin','staff','developer','viewer','org_manager','org_entry'] as const;
const emails={admin:'test-admin@oid-test.local',staff:'test-staff@oid-test.local',developer:'test-developer@oid-test.local',viewer:'test-viewer@oid-test.local',org_manager:'test-org-manager@oid-test.local',org_entry:'test-org-entry@oid-test.local'};
const clients:Record<string,ReturnType<typeof createClient>>={},ids:Record<string,string>={};
const results:{check:string;passed:boolean}[]=[];
function assert(check:string,passed:boolean){results.push({check,passed});if(!passed)throw new Error(check);}
function ok(r:any){if(r.error)throw r.error;return r.data;}
let sub='';let partnership='';let oldNotes:unknown;let original:Record<string,unknown>|null=null;
try{
 const users=ok(await service.auth.admin.listUsers({perPage:1000})).users;
 for(const role of roles){
  const user=users.find((u:any)=>u.email===emails[role]);if(!user)throw new Error('missing test account');ids[role]=user.id;
  const password=randomBytes(32).toString('base64url');
  ok(await service.auth.admin.updateUserById(user.id,{password,ban_duration:'none'}));
  ok(await service.from('user_roles').update({is_active:true,must_change_password:false}).eq('user_id',user.id));
  const c=createClient(url,key,{auth:{persistSession:false}});clients[role]=c;
  const login=await c.auth.signInWithPassword({email:emails[role],password});assert(`${role}: sign in`,!login.error&&login.data.user?.id===user.id);
  const profile=ok(await c.from('user_roles').select('role,is_active').eq('user_id',user.id).single());assert(`${role}: assigned active role`,profile.role===role&&profile.is_active===true);
  const organizations=ok(await c.from('organizations').select('id'));assert(`${role}: organization visibility`,role.startsWith('org_')?organizations.length===1&&organizations[0].id==='TESTORG':organizations.length>=6);
  const notes=ok(await c.from('notifications').select('user_id'));assert(`${role}: private notification scope`,notes.every((n:any)=>n.user_id===user.id));
  const plans=ok(await c.from('perf_plans').select('org_id'));assert(`${role}: plan isolation`,role.startsWith('org_')?plans.every((p:any)=>p.org_id==='TESTORG'):plans.length>0);
  const r=await c.rpc('perf_correct',{p_plan:'00000000-0000-4000-8000-000000000001',p_period:'Q2',p_table:'user_roles',p_record:user.id,p_field:'role',p_value:'admin',p_reason:'اختبار رفض جدول غير مصرح'});assert(`${role}: forbidden correction rejected`,!!r.error);
 }
 const manager=clients['org_manager'],entry=clients['org_entry'],admin=clients['admin'],staff=clients['staff'];if(!manager||!entry||!admin||!staff)throw new Error('missing sessions');
 const p=ok(await service.from('partnerships').select('*').eq('org_id','TESTORG').limit(1).single());partnership=p.id;oldNotes=p.notes;original=p;
 sub=ok(await manager.rpc('stage_submission_rows',{p_org:'TESTORG',p_rows:[{table:'partnerships',row:{...p,notes:'ملاحظة قبول المرحلة الأولى'}}]}));
 const staged=ok(await manager.from('submission_items').select('id').eq('submission_id',sub));assert('institution stages a draft partnership request',staged.length===1);
 const send=await entry.rpc('submit_submission',{p_id:sub});assert('institution entry cannot submit',!!send.error);
 ok(await manager.rpc('submit_submission',{p_id:sub}));assert('manager submits',ok(await manager.from('submissions').select('status').eq('id',sub).single()).status==='submitted');
 ok(await staff.rpc('review_submission',{p_id:sub}));assert('staff reviews',ok(await admin.from('submissions').select('status').eq('id',sub).single()).status==='reviewed');
 const approveStaff=await staff.rpc('approve_submission',{p_id:sub,p_resolutions:{}});assert('staff cannot approve',!!approveStaff.error);
 ok(await admin.rpc('approve_submission',{p_id:sub,p_resolutions:{}}));assert('admin atomically approves and institution reads back',ok(await manager.from('partnerships').select('notes').eq('id',partnership).single()).notes==='ملاحظة قبول المرحلة الأولى');
}finally{
 await cleanupTestNotifications(service as never, RUN_STARTED_AT);
 if(partnership)await service.from('partnerships').update({notes:oldNotes,updated_at:original?.['updated_at']}).eq('id',partnership);
 if(sub)await service.from('submissions').delete().eq('id',sub).eq('org_id','TESTORG');
 for(const id of Object.values(ids)){await service.from('user_roles').update({is_active:false}).eq('user_id',id);await service.auth.admin.updateUserById(id,{ban_duration:'876000h'});}
 writeFileSync('/mnt/documents/OID-Portal-Phase1-Test-Matrix-Repairs-v2.json',JSON.stringify({passed:results.filter(r=>r.passed).length,failed:results.filter(r=>!r.passed).length,results},null,2));
}
console.log(`Phase 1: ${results.length} passed`);