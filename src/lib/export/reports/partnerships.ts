import {makeDoc,section} from './common';
import type {Block,Cell} from '../types';
import type {Dataset} from '../../partnerships/types';
import {assess} from '../../partnerships/engine';
import {optionLabel,gradeLabel,issueLabel} from '../../partnerships/ui-text';
import {LAYOUTS} from '../../partnerships/layout';
import {TEMPLATE_HEADERS} from '../../partnerships/template-data';
export function buildPartnershipsDoc(input:{data:Dataset;orgCode:string;orgName:string;from?:string;to?:string;now?:string}){
 const rows=input.data.partnerships.filter(p=>input.orgCode==='ALL'||p.org_id===input.orgCode);const ids=new Set(rows.map(p=>p.id));
 const titles:Record<string,string>={'سجل الشراكات':'Partnership register','متابعة الشراكة':'Follow-ups','النتائج والإنجازات':'Results and achievements','تقييم الشركاء':'Partner assessments'};
 const sections=LAYOUTS.map(l=>{
  const entries=l.table==='partnerships'?rows:input.data[l.table].filter(r=>{const d=r['end_date']??r['period_to']??r['followup_date'];return ids.has(r.partnership_id)&&(!d||(!input.from||String(d)>=input.from)&&(!input.to||String(d)<=input.to));});
  const headers=TEMPLATE_HEADERS[l.sheet] as Record<string,string>;const blocks:Block[]=[];
  for(const r of entries){
   const p=l.table==='partnerships'?r:rows.find(p=>p.id===r['partnership_id']);const a=input.data.partners.find(a=>a.id===p?.['partner_id']);
   blocks.push({type:'subheading',ar:`${p?.['code']??''} · ${a?.name_ar??a?.name_en??''}`,en:`${p?.['code']??''} · ${a?.name_en??a?.name_ar??''}`});
   const items:{ar:string;en:string;value:Cell;computed?:boolean}[]=Object.entries(l.columns).map(([c,k])=>{
    const label=(headers[c]??k).split('\n');let v:unknown=k.startsWith('partner.')?a?.[k.slice(8)]:k==='partner_name'?a?.name_ar??a?.name_en:k==='code'?p?.['code']:r[k];
    if(k==='partner.type')v=optionLabel('type',String(v??'other'),'ar');if(k==='role')v=optionLabel('role',String(v??'other'),'ar');if(k==='status')v=optionLabel('status',String(v??'other'),'ar');if(k==='reason')v=optionLabel('reason',String(v??'periodic'),'ar');if(k==='final_recommendation')v=v?optionLabel('recommendation',String(v),'ar'):null;
    if(k==='review_flags')v=[...(r.review_flags??[]),...(l.table==='partnerships'?(a?.review_flags??[]):[])].map(f=>`${issueLabel(f.issue,'ar')}: ${typeof f.raw_value==='string'?f.raw_value:JSON.stringify(f.raw_value)}`).join('\n');
    if(typeof v==='boolean')v=v?'نعم':'لا';return {ar:label[0]??k,en:label[1]??k,value:typeof v==='number'||typeof v==='string'?v:null};
   });
   if(l.table==='partnerships')items.push({ar:'الكود الأصلي',en:'Original code',value:typeof r['legacy_code']==='string'?r['legacy_code']:null},{ar:'مسؤول الشراكات',en:'Focal person',value:typeof r['focal_person']==='string'?r['focal_person']:null});
   if(l.table==='partnership_assessments'){const score=assess(r);items.push({ar:'الفترة كما وردت',en:'Original period',value:typeof r['period_text']==='string'?r['period_text']:null},{ar:'عدد المعايير',en:'Criteria rated',value:score.count,computed:true},{ar:'المتوسط',en:'Average',value:score.average,computed:true},{ar:'النسبة %',en:'Percentage %',value:score.percentage===null?null:score.percentage*100,computed:true},{ar:'التقدير',en:'Rating',value:gradeLabel(score.grade,'ar'),computed:true});for(const [i,ar,en] of [[0,'القدرات المؤسسية','Institutional capacity'],[1,'الأداء التشغيلي','Operational performance'],[2,'فرص التطوير','Development potential']] as const)items.push({ar,en,value:score.groups[i]??null,computed:true});}
   blocks.push({type:'kv',items});
  }
  return section(l.sheet,titles[l.sheet]??l.sheet,blocks);
 });
 return makeDoc({titleAr:'تقرير الشراكات الاستراتيجية',titleEn:'Strategic Partnerships Report',slug:'Partnerships',org:input.orgName,orgCode:input.orgCode,now:input.now,sections});
}
