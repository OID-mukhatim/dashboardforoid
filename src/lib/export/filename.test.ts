import { expect,it } from 'vitest';
import { exportFileName } from './filename';
import type { ReportDocument } from './types';
const document:ReportDocument={titleAr:'التقرير الربعي الشامل',titleEn:'Report',slug:'Comprehensive-Report',meta:{org:'المؤسسة التجريبية',orgCode:'TESTORG',year:2099,period:'Q2',preparedBy:null,approvedBy:null,approvedAt:null,extractedAt:'2026-12-02',status:'approved'},sections:[]};
it('uses the required OID-TESTORG-2099-Q2 report name for all three formats',()=>{for(const ext of ['xlsx','docx','pdf'] as const)expect(exportFileName(document,ext)).toBe(`OID-TESTORG-2099-Q2-التقرير-الشامل.${ext}`);});
it('uses the same naming pattern for a section report',()=>{expect(exportFileName({...document,slug:'KPI-Report',titleAr:'تقرير مؤشرات الأداء'},'xlsx')).toBe('OID-TESTORG-2099-Q2-تقرير-مؤشرات-الأداء.xlsx');});