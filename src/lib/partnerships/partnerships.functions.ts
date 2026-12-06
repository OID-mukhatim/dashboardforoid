import { requireSection } from "@/lib/access/section-middleware";
import {createServerFn} from '@tanstack/react-start';
import {requireSupabaseAuth} from '@/integrations/supabase/auth-middleware';
import {z} from 'zod';
import {TABLES,type Dataset,type TableName} from './types';
const uploadInput=z.object({uploadId:z.string().uuid(),orgId:z.string(),decisions:z.record(z.string(),z.string()).default({})});
export const resolvePartnerReview=createServerFn({method:'POST'}).middleware([requireSupabaseAuth, requireSection("partnerships", "portal.partnerships", true)]).inputValidator((d:unknown)=>z.object({id:z.string().uuid(),flag:z.object({field:z.string(),issue:z.literal('conflicting_value'),raw_value:z.record(z.string(),z.unknown()),source_org_id:z.string().optional()}),accept:z.boolean()}).parse(d)).handler(async({context,data})=>{
 const {requireEditor}=await import('./data.server');await requireEditor(context.supabase,context.userId);
 const r=await context.supabase.rpc('resolve_partner_review',{p_id:data.id,p_flag:data.flag as never,p_accept:data.accept});if(r.error)throw new Error(r.error.message);return {ok:true};
});
export const loadPartnerships=createServerFn({method:'GET'}).middleware([requireSupabaseAuth, requireSection("partnerships", "portal.partnerships", false)]).handler(async({context})=>{
 await (await import('../org-registry.server')).loadOrgRegistry(context.supabase);
 const {readPartnerships}=await import('./data.server');return JSON.stringify(await readPartnerships(context.supabase));
});
export const savePartnershipRows=createServerFn({method:'POST'}).middleware([requireSupabaseAuth, requireSection("partnerships", "portal.partnerships", true)]).inputValidator((d:unknown)=>z.object({rows:z.array(z.object({table:z.enum(TABLES),row:z.record(z.string(),z.unknown())})).max(10)}).parse(d)).handler(async({context,data})=>{
 const {requireEditor,cleanRow,readPartnerships}=await import('./data.server');await requireEditor(context.supabase,context.userId);
 const payload:Record<string,unknown[]>={};for(const {table,row} of data.rows){const value=cleanRow(table,row);value['id']??=crypto.randomUUID();(payload[table]??=[]).push(value);}
 if(payload['partners']?.length){const {samePartner}=await import('./normalize');const current=await readPartnerships(context.supabase);for(const incoming of payload['partners'] as Dataset['partners']){if(!current.partners.some(p=>p.id===incoming.id)&&current.partners.some(p=>samePartner(p,incoming)))throw new Error('duplicate_partner');}}
 const {data:revision,error}=await context.supabase.rpc('partnership_revision');if(error)throw new Error(error.message);
 const r=await context.supabase.rpc('commit_partnership_import',{p_payload:payload as never,p_revision:revision,p_upload:null as never});if(r.error)throw new Error(r.error.message);return {ok:true};
});
export const deletePartnershipRow=createServerFn({method:'POST'}).middleware([requireSupabaseAuth, requireSection("partnerships", "portal.partnerships", true)]).inputValidator((d:unknown)=>z.object({table:z.enum(TABLES),id:z.string().uuid()}).parse(d)).handler(async({context,data})=>{
 const {requireEditor}=await import('./data.server');await requireEditor(context.supabase,context.userId);const r=await context.supabase.from(data.table).delete().eq('id',data.id);if(r.error)throw new Error(r.error.message);return {ok:true};
});
export const mergePartners=createServerFn({method:'POST'}).middleware([requireSupabaseAuth, requireSection("partnerships", "portal.partnerships", true)]).inputValidator((d:unknown)=>z.object({keep:z.string().uuid(),remove:z.string().uuid()}).parse(d)).handler(async({context,data})=>{
 const {requireEditor}=await import('./data.server');await requireEditor(context.supabase,context.userId,true);const r=await context.supabase.rpc('merge_partners',{p_keep:data.keep,p_remove:data.remove});if(r.error)throw new Error(r.error.message);return {ok:true};
});
async function preview(context:any,data:z.infer<typeof uploadInput>){
 const {requireEditor,readPartnerships}=await import('./data.server');await requireEditor(context.supabase,context.userId,false,data.orgId);
 await (await import('../org-registry.server')).loadOrgRegistry(context.supabase,true);
 const {data:upload,error}=await context.supabase.from('uploads').select('*').eq('id',data.uploadId).single();if(error||!upload||!['ملفات الشراكات (النسخ السابقة)','نموذج الشراكات 2027'].includes(upload.data_type))throw new Error('invalid_upload');
 const {data:file,error:e}=await context.supabase.storage.from('uploads').download(upload.file_path);if(e||!file)throw new Error('file_unavailable');if(file.size>10*1024*1024)throw new Error('file_too_large');
 const {parseWorkbook}=await import('./parser');const {buildPreview}=await import('./preview');const {data:beforeRevision,error:beforeError}=await context.supabase.rpc('partnership_revision');if(beforeError)throw new Error(beforeError.message);const current=await readPartnerships(context.supabase);const parsed=parseWorkbook(new Uint8Array(await file.arrayBuffer()),data.orgId);parsed.data.partnerships.forEach(p=>p['source_upload_id']=upload.id);
 const result=buildPreview(parsed,current,data.decisions);const {data:revision,error:r}=await context.supabase.rpc('partnership_revision');if(r)throw new Error(r.message);if(revision!==beforeRevision)throw new Error('stale_preview');return {...result,revision,fileName:upload.file_name};
}
export const previewPartnershipImport=createServerFn({method:'POST'}).middleware([requireSupabaseAuth, requireSection("partnerships", "portal.partnerships", true)]).inputValidator((d:unknown)=>uploadInput.parse(d)).handler(async({context,data})=>JSON.stringify(await preview(context,data)));
export const approvePartnershipImport=createServerFn({method:'POST'}).middleware([requireSupabaseAuth, requireSection("partnerships", "portal.partnerships", true)]).inputValidator((d:unknown)=>uploadInput.extend({revision:z.string()}).parse(d)).handler(async({context,data})=>{
 const p=await preview(context,data);if(p.errors.length||p.candidates.length)throw new Error('unresolved_preview');if(p.revision!==data.revision)throw new Error('stale_preview');const {cleanRow}=await import('./data.server');
 const payload=Object.fromEntries(TABLES.map(table=>[table,(p.data[table] as Record<string,unknown>[]).map(r=>cleanRow(table,r))]));
 const {error}=await context.supabase.rpc('commit_partnership_import',{p_payload:payload as never,p_revision:p.revision,p_upload:data.uploadId});if(error)throw new Error(error.message);return p.counts;
});
