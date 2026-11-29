import * as XLSX from 'xlsx';
import {matchOrganization,matchOrganizations} from '../org-aliases';
import {ORGS} from '../org-registry';
import {REGISTER,LAYOUTS} from './layout';
import {text,normalize,names,trimName,domain,option,flag,dateValue} from './normalize';
import {emptyDataset,SCORES,type Dataset,type Partner,type Partnership,type Child,type Row,type Flag} from './types';
export type Parsed = {data:Dataset;orgId:string;errors:string[];warnings:Flag[];excluded:{sheet:string;row:number;issue:string}[];legacy:boolean};
const cell=(s:XLSX.WorkSheet,col:string,row:number)=>s[`${col}${row}`]?.v??null;
export function occupiedRows(s:XLSX.WorkSheet){return [...new Set(Object.keys(s).filter(k=>!k.startsWith('!')&&s[k]?.v!==undefined&&s[k]?.v!==null).map(k=>Number(k.match(/\d+$/)?.[0])))].filter(Number.isFinite).sort((a,b)=>a-b);}
const nullable=(v:unknown)=>text(v)||null;
const uuid=()=>crypto.randomUUID();
export function parseWorkbook(buffer:Uint8Array,fallback:string):Parsed{
 const w=XLSX.read(buffer,{type:'array',cellDates:true});const data=emptyDataset(),errors:string[]=[],warnings:Flag[]=[],excluded:Parsed['excluded']=[];
 const legacy=!w.Sheets['سجل الشراكات'];
 const sheets=w.SheetNames.map(name=>({name,sheet:w.Sheets[name]})).filter((v):v is {name:string;sheet:XLSX.WorkSheet}=>!!v.sheet);
 const registry=sheets.find(v=>/سجل الشراكات/.test(v.name));if(!registry)throw new Error('missing_sheets');
 const declared=matchOrganizations(cell(registry.sheet,'C',3));const chosen=ORGS.find(o=>o.id===fallback);
 const orgId=declared.length===1?(declared[0]?.id??fallback):fallback;
 if(!ORGS.some(o=>o.id===orgId))errors.push('unknown_organization');
 let selectedOrg=orgId;
 for(const {sheet} of sheets){for(const r of occupiedRows(sheet).filter(r=>r<7)){if(/اسم المؤسسة|institution|المؤسسة/i.test(text(cell(sheet,'B',r))+' '+text(cell(sheet,'A',r)))){const matches=matchOrganizations(cell(sheet,'C',r));if(matches.length&&matches.some(m=>m.id!==orgId)){flag(warnings,'org_id','organization_conflict',cell(sheet,'C',r));selectedOrg=chosen?.id??orgId;}}}}
 if(!legacy&&chosen&&declared.length&&orgId!==chosen.id){flag(warnings,'org_id','organization_conflict',cell(registry.sheet,'C',3));selectedOrg=chosen.id;}
 let meta:any=null;
 if(w.Sheets['_OID']){try{meta=JSON.parse(text(cell(w.Sheets['_OID'],'A',1)));}catch{errors.push('invalid_metadata');}}
 const profiles:Record<string,unknown>[]=[];
 if(legacy){for(const {sheet,name} of sheets){if(/سجل|تقييم|متابعة|توثيق/.test(name))continue;
 for(const r of occupiedRows(sheet)){if(!/^اسم الشريك/.test(text(cell(sheet,'B',r))))continue;if(!text(cell(sheet,'C',r)))continue;
 const keys=['name','type','sector','country','city','website','contact_name','contact_position','contact_email','contact_phone','areas_of_cooperation','programs_of_interest','geographic_coverage','role','background','remarks'];const p:Record<string,unknown>={};keys.forEach((k,i)=>p[k]=cell(sheet,'C',r+i));if(/المانح|donor/i.test(text(cell(sheet,'B',r+13)))){p['donor_funder']=p['role'];delete p['role'];}profiles.push(p);}}
 }
 function create(raw:Record<string,unknown>,saved?:any){
 const flags:Flag[]=[];let partnerFlags:Flag[]=[];
 const rawName=text(raw['name']??raw['partner.name_ar']??raw['partner.name_en']);if(!rawName)return null;
 const profile=profiles.find(p=>(domain(p['website'])&&domain(p['website'])===domain(raw['partner.website']))||normalize(p['name'])===normalize(rawName)||normalize(p['name']).includes(normalize(rawName)));
 const merged={...raw};if(profile){for(const [k,v] of Object.entries(profile)){const key=['name','type','sector','country','city','website','background'].includes(k)?`partner.${k==='name'?'name_ar':k}`:k;if(!text(merged[key]))merged[key]=v;}}
 const n=names(rawName);
 const originalEnglishFallback=!legacy&&saved?.partner&&saved.partner.name_ar===null&&text(raw['partner.name_ar'])===saved.partner.name_en;
 const partner:Partner={id:saved?.partner?.id??uuid(),name_ar:legacy?n.name_ar:originalEnglishFallback?null:trimName(raw['partner.name_ar'])??n.name_ar,name_en:trimName(raw['partner.name_en'])??n.name_en,network_org_id:null,type:option('type',merged['partner.type'],partnerFlags)??'other',website:nullable(merged['partner.website']),aliases:[...new Set([rawName,text(profile?.['name'])].filter(Boolean))],review_flags:partnerFlags};
 for(const k of ['sector','country','city','background'])partner[k]=nullable(merged[`partner.${k}`]);
 if(saved?.partner&&!legacy)partner.aliases=saved.partner.aliases??partner.aliases;
 const network=matchOrganization([partner.name_ar,partner.name_en,...partner.aliases].join(' '));partner.network_org_id=network?.id??null;
 if(!legacy&&text(raw['partner.network_org_id'])&&!/not in network|ليست من الشبكة/i.test(text(raw['partner.network_org_id']))){partner.network_org_id=ORGS.find(o=>o.id===text(raw['partner.network_org_id']))?.id??matchOrganization(raw['partner.network_org_id'])?.id??null;if(!partner.network_org_id)flag(partnerFlags,'network_org_id','unknown_value',raw['partner.network_org_id']);}
 const p:Partnership={...(saved?.partnership??{}),id:saved?.partnership?.id??uuid(),org_id:selectedOrg,partner_id:partner.id,code:legacy?null:nullable(raw['code']),legacy_code:legacy?nullable(raw['legacy_code']):saved?.partnership?.legacy_code??null,role:option('role',merged['role'],flags)??'other',status:option('status',merged['status'],flags)??'other',signed_on:null,expires_on:null,review_flags:flags};
 for(const k of ['donor_funder','areas_of_cooperation','programs_of_interest','geographic_coverage','mou_no','contact_name','contact_position','contact_email','contact_phone','focal_person','remarks'])p[k]=k==='focal_person'&&!legacy&&saved?.partnership? saved.partnership[k]??null:nullable(merged[k]);
 const yes=normalize(merged['has_mou']);p['has_mou']=/^(نعم|yes)( yes)?$/.test(yes)?true:/^(لا|no)( no)?$/.test(yes)?false:null;if(yes&&p['has_mou']===null)flag(flags,'has_mou','unknown_value',merged['has_mou']);
 const signed=dateValue(merged['signed_on'],flags,'signed_on');p.signed_on=signed.value;p['signed_on_precision']=saved?.partnership?.signed_on_precision==='year'&&signed.value===saved.partnership.signed_on?'year':signed.precision;p.expires_on=dateValue(merged['expires_on'],flags,'expires_on').value;
 let email=text(p['contact_email']),site=text(partner.website);
 if(site.includes('@')||(/^https?:\/\//i.test(email))){const old={website:site,email};if(site.includes('@')){p['contact_email']=site;partner.website=email&&!email.includes('@')?email:null;}else{partner.website=site||email;p['contact_email']=null;}flag(flags,'contact_email','misplaced_contact',old);}
 if(profile&&normalize(profile['name'])!==normalize(rawName))flag(partnerFlags,'aliases','name_variant',{registry:rawName,profile:profile['name']});
 if(saved?.partner){partner.aliases=[...new Set([...(saved.partner.aliases??[]),...partner.aliases])];}
 if(!legacy){const note=text(raw['review_flags']);p.review_flags=Array.from(new Map([...flags,...(note?(saved?.partnership?.review_flags??[{field:'remarks',issue:'office_note',raw_value:note}]):[])].map(f=>[JSON.stringify(f),f])).values());partner.review_flags=Array.from(new Map([...partnerFlags,...(note?(saved?.partner?.review_flags??[]):[])].map(f=>[JSON.stringify(f),f])).values());}
 data.partners.push(partner);data.partnerships.push(p);return p;
 }
 for(const r of occupiedRows(registry.sheet).filter(r=>r>=(legacy?5:6))){
 const raw:Record<string,unknown>={};if(legacy){const old={B:'name',C:'legacy_code',D:'partner.country',E:'partner.website',F:'partner.type',G:'areas_of_cooperation',H:'programs_of_interest',I:'has_mou',J:'mou_no',K:'signed_on',L:'expires_on',M:'status',N:'contact_name',O:'contact_position',P:'contact_email',Q:'contact_phone',R:'remarks'};for(const [c,k] of Object.entries(old))raw[k]=cell(registry.sheet,c,r);}else for(const [c,k] of Object.entries(REGISTER))raw[k]=cell(registry.sheet,c,r);
 const saved=!legacy&&text(raw['code'])?meta?.rows?.partnerships?.find((x:any)=>x?.partnership?.code===text(raw['code'])):undefined;
 create(raw,saved);
 }
 const resolve=(name:unknown,code:unknown)=>{const c=text(code);if(c){const p=data.partnerships.find(p=>p.code===c||p.legacy_code===c);if(p)return p;}const n=normalize(name);return data.partnerships.find(p=>{const a=data.partners.find(a=>a.id===p.partner_id);return a&&[a.name_ar,a.name_en,...a.aliases].some(s=>normalize(s)===n||n.length>6&&normalize(s).includes(n));});};
 if(!legacy){for(const layout of LAYOUTS.slice(1)){const sheet=w.Sheets[layout.sheet];if(!sheet){errors.push('missing_sheets');continue;}
 for(const r of occupiedRows(sheet).filter(r=>r>=layout.start)){const raw:Record<string,unknown>={};for(const [c,k] of Object.entries(layout.columns))raw[k]=cell(sheet,c,r);if(!text(raw['partner_name'])&&!text(raw['code']))continue;const p=resolve(raw['partner_name'],raw['code']);if(!p){excluded.push({sheet:layout.sheet,row:r,issue:'unknown_partnership'});continue;}
 const old=meta?.rows?.[layout.table]?.[r-layout.start];const saved=old?.partnership_id===p.id&&nullable(old.project)===nullable(raw['project'])?old:undefined;const row:Child={...(saved??{}),id:saved?.id??uuid(),partnership_id:p.id,project:nullable(raw['project']),review_flags:[]};
 for(const [k,v] of Object.entries(raw)){if(['partner_name','code','review_flags'].includes(k))continue;if(/_date$|^period_(from|to)$/.test(k))row[k]=dateValue(v,row.review_flags,k).value;else if(SCORES.includes(k)){const n=Number(v);row[k]=text(v)&&Number.isInteger(n)&&n>=1&&n<=5?n:null;if(text(v)&&row[k]===null)flag(row.review_flags,k,'invalid_score',v);}else if(k==='progress'){const n=Number(v);row[k]=text(v)&&n>=0&&n<=100?n:null;if(text(v)&&row[k]===null)flag(row.review_flags,k,'invalid_progress',v);}else if(k==='reason')row[k]=option('reason',v,row.review_flags);else if(k==='final_recommendation')row[k]=option('recommendation',v,row.review_flags);else row[k]=nullable(v);}
 const note=text(raw['review_flags']);if(note)row.review_flags=Array.from(new Map([...row.review_flags,...(saved?.review_flags??[{field:'remarks',issue:'office_note',raw_value:note}])].map(f=>[JSON.stringify(f),f])).values());(data[layout.table] as Child[]).push(row);
 }}
 }else{
 const assessmentTable=sheets.find(s=>/بيانات التقييم/.test(s.name));
 if(assessmentTable){const sheet=assessmentTable.sheet;for(const r of occupiedRows(sheet).filter(r=>r>1)){const name=cell(sheet,'B',r),code=cell(sheet,'A',r);if(!text(name))continue;const p=resolve(name,code);if(!p){excluded.push({sheet:assessmentTable.name,row:r,issue:'unknown_partnership'});continue;}
 const row:Child={id:uuid(),partnership_id:p.id,project:null,review_flags:[{field:'reason',issue:'missing_reason',raw_value:null}],reason:null,period_text:nullable(cell(sheet,'C',r)),period_from:null,period_to:null,assessor:nullable(cell(sheet,'D',r)),final_recommendation:option('recommendation',cell(sheet,'V',r),[])};
 SCORES.forEach((k,i)=>{const v=cell(sheet,XLSX.utils.encode_col(i+4),r);row[k]=typeof v==='number'&&v>=1&&v<=5?v:null;});['results','lessons','challenges','recommendations'].forEach((k,i)=>row[k]=nullable(cell(sheet,XLSX.utils.encode_col(17+i),r)));flag(row.review_flags,'period_text','text_period',row['period_text']);data.partnership_assessments.push(row);
 }}else for(const {name,sheet} of sheets.filter(s=>/تقييم الشريك/.test(s.name))){const values=SCORES.map((_,i)=>cell(sheet,'D',i+7));if(!values.some(v=>typeof v==='number'))continue;const partner=cell(sheet,'C',5);if(!text(partner)){excluded.push({sheet:name,row:5,issue:'unnamed_assessment'});continue;}const p=resolve(partner,cell(sheet,'D',5));if(!p){excluded.push({sheet:name,row:5,issue:'unknown_partnership'});continue;}const row:Child={id:uuid(),partnership_id:p.id,project:null,review_flags:[{field:'reason',issue:'missing_reason',raw_value:null}],reason:null,period_text:nullable(cell(sheet,'E',5)),assessor:nullable(cell(sheet,'F',5)),period_from:null,period_to:null};SCORES.forEach((k,i)=>row[k]=typeof values[i]==='number'?values[i]:null);row['final_recommendation']=option('recommendation',cell(sheet,'F',21),row.review_flags);data.partnership_assessments.push(row);}
 for(const {name,sheet} of sheets.filter(s=>/متابعة الشراكة/.test(s.name))){const p=resolve(cell(sheet,'C',4),null);if(!p)continue;const activities=occupiedRows(sheet).filter(r=>r>=9&&r<=18&&['C','D','E'].some(c=>text(cell(sheet,c,r))));const monitoring=occupiedRows(sheet).filter(r=>r>=20&&['C','D','E'].some(c=>text(cell(sheet,c,r))));const count=Math.max(activities.length,monitoring.length);for(let i=0;i<count;i++){const a=activities[i],m=monitoring[i];const row:Child={id:uuid(),partnership_id:p.id,project:nullable(cell(sheet,'C',5)),focal_person:nullable(cell(sheet,'C',7)),followup_date:null,review_flags:[],activity:a?nullable(cell(sheet,'C',a)):null,progress:a&&typeof cell(sheet,'D',a)==='number'?Number(cell(sheet,'D',a)):null,challenges:a?nullable(cell(sheet,'E',a)):null,actions:m?nullable(cell(sheet,'C',m)):null,recommendations:m?nullable(cell(sheet,'D',m)):null,next_followup_date:m?dateValue(cell(sheet,'E',m),[], 'next_followup_date').value:null};if(m)dateValue(cell(sheet,'E',m),row.review_flags,'next_followup_date');if(text(cell(sheet,'C',6)))flag(row.review_flags,'followup_date','text_period',cell(sheet,'C',6));data.partnership_followups.push(row);}}
 for(const {name,sheet} of sheets.filter(s=>/توثيق/.test(s.name))){
 const labels:Record<string,RegExp>={partner:/^اسم الشريك|^الشريك$/,project:/اسم المشروع|المشروع.*المبادرة/,start_date:/تاريخ.*(البدء|البداية)|بداية المشروع/,end_date:/تاريخ.*(الانتهاء|النهاية)|نهاية المشروع/,focal_person:/مسؤول الشراكات|مسؤول المتابعة/,result:/^النتيجة|^النتائج|^الإنجاز/,description:/وصف النتيجة|^الوصف/,impact:/^الأثر|^التأثير/,lessons:/الدروس/,challenges:/التحديات/,recommendations:/التوصيات/};
 const raw:Record<string,unknown>={};let identified=false;
 for(const r of occupiedRows(sheet)){const label=text(cell(sheet,'B',r));for(const [key,pattern] of Object.entries(labels)){if(pattern.test(label)&&text(cell(sheet,'C',r))){raw[key]=cell(sheet,'C',r);if(['result','description','impact'].includes(key))identified=true;}}}
 if(!identified){if(occupiedRows(sheet).some(r=>r>=8&&text(cell(sheet,'C',r))))excluded.push({sheet:name,row:0,issue:'unsupported_legacy_result_layout'});continue;}
 const p=resolve(raw['partner'],null);if(!p){excluded.push({sheet:name,row:0,issue:'unknown_partnership'});continue;}
 const row:Child={id:uuid(),partnership_id:p.id,project:nullable(raw['project']),review_flags:[]};for(const k of Object.keys(labels)){if(['partner','project'].includes(k))continue;row[k]=k.endsWith('_date')?dateValue(raw[k],row.review_flags,k).value:nullable(raw[k]);}data.partnership_results.push(row);
 }
 }
 for(const partner of data.partners)partner.review_flags=partner.review_flags.map(f=>({...f,source_org_id:f.source_org_id??selectedOrg}));
 return {data,orgId:selectedOrg,errors,warnings,excluded,legacy};
}
