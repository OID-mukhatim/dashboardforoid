import {describe,it,expect,beforeAll,afterAll} from 'vitest';
import {readFileSync} from 'node:fs';
import {createClient} from '@supabase/supabase-js';
import type {Database} from '@/integrations/supabase/types';
const enabled=process.env['PARTNERSHIP_DATABASE_TESTS']==='1';
function tokenIn(value:unknown):string|null{if(!value||typeof value!=='object')return null;const obj=value as Record<string,unknown>;if(typeof obj['access_token']==='string')return obj['access_token'];for(const v of Object.values(obj)){const token=tokenIn(v);if(token)return token;}return null;}
const token=enabled?tokenIn(JSON.parse(readFileSync('/root/.cache/lovable-auth/session.json','utf8'))):null;
const sb=enabled?createClient<Database>(process.env['SUPABASE_URL']??'',process.env['SUPABASE_PUBLISHABLE_KEY']??'',{global:{headers:{Authorization:`Bearer ${token??''}`}},auth:{persistSession:false}}):null;
const ok=<T>(r:{data:T;error:{message:string}|null})=>{if(r.error)throw new Error(r.error.message);return r.data;};
describe.skipIf(!enabled)('Partnership authenticated atomic database journey',()=>{
 const c=()=>{if(!sb)throw new Error('session');return sb;};const a=crypto.randomUUID(),b=crypto.randomUUID(),p=crypto.randomUUID(),q=crypto.randomUUID(),f=crypto.randomUUID();let code='';
 const revision=async()=>{const value=ok(await c().rpc('partnership_revision'));if(!value)throw new Error('Missing revision');return value;};
 beforeAll(async()=>{const auth=await c().auth.getUser();if(auth.error)throw new Error(auth.error.message);expect(auth.data.user?.email).toBe('mukhatim2@gmail.com');const payload={partners:[{id:a,name_en:'Temporary partnership acceptance A',type:'other',aliases:[]},{id:b,name_en:'Temporary partnership acceptance B',type:'other',aliases:[]}],partnerships:[{id:p,org_id:'TESTORG',partner_id:a,role:'technical',status:'negotiating',signed_on_precision:'day'},{id:q,org_id:'TESTORG',partner_id:b,role:'training',status:'negotiating',signed_on_precision:'day'}],partnership_followups:[{id:f,partnership_id:q,project:'Temporary acceptance project',progress:50}]};ok(await c().rpc('commit_partnership_import',{p_payload:payload as never,p_revision:await revision(),p_upload:null as never}));const row=ok(await c().from('partnerships').select('code').eq('id',p).single());code=row?.code??'';});
 afterAll(async()=>{ok(await c().from('partnerships').delete().in('id',[p,q]));ok(await c().from('partners').delete().in('id',[a,b]));});
 it('generates unique institution codes and defaults new status',async()=>{const rows=ok(await c().from('partnerships').select('code,status').in('id',[p,q]));expect(rows).toHaveLength(2);expect(new Set((rows??[]).map(r=>r.code)).size).toBe(2);expect(code).toMatch(/^TESTORG-P\d{3,}$/);expect(rows?.every(r=>r.status==='negotiating')).toBe(true);});
 it('partial updates preserve the rest and never renumber',async()=>{ok(await c().rpc('write_partnership_row',{p_table:'partnerships',p_row:{id:p,remarks:'Temporary edited remark'} as never}));const row=ok(await c().from('partnerships').select('code,remarks,status,partner_id').eq('id',p).single());expect(row).toMatchObject({code,remarks:'Temporary edited remark',status:'negotiating',partner_id:a});});
 it('rejects a stale preview without writing any row',async()=>{const r=await c().rpc('commit_partnership_import',{p_payload:{partnerships:[{id:p,remarks:'Must not save'}]} as never,p_revision:'invalid_revision',p_upload:null as never});expect(r.error?.message).toContain('stale_preview');expect(ok(await c().from('partnerships').select('remarks').eq('id',p).single())?.remarks).toBe('Temporary edited remark');});
 it('rolls back the entire batch when a later row is invalid',async()=>{const r=await c().rpc('commit_partnership_import',{p_payload:{partnerships:[{id:p,remarks:'Must roll back'}],partnership_followups:[{id:f,progress:101}]} as never,p_revision:await revision(),p_upload:null as never});expect(r.error).not.toBeNull();expect(ok(await c().from('partnerships').select('remarks').eq('id',p).single())?.remarks).toBe('Temporary edited remark');});
 it('database enforces score 1–5 and progress 0–100',async()=>{expect((await c().from('partnership_assessments').insert({partnership_id:p,s01:0})).error).not.toBeNull();expect((await c().from('partnership_assessments').insert({partnership_id:p,s01:6})).error).not.toBeNull();expect((await c().from('partnership_followups').update({progress:-1}).eq('id',f)).error).not.toBeNull();});
 it('protects code and institution from subsequent changes',async()=>{expect((await c().from('partnerships').update({code:'TESTORG-P999999'}).eq('id',p)).error).not.toBeNull();expect((await c().from('partnerships').update({org_id:'KAFI'}).eq('id',p)).error).not.toBeNull();});
 it('accept incoming changes the field, removes only its flag and records the audited transition',async()=>{
  const flag={field:'country',issue:'conflicting_value',source_org_id:'KAFI',raw_value:{existing:'Current country',incoming:'Incoming country'}},other={field:'city',issue:'missing_value',raw_value:null};
  ok(await c().from('partners').update({country:'Current country',review_flags:[flag,other]}).eq('id',a));
  ok(await c().rpc('resolve_partner_review',{p_id:a,p_flag:flag,p_accept:true}));
  expect(ok(await c().from('partners').select('country,review_flags').eq('id',a).single())).toMatchObject({country:'Incoming country',review_flags:[other]});
  const audit=ok(await c().from('audit_log').select('*').eq('record_id',a));
  expect(audit?.some(r=>(r.old_data as Record<string,unknown>)?.['country']==='Current country'&&(r.new_data as Record<string,unknown>)?.['country']==='Incoming country'&&JSON.stringify((r.new_data as Record<string,unknown>)?.['review_flags'])===JSON.stringify([other]))).toBe(true);
 });
 it('keep current removes the flag, preserves the field and records the flag decision',async()=>{
  const flag={field:'country',issue:'conflicting_value',source_org_id:'HAMDI',raw_value:{existing:'Incoming country',incoming:'Rejected country'}};
  ok(await c().from('partners').update({review_flags:[flag]}).eq('id',a));
  ok(await c().rpc('resolve_partner_review',{p_id:a,p_flag:flag,p_accept:false}));
  expect(ok(await c().from('partners').select('country,review_flags').eq('id',a).single())).toMatchObject({country:'Incoming country',review_flags:[]});
  const audit=ok(await c().from('audit_log').select('*').eq('record_id',a));
  const decision=audit?.find(r=>{const old=(r.old_data as Record<string,unknown>)?.['review_flags'];return Array.isArray(old)&&old.some(f=>f&&typeof f==='object'&&(f as Record<string,any>)['raw_value']?.['incoming']==='Rejected country')&&Array.isArray((r.new_data as Record<string,unknown>)?.['review_flags'])&&((r.new_data as Record<string,unknown>)['review_flags'] as unknown[]).length===0;});
  expect(decision?.new_data).toMatchObject({country:'Incoming country',review_flags:[]});
 });
 it('a stale or forged conflict cannot change a partner',async()=>{
  const r=await c().rpc('resolve_partner_review',{p_id:a,p_flag:{field:'country',issue:'conflicting_value',raw_value:{incoming:'Forged country'}},p_accept:true});
  expect(r.error?.message).toContain('stale_preview');expect(ok(await c().from('partners').select('country').eq('id',a).single())?.country).toBe('Incoming country');
 });
 it('stores an omitted assessment reason as null, not periodic',async()=>{
  const row=ok(await c().from('partnership_assessments').insert({partnership_id:p,s01:5}).select('reason').single());expect(row?.reason).toBeNull();
 });
 it('admin merge transfers relationships and retains their children',async()=>{ok(await c().rpc('merge_partners',{p_keep:a,p_remove:b}));expect(ok(await c().from('partners').select('id').eq('id',b).maybeSingle())).toBeNull();expect(ok(await c().from('partnerships').select('partner_id').eq('id',q).single())?.partner_id).toBe(a);expect(ok(await c().from('partnership_followups').select('partnership_id,progress').eq('id',f).single())).toMatchObject({partnership_id:q,progress:50});});
 it('writes audit records for the new tables',async()=>{const records=ok(await c().from('audit_log').select('table_name,record_id').in('record_id',[a,p,f]));expect(records?.some(r=>r.table_name==='partners')).toBe(true);expect(records?.some(r=>r.table_name==='partnerships')).toBe(true);expect(records?.some(r=>r.table_name==='partnership_followups')).toBe(true);});
});
