import * as XLSX from "xlsx";
import { unzipSync, strFromU8 } from "fflate";
import { readXml } from "../perf/xml";
export const TABLES = {
  revenue: "TableRevenue",
  operational: "TableOps",
  project: "TableProjects",
  cash: "TableCash",
  receivables: "TableReceivables",
  payables: "TablePayables",
} as const;
const TITLES: Record<keyof typeof TABLES, RegExp> = {
  revenue: /^الإيرادات Revenue/,
  operational: /أولا: التكاليف التشغيلية|1st: Operational/,
  project: /ثانيا: مصروفات المشاريع|2nd: Project/,
  cash: /^الأرصدة النقدية|Cash & Bank Balances/,
  receivables: /^المستحقات Receivables/,
  payables: /^الالتزامات Payables/,
};
export function workbookInfo(bytes: Uint8Array) {
  const book = XLSX.read(bytes, { type: "array", cellDates: false, cellFormula: true }),
    sheet = book.Sheets[book.SheetNames.find((n) => n !== "data" && !n.startsWith("_OID")) ?? ""];
  if (!sheet) throw new Error("missing_finance_sheet");
  const zip = unzipSync(bytes),
    ranges = {} as Record<keyof typeof TABLES, { start: number; end: number }>;
  for (const [key, name] of Object.entries(TABLES)) {
    const xml = Object.entries(zip).find(
      ([path, b]) => path.startsWith("xl/tables/") && strFromU8(b).includes(`name="${name}"`),
    )?.[1];
    const ref = xml ? readXml(strFromU8(xml)).documentElement?.getAttribute("ref") : null;
    if (ref) {
      const range = XLSX.utils.decode_range(ref);
      ranges[key as keyof typeof TABLES] = { start: range.s.r + 2, end: range.e.r + 1 };
    } else {
      const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null }) as unknown[][];
      const idx = rows.findIndex((r) =>
        r.some((v) => TITLES[key as keyof typeof TABLES].test(String(v ?? ""))),
      );
      if (idx < 0) throw new Error(`missing_table:${name}`);
      let end = idx + 3;
      while (end < rows.length && !rows[end]?.some((v) => /إجمالي|TOTALS/.test(String(v ?? ""))))
        end++;
      ranges[key as keyof typeof TABLES] = { start: idx + 3, end };
    }
  }
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null }) as unknown[][],
    noteTitle = rows.findIndex((r) =>
      r.some((v) => /الملاحظات الختامية|Closing Notes/.test(String(v ?? ""))),
    );
  const get = (ref: string): unknown => sheet[ref]?.v ?? null;
  const values = (column: string) =>
    Array.from({ length: 12 }, (_, i) => book.Sheets["data"]?.[`${column}${i + 2}`]?.v).filter(
      (v): v is string => typeof v === "string" && !!v.trim(),
    );
  return {
    book,
    sheet,
    zip,
    ranges,
    get,
    notes: { start: noteTitle + 3, end: Math.min(rows.length, noteTitle + 7) },
    lists: {
      org: values("H"),
      quarter: values("I"),
      funding: values("K"),
      receivable: values("L"),
      payable: values("M"),
    },
  };
}
