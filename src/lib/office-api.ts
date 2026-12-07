import { createServerFn } from "@tanstack/react-start";
import { requireSection } from "./access/section-middleware";
export type Attendee = { name: string; role: string };

export type DecisionInput = {
  id?: string;
  decision: string;
  assigned_to?: string | null;
  due_date?: string | null;
  task_id?: string | null;
  converted?: boolean;
};

export type MeetingInput = {
  id?: string;
  title: string;
  date: string;
  duration?: string | null;
  location?: string | null;
  meeting_type: string;
  org_id?: string | null;
  objective?: string | null;
  minutes?: string | null;
  outputs?: string | null;
  attendees?: Attendee[];
  status?: string;
  decisions?: DecisionInput[];
};

export type GapInput = {
  id?: string;
  gap: string;
  action?: string | null;
  priority: string;
  due_date?: string | null;
  task_id?: string | null;
  converted?: boolean;
};

export type VisitInput = {
  id?: string;
  org_id: string;
  date: string;
  objective?: string | null;
  visit_type: string;
  oid_delegate?: string | null;
  org_delegate?: string | null;
  visual_identity?: string | null;
  discipline?: string | null;
  readiness?: string | null;
  prev_followups?: string | null;
  best_practices?: string | null;
  general_work?: string | null;
  outputs?: string | null;
  challenges?: string | null;
  performance?: string;
  guidance?: string | null;
  notes?: string | null;
  status?: string;
  gaps?: GapInput[];
};


const loadMeetingsServer = createServerFn({ method: "GET" })
  .middleware([requireSection("office", null, false)])
  .handler(async ({ context }) => {
    const core = await import("./office-core.server");
    return core.loadMeetings(context.supabase);
  });
export async function loadMeetings() { return loadMeetingsServer(); }

const saveMeetingServer = createServerFn({ method: "POST" })
  .middleware([requireSection("office", null, true)])
  .inputValidator((data: Parameters<typeof import("./office-core.server")["saveMeeting"]>[1]) => data)
  .handler(async ({ context, data }) => {
    const core = await import("./office-core.server");
    return core.saveMeeting(context.supabase, data);
  });
export async function saveMeeting(input: MeetingInput) { return saveMeetingServer({ data: input }); }

const deleteMeetingServer = createServerFn({ method: "POST" })
  .middleware([requireSection("office", null, true)])
  .inputValidator((data: Parameters<typeof import("./office-core.server")["deleteMeeting"]>[1]) => data)
  .handler(async ({ context, data }) => {
    const core = await import("./office-core.server");
    return core.deleteMeeting(context.supabase, data);
  });
export async function deleteMeeting(id: string) { return deleteMeetingServer({ data: id }); }

const convertDecisionToTaskServer = createServerFn({ method: "POST" })
  .middleware([requireSection("office", null, true)])
  .inputValidator((data: Parameters<typeof import("./office-core.server")["convertDecisionToTask"]>[1]) => data)
  .handler(async ({ context, data }) => {
    const core = await import("./office-core.server");
    return core.convertDecisionToTask(context.supabase, data);
  });
export async function convertDecisionToTask(args: {
  decisionId: string;
  meetingId: string;
  decision: string;
  assignedTo?: string | null;
  dueDate?: string | null;
  orgId?: string | null;
}) { return convertDecisionToTaskServer({ data: args }); }

const loadVisitsServer = createServerFn({ method: "GET" })
  .middleware([requireSection("office", null, false)])
  .handler(async ({ context }) => {
    const core = await import("./office-core.server");
    return core.loadVisits(context.supabase);
  });
export async function loadVisits() { return loadVisitsServer(); }

const loadPrevVisitGapsServer = createServerFn({ method: "GET" })
  .middleware([requireSection("office", null, false)])
  .inputValidator((data: Parameters<typeof import("./office-core.server")["loadPrevVisitGaps"]>[1]) => data)
  .handler(async ({ context, data }) => {
    const core = await import("./office-core.server");
    return core.loadPrevVisitGaps(context.supabase, data);
  });
export async function loadPrevVisitGaps(orgId: string) { return loadPrevVisitGapsServer({ data: orgId }); }

