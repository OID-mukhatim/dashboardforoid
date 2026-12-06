import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { loadInstitutionOfficeSection } from "@/lib/access/institution-office.functions";
import { SECTION_LABELS, type SectionKey } from "@/lib/access/sections";
import { useLang } from "@/lib/lang-context";
import { useAuth } from "@/hooks/use-auth";
import { NoAccess } from "./AccessGate";

const labels: Record<string, [string, string]> = { policy_id: ["السياسة", "Policy"], status: ["الحالة", "Status"], note: ["ملاحظة", "Note"], updated_at: ["آخر تحديث", "Last updated"], domain_name: ["المجال", "Domain"], score: ["الدرجة", "Score"], period: ["الفترة", "Period"], fiscal_year: ["السنة", "Year"], quarter: ["الربع", "Quarter"], annual_budget: ["الموازنة السنوية", "Annual budget"], approved_at: ["تاريخ الاعتماد", "Approved on"], title: ["العنوان", "Title"], project: ["المشروع", "Project"], code: ["الرمز", "Code"], official_name_ar: ["الاسم الرسمي بالعربية", "Official Arabic name"], official_name_en: ["الاسم الرسمي بالإنجليزية", "Official English name"], staff_total: ["إجمالي الموظفين", "Total staff"], headquarters_address: ["عنوان المقر", "Headquarters"], website: ["الموقع الإلكتروني", "Website"], plan_year: ["سنة الخطة", "Plan year"], snapshot: ["التقرير المعتمد", "Approved report"] };
export function InstitutionOfficeSection({ section }: { section: string }) {
  const { lang } = useLang(); const { sectionAccess } = useAuth(); const load = useServerFn(loadInstitutionOfficeSection);
  const allowed = sectionAccess(section) === "read";
  const { data = [], error } = useQuery({ queryKey: ["institution-office-section", section], enabled: allowed, queryFn: async () => JSON.parse(await load({ data: { section: section as "governance" } })) as Record<string, unknown>[] });
  if (!allowed) return <NoAccess/>;
  const columns = [...new Set(data.flatMap(row => Object.keys(row)))].filter(k => k !== "id" && k !== "partner_id");
  return <section className="space-y-5"><h1 className="text-2xl font-bold">{SECTION_LABELS[section as SectionKey]?.[lang]}</h1>{error ? <p role="alert">{lang === "ar" ? "تعذر تحميل البيانات" : "Could not load data"}</p> : !data.length ? <p className="text-muted-foreground">{lang === "ar" ? "لا توجد بيانات معتمدة" : "No approved data"}</p> : <div className="overflow-x-auto"><table className="oid-table w-full"><thead><tr>{columns.map(k => <th key={k}>{labels[k]?.[lang === "ar" ? 0 : 1] ?? k}</th>)}</tr></thead><tbody>{data.map((row, i) => <tr key={i}>{columns.map(k => <td key={k}>{typeof row[k] === "object" ? JSON.stringify(row[k]) : String(row[k] ?? "—")}</td>)}</tr>)}</tbody></table></div>}</section>;
}