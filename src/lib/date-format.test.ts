import { describe, expect, it } from "vitest";
import { formatDate, formatDateTime, parseDateInput, displayDateValue } from "./date-format";
describe("platform date presentation", () => {
  it("keeps date-only values as day-month-year without timezone conversion", () => expect(formatDate("2026-12-03")).toBe("03-12-2026"));
  it("uses the requested Arabic 12-hour time", () => expect(formatDateTime(new Date(2026, 11, 3, 11, 12), "ar")).toBe("03-12-2026، 11:12 ص"));
  it("stores a day-month-year input as ISO without changing its day", () => expect(parseDateInput("03-12-2026")).toBe("2026-12-03"));
  it("rejects invalid dates rather than normalizing them", () => expect(parseDateInput("31-02-2026")).toBeNull());
  it("leaves ordinary text and numeric formula values unchanged", () => expect(displayDateValue("69.9987")).toBe("69.9987"));
});