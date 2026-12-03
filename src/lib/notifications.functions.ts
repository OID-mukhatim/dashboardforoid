import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { NOTIFICATION_TYPES } from "@/lib/notifications";

export const notificationSearchSchema = z.object({
  type: z.enum(NOTIFICATION_TYPES).optional(),
  org: z.string().trim().max(40).optional(),
  status: z.enum(["read", "unread"]).optional(),
  from: z.string().date().optional(),
  to: z.string().date().optional(),
  page: z.number().int().min(1).max(10000).default(1),
});

export type NotificationSearch = z.input<typeof notificationSearchSchema>;
export type NotificationSearchValues = z.output<typeof notificationSearchSchema>;
export const NOTIFICATION_PAGE_SIZE = 20;

export const listNotifications = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => notificationSearchSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { data: role, error: roleError } = await context.supabase
      .from("user_roles")
      .select("role,org_id")
      .eq("user_id", context.userId)
      .single();
    if (roleError) throw roleError;
    const isOrgUser = role.role === "org_manager" || role.role === "org_entry";
    const organizationId = isOrgUser ? role.org_id : data.org;

    let rowsQuery = context.supabase.from("notifications").select("*");
    let countQuery = context.supabase.from("notifications").select("id", { count: "exact", head: true });
    if (data.type) {
      rowsQuery = rowsQuery.eq("type", data.type);
      countQuery = countQuery.eq("type", data.type);
    }
    if (organizationId) {
      rowsQuery = rowsQuery.eq("org_id", organizationId);
      countQuery = countQuery.eq("org_id", organizationId);
    }
    if (data.status === "read") {
      rowsQuery = rowsQuery.not("read_at", "is", null);
      countQuery = countQuery.not("read_at", "is", null);
    } else if (data.status === "unread") {
      rowsQuery = rowsQuery.is("read_at", null);
      countQuery = countQuery.is("read_at", null);
    }
    if (data.from) {
      rowsQuery = rowsQuery.gte("created_at", `${data.from}T00:00:00.000Z`);
      countQuery = countQuery.gte("created_at", `${data.from}T00:00:00.000Z`);
    }
    if (data.to) {
      rowsQuery = rowsQuery.lte("created_at", `${data.to}T23:59:59.999Z`);
      countQuery = countQuery.lte("created_at", `${data.to}T23:59:59.999Z`);
    }
    const from = (data.page - 1) * NOTIFICATION_PAGE_SIZE;
    const [rows, count] = await Promise.all([
      rowsQuery.order("created_at", { ascending: false }).range(from, from + NOTIFICATION_PAGE_SIZE - 1),
      countQuery,
    ]);
    if (rows.error) throw rows.error;
    if (count.error) throw count.error;

    let organizationsQuery = context.supabase.from("organizations").select("id,name_ar,name_en").order("sort_order");
    if (isOrgUser && role.org_id) organizationsQuery = organizationsQuery.eq("id", role.org_id);
    const organizations = await organizationsQuery;
    if (organizations.error) throw organizations.error;
    return {
      notifications: rows.data ?? [],
      organizations: organizations.data ?? [],
      total: count.count ?? 0,
      page: data.page,
      pageSize: NOTIFICATION_PAGE_SIZE,
      isOrgUser,
    };
  });

export function notificationPageQueryOptions(input: NotificationSearch) {
  const data = notificationSearchSchema.parse(input);
  return queryOptions({
    queryKey: ["notification-page", data],
    queryFn: () => listNotifications({ data }),
  });
}

export const openNotification = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("open_notification", { p_id: data.id });
    if (result.error) throw result.error;
    return result.data as { status: "available" | "unavailable"; link?: string };
  });
