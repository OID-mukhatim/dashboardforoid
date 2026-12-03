import type { InstitutionProfileData, InstitutionProfileRow } from "../../institutions/institution.functions";
import { formatInstitutionValue } from "../../institutions/presentation";
import { col, makeDoc, section, table } from "./common";
import type { Cell, Section } from "../types";

const text = (key: string, value: unknown): Cell => {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") return value;
  return formatInstitutionValue("institutions", key, value, "ar");
};
const kv = (items: [string, string, string, unknown][]) => ({
  type: "kv" as const,
  items: items.map(([key, ar, en, value]) => ({ ar, en, value: text(key, value) })),
});
const listTable = (tableName: string, rows: InstitutionProfileRow[], columns: [string, string, string][]) => table(
  columns.map(([, ar, en]) => col(ar, en)),
  rows.map((row) => columns.map(([key]) => {
    const value = row[key];
    if (value === null || value === undefined || value === "") return null;
    return typeof value === "number" ? value : formatInstitutionValue(tableName, key, value, "ar");
  })),
);
const listColumns = (columns: [string, string, string][]) => [...columns, ["is_active", "الحالة", "Status"] as [string, string, string]];

export function buildInstitutionProfileDoc(input: { data: InstitutionProfileData; orgId: string; orgName: string }) {
  const profile = input.data.institutions.find((r) => r.id === input.orgId);
  if (!profile) throw new Error("institution_profile_missing");
  const rows = (table: keyof InstitutionProfileData) => (Array.isArray(input.data[table]) ? input.data[table] as InstitutionProfileRow[] : []).filter((r) => r.org_id === input.orgId);
  const sections: Section[] = [
    section("الهوية والبيانات القانونية", "Identity and legal information", [
      kv([
        ["official_name_ar", "الاسم الرسمي بالعربية", "Official Arabic name", profile.official_name_ar],
        ["official_name_en", "الاسم الرسمي بالإنجليزية", "Official English name", profile.official_name_en],
        ["founded_on", "تاريخ التأسيس", "Foundation date", profile.founded_on ?? profile.founded],
        ["headquarters_address", "عنوان المقر الرئيسي", "Headquarters address", profile.headquarters_address],
        ["website", "الموقع الإلكتروني", "Website", profile.website],
        ["fields_of_work", "مجالات العمل", "Fields of work", profile.fields_of_work],
        ["fields_of_work_other", "أخرى", "Other", profile.fields_of_work_other],
      ]),
      { type: "subheading", ar: "التراخيص", en: "Licenses" },
      listTable("org_licenses", rows("org_licenses"), listColumns([["license_number", "رقم الترخيص", "License number"], ["issuing_authority", "جهة الإصدار", "Issuer"], ["issued_on", "تاريخ الإصدار", "Issued on"], ["expires_on", "تاريخ الصلاحية", "Expires on"]])),
      { type: "subheading", ar: "روابط التواصل الاجتماعي", en: "Social links" },
      listTable("org_social_links", rows("org_social_links"), listColumns([["platform", "المنصة", "Platform"], ["url", "الرابط", "URL"]])),
    ]),
    section("القيادة والتواصل", "Leadership and contact", [
      kv([
        ["exec_name_ar", "المدير التنفيذي — الاسم العربي", "Executive director — Arabic name", profile.exec_name_ar],
        ["exec_name_en", "المدير التنفيذي — الاسم الإنجليزي", "Executive director — English name", profile.exec_name_en],
        ["exec_phone", "رقم التواصل الرسمي", "Official phone", profile.exec_phone],
        ["exec_email", "البريد الرسمي", "Official email", profile.exec_email],
        ["deputy_name_ar", "نائب المدير — الاسم العربي", "Deputy — Arabic name", profile.deputy_name_ar],
        ["deputy_name_en", "نائب المدير — الاسم الإنجليزي", "Deputy — English name", profile.deputy_name_en],
        ["deputy_phone", "رقم النائب", "Deputy phone", profile.deputy_phone],
        ["deputy_email", "بريد النائب", "Deputy email", profile.deputy_email],
      ]),
    ]),
    section("القدرات البشرية والتشغيلية", "Human and operational capacity", [
      kv([
        ["staff_total", "إجمالي الموظفين", "Total staff", profile.staff_total],
        ["staff_male", "الذكور", "Male staff", profile.staff_male],
        ["staff_female", "الإناث", "Female staff", profile.staff_female],
        ["hq_staff_male", "موظفو المقر — ذكور", "HQ male staff", profile.hq_staff_male],
        ["hq_staff_female", "موظفو المقر — إناث", "HQ female staff", profile.hq_staff_female],
        ["branch_staff_total", "موظفو الفروع", "Branch staff", profile.branch_staff_total],
        ["staff_updated_at", "آخر تحديث لبيانات الموظفين", "Staff data updated at", profile.staff_updated_at],
        ["org_structure_status", "حالة الهيكل التنظيمي", "Organization structure status", profile.org_structure_status],
        ["operating_budget_3yr", "الميزانية التشغيلية — متوسط آخر 3 سنوات", "Operating budget — last 3-year average", profile.operating_budget_3yr],
        ["branches_summary", "نبذة الفروع والكيانات", "Branches and affiliates summary", profile.branches_summary],
      ]),
      listTable("org_branches", rows("org_branches"), listColumns([["name", "الاسم", "Name"], ["kind", "النوع", "Type"], ["location", "الموقع", "Location"], ["staff_count", "الموظفون", "Staff"], ["notes", "ملاحظات", "Notes"]])),
    ], "landscape"),
    section("القدرات الاستراتيجية والتنافسية", "Strategic and competitive capacity", [
      kv([
        ["partnerships", "الشراكات الفاعلة / الإجمالي", "Active / total partnerships", `${input.data.partnershipCounts[input.orgId]?.active ?? 0} / ${input.data.partnershipCounts[input.orgId]?.total ?? 0}`],
        ["distinction_area", "مجال التميز", "Area of distinction", profile.distinction_area],
      ]),
      { type: "subheading", ar: "العضويات", en: "Memberships" },
      listTable("org_memberships", rows("org_memberships"), listColumns([["name", "الاسم", "Name"], ["kind", "النوع", "Type"], ["joined_year", "سنة الانضمام", "Joined year"]])),
      { type: "subheading", ar: "الاعتمادات", en: "Accreditations" },
      listTable("org_accreditations", rows("org_accreditations"), listColumns([["name", "اسم الاعتماد", "Accreditation name"], ["issuing_authority", "الجهة المانحة", "Issuer"], ["issued_on", "تاريخ الإصدار", "Issued on"], ["expires_on", "تاريخ الصلاحية", "Expires on"]])),
    ], "landscape"),
  ];
  return makeDoc({
    titleAr: "ملف المؤسسة", titleEn: "Institution Profile", slug: "Institution-Profile",
    org: input.orgName, orgCode: input.orgId, status: "approved", sections,
    emptyText: "لا توجد بيانات", continuousSections: true,
  });
}
