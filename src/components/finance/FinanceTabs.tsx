import { Link, useLocation } from "@tanstack/react-router";
import { useLang } from "@/lib/lang-context";

const TABS = [
  { key: "reports", to: "/finance/reports", ar: "التقارير المالية", en: "Financial reports" },
  { key: "audit", to: "/finance/audit", ar: "التدقيق الداخلي", en: "Internal audit" },
  { key: "advisor", to: "/finance/advisor", ar: "المستشار المالي", en: "Financial advisor" },
] as const;

/** Tab bar for the single "الأداء المالي" section. The three routes stay
 *  reachable as direct links, so the browser back button keeps working. */
export function FinanceTabs() {
  const { pathname } = useLocation();
  const { lang, dir } = useLang();
  const active =
    pathname === "/finance/audit" ? "audit" : pathname === "/finance/advisor" ? "advisor" : "reports";
  return (
    <nav
      dir={dir}
      aria-label={lang === "ar" ? "تبويبات الأداء المالي" : "Financial performance tabs"}
      className="flex flex-wrap gap-1 border-b border-border"
    >
      {TABS.map((tab) => {
        const on = active === tab.key;
        return (
          <Link
            key={tab.to}
            to={tab.to}
            aria-current={on ? "page" : undefined}
            className={`-mb-px border-b-2 px-3 py-2 text-sm transition ${
              on
                ? "border-primary font-medium text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {lang === "ar" ? tab.ar : tab.en}
          </Link>
        );
      })}
    </nav>
  );
}