const saveVisitServer = createServerFn({ method: "POST" })
  .middleware([requireSection("office", null, true)])
  .inputValidator((data: Parameters<typeof import("./office-core.server")["saveVisit"]>[1]) => data)
  .handler(async ({ context, data }) => {
    const core = await import("./office-core.server");
    return core.saveVisit(context.supabase, data);
  });
export async function saveVisit(input: VisitInput) { return saveVisitServer({ data: input }); }

const deleteVisitServer = createServerFn({ method: "POST" })
  .middleware([requireSection("office", null, true)])
  .inputValidator((data: Parameters<typeof import("./office-core.server")["deleteVisit"]>[1]) => data)
  .handler(async ({ context, data }) => {
    const core = await import("./office-core.server");
    return core.deleteVisit(context.supabase, data);
  });
export async function deleteVisit(id: string) { return deleteVisitServer({ data: id }); }

const convertGapToTaskServer = createServerFn({ method: "POST" })
  .middleware([requireSection("office", null, true)])
  .inputValidator((data: Parameters<typeof import("./office-core.server")["convertGapToTask"]>[1]) => data)
  .handler(async ({ context, data }) => {
    const core = await import("./office-core.server");
    return core.convertGapToTask(context.supabase, data);
  });
export async function convertGapToTask(args: {
  gapId: string;
  visitId: string;
  gap: string;
  action?: string | null;
  priority: string;
  dueDate?: string | null;
  orgId: string;
}) { return convertGapToTaskServer({ data: args }); }

const loadPlansServer = createServerFn({ method: "GET" })
  .middleware([requireSection("office", null, false)])
  .handler(async ({ context }) => {
    const core = await import("./office-core.server");
    return core.loadPlans(context.supabase);
  });
export async function loadPlans() { return loadPlansServer(); }

const savePlanServer = createServerFn({ method: "POST" })
  .middleware([requireSection("office", null, true)])
  .inputValidator((data: Parameters<typeof import("./office-core.server")["savePlan"]>[1]) => data)
  .handler(async ({ context, data }) => {
    const core = await import("./office-core.server");
    return core.savePlan(context.supabase, data);
  });
export async function savePlan(input: {
  id?: string;
  title: string;
  year: number;
  quarter?: string | null;
  objective?: string | null;
  description?: string | null;
  status?: string;
}) { return savePlanServer({ data: input }); }

const deletePlanServer = createServerFn({ method: "POST" })
  .middleware([requireSection("office", null, true)])
  .inputValidator((data: Parameters<typeof import("./office-core.server")["deletePlan"]>[1]) => data)
  .handler(async ({ context, data }) => {
    const core = await import("./office-core.server");
    return core.deletePlan(context.supabase, data);
  });
export async function deletePlan(id: string) { return deletePlanServer({ data: id }); }

const saveActivityServer = createServerFn({ method: "POST" })
  .middleware([requireSection("office", null, true)])
  .inputValidator((data: Parameters<typeof import("./office-core.server")["saveActivity"]>[1]) => data)
  .handler(async ({ context, data }) => {
    const core = await import("./office-core.server");
    return core.saveActivity(context.supabase, data);
  });
export async function saveActivity(input: {
  id?: string;
  plan_id: string;
  title: string;
  description?: string | null;
  assigned_to?: string | null;
  due_date?: string | null;
  status?: string;
}) { return saveActivityServer({ data: input }); }

const deleteActivityServer = createServerFn({ method: "POST" })
  .middleware([requireSection("office", null, true)])
  .inputValidator((data: Parameters<typeof import("./office-core.server")["deleteActivity"]>[1]) => data)
  .handler(async ({ context, data }) => {
    const core = await import("./office-core.server");
    return core.deleteActivity(context.supabase, data);
  });
export async function deleteActivity(id: string) { return deleteActivityServer({ data: id }); }

const convertActivityToTaskServer = createServerFn({ method: "POST" })
  .middleware([requireSection("office", null, true)])
  .inputValidator((data: Parameters<typeof import("./office-core.server")["convertActivityToTask"]>[1]) => data)
  .handler(async ({ context, data }) => {
    const core = await import("./office-core.server");
    return core.convertActivityToTask(context.supabase, data);
  });
export async function convertActivityToTask(args: {
  activityId: string;
  planId: string;
  title: string;
  description?: string | null;
  assignedTo?: string | null;
  dueDate?: string | null;
}) { return convertActivityToTaskServer({ data: args }); }
