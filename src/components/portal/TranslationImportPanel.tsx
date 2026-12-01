import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { previewTranslationImport, confirmTranslationImport } from "@/lib/translation-import.functions";
import { useLang } from "@/lib/lang-context";
import { Button } from "@/components/ui/button";
import { Upload, Check, X } from "lucide-react";

export function TranslationImportPanel() {
  const { lang } = useLang(); const ar = lang === "ar"; const input = useRef<HTMLInputElement>(null); const qc = useQueryClient();
  const previewFn = useServerFn(previewTranslationImport), confirmFn = useServerFn(confirmTranslationImport);
  const [upload, setUpload] = useState<{ id: string; path: string; name: string } | null>(null);
  const [preview, setPreview] = useState<{ rows: { key: string; ar: string; en: string; new: string; status: "new" | "changed" | "same"; oldAr: string | null; oldEn: string | null }[]; errors: string[] } | null>(null);
  const [busy, setBusy] = useState(false); const [message, setMessage] = useState("");
  async function choose(file?: File) {
    if (!file) return; setBusy(true); setMessage("");
    try {
      if (!/\.xlsx$/i.test(file.name)) throw new Error(ar ? "الملف يجب أن يكون Excel" : "An Excel file is required");
      const path = `translations/${crypto.randomUUID()}.xlsx`;
      const up = await supabase.storage.from("uploads").upload(path, file); if (up.error) throw up.error;
      const ins = await supabase.from("uploads").insert({ file_name: file.name, file_path: path, file_size: file.size, mime_type: file.type, data_type: "مفاتيح الترجمة", org_id: "الكل", period: "الكل", status: "preview" }).select("id").single();
      if (ins.error) throw ins.error;
      setUpload({ id: ins.data.id, path, name: file.name }); setPreview(await previewFn({ data: { uploadId: ins.data.id } }));
    } catch (e) { setMessage(e instanceof Error ? e.message : "error"); } finally { setBusy(false); if (input.current) input.current.value = ""; }
  }
  async function cancel() { if (!upload) return; await supabase.storage.from("uploads").remove([upload.path]); await supabase.from("uploads").delete().eq("id", upload.id); setUpload(null); setPreview(null); }
  return <section className="space-y-4" aria-label={ar ? "استيراد مفاتيح الترجمة" : "Import translation keys"}><a className="text-primary underline inline-block" href="/downloads/OID-Translation-Keys-Phases-1-2.xlsx" download="OID-Translation-Keys-Phases-1-2.xlsx">{ar ? "تنزيل ملف مفاتيح المرحلتين" : "Download phase 1–2 key workbook"}</a><input ref={input} type="file" accept=".xlsx" className="hidden" onChange={e => choose(e.target.files?.[0])}/><div className="flex flex-wrap gap-2"><Button disabled={busy || !!upload} onClick={() => input.current?.click()}><Upload size={16}/>{ar ? "اختيار ملف الترجمة" : "Choose translation file"}</Button>{upload && <Button variant="outline" onClick={cancel}><X size={16}/>{ar ? "إلغاء" : "Cancel"}</Button>}</div>{upload && <p className="text-sm">{upload.name}</p>}{message && <p role="status" className="text-sm">{message}</p>}{preview && <><p className="text-sm text-muted-foreground">{(() => { const n = preview.rows.filter(r => r.status === "new").length, c = preview.rows.filter(r => r.status === "changed").length, same = preview.rows.length - n - c; return ar ? `${n} مفتاح جديد، ${c} مفتاح متغيّر، ${same} دون تغيير. المفاتيح غير الموجودة في الملف تبقى كما هي.` : `${n} new, ${c} changed, ${same} unchanged. Keys missing from the file stay untouched.`; })()}</p>{preview.errors.length > 0 && <p role="alert">{ar ? `صفوف مرفوضة: ${preview.errors.join(", ")}` : `Rejected rows: ${preview.errors.join(", ")}`}</p>}<div className="max-h-96 overflow-auto"><table className="oid-table w-full"><thead><tr><th>{ar ? "المفتاح" : "Key"}</th><th>{ar ? "الحالة" : "Status"}</th><th>{ar ? "العربي الحالي" : "Current Arabic"}</th><th>{ar ? "العربي الجديد" : "New Arabic"}</th><th>{ar ? "الإنجليزي الحالي" : "Current English"}</th><th>{ar ? "الإنجليزي الجديد" : "New English"}</th></tr></thead><tbody>{preview.rows.filter(r => r.status !== "same").map(r => <tr key={r.key}><td dir="ltr">{r.key}</td><td>{r.status === "new" ? (ar ? "جديد" : "New") : (ar ? "متغيّر" : "Changed")}</td><td className={r.oldAr !== r.ar ? "line-through text-muted-foreground" : ""}>{r.oldAr ?? "—"}</td><td className={r.oldAr !== r.ar ? "font-semibold" : ""}>{r.ar}</td><td dir="ltr" className={r.oldEn !== r.en ? "line-through text-muted-foreground" : ""}>{r.oldEn ?? "—"}</td><td dir="ltr" className={r.oldEn !== r.en ? "font-semibold" : ""}>{r.en}</td></tr>)}</tbody></table></div><Button disabled={busy || preview.errors.length > 0} onClick={async () => { if (!upload) return; const uploadId = upload.id; setBusy(true); try { const r = await confirmFn({ data: { uploadId } }); setMessage(ar ? `استُوردت ${r.count} مفاتيح` : `Imported ${r.count} keys`); setUpload(null); setPreview(null); await Promise.all([qc.invalidateQueries({ queryKey: ["terminology-map"] }), qc.invalidateQueries({ queryKey: ["terminology"] }), qc.invalidateQueries({ queryKey: ["uploads"] })]); } catch (e) { setMessage(e instanceof Error ? e.message : "error"); } finally { setBusy(false); } }}><Check size={16}/>{ar ? "تأكيد الاستيراد" : "Confirm import"}</Button></>}</section>;
}
