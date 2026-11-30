import { createFileRoute } from "@tanstack/react-router";
import { financeQueryOptions } from "@/lib/finance/query";
import { FinanceReportsPage } from "@/components/finance/FinanceReportsPage";

export const Route = createFileRoute("/_authenticated/_shell/finance/")({
  loader: ({ context }) => context.queryClient.ensureQueryData(financeQueryOptions),
  head: () => ({
    meta: [
      { title: "الأداء المالي | OID" },
      { name: "description", content: "التقارير المالية والتدقيق الداخلي وأعمال المستشار المالي." },
      { property: "og:title", content: "الأداء المالي | OID" },
      { property: "og:description", content: "التقارير المالية والتدقيق الداخلي وأعمال المستشار المالي." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FinanceReportsPage,
});
