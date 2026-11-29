import {describe,it,expect} from 'vitest';
import {institutionReviewData,conflictValues} from './review';
import {buildPreview} from './preview';
import {emptyDataset,type Partner} from './types';

describe('Institution review isolation',()=>{
 it('filters follow-up, result and assessment flags to the institution relationships',()=>{
  const data=emptyDataset();
  data.partnerships=[{id:'own',org_id:'KAFI',partner_id:'shared',code:'KAFI-P001',legacy_code:null,role:'other',status:'active',signed_on:null,expires_on:null,review_flags:[]},{id:'foreign',org_id:'HAMDI',partner_id:'shared',code:'HAMDI-P001',legacy_code:null,role:'other',status:'active',signed_on:null,expires_on:null,review_flags:[]}];
  data.partners=[{id:'shared',name_ar:'شريك مشترك',name_en:null,type:'other',network_org_id:null,website:null,aliases:[],review_flags:[{field:'country',issue:'conflicting_value',source_org_id:'HAMDI',raw_value:{existing:'A',incoming:'B'}}]}];
  for(const table of ['partnership_followups','partnership_results','partnership_assessments'] as const)data[table]=[{id:`${table}-own`,partnership_id:'own',project:null,review_flags:[{field:'project',issue:'missing_value',raw_value:null}]},{id:`${table}-foreign`,partnership_id:'foreign',project:null,review_flags:[{field:'project',issue:'missing_value',raw_value:'FOREIGN'}]}];
  const result=institutionReviewData(data,'KAFI');
  for(const table of ['partnership_followups','partnership_results','partnership_assessments'] as const){expect(result[table]).toHaveLength(1);expect(result[table][0]?.partnership_id).toBe('own');}
  expect(result.partners[0]?.review_flags).toEqual([]);expect(data.partners[0]?.review_flags).toHaveLength(1);
 });
 it('partner incoming differences remain pending in the platform with source provenance',()=>{
  const partner:Partner={id:'partner',name_ar:'مشترك',name_en:'Shared',type:'other',network_org_id:null,website:null,aliases:[],review_flags:[],country:'Current'};
  const current={...emptyDataset(),partners:[partner]};
  const parsed={data:{...emptyDataset(),partners:[{...partner,id:'incoming',country:'Received'}]},orgId:'HAMDI',errors:[],warnings:[],excluded:[],legacy:false};
  const preview=buildPreview(parsed,current);
  expect(preview.data.partners[0]?.['country']).toBe('Current');
  expect(preview.data.partners[0]?.review_flags).toContainEqual({field:'country',issue:'conflicting_value',source_org_id:'HAMDI',raw_value:{existing:'Current',incoming:'Received'}});
 });
 it('only a structured existing/incoming difference is a resolvable conflict',()=>{
  expect(conflictValues({field:'country',issue:'conflicting_value',raw_value:{existing:'A',incoming:'B'}})).toEqual({existing:'A',incoming:'B'});
  expect(conflictValues({field:'country',issue:'missing_value',raw_value:null})).toBeNull();
 });
});