import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const input = z.object({ uploadId: z.string().uuid() });
export const previewTranslationImport = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((d: unknown) => input.parse(d)).handler(async ({ data, context }) => {
  const { readTranslationWorkbook, diffTranslations } = await import("./translation-import.server");
  const r = await readTranslationWorkbook(context.supabase, context.userId, data.uploadId);
  return { rows: await diffTranslations(context.supabase, r.rows), errors: r.errors };
});
export const confirmTranslationImport = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((d: unknown) => input.parse(d)).handler(async ({ data, context }) => {
  const { readTranslationWorkbook } = await import("./translation-import.server");
  const preview = await readTranslationWorkbook(context.supabase, context.userId, data.uploadId);
  if (preview.errors.length) throw new Error("invalid_translation_file");
  const r = await context.supabase.rpc("import_translation_keys", { p_upload: data.uploadId, p_rows: preview.rows as never });
  if (r.error) throw new Error(r.error.message);
  return { batchId: r.data, count: preview.rows.length };
});
