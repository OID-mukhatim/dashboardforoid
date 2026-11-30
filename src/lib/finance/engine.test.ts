import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { setOrganizations } from "../org-registry";
import { parseFinance } from "./parser";
import {
  calculate,
  ratio,
  isOverdue,
  toDate,
  annualReport,
  selectFinance,
  snapshot,
} from "./engine";
import type { FinanceData, SavedReport } from "./types";
import { financeAlerts } from "./alerts";
const bytes = () => new Uint8Array(readFileSync(new URL("./fixture-zf-q1.xlsx", import.meta.url)));
beforeAll(() =>
  setOrganizations([
    {
      id: "ZF",
      name_ar: "مؤسسة زمزم",
      name_en: "Zamzam Foundation",
      abbr: "ZF",
      color: "",
      aliases: ["زمزم", "Zamzam Foundation"],
      fiscal_type: "calendar",
      status: "active",
      sort_order: 0,
    },
  ]),
);
const fixture = () => parseFinance(bytes()).data;
describe("Financial 2027 rules", () => {
  it("reads the ZF Q1 2099 header and annual budget 400000", () => {
    expect(fixture()).toMatchObject({
      org_id: "ZF",
      quarter: "Q1",
      fiscal_year: 2099,
      annual_budget: 400000,
    });
  });
  it("revenue difference is actual minus plan: 89000 minus 120000", () => {
    expect(calculate(fixture()).revenue).toMatchObject({
      planned: 120000,
      actual: 89000,
      difference: -31000,
    });
  });
  it("revenue achievement retains full precision", () => {
    expect(calculate(fixture()).revenue.ratio).toBe(89000 / 120000);
  });
  it("operational savings are 51000 minus 49300", () => {
    expect(calculate(fixture()).operational).toEqual({
      planned: 51000,
      actual: 49300,
      difference: 1700,
      ratio: 49300 / 51000,
    });
  });
  it("project savings are 65000 minus 56000", () => {
    expect(calculate(fixture()).project).toEqual({
      planned: 65000,
      actual: 56000,
      difference: 9000,
      ratio: 56000 / 65000,
    });
  });
  it("expenditure is operations plus projects", () => {
    expect(calculate(fixture()).expenditure).toEqual({
      planned: 116000,
      actual: 105300,
      difference: 10700,
      ratio: 105300 / 116000,
    });
  });
  it("net planned 4000, actual -16300 and difference -20300", () => {
    expect(calculate(fixture()).net).toEqual({
      planned: 4000,
      actual: -16300,
      difference: -20300,
      ratio: null,
    });
  });
  it("cash closing is opening plus deposits minus withdrawals", () => {
    expect(calculate(fixture())).toMatchObject({
      opening: 55000,
      deposits: 90000,
      withdrawals: 106300,
      closing: 38700,
    });
  });
  it("receivables total 33000; payables 6000", () => {
    expect(calculate(fixture())).toMatchObject({ receivables: 33000, payables: 6000 });
  });
  it("live date detects the 8000 partial receivable", () => {
    expect(calculate(fixture(), "2026-11-30").overdueReceivables).toBe(8000);
  });
  it("live date detects the 4000 unpaid payable", () => {
    expect(calculate(fixture(), "2026-11-30").overduePayables).toBe(4000);
  });
  it("zero or missing plan returns null, not zero or infinity", () => {
    expect(ratio(100, 0)).toBeNull();
    expect(ratio(100, null)).toBeNull();
  });
  it("completed obligations and same-day due items are not overdue", () => {
    expect(isOverdue("2026-11-29", "paid", "paid", "2026-11-30")).toBe(false);
    expect(isOverdue("2026-11-30", "unpaid", "paid", "2026-11-30")).toBe(false);
    expect(isOverdue("2026-11-29", "partial", "paid", "2026-11-30")).toBe(true);
  });
  it("to-date expenditure uses annual budget: 105300 / 400000", () => {
    expect(toDate([fixture()], "Q1", 400000).expenditure).toBe(105300 / 400000);
  });
  it("to-date excludes later quarters and sums quarterly actuals", () => {
    const a = fixture(),
      b = { ...a, quarter: "Q2" as const };
    expect(toDate([a, b], "Q1", 400000).revenue).toBe(89000 / 400000);
    expect(toDate([a, b], "Q2", 400000).revenue).toBe(178000 / 400000);
  });
  it("annual groups four quarters without adding closing cash or Q4 debts four times", () => {
    const q = fixture();
    const quarters = ["Q1", "Q2", "Q3", "Q4"] as const;
    const rows = quarters.map((quarter) => ({ ...q, quarter }));
    const annual = annualReport(rows);
    expect(annual?.missing).toEqual([]);
    if (!annual) throw new Error("annual_missing");
    expect(annual.data.lines).toHaveLength(q.lines.length);
    const r = calculate(annual.data);
    expect(r.revenue.actual).toBe(356000);
    expect(r.expenditure.actual).toBe(421200);
    expect(r.opening).toBe(55000);
    expect(r.closing).toBe(38700);
    expect(r.deposits).toBe(360000);
    expect(r.withdrawals).toBe(425200);
    expect(r.receivables).toBe(33000);
    expect(r.payables).toBe(6000);
  });
  it("annual missing quarters are explicitly listed", () => {
    expect(annualReport([fixture()])?.missing).toEqual(["Q2", "Q3", "Q4"]);
  });
  it("approved report selection uses its frozen snapshot", () => {
    const d = fixture(),
      frozen = snapshot(d, [d], "2026-11-30"),
      r = {
        ...d,
        id: "a",
        status: "approved",
        approved_at: null,
        approved_by: null,
        updated_at: "",
        snapshot: frozen,
        annual_budget: 1,
      } as SavedReport;
    expect(selectFinance([r], "ZF", 2099, "Q1")?.toDate.expenditure).toBe(105300 / 400000);
  });
  it("operational fixed keys and the added maintenance row remain distinct", () => {
    expect(fixture().lines.filter((l) => l.standard_key)).toHaveLength(6);
    expect(fixture().lines.find((l) => l.label.includes("الصيانة"))).toMatchObject({
      standard_key: null,
      planned: 1000,
      actual: 0,
    });
  });
  it("funding types match the four source rows", () => {
    expect(
      fixture()
        .lines.filter((l) => l.section === "revenue")
        .map((l) => l.funding_type),
    ).toEqual(["restricted", "self_generated", "restricted", "endowment"]);
  });
  it("financial report alert starts after 30 days, not on day 30", () => {
    const orgs = [{ id: "ZF", nameAr: "زمزم", nameEn: "Zamzam" }];
    expect(
      financeAlerts([], orgs, { ZF: 2026 }, { ZF: "calendar" }, "2026-04-30", "ar"),
    ).toHaveLength(0);
    expect(
      financeAlerts([], orgs, { ZF: 2026 }, { ZF: "calendar" }, "2026-05-01", "ar")[0]?.id,
    ).toBe("finance-late-ZF-2026-Q1");
  });
  it("academic Q1 ends in December of its starting year", () => {
    const orgs = [{ id: "ZF", nameAr: "زمزم", nameEn: "Zamzam" }];
    expect(
      financeAlerts([], orgs, { ZF: 2026 }, { ZF: "academic" }, "2027-01-30", "ar"),
    ).toHaveLength(0);
    expect(
      financeAlerts([], orgs, { ZF: 2026 }, { ZF: "academic" }, "2027-01-31", "ar")[0]?.id,
    ).toBe("finance-late-ZF-2026-Q1");
  });
});
