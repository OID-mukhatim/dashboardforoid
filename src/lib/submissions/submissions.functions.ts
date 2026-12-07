import { assertSection, requireSection } from "@/lib/access/section-middleware";
import { submissionSections, type SectionMap } from "@/lib/access/sections";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { TABLES } from "@/lib/partnerships/types";
export const loadSubmissionData = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const [submissions, items, notifications, unreadNotifications] = await Promise.all([
    context.supabase.from("submissions").select("*").order("created_at", { ascending:false }),
    context.supabase.from("submission_items").select("*").order("created_at"),
    context.supabase.from("notifications").select("*").order("created_at", { ascending:false }).limit(20),
    context.supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
  ]);
  for (const r of [submissions, items, notifications, unreadNotifications]) if(r.error) throw new Error(r.error.message);
  const { data: account, error: roleError } = await context.supabase.from("user_roles").select("role").eq("user_id", context.userId).single();
  const { data: access, error: accessError } = await context.supabase.rpc("my_section_access");
  if (roleError || accessError) throw roleError ?? accessError;
  const sections = access as SectionMap;
  const org = account.role === "org_manager" || account.role === "org_entry";
  if (account.role !== "admin") {
    submissions.data = (submissions.data ?? []).filter(s => {
      const key = submissionSections(s.module);
      return org ? sections[key.portal] !== "hidden" : sections.submissions !== "hidden" && sections[key.office] !== "hidden";
    });
    const visible = new Set(submissions.data.map(s => s.id));
    items.data = (items.data ?? []).filter(i => visible.has(i.submission_id));
  }
  const [orgs, partnerships, partners, followups, results, assessments] = await Promise.all([
    context.supabase.from("organizations").select("id,name_ar,name_en"),
    context.supabase.from("partnerships").select("id,code,partner_id"),
    context.supabase.from("partners").select("id,name_ar,name_en"),
    context.supabase.from("partnership_followups").select("id,partnership_id,project"),
    context.supabase.from("partnership_results").select("id,partnership_id,project"),
    context.supabase.from("partnership_assessments").select("id,partnership_id,project"),
  ]);
  for (const r of [orgs, partnerships, partners, followups, results, assessments]) if(r.error) throw new Error(r.error.message);
  const titles: Record<string,{ar:string;en:string}>={};
  for(const i of items.data??[]) {
    const payload=(i.payload??{}) as Record<string,unknown>;
    const base=(i.base_values??{}) as Record<string,unknown>;
    const records=i.table_name==="partnership_followups"?followups.data:i.table_name==="partnership_results"?results.data:assessments.data;
    const child=records?.find(r=>r.id===i.record_id);
    const pid=i.table_name==="partnerships"?i.record_id:payload['partnership_id']??base['partnership_id']??child?.partnership_id;
    const p=partnerships.data?.find(p=>p.id===pid);
    const partner=partners.data?.find(a=>a.id===(payload['partner_id']??base['partner_id']??p?.partner_id??(i.table_name==="partners"?i.record_id:null)));
    const code=String(payload['code']??base['code']??p?.code??'');
    const project=String(payload['project']??base['project']??child?.project??'');
    titles[i.id]={ar:[code,partner?.name_ar??partner?.name_en??payload['name_ar']??'',project].filter(Boolean).join(' — '),en:[code,partner?.name_en??partner?.name_ar??payload['name_en']??'',project].filter(Boolean).join(' — ')};
  }
  const {readActorNames}=await import("../actor-names.server");
  const users=await readActorNames((submissions.data??[]).flatMap(s=>[s.submitted_by,s.reviewed_by,s.approved_by]));
  return { submissions: submissions.data ?? [], items: items.data ?? [], notifications: notifications.data ?? [], unreadCount: unreadNotifications.count ?? 0, organizations:orgs.data??[], itemTitles:titles, users };

});
export const stageRows = createServerFn({ method:"POST" }).middleware([requireSupabaseAuth, requireSection("partnerships", "portal.partnerships", true)]).inputValidator((d:unknown) => z.object({orgId:z.string().min(1), rows:z.array(z.object({table:z.enum(TABLES), row:z.record(z.unknown())})).min(1).max(10)}).parse(d)).handler(async ({data,context}) => {
  // A single database transaction owns the whole editor action.
  const r = await context.supabase.rpc("stage_submission_rows", {p_org:data.orgId,p_rows:data.rows as never});
  if(r.error) throw new Error(r.error.message); return r.data;
});
export const transitionSubmission = createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator((d:unknown) => z.object({id:z.string().uuid(),action:z.enum(["submit","review","return","approve"]),note:z.string().default(""),itemNotes:z.record(z.string()).default({}),resolutions:z.record(z.record(z.enum(["current","proposed"]))).default({})}).parse(d)).handler(async ({context,data}) => {
  const { data: submission, error: sourceError } = await context.supabase.from("submissions").select("module").eq("id", data.id).single();
  if (sourceError) throw sourceError;
  const key = submissionSections(submission.module);
  await assertSection(context.supabase, key.office, key.portal, true);
  const { data: account } = await context.supabase.from("user_roles").select("role").eq("user_id", context.userId).single();
  if (account?.role === "staff" || account?.role === "developer") await assertSection(context.supabase, "submissions", null, true);
  let r;
  if(data.action === "submit") r = await context.supabase.rpc("submit_submission",{p_id:data.id});
  else if(data.action === "review") r = await context.supabase.rpc("review_submission",{p_id:data.id});
  else if(data.action === "return") r = await context.supabase.rpc("return_submission",{p_id:data.id,p_note:data.note,p_item_notes:data.itemNotes});
  else r = await context.supabase.rpc("approve_submission",{p_id:data.id,p_resolutions:data.resolutions});
  if(r.error) throw new Error(r.error.message); return r.data;
});
export const findPartners = createServerFn({method:"GET"}).middleware([requireSupabaseAuth, requireSection("partnerships", "portal.partnerships")]).inputValidator((d:unknown) => z.object({q:z.string().max(150)}).parse(d)).handler(async ({context,data}) => {
  const r = await context.supabase.rpc("search_partners",{q:data.q}); if(r.error) throw new Error(r.error.message); return r.data ?? [];
});
export const otherOrgsCount = createServerFn({method:"GET"}).middleware([requireSupabaseAuth, requireSection("partnerships", "portal.partnerships")]).inputValidator((d:unknown) => z.object({id:z.string().uuid()}).parse(d)).handler(async ({context,data}) => {
  const r=await context.supabase.rpc("partner_other_orgs_count",{p_partner:data.id}); if(r.error) throw new Error(r.error.message); return r.data ?? 0;
});
export const markNotifications = createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).handler(async ({context}) => { const r=await context.supabase.rpc("mark_notifications_read"); if(r.error) throw new Error(r.error.message); return {ok:true}; });
export const discardItem = createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator((d:unknown) => z.object({id:z.string().uuid()}).parse(d)).handler(async ({context,data}) => { const r=await context.supabase.rpc("discard_submission_item",{p_item:data.id});if(r.error) throw new Error(r.error.message);return {ok:true}; });
export const revertBatch = createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator((d:unknown) => z.object({id:z.string().uuid()}).parse(d)).handler(async ({context,data}) => {const r=await context.supabase.rpc("revert_import_batch",{p_batch:data.id});if(r.error)throw new Error(r.error.message);return {ok:true};});
