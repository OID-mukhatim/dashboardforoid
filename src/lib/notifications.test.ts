import { describe, expect, it } from "vitest";
import { notificationBody, notificationTitle, NOTIFICATION_TYPES, type NotificationRow } from "./notifications";

const organizations = [{ id: "TESTORG", name_ar: "المؤسسة التجريبية", name_en: "Test Institution" }];
const row = (type: string, params: NotificationRow["params"]): NotificationRow => ({
  id: "00000000-0000-0000-0000-000000000000",
  user_id: "00000000-0000-0000-0000-000000000000",
  type,
  title: type,
  body: "",
  link: "/portal",
  read_at: null,
  created_at: "2026-12-03T00:00:00Z",
  dedupe_key: null,
  org_id: "TESTORG",
  params,
});

describe("notification presentation", () => {
  it("has an Arabic and English title for every phase 1-4 notification type", () => {
    expect(NOTIFICATION_TYPES).toHaveLength(21);
    for (const type of NOTIFICATION_TYPES) {
      const item = row(type, {});
      expect(notificationTitle(item, "ar")).not.toBe(`notif.${type}`);
      expect(notificationTitle(item, "en")).not.toBe(`notif.${type}`);
      expect(notificationTitle(item, "ar")).not.toBe(notificationTitle(item, "en"));
    }
  });

  it("renders stored parameters rather than stored prose and switches existing rows by language", () => {
    const item = row("submission_returned", { orgId: "TESTORG", module: "institution_profile" });
    expect(notificationBody(item, "ar", organizations)).toBe("المؤسسة التجريبية · تحديث البيانات المؤسسية");
    expect(notificationBody(item, "en", organizations)).toBe("Test Institution · Institution profile update");
  });

  it("renders quarter, annual, profile and account parameters", () => {
    expect(notificationBody(row("annual_report_ready", { orgId: "TESTORG", year: 2099, period: "annual" }), "ar", organizations)).toBe("المؤسسة التجريبية · 2099 · التقرير السنوي");
    expect(notificationBody(row("profile_expiring", { orgId: "TESTORG", kind: "license", itemName: "L-1", expiryDate: "2027-01-01" }), "en", organizations)).toBe("Test Institution · L-1 · License · 2027-01-01");
    expect(notificationBody(row("developer_expiring", { accountName: "Test Developer", expiryDate: "2026-12-10" }), "en", [])).toBe("Test Developer · 2026-12-10");
  });
});
