import type {SupabaseClient} from '@supabase/supabase-js';
import type {Database} from '@/integrations/supabase/types';
import {TABLES,type Dataset,type TableName} from './types';
export async function readPartnerships(sb:SupabaseClient<Database>):Promise<Dataset>{const res=await Promise.all(TABLES.map(t=>t==='partnerships'?sb.from(t).select('*').not('org_id','is',null):sb.from(t).select('*')));for(const r of res)if(r.error)throw new Error(r.error.message);return Object.fromEntries(TABLES.map((t,i)=>[t,res[i]?.data??[]])) as unknown as Dataset;}
/** Active role check; institution roles pass only for their own institution and are still limited by database rules. */
export async function requireEditor(sb:SupabaseClient<Database>,userId:string,admin=false,orgId?:string){const {data,error}=await sb.from('user_roles').select('role,org_id,is_active,expires_at').eq('user_id',userId).maybeSingle();if(error)throw new Error(error.message);const ok=!!data&&data.is_active&&(!data.expires_at||new Date(data.expires_at)>new Date());if(!ok)throw new Error('forbidden');if(admin){if(data.role!=='admin')throw new Error('forbidden');return;}if(['admin','staff','developer'].includes(data.role))return;if(['org_manager','org_entry'].includes(data.role)&&orgId&&data.org_id===orgId)return;throw new Error('forbidden');}
export const fields:Record<TableName,string[]>={
 partners:['id','name_ar','name_en','network_org_id','type','sector','country','city','website','background','aliases','review_flags'],
 partnerships:['id','code','legacy_code','org_id','partner_id','role','donor_funder','areas_of_cooperation','programs_of_interest','geographic_coverage','has_mou','mou_no','signed_on','expires_on','signed_on_precision','status','contact_name','contact_position','contact_email','contact_phone','focal_person','remarks','review_flags','source_upload_id'],
 partnership_followups:['id','partnership_id','project','followup_date','activity','progress','challenges','actions','recommendations','next_followup_date','focal_person','review_flags'],
 partnership_results:['id','partnership_id','project','start_date','end_date','focal_person','result','description','impact','lessons','challenges','recommendations','review_flags'],
 partnership_assessments:['id','partnership_id','project','reason','period_from','period_to','period_text','assessor',...Array.from({length:13},(_,i)=>`s${String(i+1).padStart(2,'0')}`),'results','lessons','challenges','recommendations','final_recommendation','review_flags'],
};
export function cleanRow(table:TableName,row:Record<string,unknown>){return Object.fromEntries(Object.entries(row).filter(([k])=>fields[table].includes(k)));}
