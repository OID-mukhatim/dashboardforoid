import { createFileRoute } from "@tanstack/react-router";
import { FinanceAuditPage } from "@/components/finance/AuditPage";
export const Route = createFileRoute("/_authenticated/_shell/finance/audit")({
  head: () => ({
    meta: [
      { title: "التدقيق الداخلي | OID" },
      { name: "description", content: "قسم التدقيق الداخلي لمؤسسات الشبكة، قيد الإعداد." },
      { property: "og:title", content: "التدقيق الداخلي | OID" },
      { property: "og:description", content: "قسم التدقيق الداخلي لمؤسسات الشبكة، قيد الإعداد." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FinanceAuditPage,
});
