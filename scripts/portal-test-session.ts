import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
const action = process.argv[2];
const emails = ["test-admin@oid-test.local", "test-staff@oid-test.local", "test-viewer@oid-test.local", "test-developer@oid-test.local", "test-org-manager@oid-test.local", "test-org-entry@oid-test.local"];
const sb = createClient(process.env.SUPABASE_URL ?? "", process.env.SUPABASE_SERVICE_ROLE_KEY ?? "", { auth: { persistSession: false } });
const file = "/tmp/browser/portal-test-credentials.json";
const { data } = await sb.auth.admin.listUsers({ perPage: 1000 });
if (action === "enable") {
  const credentials: Record<string, string> = {};
  for (const email of emails) {
    const user = data.users.find(u => u.email === email); if (!user) throw new Error("missing test user");
    const password = randomBytes(32).toString("base64url"); credentials[email] = password;
    await sb.auth.admin.updateUserById(user.id, { password, ban_duration: "none" });
    await sb.from("user_roles").update({ is_active: true, must_change_password: false }).eq("user_id", user.id);
  }
  mkdirSync("/tmp/browser", { recursive: true }); writeFileSync(file, JSON.stringify(credentials));
} else if (action === "disable") {
  for (const email of emails) {
    const user = data.users.find(u => u.email === email); if (!user) continue;
    await sb.from("user_roles").update({ is_active: false }).eq("user_id", user.id);
    await sb.auth.admin.updateUserById(user.id, { ban_duration: "876000h" });
  }
  rmSync(file, { force: true });
} else throw new Error("use enable or disable");
