import { isOrgRole, type AppRole } from "./roles";

export const ACCESS_LEVELS = ["hidden", "read", "entry"] as const;
export type SectionAccess = typeof ACCESS_LEVELS[number];
export const SECTION_KEYS = ["dashboard", "kpis", "activities", "reports", "gaps", "governance", "finance", "finance/advisor", "finance/audit", "partnerships", "profiles", "initiatives", "office", "submissions", "notifications", "upload", "tools", "users", "audit", "organizations", "terminology", "portal.home", "portal.partnerships", "portal.plan", "portal.activities", "portal.reports", "portal.finance", "portal.profile"] as const;
export type SectionKey = typeof SECTION_KEYS[number];
export type SectionMap = Partial<Record<SectionKey, SectionAccess>>;
export const SECTION_LABELS: Record<SectionKey, { ar: string; en: string }> = {
  dashboard: { ar: "لوحة القيادة", en: "Dashboard" }, kpis: { ar: "خطة المؤشرات", en: "KPI plan" }, activities: { ar: "سجل البرامج والأنشطة", en: "Programs and activities" }, reports: { ar: "التقارير", en: "Reports" }, gaps: { ar: "الفجوات", en: "Gaps" }, governance: { ar: "الحوكمة", en: "Governance" }, finance: { ar: "التقارير المالية — المكتب", en: "Office finance reports" }, "finance/advisor": { ar: "أعمال المستشار المالي", en: "Financial advisor" }, "finance/audit": { ar: "التدقيق المالي", en: "Financial audit" }, partnerships: { ar: "الشراكات — المكتب", en: "Office partnerships" }, profiles: { ar: "ملفات المؤسسات", en: "Institution profiles" }, initiatives: { ar: "المبادرات", en: "Initiatives" }, office: { ar: "أعمال المكتب", en: "Office work" }, submissions: { ar: "الطلبات الواردة", en: "Incoming requests" }, notifications: { ar: "الإشعارات", en: "Notifications" }, upload: { ar: "رفع البيانات", en: "Data uploads" }, tools: { ar: "الأدوات", en: "Tools" }, users: { ar: "المستخدمون", en: "Users" }, audit: { ar: "سجل التغييرات", en: "Change log" }, organizations: { ar: "إدارة المؤسسات", en: "Manage institutions" }, terminology: { ar: "المصطلحات", en: "Terminology" }, "portal.home": { ar: "الرئيسية — البوابة", en: "Portal home" }, "portal.partnerships": { ar: "الشراكات — البوابة", en: "Portal partnerships" }, "portal.plan": { ar: "خطة المؤشرات — البوابة", en: "Portal KPI plan" }, "portal.activities": { ar: "سجل البرامج والأنشطة — البوابة", en: "Portal programs and activities" }, "portal.reports": { ar: "التقارير — البوابة", en: "Portal reports" }, "portal.finance": { ar: "التقارير المالية — البوابة", en: "Portal financial reports" }, "portal.profile": { ar: "البيانات المؤسسية — البوابة", en: "Portal institution data" },
};
const LOCKED: readonly string[] = ["tools", "users", "audit", "organizations", "terminology"];
const READ_ONLY: readonly string[] = ["dashboard", "gaps", "governance", "profiles", "notifications", "finance/audit", "portal.home"];
const OFFICE_ENTRY: readonly string[] = ["kpis", "activities", "reports", "finance", "finance/advisor", "partnerships", "initiatives", "office", "submissions", "upload"];

export function sectionLocked(role: AppRole, key: SectionKey): boolean {
  return role !== "admin" && LOCKED.includes(key) && !(role === "developer" && ["audit", "terminology"].includes(key));
}
export function entryAllowed(role: AppRole, key: SectionKey): boolean {
  if (role === "admin") return true;
  if (role === "developer" && key === "terminology") return true;
  if (role === "viewer" || sectionLocked(role, key) || READ_ONLY.includes(key)) return false;
  if (isOrgRole(role)) return key.startsWith("portal.") && key !== "portal.home";
  return OFFICE_ENTRY.includes(key) && !(role === "developer" && key === "submissions");
}
export function defaultSections(role: AppRole): SectionMap {
  return Object.fromEntries(SECTION_KEYS.map(key => {
    if (role === "admin") return [key, "entry"];
    if (sectionLocked(role, key)) return [key, "hidden"];
    if (isOrgRole(role)) return [key, key === "notifications" || key === "portal.home" ? "read" : key.startsWith("portal.") ? "entry" : "hidden"];
    if (role === "viewer") return [key, "read"];
    if (key.startsWith("portal.")) return [key, "hidden"];
    return [key, entryAllowed(role, key) ? "entry" : "read"];
  })) as SectionMap;
}
export function validateSections(role: AppRole, sections: SectionMap): boolean {
  return Object.entries(sections).every(([key, value]) => SECTION_KEYS.includes(key as SectionKey) && ACCESS_LEVELS.includes(value) && (!sectionLocked(role, key as SectionKey) || value === "hidden") && (value !== "entry" || entryAllowed(role, key as SectionKey)));
}
export function effectiveSection(role: AppRole | null, sections: SectionMap, key: string): SectionAccess {
  if (!role || !SECTION_KEYS.includes(key as SectionKey)) return "hidden";
  if (role === "admin") return "entry";
  const k = key as SectionKey;
  if (sectionLocked(role, k)) return "hidden";
  const value = sections[k] ?? "hidden";
  return value === "entry" && !entryAllowed(role, k) ? "read" : value;
}
export function pathSection(path: string, search = "", org = false): SectionKey | null {
  const root = path.split("/")[1] ?? "dashboard";
  if (root === "portal") {
    const tab = new URLSearchParams(search).get("tab") ?? "home";
    return SECTION_KEYS.includes(`portal.${tab}` as SectionKey) ? `portal.${tab}` as SectionKey : "portal.home";
  }
  const key = path.startsWith("/finance/advisor") ? "finance/advisor" : path.startsWith("/finance/audit") ? "finance/audit" : root === "financial" ? "finance/advisor" : root;
  return SECTION_KEYS.includes(key as SectionKey) ? key as SectionKey : null;
}
export function submissionSections(module: string): { office: SectionKey; portal: SectionKey } {
  if (module === "partnerships") return { office: "partnerships", portal: "portal.partnerships" };
  if (module === "fin_report") return { office: "finance", portal: "portal.finance" };
  if (module === "institution_profile") return { office: "profiles", portal: "portal.profile" };
  if (module === "kpi_goals" || module === "kpi_matrix") return { office: "kpis", portal: "portal.plan" };
  return { office: "reports", portal: "portal.reports" };
}
