import {unzipSync,zipSync,strFromU8,strToU8} from 'fflate';
import {fillSheet,readXml,writeXml} from '../perf/xml';
import {LAYOUTS} from './layout';
import {LISTS} from './template-data';
import {ORGS} from '../org-registry';
import {issueLabel} from './ui-text';
import type {Dataset,Row} from './types';
import {templateLists} from './template-lists';
import {institutionReviewData} from './review';
export function exportReviewTemplate(buffer:Uint8Array,data:Dataset,orgId:string){
 data=institutionReviewData(data,orgId);
 const lists=templateLists(buffer);
 const zip=unzipSync(buffer);const workbook=readXml(strFromU8(zip['xl/workbook.xml']??new Uint8Array()));const rel=readXml(strFromU8(zip['xl/_rels/workbook.xml.rels']??new Uint8Array()));const content=readXml(strFromU8(zip['[Content_Types].xml']??new Uint8Array()));
 const paths=new Map(Array.from(rel.getElementsByTagName('Relationship')).map(r=>[r.getAttribute('Id'),r.getAttribute('Target')]));
 const institution=ORGS.find(o=>o.id===orgId);if(!institution)throw new Error('unknown_organization');const rows=data.partnerships.filter(p=>p.org_id===orgId);const ids=new Set(rows.map(r=>r.id));const meta:{version:number;orgId:string;rows:Record<string,unknown[]>}={version:1,orgId,rows:{}};
 const label=(group:keyof typeof LISTS,key:unknown)=>key?(LISTS[group] as Record<string,string>)[String(key)]??String(key):null;
 const notes=(r:Row)=>r.review_flags.map(f=>`${f.field}: ${issueLabel(f.issue,'ar')} — ${typeof f.raw_value==='string'?f.raw_value:JSON.stringify(f.raw_value)}`).join('\n');
 for(const l of LAYOUTS){const list=l.table==='partnerships'?rows:data[l.table].filter(r=>ids.has(r.partnership_id));if(list.length>l.capacity)throw new Error('template_capacity');const values:Record<string,unknown>={C3:lists.organization('lst_Org',orgId)};
 meta.rows[l.table]=[];
 for(let i=0;i<list.length;i++){const row=list[i];const p=row?(l.table==='partnerships'?row:rows.find(p=>p.id===row['partnership_id'])):null;const partner=p?data.partners.find(a=>a.id===p['partner_id']):null;
 if(row)meta.rows[l.table]?.push(l.table==='partnerships'?{partnership:row,partner:partner?{...partner,review_flags:[]}:null}:row);
 values[`A${l.start+i}`]=row?i+1:null;
 for(const [col,field] of Object.entries(l.columns)){let v:unknown=null;
 if(row){if(field==='partner.name_ar')v=partner?.name_ar??partner?.name_en;else if(field.startsWith('partner.'))v=partner?.[field.slice(8)];else if(field==='partner_name')v=partner?.name_ar??partner?.name_en;else if(field==='code')v=p?.['code'];else v=row[field];
 if(field==='partner.network_org_id')v=lists.organization('lst_Network',typeof v==='string'?v:null);
 if(field==='partner.type')v=label('type',v);if(field==='role')v=label('role',v);if(field==='status')v=label('status',v);if(field==='reason')v=label('reason',v);if(field==='final_recommendation')v=label('recommendation',v);if(field==='has_mou')v=v===true?'نعم Yes':v===false?'لا No':null;
 if(field==='partner.type')v=lists.exact('lst_Type',v);if(field==='role')v=lists.exact('lst_Role',v);if(field==='status')v=lists.exact('lst_Status',v);if(field==='reason')v=lists.exact('lst_Reason',v);if(field==='final_recommendation')v=lists.exact('lst_Reco',v);if(field==='has_mou')v=lists.exact('lst_YesNo',v);
 if(field==='review_flags')v=notes(row);
 if(v&&/^(signed_on|expires_on|period_from|period_to|.*_date)$/.test(field))v=(Date.parse(String(v))-Date.UTC(1899,11,30))/86400000;
 }
 values[`${col}${l.start+i}`]=v??null;}
 }
 const sheet=Array.from(workbook.getElementsByTagName('sheet')).find(s=>s.getAttribute('name')===l.sheet);const target=paths.get(sheet?.getAttribute('r:id')??'');const path=target?.startsWith('/')?target.slice(1):`xl/${target}`;const xml=zip[path];if(!xml)throw new Error('missing_sheets');zip[path]=strToU8(fillSheet(strFromU8(xml),values));
 }
 // Hidden, schema-versioned provenance keeps fields absent from the official columns
 // and stable child IDs losslessly, while visible edited values remain authoritative.
 const ns=workbook.documentElement?.namespaceURI??null;const sheets=workbook.getElementsByTagName('sheets')[0];const sheet=workbook.createElementNS(ns,'sheet');sheet.setAttribute('name','_OID');sheet.setAttribute('sheetId','99');sheet.setAttribute('state','veryHidden');sheet.setAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','r:id','rIdOID');sheets?.appendChild(sheet);
 const relationship=rel.createElementNS(rel.documentElement?.namespaceURI??null,'Relationship');relationship.setAttribute('Id','rIdOID');relationship.setAttribute('Type','http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet');relationship.setAttribute('Target','worksheets/oid.xml');rel.documentElement?.appendChild(relationship);
 const override=content.createElementNS(content.documentElement?.namespaceURI??null,'Override');override.setAttribute('PartName','/xl/worksheets/oid.xml');override.setAttribute('ContentType','application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml');content.documentElement?.appendChild(override);
 zip['xl/worksheets/oid.xml']=strToU8(fillSheet('<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData/></worksheet>',{A1:JSON.stringify(meta)}));
 let calc=workbook.getElementsByTagName('calcPr')[0];if(!calc){calc=workbook.createElementNS(ns,'calcPr');workbook.documentElement?.appendChild(calc);}calc.setAttribute('fullCalcOnLoad','1');calc.setAttribute('calcMode','auto');
 zip['xl/workbook.xml']=strToU8(writeXml(workbook));zip['xl/_rels/workbook.xml.rels']=strToU8(writeXml(rel));zip['[Content_Types].xml']=strToU8(writeXml(content));return zipSync(zip);
}
