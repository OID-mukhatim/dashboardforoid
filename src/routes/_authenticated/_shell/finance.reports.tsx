import { createFileRoute } from "@tanstack/react-router";
import { financeQueryOptions } from "@/lib/finance/query";
import { FinanceReportsPage } from "@/components/finance/FinanceReportsPage";
export const Route = createFileRoute("/_authenticated/_shell/finance/reports")({
  loader: ({ context }) => context.queryClient.ensureQueryData(financeQueryOptions),
  head: () => ({
    meta: [
      { title: "التقارير المالية | OID" },
      { name: "description", content: "التقارير المالية الربعية والسنوية لمؤسسات الشبكة." },
      { property: "og:title", content: "التقارير المالية | OID" },
      { property: "og:description", content: "التقارير المالية الربعية والسنوية لمؤسسات الشبكة." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FinanceReportsPage,
});
