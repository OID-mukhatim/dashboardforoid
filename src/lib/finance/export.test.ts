import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { unzipSync, strFromU8 } from "fflate";
import { XMLValidator } from "fast-xml-parser";
import { readXml } from "../perf/xml";
import { setOrganizations } from "../org-registry";
import { parseFinance } from "./parser";
import { exportFinanceTemplate } from "./export";
import { workbookInfo } from "./workbook";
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
const fixture = () =>
    new Uint8Array(readFileSync(new URL("./fixture-zf-q1.xlsx", import.meta.url))),
  template = () => new Uint8Array(readFileSync("public/templates/financial-quarterly-2027.xlsx"));
describe("Financial import export import", () => {
  it("round trip matches every header and input value", () => {
    const before = parseFinance(fixture()),
      bytes = exportFinanceTemplate(template(), before.data),
      after = parseFinance(bytes);
    expect(before.errors).toEqual([]);
    expect(after.errors).toEqual([]);
    expect(after.data).toEqual(before.data);
    expect(after.warnings).toEqual([]);
  });
  it("preserves every table, formula and validation", () => {
    const before = workbookInfo(template()),
      out = workbookInfo(exportFinanceTemplate(template(), parseFinance(fixture()).data));
    for (const [path, b] of Object.entries(before.zip)) {
      if (path.startsWith("xl/tables/"))
        expect(strFromU8(out.zip[path] ?? new Uint8Array())).toBe(strFromU8(b));
    }
    const formulas = (w: ReturnType<typeof workbookInfo>) =>
      Array.from(
        readXml(
          strFromU8(w.zip["xl/worksheets/sheet1.xml"] ?? new Uint8Array()),
        ).getElementsByTagName("f"),
      ).map((f) => f.textContent);
    expect(formulas(out)).toEqual(formulas(before));
    expect(strFromU8(out.zip["xl/worksheets/sheet1.xml"] ?? new Uint8Array())).toContain(
      "dataValidations",
    );
  });
  it("all exported dropdown values appear literally in their source list", () => {
    const w = workbookInfo(exportFinanceTemplate(template(), parseFinance(fixture()).data));
    expect(w.lists.org).toContain(w.get("B4"));
    expect(w.lists.quarter).toContain(w.get("C4"));
    for (const [range, col, list] of [
      [w.ranges.revenue, "G", w.lists.funding],
      [w.ranges.receivables, "F", w.lists.receivable],
      [w.ranges.payables, "F", w.lists.payable],
    ] as const)
      for (let i = range.start; i <= range.end; i++) {
        const v = w.get(`${col}${i}`);
        if (v !== null) expect(list).toContain(v);
      }
  });
  it("uses numeric cell values and valid independent XML", () => {
    const bytes = exportFinanceTemplate(template(), parseFinance(fixture()).data),
      w = workbookInfo(bytes);
    expect(typeof w.get("F4")).toBe("number");
    expect(typeof w.get("D19")).toBe("number");
    for (const [name, b] of Object.entries(unzipSync(bytes)))
      if (name.endsWith(".xml")) expect(XMLValidator.validate(strFromU8(b))).toBe(true);
  });
  it("partner links survive round trip without replacing visible source text", () => {
    const d = parseFinance(fixture()).data,
      l = d.lines[0];
    if (!l) throw new Error("missing_revenue");
    l.partner_id = "11111111-1111-4111-8111-111111111111";
    expect(parseFinance(exportFinanceTemplate(template(), d)).data.lines[0]?.partner_id).toBe(
      l.partner_id,
    );
  });
  it("refuses rows beyond template capacity explicitly", () => {
    const d = parseFinance(fixture()).data,
      l = d.lines[0];
    if (!l) throw new Error("missing_revenue");
    d.lines.push(...Array.from({ length: 6 }, (_, i) => ({ ...l, seq: 10 + i })));
    expect(() => exportFinanceTemplate(template(), d)).toThrow("template_capacity:revenue:8");
  });
});
