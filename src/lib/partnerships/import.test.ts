import {beforeAll,describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import * as XLSX from 'xlsx';
import {unzipSync,strFromU8} from 'fflate';
import fixtures from './fixtures.json';
import {parseWorkbook} from './parser';
import {buildPreview} from './preview';
import {emptyDataset,type Dataset,type Partner} from './types';
import {setOrganizations} from '../org-registry';
import {exportReviewTemplate} from './export';
import {assess} from './engine';
import {samePartner,possiblePartner,dateValue,option} from './normalize';
import {names} from './normalize';
import {templateLists} from './template-lists';
import {readXml} from '../perf/xml';
const orgs=[['ZF','مؤسسة زمزم','Zamzam Foundation'],['ZUST','جامعة زمزم','Zamzam University'],['ZAD','زاد للتنمية','Zad for Development'],['KAFI','كافي للتنمية','Kafi for Development'],['TAYO','تيو للتعليم','Tayo for Education'],['HAMDI','منظمة حمدي','Hamdi Development Organization']];
const files=Object.keys(fixtures);const orgIds=['ZUST','KAFI','TAYO','HAMDI'];
const buffer=(file:string)=>{const sheets=fixtures[file as keyof typeof fixtures];const w=XLSX.utils.book_new();for(const [name,cells] of Object.entries(sheets)){const s:XLSX.WorkSheet={};for(const [ref,value] of cells){if(typeof ref!=='string')continue;s[ref]={t:typeof value==='number'?'n':'s',v:value};}const refs=Object.keys(s);const maxRow=Math.max(...refs.map(r=>XLSX.utils.decode_cell(r).r)),maxCol=Math.max(...refs.map(r=>XLSX.utils.decode_cell(r).c));s['!ref']=`A1:${XLSX.utils.encode_cell({r:maxRow,c:maxCol})}`;XLSX.utils.book_append_sheet(w,s,name);}return XLSX.write(w,{type:'array',bookType:'xlsx'}) as Uint8Array;};
let data:Dataset;
beforeAll(()=>{setOrganizations(orgs.map(([id,name_ar,name_en],i)=>({id:id??'',name_ar:name_ar??'',name_en:name_en??'',abbr:id??'',aliases:[name_ar??'',name_en??''],status:'active',sort_order:i,color:'',fiscal_type:'calendar'})));data=emptyDataset();files.forEach((f,i)=>{const p=buildPreview(parseWorkbook(buffer(f),orgIds[i]??''),data);for(const t of Object.keys(data) as (keyof Dataset)[]){const m=new Map((data[t] as any[]).map(r=>[r.id,r]));for(const r of p.data[t])m.set(r.id,r);(data as any)[t]=[...m.values()];}});});
describe('Legacy partnership acceptance',()=>{
 for(const [i,count] of [41,7,9,6].entries())it(`imports ${count} relationships for ${orgIds[i]}`,()=>expect(data.partnerships.filter(p=>p.org_id===orgIds[i])).toHaveLength(count));
 it('keeps exactly 63 relationships',()=>expect(data.partnerships).toHaveLength(63));
 it('identifies five network relationships',()=>expect(data.partnerships.filter(p=>data.partners.find(a=>a.id===p.partner_id)?.network_org_id)).toHaveLength(5));
 it('MyBank is one partner with two relationships',()=>{const partners=data.partners.filter(a=>a.website?.includes('mybank.so'));expect(partners).toHaveLength(1);expect(data.partnerships.filter(p=>p.partner_id===partners[0]?.id)).toHaveLength(2);});
 it('Qatar Charity is one partner with two relationships',()=>{const partners=data.partners.filter(a=>a.website?.includes('qcharity.org'));expect(partners).toHaveLength(1);expect(data.partnerships.filter(p=>p.partner_id===partners[0]?.id)).toHaveLength(2);});
 it('Istanbul Aydin remains one partner and two relationships',()=>{const a=data.partners.find(a=>a.name_en?.includes('Istanbul Aydın'));expect(a).toBeDefined();expect(data.partnerships.filter(p=>p.partner_id===a?.id)).toHaveLength(2);});
 it('does not merge the two distinct ICT companies',()=>{const p=data.partnerships.filter(p=>['TAY-P-006','TAY-P-007'].includes(p.legacy_code??''));expect(new Set(p.map(p=>p.partner_id)).size).toBe(2);});
 it('keeps DAI and SBCF aliases on their domain-matched partner',()=>{const a=data.partners.find(a=>a.website?.includes('dai.com'));expect(a?.aliases.some(s=>s.includes('Catalytic'))).toBe(true);expect(a?.aliases.some(s=>s.includes('DAI'))).toBe(true);});
 for(const [code,mean,count,grade,recommendation] of [['KAFI-P1',4.69,13,'excellent','strengthen'],['KAFI-P2',4.46,13,'veryGood','strengthen'],['KAFI-P3',4.25,12,'veryGood','strengthen'],['KAFI-P4',4,12,'veryGood','continue'],['KAFI-P5',4.17,12,'veryGood','strengthen'],['KAFI-P6',4.85,13,'excellent','strengthen'],['KAFI-P7',4.69,13,'excellent','strengthen']] as const)it(`preserves ${code} assessment`,()=>{const p=data.partnerships.find(p=>p.legacy_code===code),r=data.partnership_assessments.find(a=>a.partnership_id===p?.id);expect(r).toBeDefined();const a=assess(r??{});expect(Number(a.average?.toFixed(2))).toBe(mean);expect(a.count).toBe(count);expect(a.grade).toBe(grade);expect(r?.['final_recommendation']).toBe(recommendation);});
 it('excludes the unnamed HAMDI assessment in the preview',()=>{const p=parseWorkbook(buffer(files[3]??''),'HAMDI');expect(p.data.partnership_assessments).toHaveLength(0);expect(p.excluded.some(e=>e.issue==='unnamed_assessment')).toBe(true);});
 it('preserves year-only dates as approximate',()=>{const p=data.partnerships.find(p=>p.legacy_code==='G027');expect(p?.signed_on).toBe('2026-01-01');expect(p?.['signed_on_precision']).toBe('year');});
 it('uses TAYO selection for conflicting empty template header',()=>{const p=parseWorkbook(buffer(files[2]??''),'TAYO');expect(p.orgId).toBe('TAYO');expect(p.warnings.some(f=>f.issue==='organization_conflict')).toBe(true);});
 it('does not invent a year for September 13',()=>{const r=data.partnership_followups[0];expect(r?.next_followup_date).toBeNull();expect(r?.review_flags.some(f=>f.raw_value==='13 سبتمبر')).toBe(true);});
});
describe('2027 template round trip',()=>{
 it('exports only institution records and never unified partner flags, including hidden metadata',()=>{
  const source=structuredClone(data),q=source.partners.find(p=>p.website?.includes('qcharity.org'));if(!q)throw new Error('Qatar Charity fixture missing');
  q.review_flags.push({field:'background',issue:'conflicting_value',source_org_id:'HAMDI',raw_value:{existing:'CURRENT-PARTNER',incoming:'FOREIGN-PARTNER-FLAG'}});
  const own=source.partnerships.find(p=>p.org_id==='KAFI');if(!own)throw new Error('KAFI fixture missing');own.review_flags.push({field:'remarks',issue:'office_note',raw_value:'OWN-KAFI-FLAG'});
  const foreign=source.partnerships.find(p=>p.org_id==='HAMDI');if(!foreign)throw new Error('HAMDI fixture missing');foreign.review_flags.push({field:'remarks',issue:'office_note',raw_value:'FOREIGN-HAMDI-FLAG'});
  const bytes=exportReviewTemplate(new Uint8Array(readFileSync('public/templates/partnerships-template-2027.xlsx')),source,'KAFI');
  const xml=Object.values(unzipSync(bytes)).map(v=>strFromU8(v)).join('\n');expect(xml).toContain('OWN-KAFI-FLAG');expect(xml).not.toContain('FOREIGN-HAMDI-FLAG');expect(xml).not.toContain('FOREIGN-PARTNER-FLAG');
 });
 it('every exported dropdown cell is an exact member of its original template list',()=>{
  const template=new Uint8Array(readFileSync('public/templates/partnerships-template-2027.xlsx'));
  let checked=0;
  for(const orgId of orgIds){
   const bytes=exportReviewTemplate(template,data,orgId),w=XLSX.read(bytes,{type:'array'}),lists=templateLists(bytes),zip=unzipSync(bytes);
   for(const [path,bytes] of Object.entries(zip)){if(!/^xl\/worksheets\/sheet\d+\.xml$/.test(path))continue;
    const xml=readXml(strFromU8(bytes));const index=Number(path.match(/sheet(\d+)/)?.[1])-1;const name=w.SheetNames[index];if(!name)throw new Error('Sheet name missing');const sheet=w.Sheets[name];
    for(const validation of Array.from(xml.getElementsByTagName('dataValidation'))){if(validation.getAttribute('type')!=='list')continue;
     const formula=validation.getElementsByTagName('formula1')[0]?.textContent??'';const allowed=lists.values(formula);
     for(const ref of (validation.getAttribute('sqref')??'').split(/\s+/)){const range=XLSX.utils.decode_range(ref);for(let r=range.s.r;r<=range.e.r;r++)for(let c=range.s.c;c<=range.e.c;c++){const value=sheet?.[XLSX.utils.encode_cell({r,c})]?.v;if(value===undefined||value===null||value==='')continue;checked++;expect(allowed,`${orgId}/${name}/${XLSX.utils.encode_cell({r,c})}`).toContain(String(value));}}
    }
   }
   if(orgId==='KAFI'){const s=w.Sheets['سجل الشراكات'];expect(Object.values(s??{}).some(v=>typeof v==='object'&&v?.v==='جامعة زمزم Zamzam University')).toBe(true);}
  }
  expect(checked).toBeGreaterThan(300);
 });
 it('preserves all KAFI rows, fields, scores, empty values and provenance',()=>{
 const codes=data.partnerships.map((p,i)=>({...p,code:`${p.org_id}-P${String(i+1).padStart(3,'0')}`}));const source={...data,partnerships:codes};const template=new Uint8Array(readFileSync('public/templates/partnerships-template-2027.xlsx'));const bytes=exportReviewTemplate(template,source,'KAFI');const parsed=parseWorkbook(bytes,'KAFI');const preview=buildPreview(parsed,source);
 expect(parsed.errors).toEqual([]);expect(parsed.data.partnerships).toHaveLength(7);expect(parsed.data.partnership_assessments).toHaveLength(7);expect(preview.candidates).toHaveLength(0);
 expect(preview.changes).toEqual([]);
 const withUpload=parseWorkbook(bytes,'KAFI');withUpload.data.partnerships.forEach(p=>p['source_upload_id']='another-review-upload');expect(buildPreview(withUpload,source).changes).toEqual([]);
 const reordered=structuredClone(source);reordered.partnership_assessments.forEach(r=>r.review_flags.reverse());expect(buildPreview(parseWorkbook(bytes,'KAFI'),reordered).changes).toEqual([]);
 const zip=unzipSync(bytes),original=unzipSync(template);expect(strFromU8(zip['xl/styles.xml']??new Uint8Array())).toBe(strFromU8(original['xl/styles.xml']??new Uint8Array()));
 });
});
describe('normalization safeguards',()=>{
 it('trims separators from both language names',()=>expect(names('، – المنظمة الرابطة الإنسانية – Humanitarian League Organization — ,')).toEqual({name_ar:'المنظمة الرابطة الإنسانية',name_en:'Humanitarian League Organization'}));
 it('missing assessment reason stays null rather than periodic',()=>{const flags:any[]=[];expect(option('reason',null,flags)).toBeNull();expect(flags).toEqual([{field:'reason',issue:'missing_reason',raw_value:null}]);});
 it('all seven source KAFI assessments have missing reason flags without changing scores',()=>{const parsed=parseWorkbook(buffer(files[1]??''),'KAFI');expect(parsed.data.partnership_assessments).toHaveLength(7);for(const r of parsed.data.partnership_assessments){expect(r['reason']).toBeNull();expect(r.review_flags).toContainEqual({field:'reason',issue:'missing_reason',raw_value:null});}});
 it('preview missing-value counts are grouped by field',()=>{const parsed=parseWorkbook(buffer(files[0]??''),'ZUST');const p=buildPreview(parsed,emptyDataset());expect(p.flagDetails).toContainEqual({issue:'missing_value',field:'role',count:41});});
 it('recognizes an existing partner despite Ltd spelling or a repeated domain',()=>{const a:Partner={id:'1',name_ar:null,name_en:'MyBank Limited',network_org_id:null,type:'private_sector',website:'https://www.mybank.so',aliases:[],review_flags:[]};expect(samePartner(a,{...a,id:'2',name_en:'MyBank Ltd',website:'mybank.so'})).toBe(true);});
 it('imports legacy documented results by their labels without inventing dates',()=>{const w=XLSX.read(buffer(files[1]??''),{type:'array'});const cells=[['B4','اسم الشريك'],['C4','قطر الخيرية'],['B5','اسم المشروع'],['C5','مشروع التعليم'],['B6','تاريخ البداية'],['C6','01/02/2026'],['B7','تاريخ الانتهاء'],['C7','13 سبتمبر'],['B9','النتيجة'],['C9','تدريب 20 موظفاً'],['B10','الوصف'],['C10','تنفيذ التدريب'],['B11','الأثر'],['C11','تحسين الخدمات'],['B12','الدروس المستفادة'],['C12','التنسيق المبكر'],['B13','التحديات'],['C13','التأخير'],['B14','التوصيات'],['C14','التوسع']];const sheet:XLSX.WorkSheet={};for(const [ref,v] of cells){if(ref)sheet[ref]={t:'s',v};}sheet['!ref']='B4:C14';XLSX.utils.book_append_sheet(w,sheet,'توثيق نتائج الشراكة');const result=parseWorkbook(XLSX.write(w,{type:'array',bookType:'xlsx'}),'KAFI');expect(result.data.partnership_results).toHaveLength(1);expect(result.data.partnership_results[0]).toMatchObject({project:'مشروع التعليم',start_date:'2026-02-01',end_date:null,result:'تدريب 20 موظفاً',impact:'تحسين الخدمات'});});

 it('numeric 2026 is year precision, not a 1905 Excel date',()=>{const flags:any[]=[];expect(dateValue(2026,flags,'signed_on')).toEqual({value:'2026-01-01',precision:'year'});expect(flags[0]?.issue).toBe('approximate_date');});
 it('uncertain matching stays unresolved until an explicit decision',()=>{const a:Partner={id:'1',name_ar:null,name_en:'Example Foundation',network_org_id:null,type:'other',website:null,aliases:[],review_flags:[]};const d=emptyDataset();d.partners=[a];const incoming={...a,id:'2',name_en:'Example Foundation Somalia'};const parsed={data:{...emptyDataset(),partners:[incoming]},orgId:'KAFI',errors:[],warnings:[],excluded:[],legacy:true};expect(buildPreview(parsed,d).candidates).toHaveLength(1);expect(buildPreview(parsed,d,{['|example foundation somalia|']:'independent'}).candidates).toHaveLength(0);});
 it('rejects invalid calendar dates rather than rolling forward',()=>{const flags:any[]=[];expect(dateValue('31/02/2026',flags,'signed_on').value).toBeNull();expect(flags[0]?.issue).toBe('invalid_date');});
 it('unknown type becomes other with original value retained',()=>{const flags:any[]=[];expect(option('type','Unlisted charity group',flags)).toBe('other');expect(flags[0]?.raw_value).toBe('Unlisted charity group');});
 it('a possible name match needs a decision',()=>{const a:Partner={id:'1',name_ar:null,name_en:'Example Foundation',network_org_id:null,type:'other',website:null,aliases:[],review_flags:[]};const b={...a,id:'2',name_en:'Example Foundation Somalia'};expect(samePartner(a,b)).toBe(false);expect(possiblePartner(a,b)).toBe(true);});
});
