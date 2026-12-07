import { describe, expect, it } from "vitest";
import { defaultSections, effectiveSection, entryAllowed, sectionLocked, validateSections } from "./sections";
describe("account section rules", () => {
  it("viewer defaults to read in all unlocked sections", () => { expect(defaultSections("viewer")["portal.finance"]).toBe("read"); expect(defaultSections("viewer").users).toBe("hidden"); });
  it("keeps developer terminology entry", () => expect(entryAllowed("developer", "terminology")).toBe(true));
  it("institution entry defaults to six portal sections, home/notifications read and office hidden", () => {
    const d = defaultSections("org_entry");
    for (const key of ["portal.partnerships", "portal.plan", "portal.activities", "portal.reports", "portal.finance", "portal.profile"] as const) expect(d[key]).toBe("entry");
    expect(d["portal.home"]).toBe("read"); expect(d.notifications).toBe("read"); expect(d.governance).toBe("hidden");
  });
  it("viewer cannot receive entry", () => expect(validateSections("viewer", { finance: "entry" })).toBe(false));
  it("institution governance may read, never enter", () => {
    expect(validateSections("org_manager", { governance: "read" })).toBe(true);
    expect(entryAllowed("org_manager", "governance")).toBe(false);
  });
  it("staff governance, gaps and active-year surfaces do not grant direct entry", () => {
    expect(defaultSections("staff").governance).toBe("read"); expect(defaultSections("staff").gaps).toBe("read");
  });
  it("locked sections remain hidden except existing developer audit/terminology", () => {
    expect(sectionLocked("staff", "users")).toBe(true); expect(sectionLocked("developer", "audit")).toBe(false);
    expect(validateSections("staff", { users: "read" })).toBe(false);
  });
  it("admin is exempt and absent permissions deny access", () => {
    expect(effectiveSection("admin", {}, "finance")).toBe("entry"); expect(effectiveSection("staff", {}, "partnerships")).toBe("hidden");
  });
});