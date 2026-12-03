import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Upload, Check, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useLang } from "@/lib/lang-context";
import { previewFinanceImport, commitFinanceImport } from "@/lib/finance/finance.functions";
import { snapshot } from "@/lib/finance/engine";
import type { FinanceData, PartnerLite } from "@/lib/finance/types";
import { FinanceSummary, financeNumber } from "./FinanceSummary";
type Preview = {
  data: FinanceData;
  errors: string[];
  warnings: string[];
  cached: { field: string; file: number | null; computed: number }[];
  candidates: { key: string; label: string; matches: PartnerLite[] }[];
  revision: string | null;
};
export function FinanceImportPanel() {
  const { lang } = useLang(),
    ar = lang === "ar";
  const { isEditor } = useAuth();
  const qc = useQueryClient(),
    previewFn = useServerFn(previewFinanceImport),
    commitFn = useServerFn(commitFinanceImport);
  const [uploadId, setUpload] = useState(""),
    [preview, setPreview] = useState<Preview | null>(null),
    [decisions, setDecisions] = useState<Record<string, string>>({}),
    [year, setYear] = useState(new Date().getFullYear()),
    [busy, setBusy] = useState(false),
    [msg, setMsg] = useState("");
  const errorLabel = (s: string) =>
    s === "approved_report"
      ? ar
        ? "التقرير معتمد؛ أعد فتحه قبل الاستيراد"
        : "Report approved; reopen before importing"
      : s === "annual_budget_q1_locked"
        ? ar
          ? "موازنة الملف مختلفة؛ ستبقى موازنة Q1 المعتمدة دون تغيير"
          : "The file budget differs; the approved Q1 budget is retained"
      : s === "missing_year"
        ? ar
          ? "السنة غير موجودة في الملف؛ حددها أدناه"
          : "The file has no fiscal year; enter it below"
        : s === "unknown_organization"
          ? ar
            ? "المؤسسة غير معروفة في سجل المؤسسات"
            : "Institution not found in the registry"
          : s.startsWith("cached_difference:")
            ? ar
              ? `اختلاف في القيمة المحسوبة في الخلية ${s.split(":")[1]}`
              : `Cached formula difference in cell ${s.split(":")[1]}`
            : s.startsWith("invalid_")
              ? ar
                ? `قيمة غير صالحة: ${s.split(":").slice(1).join(" — ")}`
                : `Invalid value: ${s.split(":").slice(1).join(" — ")}`
              : s;
  async function work(fn: () => Promise<void>) {
    setBusy(true);
    setMsg("");
    try {
      await fn();
    } catch (e) {
      setMsg(errorLabel(e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(false);
    }
  }
  async function read(id: string, choices: Record<string, string>, includeYear: boolean) {
    const p = JSON.parse(
      await previewFn({
        data: { uploadId: id, decisions: choices, ...(includeYear ? { year } : {}) },
      }),
    ) as Preview;
    setPreview(p);
  }
  if (!isEditor)
    return (
      <p className="text-muted-foreground">
        {ar
          ? "الاستيراد لموظفي المكتب والمطوّر فقط، وللمؤسسات تنزيل النماذج دون استيراد"
          : "Import is for office staff and developers; institutions can download templates without importing"}
      </p>
    );
  return (
    <div className="space-y-4">
      <label className="flex gap-3 items-center border border-input rounded-md p-4">
        <Upload size={20} />
        <span className="font-medium">
          {ar ? "التقرير المالي الربعي" : "Quarterly financial report"}
        </span>
        <input
          aria-label={ar ? "ملف التقرير المالي" : "Financial report file"}
          type="file"
          accept=".xlsx"
          disabled={busy}
          className="max-w-full min-w-0 text-sm"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            setPreview(null);
            setDecisions({});
            work(async () => {
              const path = `finance/${Date.now()}-${crypto.randomUUID()}.xlsx`;
              const up = await supabase.storage.from("uploads").upload(path, file);
              if (up.error) throw new Error(up.error.message);
              const r = await supabase
                .from("uploads")
                .insert({
                  file_name: file.name,
                  file_path: path,
                  file_size: file.size,
                  mime_type: file.type,
                  data_type: "التقرير المالي الربعي",
                  org_id: "الكل",
                  period: "الكل",
                  status: "uploaded",
                })
                .select("id")
                .single();
              if (r.error) throw new Error(r.error.message);
              setUpload(r.data.id);
              await read(r.data.id, {}, false);
            }).catch(() => {});
          }}
        />
      </label>
      {busy && <p role="status">{ar ? "جارٍ المعالجة…" : "Processing…"}</p>}
      {msg && <p role="status">{msg}</p>}
      {preview && (
        <>
          <header className="border-b border-border pb-3 font-semibold">
            {ar ? "معاينة الاستيراد" : "Import preview"} · {preview.data.org_id} ·{" "}
            {preview.data.fiscal_year || "—"} · {preview.data.quarter}
          </header>
          {preview.errors.map((s, i) => (
            <p key={i} className="text-destructive" role="alert">
              {errorLabel(s)}
            </p>
          ))}
          {preview.warnings.map((s, i) => (
            <p key={i} role="note" className="text-sm text-muted-foreground">
              {errorLabel(s)}
            </p>
          ))}
          {preview.errors.includes("missing_year") && (
            <label className="flex gap-3 items-center">
              {ar ? "السنة المالية" : "Fiscal year"}
              <input
                aria-label={ar ? "السنة المالية للملف القديم" : "Fiscal year for legacy file"}
                type="number"
                min={2000}
                max={2100}
                className="h-9 border border-input rounded-md px-2 w-28 bg-background"
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
              />
            </label>
          )}
          <FinanceSummary data={snapshot(preview.data, [preview.data])} />
          <details>
            <summary className="text-sm cursor-pointer">
              {ar ? "مقارنة القيم المحفوظة في Excel" : "Compare cached Excel values"}
            </summary>
            <div className="overflow-x-auto">
              <table className="oid-table">
                <thead>
                  <tr>
                    <th>{ar ? "الخلية" : "Cell"}</th>
                    <th>Excel</th>
                    <th>{ar ? "المنصة" : "Platform"}</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.cached.map((c) => (
                    <tr key={c.field}>
                      <td>{c.field}</td>
                      <td dir="ltr">{financeNumber(c.file)}</td>
                      <td dir="ltr">{financeNumber(c.computed)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
          {preview.candidates.map((c) => (
            <label key={c.key} className="grid gap-1 text-sm">
              {ar ? "تأكيد الشريك" : "Confirm partner"}: {c.label}
              <select
                aria-label={`${ar ? "تأكيد الشريك" : "Confirm partner"} ${c.label}`}
                value={decisions[c.key] ?? "__unset"}
                className="h-10 border border-input rounded-md bg-background px-2"
                onChange={(e) => setDecisions({ ...decisions, [c.key]: e.target.value })}
              >
                <option value="__unset" disabled>
                  {ar ? "اختر" : "Choose"}
                </option>
                <option value="">{ar ? "إبقاء النص دون ربط" : "Keep text without linking"}</option>
                {c.matches.map((p) => (
                  <option key={p.id} value={p.id}>
                    {(ar ? (p.name_ar ?? p.name_en) : (p.name_en ?? p.name_ar)) ?? p.id}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={busy}
              onClick={() =>
                work(() => read(uploadId, decisions, preview.errors.includes("missing_year")))
              }
            >
              <RefreshCw size={16} />
              {ar ? "تحديث المعاينة" : "Refresh preview"}
            </Button>
            <Button
              disabled={busy || !!preview.errors.length || !!preview.candidates.length}
              onClick={() =>
                work(async () => {
                  await commitFn({
                    data: {
                      uploadId,
                      decisions,
                      revision: preview.revision,
                      ...(!preview.data.fiscal_year
                        ? { year }
                        : { year: preview.data.fiscal_year }),
                    },
                  });
                  await qc.invalidateQueries({ queryKey: ["finance-data"] });
                  await qc.invalidateQueries({ queryKey: ["uploads"] });
                  setMsg(ar ? "تم استيراد التقرير المالي" : "Financial report imported");
                  setPreview(null);
                })
              }
            >
              <Check size={16} />
              {ar ? "تأكيد الاستيراد" : "Confirm import"}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
