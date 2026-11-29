import {describe,it,expect} from 'vitest';
import {assess,grade,dueItems} from './engine';
import {emptyDataset,type Partnership} from './types';
const plan:Partnership={id:'p1',code:'KAFI-P001',legacy_code:'KAFI-P1',org_id:'KAFI',partner_id:'a1',role:'donor',status:'active',signed_on:null,expires_on:null,review_flags:[]};
describe('Partnership assessment rules',()=>{
 it('excludes empty scores from the denominator',()=>{const a=assess({s01:5,s02:4,s03:null});expect(a.count).toBe(2);expect(a.average).toBe(4.5);expect(a.percentage).toBe(.9);});
 it('keeps an unassessed record empty rather than zero',()=>expect(assess({}).average).toBeNull());
 for(const [value,result] of [[4.5,'excellent'],[4.499,'veryGood'],[3.5,'veryGood'],[3.499,'good'],[2.5,'good'],[2.499,'fair'],[1.5,'fair'],[1.499,'poor']] as const)it(`grades boundary ${value}`,()=>expect(grade(value)).toBe(result));
 it('computes the three specified groups independently',()=>expect(assess({s01:5,s05:3,s06:4,s10:2,s11:5,s13:null}).groups).toEqual([4,3,5]));
 it('does not replace the independent final recommendation',()=>{const r={s01:5,final_recommendation:'terminate'};expect(assess(r).average).toBe(5);expect(r.final_recommendation).toBe('terminate');});
});
describe('Partnership dates and due items',()=>{
 it('warns at exactly 90 days and not at 91',()=>{const d=emptyDataset();d.partnerships=[{...plan,expires_on:'2027-02-27'}];expect(dueItems(d,'2026-11-29').map(d=>d.kind)).toContain('expiry');d.partnerships[0]={...plan,expires_on:'2027-02-28'};expect(dueItems(d,'2026-11-29')).toHaveLength(0);});
 it('expired active or ongoing status is critical',()=>{for(const status of ['active','ongoing']){const d=emptyDataset();d.partnerships=[{...plan,status,expires_on:'2026-11-28'}];expect(dueItems(d,'2026-11-29').find(d=>d.kind==='expiredStatus')?.severity).toBe('critical');}});
 it('closed status is not reported as an expiry mismatch',()=>{const d=emptyDataset();d.partnerships=[{...plan,status:'closed',expires_on:'2026-11-28'}];expect(dueItems(d,'2026-11-29').some(d=>d.kind==='expiredStatus')).toBe(false);});
 it('requires assessment after expired memorandum',()=>{const d=emptyDataset();d.partnerships=[{...plan,expires_on:'2026-11-01'}];expect(dueItems(d,'2026-11-29').some(d=>d.kind==='assessment')).toBe(true);d.partnership_assessments=[{id:'a',partnership_id:'p1',project:null,period_to:'2026-11-02',review_flags:[]}];expect(dueItems(d,'2026-11-29').some(d=>d.kind==='assessment')).toBe(false);});
 it('assessment of another project cannot clear a completed project',()=>{const d=emptyDataset();d.partnerships=[plan];d.partnership_results=[{id:'r',partnership_id:'p1',project:'Water',end_date:'2026-11-01',review_flags:[]}];d.partnership_assessments=[{id:'a',partnership_id:'p1',project:'Education',period_to:'2026-11-02',review_flags:[]}];expect(dueItems(d,'2026-11-29').some(d=>d.kind==='assessment')).toBe(true);});
 it('a later follow-up for the same project clears a missed due date',()=>{const d=emptyDataset();d.partnerships=[plan];d.partnership_followups=[{id:'f',partnership_id:'p1',project:'Water',followup_date:'2026-10-01',next_followup_date:'2026-11-01',review_flags:[]}];expect(dueItems(d,'2026-11-29').some(d=>d.kind==='followup')).toBe(true);d.partnership_followups.push({id:'f2',partnership_id:'p1',project:'Water',followup_date:'2026-11-01',review_flags:[]});expect(dueItems(d,'2026-11-29').some(d=>d.kind==='followup')).toBe(false);});
});
