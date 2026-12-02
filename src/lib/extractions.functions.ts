import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type ExtractionApprovalRow = {
  uploadId: string;
  fileName: string;
  createdAt: string;
  status: "pending_approval" | "approved" | "rejected";
  orgs: string[];
  kinds: string[];
  rows: number;
  approvedAt: string | null;
  reason: string | null;
};

/** ملفات الاستخراج مجمّعة بحسب الرفع وحالة الاعتماد؛ يقرأ كل دور ما تسمح به سياسته. */
export const loadExtractionApprovals = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ExtractionApprovalRow[]> => {
    const { data, error } = await context.supabase
      .from("document_extractions")
      .select("upload_id, file_name, created_at, approval_status, entity_code, kind, approved_at, approval_reason")
      .not("upload_id", "is", null)
      .order("created_at", { ascending: false })
      .limit(2000);
    if (error) throw error;
    const map = new Map<string, ExtractionApprovalRow>();
    for (const r of data ?? []) {
      const key = `${r.upload_id}|${r.approval_status}`;
      const cur = map.get(key) ?? { uploadId: r.upload_id!, fileName: r.file_name, createdAt: r.created_at, status: r.approval_status as ExtractionApprovalRow["status"], orgs: [], kinds: [], rows: 0, approvedAt: r.approved_at, reason: r.approval_reason };
      if (r.entity_code && !cur.orgs.includes(r.entity_code)) cur.orgs.push(r.entity_code);
      if (!cur.kinds.includes(r.kind)) cur.kinds.push(r.kind);
      cur.rows += 1;
      map.set(key, cur);
    }
    return [...map.values()];
  });

export const setExtractionApproval = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ uploadId: z.string().uuid(), decision: z.enum(["approve", "reject", "revoke"]), reason: z.string().max(1000).default("") }).parse(d))
  .handler(async ({ data, context }) => {
    // القاعدة تفرض: المدير النشط وحده، وسبب ≥10 أحرف للرفض والتراجع
    const { data: n, error } = await context.supabase.rpc("set_extraction_approval", { p_upload: data.uploadId, p_decision: data.decision, p_reason: data.reason });
    if (error) throw new Error(error.message);
    return { changed: n as number };
  });
