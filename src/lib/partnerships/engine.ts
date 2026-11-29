import {SCORES,type Dataset,type Row} from './types';
export const mean = (values:(number|null|undefined)[]) => {const v=values.filter((x):x is number=>typeof x==='number'&&Number.isFinite(x));return v.length?v.reduce((s,x)=>s+x,0)/v.length:null;};
export function grade(value:number|null){return value===null?null:value>=4.5?'excellent':value>=3.5?'veryGood':value>=2.5?'good':value>=1.5?'fair':'poor';}
export function assess(row:Record<string,unknown>){const values=SCORES.map(k=>typeof row[k]==='number'?row[k] as number:null);const average=mean(values);return {average,count:values.filter(v=>v!==null).length,percentage:average===null?null:average/5,grade:grade(average),groups:[mean(values.slice(0,5)),mean(values.slice(5,10)),mean(values.slice(10,13))]};}
export type Due = {id:string;partnership_id:string;org_id:string;kind:'expiry'|'expiredStatus'|'assessment'|'followup';date:string;project:string|null;severity:'critical'|'warning'};
export function dueItems(data:Dataset,today:string):Due[]{
 const out:Due[]=[];
 for(const p of data.partnerships){
  const add=(kind:Due['kind'],date:string,project:string|null=null,severity:Due['severity']='warning',suffix='')=>out.push({id:`partnership-${kind}-${p.id}-${date}-${project??''}-${suffix}`,partnership_id:p.id,org_id:p.org_id,kind,date,project,severity});
  if(p.expires_on){const days=Math.round((Date.parse(p.expires_on)-Date.parse(today))/86400000);if(days>=0&&days<=90)add('expiry',p.expires_on);if(days<0&&['active','ongoing'].includes(p.status))add('expiredStatus',p.expires_on,null,'critical');}
  const assessments=data.partnership_assessments.filter(r=>r.partnership_id===p.id);
  const evaluated=(date:string,project:string|null)=>assessments.some(a=>a.period_to&&a.period_to>date&&(project===null||a.project===project));
  if(p.expires_on&&p.expires_on<today&&!evaluated(p.expires_on,null))add('assessment',p.expires_on);
  for(const r of data.partnership_results.filter(r=>r.partnership_id===p.id)){if(r.end_date&&r.end_date<today&&!evaluated(r.end_date,r.project))add('assessment',r.end_date,r.project,'warning',r.id);}
  const followups=data.partnership_followups.filter(r=>r.partnership_id===p.id);
  for(const f of followups){const date=f.next_followup_date;if(date&&date<today&&!followups.some(n=>n.project===f.project&&n.followup_date&&n.followup_date>=date&&n.id!==f.id))add('followup',date,f.project,'warning',f.id);}
 }
 return out;
}
export function numericInput(value:unknown,min:number,max:number){if(value===null||value===undefined||String(value).trim()==='')return null;const n=Number(value);if(!Number.isFinite(n)||n<min||n>max)throw new Error('invalid_number');return n;}
export function reviewFlags(row:Row){return Array.isArray(row.review_flags)?row.review_flags:[];}
