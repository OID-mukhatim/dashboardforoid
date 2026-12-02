import { expect,it } from 'vitest';
import { activeInstitutionRows } from './dashboard-scope';
it('excludes TESTORG staff and budget from network totals',()=>{const rows=activeInstitutionRows([{id:'ZF',staff:12,budget:500},{id:'TESTORG',staff:99,budget:9000}],['ZF']);expect(rows.reduce((s,r)=>s+r.staff,0)).toBe(12);expect(rows.reduce((s,r)=>s+r.budget,0)).toBe(500);});