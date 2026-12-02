import { describe,it,expect } from 'vitest';
import { partitionImportActivities } from './import-quarter-rules';
import type { Activity } from './types';
const activity = (quarter: Activity['quarter']):Activity => ({quarter,activity_type:'program',title:`Activity ${quarter}`,target_group:null,implementer:null,beneficiaries:null,planned:null,achieved:null,kpi_code:null,notes:null});
describe('approved matrix activity imports',()=>{
  it('rejects Q2 approved with its precise reason',()=>{const r=partitionImportActivities([activity('Q2')],'matrix_approved',new Map([['Q2','approved']]));expect(r.rejected[0]?.reason).toBe('quarter_approved:Q2');expect(r.accepted).toHaveLength(0);});
  it('accepts open Q3 after matrix approval',()=>{const r=partitionImportActivities([activity('Q3')],'matrix_approved',new Map([['Q2','approved']]));expect(r.accepted[0]?.quarter).toBe('Q3');expect(r.rejected).toHaveLength(0);});
  it('rejects submitted Q2 with its precise reason',()=>{expect(partitionImportActivities([activity('Q2')],'matrix_approved',new Map([['Q2','submitted']])).rejected[0]?.reason).toBe('quarter_submitted:Q2');});
});