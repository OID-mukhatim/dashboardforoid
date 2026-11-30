import { useLang } from "@/lib/lang-context";
export function FinanceAuditPage() {
  const { lang } = useLang();
  return (
    <section className="space-y-4">
      <h2 className="text-2xl font-bold">{lang === "ar" ? "التدقيق الداخلي" : "Internal audit"}</h2>
      <p className="border-y border-border py-8 text-muted-foreground">
        {lang === "ar"
          ? "قيد الإعداد: قائمة التحقق للتدقيق الداخلي ستُضاف لاحقاً"
          : "In preparation: the internal audit checklist will be added later"}
      </p>
    </section>
  );
}
