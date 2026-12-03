/* Sandbox-only: removes notifications created by a test run. Never imported by application code. */
import type { SupabaseClient } from "@supabase/supabase-js";
const TEST_DOMAIN = "@oid-test.local";
/** Deletes notifications created since `since` that mention TESTORG, plus every notification of test accounts. Never touches the six institutions' rows. */
export async function cleanupTestNotifications(service: SupabaseClient, since: string) {
  const { data } = await service.auth.admin.listUsers({ perPage: 1000 });
  const testIds = (data?.users ?? []).filter((u) => u.email?.endsWith(TEST_DOMAIN)).map((u) => u.id);
  if (testIds.length) await service.from("notifications").delete().in("user_id", testIds);
  await service.from("notifications").delete().gte("created_at", since).eq("org_id", "TESTORG");
  for (const col of ["title", "body", "dedupe_key", "link"]) {
    await service.from("notifications").delete().gte("created_at", since).like(col, "%TESTORG%");
  }
}
