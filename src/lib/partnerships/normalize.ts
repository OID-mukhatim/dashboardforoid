import {LISTS} from './template-data';
import type {Flag,Partner} from './types';
export const text=(v:unknown)=>v===null||v===undefined?'':String(v).replace(/\s+/g,' ').trim();
export const normalize=(v:unknown)=>text(v).normalize('NFKD').replace(/[\u064B-\u065F\u0670\u0640\u0300-\u036f]/g,'').toLowerCase().replace(/\b(limited|ltd)\b/g,'').replace(/(^|\s)ال(?=[\u0621-\u064a])/g,'$1').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export const trimName=(v:unknown)=>text(v).replace(/^[\s,،–—-]+|[\s,،–—-]+$/g,'')||null;
export function names(raw:unknown){const s=text(raw);return {name_ar:trimName(s.match(/[\u0600-\u06ff][\u0600-\u06ff\s،–—-]*/g)?.join(' ')),name_en:trimName(s.match(/[\p{Script=Latin}][\p{Script=Latin}0-9\s&.()\-–—,]+/gu)?.join(' '))};}
export function domain(v:unknown){const s=text(v);if(!s||s.includes('@'))return '';try{return new URL(/^https?:\/\//i.test(s)?s:`https://${s}`).hostname.toLowerCase().replace(/^www\./,'');}catch{return '';}}
export const flag=(flags:Flag[],field:string,issue:string,raw_value:unknown)=>flags.push({field,issue,raw_value:raw_value??null});
export function option(group:keyof typeof LISTS,raw:unknown,flags:Flag[],field:string=group){const s=normalize(raw);const options=LISTS[group] as Record<string,string>;for(const [code,label] of Object.entries(options)){const i=label.search(/[A-Z]/);const pieces=[code,label,...label.split(/ (?=[A-Z])/).filter(Boolean),i>=0?label.slice(0,i).trim():'',i>=0?label.slice(i).trim():''];if(pieces.some(v=>normalize(v)===s))return code;if(i>=0&&s===normalize(label.slice(i)+' '+label.slice(0,i)))return code;}
 if(s){const match=Object.entries(options).find(([,label])=>normalize(label).includes(s)||s.includes(normalize(label)));if(match)return match[0];}
 if(group==='type'&&/government education/i.test(text(raw))){flag(flags,field,'mapped_type',raw);return 'government';}
 if(group==='type'&&/education sector coordination/i.test(text(raw))){flag(flags,field,'mapped_type',raw);return 'network_body';}
 if(!s&&group==='reason'){flag(flags,'reason','missing_reason',null);return null;}
 flag(flags,field,s?'unknown_value':'missing_value',raw);return group==='recommendation'||group==='reason'?null:'other';
}
export function dateValue(raw:unknown,flags:Flag[],field:string):{value:string|null;precision:'day'|'year'}{
 const s=text(raw);if(!s||/^(لا يوجد|none|n\/a)$/i.test(s))return {value:null,precision:'day'};
 if(raw instanceof Date&&!Number.isNaN(raw.valueOf()))return {value:raw.toISOString().slice(0,10),precision:'day'};
 if(/^\d{4}$/.test(s)&&Number(s)>=1900&&Number(s)<=2200){flag(flags,field,'approximate_date',raw);return {value:`${s}-01-01`,precision:'year'};}
 if(typeof raw==='number'){const d=new Date(Date.UTC(1899,11,30)+raw*86400000);return {value:d.toISOString().slice(0,10),precision:'day'};}
 let y:number,m:number,d:number;
 const iso=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/), slash=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
 if(iso){y=Number(iso[1]);m=Number(iso[2]);d=Number(iso[3]);}else if(slash){y=Number(slash[3]);m=Number(slash[2]);d=Number(slash[1]);}else{flag(flags,field,'incomplete_date',raw);return {value:null,precision:'day'};}
 const dt=new Date(Date.UTC(y,m-1,d));if(dt.getUTCFullYear()!==y||dt.getUTCMonth()!==m-1||dt.getUTCDate()!==d){flag(flags,field,'invalid_date',raw);return {value:null,precision:'day'};}
 return {value:dt.toISOString().slice(0,10),precision:'day'};
}
export function samePartner(a:Partner,b:Partner){if(a.network_org_id&&a.network_org_id===b.network_org_id)return true;const da=domain(a.website),db=domain(b.website);if(da&&da===db)return true;const enA=normalize(a.name_en),enB=normalize(b.name_en);const arA=normalize(a.name_ar),arB=normalize(b.name_ar);if(enA&&enB&&enA===enB)return true;if(arA&&arA===arB){if(enA&&enB&&enA!==enB)return false;if(da&&db&&da!==db)return false;return true;}return false;}
export function possiblePartner(a:Partner,b:Partner){if(samePartner(a,b))return false;if(domain(a.website)&&domain(b.website)&&domain(a.website)!==domain(b.website))return false;return ['name_ar','name_en'].some(k=>{const x=normalize(a[k]),y=normalize(b[k]);return x.length>7&&y.length>7&&(x.includes(y)||y.includes(x));});}
