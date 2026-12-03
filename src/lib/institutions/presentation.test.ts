import { describe, expect, it } from "vitest";
import { formatInstitutionValue, institutionFieldLabel } from "./presentation";

describe("institution profile presentation", () => {
  it("translates structure, membership, branch and platform codes", () => {
    expect(formatInstitutionValue("institutions", "org_structure_status", "approved_updated", "ar")).toBe("معتمد ومحدّث");
    expect(formatInstitutionValue("org_memberships", "kind", "union", "ar")).toBe("اتحاد");
    expect(formatInstitutionValue("org_branches", "kind", "branch", "ar")).toBe("فرع");
    expect(formatInstitutionValue("org_social_links", "platform", "whatsapp", "ar")).toBe("واتساب");
  });

  it("translates every field of work while preserving free text", () => {
    expect(formatInstitutionValue("institutions", "fields_of_work", ["humanitarian", "educational"], "ar")).toBe("إنساني، تعليمي");
    expect(formatInstitutionValue("institutions", "fields_of_work_other", "التعليم وتمكين المرأة", "ar")).toBe("التعليم وتمكين المرأة");
  });

  it("provides Arabic labels for the expanded request fields", () => {
    expect(institutionFieldLabel("fields_of_work", "ar")).toBe("مجالات العمل");
    expect(institutionFieldLabel("headquarters_address", "ar")).toBe("عنوان المقر الرئيسي");
    expect(institutionFieldLabel("deputy_email", "ar")).toBe("بريد النائب");
  });
});
