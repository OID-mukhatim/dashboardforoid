import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { previewPerfImport, approvePerfImport, YEAR_CLOSED_MESSAGE } from "@/lib/perf/imports.functions";
import { at } from "@/lib/access/text";
import { useLang } from "@/lib/lang-context";
import { perfText, issueText, fieldLabel, formatNumber } from "@/lib/perf/ui-text";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Upload, Check, X } from "lucide-react";
import { ScoreSummary, Value } from "./PerformanceTables";
import { useAuth } from "@/hooks/use-auth";
import { approveWholePerfPlan } from "@/lib/perf/documents.functions";
import { revertBatch } from "@/lib/submissions/submissions.functions";
export function PerformanceImportPanel({ initialYear, initialOrgId }: { initialYear: number; initialOrgId?: string }) {
  const { lang } = useLang();
  const { isAdmin } = useAuth();
  const t = (k: string) => perfText(k, lang);
  const input = useRef<HTMLInputElement>(null);
  const qc = useQueryClient();
  const [year, setYear] = useState(initialYear);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [allow, setAllow] = useState(false);
  const [upload, setUpload] = useState<{
    id: string;
    path: string;
    name: string;
    year: number;
  } | null>(null);
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof previewPerfImport>> | null>(
    null,
  );
  const previewFn = useServerFn(previewPerfImport);
  const approveFn = useServerFn(approvePerfImport);
  const approvePlanFn = useServerFn(approveWholePerfPlan);
  const revertFn = useServerFn(revertBatch);
  const [planId, setPlanId] = useState<string | null>(null);
  const [batchId, setBatchId] = useState<string | null>(null);
  const fail = (e: unknown) =>
    setMessage(e instanceof Error && e.message === YEAR_CLOSED_MESSAGE ? (lang === "ar" ? YEAR_CLOSED_MESSAGE : "The year is closed by the approved annual report — use a correction with a reason, or reopen the annual report") :
      t(
        e instanceof Error &&
          e.message in
            {
              missing_sheets: 1,
              unknown_organization: 1,
              file_too_large: 1,
              invalid_upload: 1,
              file_unavailable: 1,
              invalid_template: 1,
              stale_preview: 1,
            }
          ? e.message
          : "error",
      ),
  );
  async function choose(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setMessage("");
    setAllow(false);
    try {
      if (!/\.xlsx$/i.test(file.name)) throw new Error("missing_sheets");
      if (file.size > 10 * 1024 * 1024) throw new Error("file_too_large");
      if (year < 1900 || year > 2200) throw new Error("invalid_template");
      const path = `perf/${crypto.randomUUID()}.xlsx`;
      const { error } = await supabase.storage
        .from("uploads")
        .upload(path, file, { upsert: false });
      if (error) throw error;
      const { data: row, error: err } = await supabase
        .from("uploads")
        .insert({
          file_name: file.name,
          file_path: path,
          file_size: file.size,
          mime_type: file.type,
          data_type: "قالب متابعة الأداء",
          org_id: initialOrgId ?? "الكل",
          period: "الكل",
          status: "preview",
        })
        .select("id")
        .single();
      if (err || !row) {
        await supabase.storage.from("uploads").remove([path]);
        throw err ?? new Error("invalid_upload");
      }
      setUpload({ id: row.id, path, name: file.name, year });
      setPreview(await previewFn({ data: { uploadId: row.id, year } }));
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }
  async function approve() {
    if (!upload || !preview) return;
    setBusy(true);
    setMessage("");
    try {
      const saved = await approveFn({
        data: {
          uploadId: upload.id,
          year: upload.year,
          allowDefinitions: allow,
          revision: preview.revision,
        },
      });
      setPlanId(saved.planId);
      setBatchId(saved.batchId);
      setMessage(t("success"));
      setUpload(null);
      setPreview(null);
      await qc.invalidateQueries({ queryKey: ["perf-data"] });
      await qc.invalidateQueries({ queryKey: ["uploads"] });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }
  async function cancel() {
    if (!upload) return;
    setBusy(true);
    try {
      const { error } = await supabase.storage.from("uploads").remove([upload.path]);
      if (error) throw error;
      const { error: e } = await supabase.from("uploads").delete().eq("id", upload.id);
      if (e) throw e;
      setUpload(null);
      setPreview(null);
      setMessage("");
      await qc.invalidateQueries({ queryKey: ["uploads"] });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label={t("template")} className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs space-y-1">
          <span className="block">{t("year")}</span>
          <Input
            aria-label={t("year")}
            className="w-32"
            type="number"
            min={1900}
            max={2200}
            value={year}
            disabled={busy || !!upload}
            onChange={(e) => setYear(Number(e.target.value))}
          />
        </label>
        <input
          ref={input}
          type="file"
          accept=".xlsx"
          className="hidden"
          aria-label={t("choose")}
          onChange={(e) => choose(e.target.files?.[0])}
        />
        <Button onClick={() => input.current?.click()} disabled={busy || !!upload}>
          <Upload size={16} />
          {busy ? t("working") : t("choose")}
        </Button>
        {upload && (
          <Button variant="outline" disabled={busy} onClick={cancel}>
            <X size={16} />
            {t("cancel")}
          </Button>
        )}
      </div>
      {message && (
        <p role="status" className="text-sm text-primary">
          {message}
        </p>
      )}
      {upload && (
        <div className="text-sm break-words">
          {upload.name} · {upload.year}
        </div>
      )}
      {preview && (
        <>
          <h3 className="font-semibold">
            {t("preview")} · {lang === "ar" ? preview.org.name_ar : preview.org.name_en} ·{" "}
            {preview.parsed.period}
          </h3>
          <p className="text-sm text-muted-foreground">
            {t("title")}: {preview.parsed.kpis.length} · {t("activities")}:{" "}
            {preview.parsed.activities.length}
          </p>
          <ScoreSummary score={allow ? preview.definitionScore : preview.score} />
          {(["errors", "warnings"] as const).map(
            (key) =>
              preview[key].length > 0 && (
                <div key={key} className="space-y-1 text-sm">
                  <h4 className="font-semibold">
                    {t(key)} ({preview[key].length})
                  </h4>
                  <ul className="list-disc ps-5">
                    {preview[key].map((issue, i) => (
                      <li key={i}>
                        <span dir="ltr">{issue.kpi} </span>
                        {issueText(issue.code, lang)}
                        {issue.detail && (
                          <>
                            {" "}
                            — <Value field="detail" value={issue.detail} />
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ),
          )}
          {preview.approved && <p className="text-sm">{t("actualsOnly")}</p>}
          {preview.rejected.length > 0 && (
            <div className="space-y-2" data-testid="import-rejected-rows">
              <h4 className="font-semibold">{lang === "ar" ? `سطور مرفوضة (${preview.rejected.length})` : `Rejected rows (${preview.rejected.length})`}</h4>
              <table className="oid-table w-full"><thead><tr><th>{fieldLabel("code", lang)}</th><th>{t("field")}</th><th>{t("before")}</th><th>{t("after")}</th><th>{lang === "ar" ? "السبب" : "Reason"}</th></tr></thead><tbody>
                {preview.rejected.map((r, i) => <tr key={i}><td dir="ltr">{r.code}</td><td>{fieldLabel(r.field, lang)}</td><td><Value field={r.field} value={r.before} /></td><td><Value field={r.field} value={r.after} /></td><td>{issueText(r.reason, lang)}</td></tr>)}
              </tbody></table>
            </div>
          )}
          {preview.parsed.activities.length > 0 && <section data-testid="import-accepted-activities" className="space-y-2"><h4 className="font-semibold">{at(lang,"import.acceptedActivities")} ({preview.parsed.activities.length})</h4><table className="oid-table w-full"><thead><tr><th>{fieldLabel("title",lang)}</th><th>{fieldLabel("quarter",lang)}</th><th>{fieldLabel("activity_type",lang)}</th></tr></thead><tbody>{preview.parsed.activities.map((a,i)=><tr key={i}><td>{a.title}</td><td>{a.quarter}</td><td><Value field="activity_type" value={a.activity_type}/></td></tr>)}</tbody></table></section>}
          {preview.kept.length > 0 && <p className="text-sm text-muted-foreground">{lang === "ar" ? `${preview.kept.length} مؤشرات غير موجودة في الملف بقيت دون حذف.` : `${preview.kept.length} indicators missing from the file were kept.`}</p>}
          {preview.annualStatsDiff && (
            <div className="space-y-2" data-testid="annual-stats-diff">
              <h4 className="font-semibold">{t("annual_stats")}</h4>
              <p className="text-sm text-muted-foreground">{t("annualStatsLocked")}</p>
              <table className="oid-table w-full">
                <thead>
                  <tr>
                    <th>{fieldLabel("category", lang)}</th>
                    <th>{t("before")}</th>
                    <th>{t("after")}</th>
                  </tr>
                </thead>
                <tbody>
                  {(preview.annualStatsDiff.after as Record<string, unknown>[]).map((row, i) => {
                    const before = (preview.annualStatsDiff!.before as Record<string, unknown>[])[i];
                    return (
                      <tr key={i}>
                        <td>{String(row.category ?? "")}</td>
                        <td className="tabular-nums">
                          {before ? `${formatNumber(before.previous)} → ${formatNumber(before.current)}` : "—"}
                        </td>
                        <td className="tabular-nums">
                          {`${formatNumber(row.previous)} → ${formatNumber(row.current)}`}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {preview.diffs.length > 0 && (
            <div className="space-y-3">
              <h4 className="font-semibold">{t("differences")}</h4>
              <div className="overflow-auto max-h-64">
                <table className="oid-table w-full">
                  <thead>
                    <tr>
                      <th>{fieldLabel("code", lang)}</th>
                      <th>{t("field")}</th>
                      <th>{t("before")}</th>
                      <th>{t("after")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.diffs.map((d, i) => (
                      <tr key={i}>
                        <td dir="ltr">{d.code}</td>
                        <td>{fieldLabel(d.field, lang)}</td>
                        <td>
                          <Value field={d.field} value={d.before} />
                        </td>
                        <td>
                          <Value field={d.field} value={d.after} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          <Button disabled={busy || preview.errors.length > 0 || preview.parsed.kpis.length === 0} onClick={approve}>
            <Check size={16} />
            {busy ? t("working") : t("approve")}
          </Button>
        </>
      )}
      {(planId || batchId) && <div className="flex flex-wrap gap-2 border-t border-border pt-4">
        {isAdmin && planId && <Button disabled={busy} onClick={async () => { setBusy(true); try { await approvePlanFn({ data: { planId } }); setMessage(lang === "ar" ? "اعتُمدت الأهداف والمصفوفة" : "Goals and matrix approved"); await qc.invalidateQueries({ queryKey: ["perf-data"] }); } catch (e) { fail(e); } finally { setBusy(false); } }}>{lang === "ar" ? "اعتماد الخطة" : "Approve plan"}</Button>}
        {batchId && <Button variant="outline" disabled={busy} onClick={async () => { setBusy(true); try { await revertFn({ data: { id: batchId } }); setBatchId(null); setMessage(lang === "ar" ? "تم التراجع عن الدفعة" : "Import batch reverted"); await qc.invalidateQueries({ queryKey: ["perf-data"] }); } catch (e) { fail(e); } finally { setBusy(false); } }}>{lang === "ar" ? "التراجع عن الدفعة" : "Undo import batch"}</Button>}
      </div>}
    </section>
  );
}
