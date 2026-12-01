import { createMiddleware } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isProfileActive } from "./roles";

/** All app RPCs reject an inactive/expired identity, including already-issued sessions. */
export const enforceActiveAccount = createMiddleware({ type: "function" })
  .middleware([requireSupabaseAuth])
  .server(async ({ context, next }) => {
    const { data, error } = await context.supabase.from("user_roles")
      .select("is_active, expires_at, must_change_password").eq("user_id", context.userId).maybeSingle();
    if (error || !isProfileActive(data)) {
      if (data) {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        await supabaseAdmin.auth.admin.updateUserById(context.userId, { ban_duration: "876000h" });
      }
      throw new Error("account_inactive");
    }
    if (data?.must_change_password) throw new Error("password_change_required");
    return next();
  });
