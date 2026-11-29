import * as XLSX from 'xlsx';
import {normalize} from './normalize';
import {ORGS} from '../org-registry';

export function templateLists(bytes:Uint8Array){
 const workbook=XLSX.read(bytes,{type:'array'});
 const named=new Map((workbook.Workbook?.Names??[]).map(n=>[n.Name,n.Ref]));
 function values(formula:string):string[]{
  const ref=named.get(formula.replace(/^=/,''))??formula.replace(/^=/,'');
  const match=ref.match(/^'?(.+?)'?!(\$?[A-Z]+\$?\d+:\$?[A-Z]+\$?\d+)$/);
  if(!match?.[1]||!match[2])throw new Error('invalid_template_list');
  const sheet=workbook.Sheets[match[1]],range=XLSX.utils.decode_range(match[2]);
  const result:string[]=[];
  for(let r=range.s.r;r<=range.e.r;r++)for(let c=range.s.c;c<=range.e.c;c++){
   const value=sheet?.[XLSX.utils.encode_cell({r,c})]?.v;if(value!==null&&value!==undefined&&value!=='')result.push(String(value));
  }
  return result;
 }
 function exact(formula:string,value:unknown){
  if(value===null||value===undefined||value==='')return null;
  const found=values(formula).find(o=>normalize(o)===normalize(value));
  if(!found)throw new Error('invalid_template_list_value');return found;
 }
 function organization(formula:string,id:string|null){
  if(!id)return values(formula).find(v=>/Not in network/.test(v))??null;
  const org=ORGS.find(o=>o.id===id);if(!org)throw new Error('unknown_organization');
  const english=normalize(org.nameEn);
  const found=values(formula).find(v=>normalize(v.slice(v.search(/[A-Z]/)))===english);
  if(!found)throw new Error('invalid_template_list_value');return found;
 }
 return {values,exact,organization};
}