import { displayDateValue } from "../date-format";
import { at, type AccessKey } from "../access/text";

export type PresentationLang = "ar" | "en";

export const INSTITUTION_FIELD_LABELS: Record<string, [string, string]> = {
  official_name_ar: ["الاسم الرسمي بالعربية", "Official Arabic name"],
  official_name_en: ["الاسم الرسمي بالإنجليزية", "Official English name"],
  founded_on: ["تاريخ التأسيس", "Foundation date"],
  headquarters_address: ["عنوان المقر الرئيسي", "Headquarters address"],
  website: ["الموقع الإلكتروني", "Website"],
  fields_of_work: ["مجالات العمل", "Fields of work"],
  fields_of_work_other: ["مجال عمل آخر", "Other field of work"],
  exec_name_ar: ["المدير التنفيذي بالعربية", "Executive director in Arabic"],
  exec_name_en: ["المدير التنفيذي بالإنجليزية", "Executive director in English"],
  exec_phone: ["هاتف المدير", "Director phone"],
  exec_email: ["بريد المدير", "Director email"],
  deputy_name_ar: ["نائب المدير بالعربية", "Deputy director in Arabic"],
  deputy_name_en: ["نائب المدير بالإنجليزية", "Deputy director in English"],
  deputy_phone: ["هاتف النائب", "Deputy phone"],
  deputy_email: ["بريد النائب", "Deputy email"],
  license_number: ["رقم الترخيص", "License number"],
  issuing_authority: ["جهة الإصدار", "Issuer"],
  issued_on: ["تاريخ الإصدار", "Issued on"],
  expires_on: ["تاريخ الصلاحية", "Expires on"],
  attachment_path: ["المرفق", "Attachment"],
  org_structure_attachment: ["مرفق الهيكل", "Structure attachment"],
  is_active: ["الحالة", "Status"],
  deactivation_reason: ["سبب الإيقاف", "Deactivation reason"],
  staff_male: ["الموظفون الذكور", "Male staff"],
  staff_female: ["الموظفات", "Female staff"],
  hq_staff_male: ["موظفو المقر — ذكور", "HQ male staff"],
  hq_staff_female: ["موظفو المقر — إناث", "HQ female staff"],
  org_structure_status: ["حالة الهيكل التنظيمي", "Structure status"],
  operating_budget_3yr: ["الميزانية التشغيلية", "Operating budget"],
  branches_summary: ["نبذة الفروع", "Branches summary"],
  distinction_area: ["مجال التميز", "Area of distinction"],
  name: ["الاسم", "Name"],
  kind: ["النوع", "Type"],
  joined_year: ["سنة الانضمام", "Joined year"],
  platform: ["المنصة", "Platform"],
  url: ["الرابط", "URL"],
  location: ["الموقع", "Location"],
  staff_count: ["عدد الموظفين", "Staff count"],
  notes: ["ملاحظات", "Notes"],
};

const VALUE_KEYS = new Set([
  "approved_updated", "updating", "none", "humanitarian", "educational", "university",
  "union", "council", "network", "other", "branch", "office", "college", "center", "school", "affiliate",
  "facebook", "x", "linkedin", "youtube", "instagram", "tiktok", "telegram", "whatsapp",
]);

export function institutionFieldLabel(key: string, lang: PresentationLang) {
  return INSTITUTION_FIELD_LABELS[key]?.[lang === "ar" ? 0 : 1] ?? key;
}

export function formatInstitutionValue(table: string, key: string, value: unknown, lang: PresentationLang): string {
  if (value === null || value === undefined || value === "") return "—";
  if (Array.isArray(value)) return value.map((item) => formatInstitutionValue(table, key, item, lang)).join("، ");
  if (typeof value === "boolean") {
    if (key === "is_active") return value ? at(lang, "acc.active") : at(lang, "profile.value.inactive");
    return value ? (lang === "ar" ? "نعم" : "Yes") : (lang === "ar" ? "لا" : "No");
  }
  const code = String(value);
  const coded = key === "org_structure_status" || key === "fields_of_work" || key === "platform" || key === "kind";
  if (coded && VALUE_KEYS.has(code)) return at(lang, `profile.value.${code}` as AccessKey);
  return displayDateValue(code, lang);
}
