import { formatDate, formatDateTime, displayDateValue } from "@/lib/date-format";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { loadExtractionApprovals, setExtractionApproval, type ExtractionApprovalRow } from "@/lib/extractions.functions";
import { useAuth } from "@/hooks/use-auth";
import { useLang } from "@/lib/lang-context";
import { ALL_ORGS } from "@/lib/org-registry";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

const TXT = {
  title: ["اعتماد الاستخراجات", "Extraction approval"],
  inboxTitle: ["طلبات «استخراج مستند»", "“Document extraction” requests"],
  hint: ["الاستخراج المعتمد وحده يدخل الدرجات ولوحة القيادة. اعتماد ما ينتظر يُدخله في الحساب فوراً.", "Only approved extractions count toward scores and the dashboard. Approving a pending one adds it to the calculation immediately."],
  pending: ["بانتظار الاعتماد", "Awaiting approval"],
  approved: ["معتمد", "Approved"],
  rejected: ["مرفوض", "Rejected"],
  file: ["الملف", "File"], orgs: ["المؤسسات", "Institutions"], status: ["الحالة", "Status"], date: ["التاريخ", "Date"], reason: ["السبب", "Reason"],
  approve: ["اعتماد", "Approve"], reject: ["رفض", "Reject"], revoke: ["تراجع عن الاعتماد", "Withdraw approval"],
  ask: ["اكتب السبب (10 أحرف على الأقل)", "Write the reason (at least 10 characters)"],
  none: ["لا توجد استخراجات بانتظار الاعتماد", "No extractions awaiting approval"],
  showApproved: ["عرض المعتمد", "Show approved"],
  done: ["تم الحفظ", "Saved"],
} as const;

export function ExtractionApprovalPanel({ pendingOnly = false }: { pendingOnly?: boolean }) {
  const { lang } = useLang(); const ar = lang === "ar"; const tx = (k: keyof typeof TXT) => TXT[k][ar ? 0 : 1];
  const { role, active } = useAuth(); const isAdmin = role === "admin";
  const load = useServerFn(loadExtractionApprovals); const save = useServerFn(setExtractionApproval); const qc = useQueryClient();
  const [showApproved, setShowApproved] = useState(false);
  const { data = [] } = useQuery({ queryKey: ["extraction-approvals"], queryFn: () => load(), enabled: active });
  const m = useMutation({
    mutationFn: (v: { uploadId: string; decision: "approve" | "reject" | "revoke"; reason: string }) => save({ data: v }),
    onSuccess: async () => { toast.success(tx("done")); await Promise.all([qc.invalidateQueries({ queryKey: ["extraction-approvals"] }), qc.invalidateQueries({ queryKey: ["dashboard-snapshot"] }), qc.invalidateQueries({ queryKey: ["submission-data"] })]); },
    onError: (e) => toast.error(e instanceof Error && e.message.includes("reason_required") ? tx("ask") : e instanceof Error ? e.message : String(e)),
  });
  const decide = (r: ExtractionApprovalRow, decision: "approve" | "reject" | "revoke") => {
    let reason = "";
    if (decision !== "approve") { reason = window.prompt(tx("ask")) ?? ""; if (reason.trim().length < 10) { toast.error(tx("ask")); return; } }
    m.mutate({ uploadId: r.uploadId, decision, reason });
  };
  const orgName = (id: string) => { const o = ALL_ORGS.find((x) => x.id === id); return o ? (ar ? o.nameAr : o.nameEn) : id; };
  const rows = data.filter((r) => r.status !== "approved" || (!pendingOnly && showApproved)).filter((r) => !pendingOnly || r.status === "pending_approval");
  const pendingCount = data.filter((r) => r.status === "pending_approval").length;
  return (
    <section className="border border-border rounded-md p-4 space-y-3" data-testid="extraction-approvals">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{tx(pendingOnly ? "inboxTitle" : "title")} <span className="text-sm text-muted-foreground">({tx("pending")}: {pendingCount})</span></h2>
        {!pendingOnly && <label className="text-sm flex items-center gap-2"><input type="checkbox" checked={showApproved} onChange={(e) => setShowApproved(e.target.checked)} />{tx("showApproved")}</label>}
      </div>
      <p className="text-sm text-muted-foreground">{tx("hint")}</p>
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">{tx("none")}</p> : (
        <div className="overflow-x-auto"><table className="oid-table w-full"><thead><tr><th>{tx("file")}</th><th>{tx("orgs")}</th><th>{tx("status")}</th><th>{tx("date")}</th><th>{tx("reason")}</th>{isAdmin && <th />}</tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={`${r.uploadId}-${r.status}`}>
              <td>{r.fileName}</td>
              <td>{r.orgs.map(orgName).join("، ") || "—"}</td>
              <td>{tx(r.status === "pending_approval" ? "pending" : r.status)}</td>
              <td>{formatDate(r.createdAt)}</td>
              <td>{r.reason ?? "—"}</td>
              {isAdmin && <td className="whitespace-nowrap space-x-1 space-x-reverse">
                {r.status !== "approved" && <Button size="sm" disabled={m.isPending} onClick={() => decide(r, "approve")}>{tx("approve")}</Button>}
                {r.status === "pending_approval" && <Button size="sm" variant="outline" disabled={m.isPending} onClick={() => decide(r, "reject")}>{tx("reject")}</Button>}
                {r.status === "approved" && <Button size="sm" variant="outline" disabled={m.isPending} onClick={() => decide(r, "revoke")}>{tx("revoke")}</Button>}
              </td>}
            </tr>))}</tbody></table></div>)}
    </section>
  );
}
