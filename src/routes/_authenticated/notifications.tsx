import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { NotificationCenterPage } from "@/components/portal/NotificationCenterPage";
import { AccessGate } from "@/components/portal/AccessGate";
import { useAuth } from "@/hooks/use-auth";
import { notificationPageQueryOptions, notificationSearchSchema } from "@/lib/notifications.functions";
import { Shell } from "./_shell";
import { NOTIFICATION_TYPES } from "@/lib/notifications";

const searchSchema = z.object({
  type: z.enum(NOTIFICATION_TYPES).optional(),
  org: z.string().optional(),
  status: z.enum(["read", "unread"]).optional(),
  from: z.string().date().optional(),
  to: z.string().date().optional(),
  page: z.number().int().min(1).catch(1).default(1),
});

export const Route = createFileRoute("/_authenticated/notifications")({
  validateSearch: (search) => searchSchema.parse(search),
  loaderDeps: ({ search }) => ({ notificationSearch: notificationSearchSchema.parse(search) }),
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(notificationPageQueryOptions(deps.notificationSearch)),
  head: () => ({
    meta: [
      { title: "مركز الإشعارات | OID" },
      { name: "description", content: "إشعارات الطلبات والتقارير والتذكيرات مع الترشيح والحالة وروابط السجلات." },
      { property: "og:title", content: "مركز الإشعارات | OID" },
      { property: "og:description", content: "عرض الإشعارات وترشيحها وفتح سجلاتها باللغة الحالية." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: NotificationRoute,
});

function NotificationRoute() {
  const { isOrgUser } = useAuth();
  return <Shell><NotificationCenterPage /></Shell>;
}
