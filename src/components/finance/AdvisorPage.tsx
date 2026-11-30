import { useRef, useState } from "react";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useLang } from "@/lib/lang-context";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { financeQueryOptions } from "@/lib/finance/query";
import { archiveAdvisor } from "@/lib/finance/finance.functions";
import { processUpload } from "@/lib/uploads.functions";
import { AdvisorHistory } from "./AdvisorHistory";
export function AdvisorPage() {
  const { data } = useSuspenseQuery(financeQueryOptions),
    { lang, dir } = useLang(),
    ar = lang === "ar",
    archived = data.advisor?.archived ?? false,
    { isAdmin, isEditor } = useAuth(),
    qc = useQueryClient();
  const archive = useServerFn(archiveAdvisor),
    process = useServerFn(processUpload);
  const [open, setOpen] = useState(false),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [msg, setMsg] = useState(""),
    [fileName, setFileName] = useState(""),
    fileRef = useRef<HTMLInputElement>(null);
  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setMsg("");
    try {
      await fn();
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["finance-data"] }),
        qc.invalidateQueries({ queryKey: ["advisor-snapshots"] }),
        qc.invalidateQueries({ queryKey: ["uploads"] }),
      ]);
      setOpen(false);
      setMsg(ar ? "تم الحفظ" : "Saved");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-5" dir={dir}>
      <h2 className="text-2xl font-bold">{ar ? "المستشار المالي" : "Financial advisor"}</h2>
      <div
        role="note"
        className="border-y border-border bg-muted py-4 px-3 flex flex-wrap gap-3 justify-between items-center"
      >
        <p>
          {archived
            ? ar
              ? "انتهى عقد المستشار المالي — هذا أرشيف لتقاريره"
              : "The financial advisor contract has ended — this is a report archive"
            : ar
              ? "مرحلة ختامية: إنجاز المسائل العالقة مع نهاية العام"
              : "Closing phase: resolve outstanding matters by year-end"}
        </p>
        {isAdmin && (
          <Button variant="outline" disabled={busy} onClick={() => setOpen(true)}>
            {archived
              ? ar
                ? "إعادة فتح القسم"
                : "Reopen section"
              : ar
                ? "إغلاق القسم وتحويله إلى أرشيف"
                : "Close section and archive"}
          </Button>
        )}
      </div>
      {!archived && isEditor && (
        <div className="flex flex-wrap gap-3 items-center border border-input rounded-md p-3">
          <span className="font-medium">
            {ar ? "رفع تقرير المستشار المالي" : "Upload financial advisor report"}
          </span>
          <input
            ref={fileRef}
            aria-label={ar ? "ملف المستشار المالي" : "Financial advisor file"}
            type="file"
            accept=".pdf,.docx,.pptx"
            disabled={busy}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              setFileName(file.name);
              e.currentTarget.value = "";
              act(async () => {
                const path = `advisor/${Date.now()}-${crypto.randomUUID()}.${file.name.split(".").pop()}`;
                const up = await supabase.storage.from("uploads").upload(path, file);
                if (up.error) throw new Error(up.error.message);
                const r = await supabase
                  .from("uploads")
                  .insert({
                    file_path: path,
                    file_name: file.name,
                    file_size: file.size,
                    data_type: "تقارير المستشار المالي",
                    org_id: "الكل",
                    period: "الكل",
                    status: "uploaded",
                  })
                  .select("id")
                  .single();
                if (r.error) throw new Error(r.error.message);
                await process({ data: { uploadId: r.data.id, filePath: path } });
              });
            }}
          />
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
          >
            <Upload size={16} />
            {ar ? "اختيار ملف" : "Choose file"}
          </Button>
          {fileName && (
            <span className="flex min-w-0 items-center gap-1 text-sm text-muted-foreground">
              <span>{ar ? "الملف المختار:" : "Selected file:"}</span>
              <span className="max-w-72 truncate" title={fileName}>
                {fileName}
              </span>
            </span>
          )}
        </div>
      )}
      {msg && <p role="status">{msg}</p>}
      {busy && <p role="status">{ar ? "جارٍ المعالجة…" : "Processing…"}</p>}
      <AdvisorHistory />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent dir={dir}>
          <DialogHeader>
            <DialogTitle>
              {archived
                ? ar
                  ? "إعادة فتح قسم المستشار"
                  : "Reopen advisor section"
                : ar
                  ? "تأكيد أرشفة قسم المستشار"
                  : "Confirm advisor archive"}
            </DialogTitle>
          </DialogHeader>
          {archived ? (
            <label className="grid gap-2">
              {ar
                ? "سبب إعادة الفتح (10 أحرف على الأقل)"
                : "Reopening reason (at least 10 characters)"}
              <textarea
                aria-label={ar ? "سبب إعادة فتح المستشار" : "Advisor reopening reason"}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="min-h-24 border border-input rounded-md bg-background p-3"
              />
            </label>
          ) : (
            <p>
              {ar
                ? "سيصبح القسم للقراءة فقط، وتبقى جميع التقارير محفوظة."
                : "The section will become read-only. All reports will remain saved."}
            </p>
          )}
          <Button
            disabled={busy || (archived && reason.trim().length < 10)}
            onClick={() =>
              act(() =>
                archive({ data: { archived: !archived, reason: archived ? reason : null } }),
              )
            }
          >
            {ar ? "تأكيد" : "Confirm"}
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
