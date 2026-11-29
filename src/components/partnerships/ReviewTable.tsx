import {useState} from 'react';
import {Button} from '@/components/ui/button';
import {Check} from 'lucide-react';
import {useLang} from '@/lib/lang-context';
import {TranslatableText} from '@/components/oid/TranslatableText';
import {issueLabel} from '@/lib/partnerships/ui-text';
import {conflictValues,readableValue,reviewDescription} from '@/lib/partnerships/review';
import {ORGS} from '@/lib/org-registry';
import {TABLES,type Dataset,type Flag,type Row,type TableName} from '@/lib/partnerships/types';
import {fieldTitle} from './RecordTable';

function ReviewDetails({flag,row}:{flag:Flag;row:Row}){
 const {lang}=useLang(),ar=lang==='ar',conflict=conflictValues(flag);
 const value=(v:unknown)=>{const text=readableValue(v,flag.field,lang);return <TranslatableText text={text} sourceLang={/[\u0600-\u06ff]/.test(text)?'ar':'en'}/>;};
 if(!conflict)return value(reviewDescription(flag,row[flag.field],lang));
 const org=ORGS.find(o=>o.id===flag.source_org_id),name=org?(ar?org.nameAr:org.nameEn):(ar?'مصدر غير محدد':'unspecified source');
 return <>{ar?'في المنصة: ':'In platform: '}{value(row[flag.field])}{ar?` — الوارد من ${name}: `:` — Received from ${name}: `}{value(conflict.incoming)}</>;
}

export function ReviewTable({data,ids,partners,busy,onReviewed,onResolve}:{data:Dataset;ids:Set<string>;partners:Set<string>;busy:boolean;onReviewed?: (table:TableName,row:Row,index:number)=>void;onResolve?:(row:Row,flag:Flag,accept:boolean)=>void}){
 const {lang}=useLang(),ar=lang==='ar';const [issue,setIssue]=useState('ALL');
 const entries=TABLES.flatMap(table=>data[table].filter(r=>table==='partners'?partners.has(r.id):table==='partnerships'?ids.has(r.id):ids.has(r['partnership_id'])).flatMap(row=>(row.review_flags??[]).map((flag,index)=>({table,row,flag,index}))));
 const issues=[...new Set(entries.map(e=>e.flag.issue))];
 return <section className="space-y-3"><label className="grid gap-1 text-sm w-fit">{ar?'نوع المشكلة':'Issue type'}<select aria-label={ar?'نوع المشكلة':'Issue type'} value={issue} onChange={e=>setIssue(e.target.value)} className="h-9 border border-input rounded-md bg-background px-2"><option value="ALL">{ar?'الكل':'All'}</option>{issues.map(k=><option key={k} value={k}>{issueLabel(k,lang)}</option>)}</select></label><div className="overflow-x-auto"><table className="oid-table"><thead><tr><th>{ar?'السجل':'Record'}</th><th>{ar?'الحقل':'Field'}</th><th>{ar?'المشكلة':'Issue'}</th><th>{ar?'التفاصيل':'Details'}</th>{onReviewed&&<th>{ar?'القرار':'Decision'}</th>}</tr></thead><tbody>{entries.filter(e=>issue==='ALL'||e.flag.issue===issue).map(({table,row,flag,index})=><tr key={`${table}-${row.id}-${index}`}><td>{row['code']??row['name_ar']??row['name_en']??data.partnerships.find(p=>p.id===row['partnership_id'])?.code}</td><td>{fieldTitle(flag.field,lang)}</td><td>{issueLabel(flag.issue,lang)}</td><td className="max-w-96 whitespace-pre-wrap break-words"><ReviewDetails flag={flag} row={row}/></td>{onReviewed&&<td>{table==='partners'&&conflictValues(flag)&&onResolve?<div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={busy} onClick={()=>onResolve(row,flag,true)}>{ar?'اعتماد الوارد':'Accept incoming'}</Button><Button size="sm" variant="outline" disabled={busy} onClick={()=>onResolve(row,flag,false)}>{ar?'الإبقاء على الحالي':'Keep current'}</Button></div>:<Button size="sm" variant="outline" disabled={busy} onClick={()=>onReviewed(table,row,index)}><Check size={15}/>{ar?'تمت المراجعة':'Reviewed'}</Button>}</td>}</tr>)}</tbody></table></div></section>;
}