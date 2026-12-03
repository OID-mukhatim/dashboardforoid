import { describe, expect, it } from "vitest";
import { financeReviewerValue, reviewerFields, reviewerGroupTitle, visibleReviewerChanges, type ReviewerChange } from "./reviewer-changes";

const base: ReviewerChange = {
  table_name: "fin_cash", record_id: "cash-1", action: "update", changed_fields: ["opening"],
  old_data: { id: "cash-1", report_id: "report-1", bank_name: "بنك سلام", opening: 100, deposits: 20 },
  new_data: { id: "cash-1", report_id: "report-1", bank_name: "بنك سلام", opening: 120, deposits: 20 },
};

describe("reviewer change presentation", () => {
  it("shows only the one changed cash field and names its section and row", () => {
    expect(reviewerFields(base)).toEqual(["opening"]);
    expect(reviewerGroupTitle(base, "ar")).toBe("الأرصدة — بنك سلام");
  });

  it("keeps an added expense as one visible row-added group", () => {
    const added: ReviewerChange = {
      table_name: "fin_lines", record_id: "line-1", action: "insert", changed_fields: null, old_data: null,
      new_data: { id: "line-1", report_id: "report-1", section: "operational", seq: 7, label: "مصروف اختباري", planned: 50, actual: 40, partner_id: null },
    };
    const visible = visibleReviewerChanges([added]);
    expect(visible).toHaveLength(1);
    expect(visible[0]?.display_fields).toEqual(["label", "planned", "actual"]);
    expect(reviewerGroupTitle(added, "ar")).toBe("التكاليف التشغيلية — مصروف اختباري");
  });

  it("hides unchanged replacement rows instead of inventing modifications", () => {
    const unchanged: ReviewerChange = { ...base, changed_fields: ["deposits"] };
    expect(visibleReviewerChanges([unchanged])).toEqual([]);
  });

  it("does not mistake an approval event for a reviewer edit", () => {
    const event: ReviewerChange = { table_name: "fin_report_events", record_id: "event-1", action: "insert", changed_fields: null, old_data: null, new_data: { from_status: "draft", to_status: "approved" } };
    expect(visibleReviewerChanges([event])).toEqual([]);
  });

  it("shows the partner name and the exact owner-requested funding labels", () => {
    expect(financeReviewerValue("partner-1", "partner_id", "fin_lines", "ar", [{ id: "partner-1", name_ar: "شريك الاختبار", name_en: "Test partner", aliases: [] }])).toBe("شريك الاختبار");
    expect(financeReviewerValue("restricted", "funding_type", "fin_lines", "ar", [])).toBe("مقيّد");
    expect(financeReviewerValue("self_generated", "funding_type", "fin_lines", "ar", [])).toBe("ذاتي");
  });
});
