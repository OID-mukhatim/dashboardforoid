import { createFileRoute } from "@tanstack/react-router";
import { financeQueryOptions } from "@/lib/finance/query";
import { AdvisorPage } from "@/components/finance/AdvisorPage";
export const Route = createFileRoute("/_authenticated/_shell/finance/advisor")({
  loader: ({ context }) => context.queryClient.ensureQueryData(financeQueryOptions),
  head: () => ({
    meta: [
      { title: "المستشار المالي | OID" },
      { name: "description", content: "تقارير المستشار المالي وسجله التاريخي لمؤسسات الشبكة." },
      { property: "og:title", content: "المستشار المالي | OID" },
      {
        property: "og:description",
        content: "تقارير المستشار المالي وسجله التاريخي لمؤسسات الشبكة.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdvisorPage,
});
