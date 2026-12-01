import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { TABLES } from "@/lib/partnerships/types";
export const loadSubmissionData = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const [submissions, items, notifications] = await Promise.all([
    context.supabase.from("submissions").select("*").order("created_at", { ascending:false }),
    context.supabase.from("submission_items").select("*").order("created_at"),
    context.supabase.from("notifications").select("*").order("created_at", { ascending:false }).limit(100),
  ]);
  for (const r of [submissions, items, notifications]) if(r.error) throw new Error(r.error.message);
  return { submissions: submissions.data ?? [], items: items.data ?? [], notifications: notifications.data ?? [] };
});
export const stageRows = createServerFn({ method:"POST" }).middleware([requireSupabaseAuth]).inputValidator((d:unknown) => z.object({orgId:z.string().min(1), rows:z.array(z.object({table:z.enum(TABLES), row:z.record(z.unknown())})).min(1).max(10)}).parse(d)).handler(async ({data,context}) => {
  // A single database transaction owns the whole editor action.
  const r = await context.supabase.rpc("stage_submission_rows", {p_org:data.orgId,p_rows:data.rows as never});
  if(r.error) throw new Error(r.error.message); return r.data;
});
export const transitionSubmission = createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator((d:unknown) => z.object({id:z.string().uuid(),action:z.enum(["submit","review","return","approve"]),note:z.string().default(""),itemNotes:z.record(z.string()).default({}),resolutions:z.record(z.record(z.enum(["current","proposed"]))).default({})}).parse(d)).handler(async ({context,data}) => {
  let r;
  if(data.action === "submit") r = await context.supabase.rpc("submit_submission",{p_id:data.id});
  else if(data.action === "review") r = await context.supabase.rpc("review_submission",{p_id:data.id});
  else if(data.action === "return") r = await context.supabase.rpc("return_submission",{p_id:data.id,p_note:data.note,p_item_notes:data.itemNotes});
  else r = await context.supabase.rpc("approve_submission",{p_id:data.id,p_resolutions:data.resolutions});
  if(r.error) throw new Error(r.error.message); return r.data;
});
export const findPartners = createServerFn({method:"GET"}).middleware([requireSupabaseAuth]).inputValidator((d:unknown) => z.object({q:z.string().max(150)}).parse(d)).handler(async ({context,data}) => {
  const r = await context.supabase.rpc("search_partners",{q:data.q}); if(r.error) throw new Error(r.error.message); return r.data ?? [];
});
export const otherOrgsCount = createServerFn({method:"GET"}).middleware([requireSupabaseAuth]).inputValidator((d:unknown) => z.object({id:z.string().uuid()}).parse(d)).handler(async ({context,data}) => {
  const r=await context.supabase.rpc("partner_other_orgs_count",{p_partner:data.id}); if(r.error) throw new Error(r.error.message); return r.data ?? 0;
});
export const markNotifications = createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).handler(async ({context}) => { const r=await context.supabase.rpc("mark_notifications_read"); if(r.error) throw new Error(r.error.message); return {ok:true}; });
export const discardItem = createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator((d:unknown) => z.object({id:z.string().uuid()}).parse(d)).handler(async ({context,data}) => { const r=await context.supabase.rpc("discard_submission_item",{p_item:data.id});if(r.error) throw new Error(r.error.message);return {ok:true}; });
export const revertBatch = createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator((d:unknown) => z.object({id:z.string().uuid()}).parse(d)).handler(async ({context,data}) => {const r=await context.supabase.rpc("revert_import_batch",{p_batch:data.id});if(r.error)throw new Error(r.error.message);return {ok:true};});
