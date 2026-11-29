import type {Dataset,Flag} from './types';
import {ORGS} from '../org-registry';
import {optionLabel} from './ui-text';

export function conflictValues(flag:Flag){
 const value=flag.raw_value;
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const raw=value as Record<string,unknown>;
 return 'existing' in raw&&'incoming' in raw?{existing:raw['existing'],incoming:raw['incoming']}:null;
}
export function readableValue(value:unknown,field:string,lang:string):string{
 if(value===null||value===undefined||value==='')return '—';
 if(['type','role','status','reason'].includes(field))return optionLabel(field as 'type'|'role'|'status'|'reason',String(value),lang);
 if(Array.isArray(value))return value.map(v=>readableValue(v,field,lang)).join('، ');
 if(typeof value==='object')return Object.entries(value).map(([k,v])=>`${({registry:lang==='ar'?'السجل':'Register',profile:lang==='ar'?'البطاقة':'Profile',website:lang==='ar'?'الموقع':'Website',email:lang==='ar'?'البريد':'Email'} as Record<string,string>)[k]??k}: ${readableValue(v,field,lang)}`).join(' — ');
 return String(value);
}
export function reviewDescription(flag:Flag,current:unknown,lang:string){
 const conflict=conflictValues(flag);if(!conflict)return readableValue(flag.raw_value,flag.field,lang);
 const source=ORGS.find(o=>o.id===flag.source_org_id);const name=source?(lang==='ar'?source.nameAr:source.nameEn):(lang==='ar'?'مصدر غير محدد':'unspecified source');
 const before=readableValue(current,flag.field,lang),after=readableValue(conflict.incoming,flag.field,lang);
 return lang==='ar'?`في المنصة: ${before} — الوارد من ${name}: ${after}`:`In platform: ${before} — Received from ${name}: ${after}`;
}
export function institutionReviewData(data:Dataset,orgId:string){
 const partnerships=data.partnerships.filter(p=>p.org_id===orgId),ids=new Set(partnerships.map(p=>p.id)),partners=new Set(partnerships.map(p=>p.partner_id));
 return {...data,partners:data.partners.filter(p=>partners.has(p.id)).map(p=>({...p,review_flags:[]})),partnerships,partnership_followups:data.partnership_followups.filter(r=>ids.has(r.partnership_id)),partnership_results:data.partnership_results.filter(r=>ids.has(r.partnership_id)),partnership_assessments:data.partnership_assessments.filter(r=>ids.has(r.partnership_id))};
}