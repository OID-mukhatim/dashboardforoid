import type { InstitutionProfileData, InstitutionProfileRow } from "@/lib/institutions/institution.functions";
import { col, makeDoc, section, table } from "./common";
import type { Cell, Section } from "../types";

const text = (value: unknown): Cell => value === null || value === undefined || value === "" ? null : Array.isArray(value) ? value.join("، ") : typeof value === "number" ? value : String(value);
const kv = (items: [string, string, unknown][]) => ({ type: "kv" as const, items: items.map(([ar, en, value]) => ({ ar, en, value: text(value) })) });
const listTable = (rows: InstitutionProfileRow[], columns: [string, string, string][]) => table(
  columns.map(([key, ar, en]) => col(ar, en)),
  rows.map((row) => [...columns.map(([key]) => text(row[key])), row.is_active === false ? "موقوف" : "نشط"]),
);
const listColumns = (columns: [string, string, string][]) => [...columns, ["is_active", "الحالة", "Status"] as [string, string, string]];

export function buildInstitutionProfileDoc(input: { data: InstitutionProfileData; orgId: string; orgName: string }) {
  const profile = input.data.institutions.find((r) => r.id === input.orgId);
  if (!profile) throw new Error("institution_profile_missing");
  const rows = (table: keyof InstitutionProfileData) => (Array.isArray(input.data[table]) ? input.data[table] as InstitutionProfileRow[] : []).filter((r) => r.org_id === input.orgId);
  const sections: Section[] = [
    section("الهوية والبيانات القانونية", "Identity and legal information", [
      kv([
        ["الاسم الرسمي بالعربية", "Official Arabic name", profile.official_name_ar],
        ["الاسم الرسمي بالإنجليزية", "Official English name", profile.official_name_en],
        ["تاريخ التأسيس", "Foundation date", profile.founded_on ?? profile.founded],
        ["عنوان المقر الرئيسي", "Headquarters address", profile.headquarters_address],
        ["الموقع الإلكتروني", "Website", profile.website],
        ["مجالات العمل", "Fields of work", profile.fields_of_work],
        ["أخرى", "Other", profile.fields_of_work_other],
      ]),
      { type: "subheading", ar: "التراخيص", en: "Licenses" },
      listTable(rows("org_licenses"), listColumns([["license_number", "رقم الترخيص", "License number"], ["issuing_authority", "جهة الإصدار", "Issuer"], ["issued_on", "تاريخ الإصدار", "Issued on"], ["expires_on", "تاريخ الصلاحية", "Expires on"]])),
      { type: "subheading", ar: "روابط التواصل الاجتماعي", en: "Social links" },
      listTable(rows("org_social_links"), listColumns([["platform", "المنصة", "Platform"], ["url", "الرابط", "URL"]])),
    ]),
    section("القيادة والتواصل", "Leadership and contact", [
      kv([
        ["المدير التنفيذي — الاسم العربي", "Executive director — Arabic name", profile.exec_name_ar],
        ["المدير التنفيذي — الاسم الإنجليزي", "Executive director — English name", profile.exec_name_en],
        ["رقم التواصل الرسمي", "Official phone", profile.exec_phone],
        ["البريد الرسمي", "Official email", profile.exec_email],
        ["نائب المدير — الاسم العربي", "Deputy — Arabic name", profile.deputy_name_ar],
        ["نائب المدير — الاسم الإنجليزي", "Deputy — English name", profile.deputy_name_en],
        ["رقم النائب", "Deputy phone", profile.deputy_phone],
        ["بريد النائب", "Deputy email", profile.deputy_email],
      ]),
    ]),
    section("القدرات البشرية والتشغيلية", "Human and operational capacity", [
      kv([
        ["إجمالي الموظفين", "Total staff", profile.staff_total],
        ["الذكور", "Male staff", profile.staff_male],
        ["الإناث", "Female staff", profile.staff_female],
        ["موظفو المقر — ذكور", "HQ male staff", profile.hq_staff_male],
        ["موظفو المقر — إناث", "HQ female staff", profile.hq_staff_female],
        ["موظفو الفروع", "Branch staff", profile.branch_staff_total],
        ["آخر تحديث لبيانات الموظفين", "Staff data updated at", profile.staff_updated_at],
        ["حالة الهيكل التنظيمي", "Organization structure status", profile.org_structure_status],
        ["الميزانية التشغيلية — متوسط آخر 3 سنوات", "Operating budget — last 3-year average", profile.operating_budget_3yr],
        ["نبذة الفروع والكيانات", "Branches and affiliates summary", profile.branches_summary],
      ]),
      listTable(rows("org_branches"), listColumns([["name", "الاسم", "Name"], ["kind", "النوع", "Type"], ["location", "الموقع", "Location"], ["staff_count", "الموظفون", "Staff"], ["notes", "ملاحظات", "Notes"]])),
    ], "landscape"),
    section("القدرات الاستراتيجية والتنافسية", "Strategic and competitive capacity", [
      kv([
        ["الشراكات الفاعلة / الإجمالي", "Active / total partnerships", `${input.data.partnershipCounts[input.orgId]?.active ?? 0} / ${input.data.partnershipCounts[input.orgId]?.total ?? 0}`],
        ["مجال التميز", "Area of distinction", profile.distinction_area],
      ]),
      { type: "subheading", ar: "العضويات", en: "Memberships" },
      listTable(rows("org_memberships"), listColumns([["name", "الاسم", "Name"], ["kind", "النوع", "Type"], ["joined_year", "سنة الانضمام", "Joined year"]])),
      { type: "subheading", ar: "الاعتمادات", en: "Accreditations" },
      listTable(rows("org_accreditations"), listColumns([["name", "الاسم", "Name"], ["issuing_authority", "الجهة المانحة", "Issuer"], ["issued_on", "تاريخ الإصدار", "Issued on"], ["expires_on", "تاريخ الصلاحية", "Expires on"]])),
    ], "landscape"),
  ];
  return makeDoc({ titleAr: "ملف المؤسسة", titleEn: "Institution Profile", slug: "Institution-Profile", org: input.orgName, orgCode: input.orgId, status: "approved", sections });
}
