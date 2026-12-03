import ExcelJS from "exceljs";
import { ACCESS_TRANSLATIONS, PHASE2_ACCESS_KEYS, PHASE3_ACCESS_KEYS, PHASE4_ACCESS_KEYS, REPAIR_ACCESS_KEYS, REPAIR3_ACCESS_KEYS } from "../src/lib/access/text";

const output = process.argv[2] ?? "public/downloads/OID-Translation-Keys-Phases-1-4.xlsx";
const phase4 = new Set<string>(PHASE4_ACCESS_KEYS);
const repairs3 = new Set<string>(REPAIR3_ACCESS_KEYS);
const repairs = new Set<string>(REPAIR_ACCESS_KEYS);
const phase2 = new Set<string>(PHASE2_ACCESS_KEYS);
const phase3 = new Set<string>(PHASE3_ACCESS_KEYS);
const workbook = new ExcelJS.Workbook();
const sheet = workbook.addWorksheet("مفاتيح الترجمة", { views: [{ rightToLeft: true }] });
sheet.columns = [
  { header: "المفتاح", key: "key", width: 36 },
  { header: "العربي", key: "ar", width: 48 },
  { header: "الإنجليزي", key: "en", width: 48 },
  { header: "جديد", key: "new", width: 16 },
];
for (const [key, values] of Object.entries(ACCESS_TRANSLATIONS)) {
  sheet.addRow({ key, ar: values[0], en: values[1], new: phase4.has(key) ? "المرحلة 4" : repairs3.has(key) ? "إصلاحات 3" : repairs.has(key) ? "إصلاحات" : phase3.has(key) ? "المرحلة 3" : phase2.has(key) ? "المرحلة 2" : "المرحلة 1" });
}
sheet.getRow(1).font = { name: "Arial", bold: true, color: { argb: "FFFFFFFF" } };
sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF173F35" } };
sheet.eachRow(row => {
  row.font = { ...row.font, name: "Arial" };
  row.alignment = { vertical: "top", wrapText: true, readingOrder: 2 };
  row.height = 30;
});
sheet.autoFilter = { from: "A1", to: "D1" };
sheet.views = [{ rightToLeft: true, freeze: { xSplit: 0, ySplit: 1 } }];
await workbook.xlsx.writeFile(output);
console.log(`${output}: ${sheet.rowCount - 1} keys`);
