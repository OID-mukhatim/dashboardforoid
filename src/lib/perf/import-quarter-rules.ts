import type { Activity } from './types';
export type QuarterState = 'approved' | 'submitted';
export function partitionImportActivities(activities: Activity[], planStatus: string, locked: Map<string, QuarterState>) {
  const accepted: Activity[] = [];
  const rejected: { code: string; field: string; reason: string; before: null; after: string }[] = [];
  for (const activity of activities) {
    const state = locked.get(activity.quarter) ?? locked.get('all');
    if (state) rejected.push({code:activity.title,field:'activities',reason:`quarter_${state}:${activity.quarter}`,before:null,after:activity.title});
    else if (planStatus === 'draft' || planStatus === 'matrix_approved') accepted.push(activity);
    else rejected.push({code:activity.title,field:'activities',reason:'matrix_not_approved',before:null,after:activity.title});
  }
  return {accepted,rejected};
}