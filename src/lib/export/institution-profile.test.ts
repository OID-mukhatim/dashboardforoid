import { describe, expect, it } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import type { InstitutionProfileData } from "../institutions/institution.functions";
import { buildInstitutionProfileDoc } from "./reports/institution-profile";
import { renderPrintHtml } from "./render-html";
import { renderDocx } from "./render-docx";

function profileDoc() {
  const data: InstitutionProfileData = {
    institutions: [{ id: "ZF", official_name_ar: "مؤسسة زمزم", fields_of_work: ["humanitarian"], fields_of_work_other: "تنمية إنسانية شاملة", org_structure_status: "approved_updated" }],
    org_licenses: [],
    org_social_links: [{ id: "s1", org_id: "ZF", platform: "whatsapp", url: "https://example.test", is_active: true }],
    org_branches: [{ id: "b1", org_id: "ZF", name: "فرع عدن", kind: "branch", is_active: true }],
    org_memberships: [{ id: "m1", org_id: "ZF", name: "عضوية اختبار", kind: "union", is_active: false }],
    org_accreditations: [],
    partnershipCounts: { ZF: { active: 2, total: 3 } },
  };
  return buildInstitutionProfileDoc({ data, orgId: "ZF", orgName: "مؤسسة زمزم" });
}

describe("institution profile export repairs", () => {
  it("uses labels for fields of work and every coded list value", () => {
    const serialized = JSON.stringify(profileDoc());
    expect(serialized).toContain("إنساني");
    expect(serialized).toContain("معتمد ومحدّث");
    expect(serialized).toContain("واتساب");
    expect(serialized).toContain("فرع");
    expect(serialized).toContain("اتحاد");
    expect(serialized).not.toContain("approved_updated");
    expect(serialized).not.toContain("humanitarian");
  });

  it("keeps row cells aligned with columns and translates inactive status", () => {
    const doc = profileDoc();
    for (const section of doc.sections) for (const block of section.blocks) if (block.type === "table") {
      expect(block.rows.every((row) => row.length === block.columns.length)).toBe(true);
    }
    const membership = doc.sections[3]?.blocks.find((block) => block.type === "table" && block.rows.some((row) => row.includes("عضوية اختبار")));
    expect(membership?.type === "table" && membership.rows[0]?.at(-1)).toBe("موقوف");
  });

  it("uses timeless empty wording and continuous sections in PDF and Word", async () => {
    const doc = profileDoc();
    expect(doc.emptyText).toBe("لا توجد بيانات");
    const html = renderPrintHtml(doc);
    expect(html).toContain("لا توجد بيانات");
    expect(html).not.toContain("لا توجد بيانات للفترة");
    expect(html).toContain("section.continuous{page-break-after:auto}");
    expect(html).toContain("keep-table{break-inside:avoid}");
    const xml = strFromU8(unzipSync(await renderDocx(doc))["word/document.xml"]);
    expect(xml).toContain('w:val="continuous"');
    expect(xml).toContain("<w:cantSplit");
    expect(xml).toContain("لا توجد بيانات");
  });
});
