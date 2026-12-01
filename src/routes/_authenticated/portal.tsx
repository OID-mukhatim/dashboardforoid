import { createFileRoute } from "@tanstack/react-router";
import { PortalPage } from "@/components/portal/PortalPage";
import { AccessGate } from "@/components/portal/AccessGate";
export const Route = createFileRoute("/_authenticated/portal")({ head: () => ({ meta: [{ title: "بوابة المؤسسة | OID" }, { name: "description", content: "خطة المؤشرات والأنشطة والتقارير والشراكات وطلبات المؤسسة إلى مكتب الإشراف." }, { property: "og:title", content: "بوابة المؤسسة | OID" }, { property: "og:description", content: "إدخال خطة الأداء والأنشطة والتقارير والشراكات وإرسالها للمكتب." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }), component: () => <AccessGate portal><PortalPage/></AccessGate> });
