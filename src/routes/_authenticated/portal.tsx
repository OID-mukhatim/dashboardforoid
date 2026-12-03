import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { PortalPage } from "@/components/portal/PortalPage";
import { AccessGate } from "@/components/portal/AccessGate";

const searchSchema = z.object({
  tab: z.enum(["home", "profile", "partnerships", "plan", "activities", "reports", "finance"]).optional(),
  submission: z.string().uuid().optional(),
  record: z.string().uuid().optional(),
  period: z.string().optional(),
  item: z.string().uuid().optional(),
});

export const Route = createFileRoute("/_authenticated/portal")({
  validateSearch: (search) => searchSchema.parse(search),
  head: () => ({ meta: [{ title: "بوابة المؤسسة | OID" }, { name: "description", content: "خطة المؤشرات والأنشطة والتقارير والشراكات وطلبات المؤسسة إلى مكتب الإشراف." }, { property: "og:title", content: "بوابة المؤسسة | OID" }, { property: "og:description", content: "إدخال خطة الأداء والأنشطة والتقارير والشراكات وإرسالها للمكتب." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: () => <AccessGate portal><PortalPage/></AccessGate>,
});
