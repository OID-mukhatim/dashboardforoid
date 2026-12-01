import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

export type TranslationRow = { key: string; ar: string; en: string; new: string };
export async function readTranslationWorkbook(sb: SupabaseClient<Database>, userId: string, uploadId: string) {
  const { data: role } = await sb.from("user_roles").select("role").eq("user_id", userId).maybeSingle();
  if (!role || !["admin", "developer"].includes(role.role)) throw new Error("Forbidden");
  const { data: upload, error } = await sb.from("uploads").select("file_path,file_size,data_type").eq("id", uploadId).single();
  if (error || !upload || upload.data_type !== "مفاتيح الترجمة") throw new Error("invalid_upload");
  if (Number(upload.file_size) > 5 * 1024 * 1024) throw new Error("file_too_large");
  const { data: file, error: downloadError } = await sb.storage.from("uploads").download(upload.file_path);
  if (downloadError || !file) throw new Error("file_unavailable");
  const XLSX = await import("xlsx");
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  const sheet = wb.Sheets[wb.SheetNames[0] ?? ""];
  if (!sheet) throw new Error("missing_sheets");
  const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
  const rows: TranslationRow[] = []; const errors: string[] = [];
  raw.slice(0, 2001).forEach((r, i) => {
    const key = String(r["المفتاح"] ?? "").trim(), ar = String(r["العربي"] ?? "").trim(), en = String(r["الإنجليزي"] ?? "").trim();
    if (!key && !ar && !en) return;
    if (!key || !ar || !en) errors.push(`row ${i + 2}`);
    else rows.push({ key, ar, en, new: String(r["جديد"] ?? "").trim() });
  });
  if (raw.length > 2000) errors.push("too_many_rows");
  if (!rows.length) errors.push("empty_file");
  return { rows, errors };
}
