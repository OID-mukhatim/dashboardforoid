import { zipSync, strFromU8, strToU8 } from "fflate";
import { fillSheet, readXml, writeXml } from "../perf/xml";
import { workbookInfo } from "./workbook";
import { calculate, closingCash, normalizeLabel } from "./engine";
import { FUNDING, RECEIVABLE_STATUS, PAYABLE_STATUS, type FinanceData } from "./types";
import { matchOrganization } from "../org-aliases";
export function exportFinanceTemplate(bytes: Uint8Array, data: FinanceData) {
  const w = workbookInfo(bytes),
    values: Record<string, unknown> = {
      B4: w.lists.org.find((v) => matchOrganization(v)?.id === data.org_id),
      C4: data.quarter,
      D4: data.prepared_by,
      E4: data.reviewed_by,
      F4: data.annual_budget,
      G4: data.fiscal_year,
    };
  if (!values["B4"]) throw new Error("organization_not_in_template");
  const listValue = (
    code: string | null,
    group: Record<string, [string, string]>,
    list: string[],
  ) => {
    if (!code) return null;
    const pair = group[code];
    const value = list.find((v) => normalizeLabel(v) === normalizeLabel(pair?.join(" ") ?? ""));
    if (!value) throw new Error("template_list_value_missing");
    return value;
  };
  for (const section of ["revenue", "operational", "project"] as const) {
    const rows = data.lines.filter((l) => l.section === section).sort((a, b) => a.seq - b.seq),
      r = w.ranges[section];
    if (rows.length > r.end - r.start + 1)
      throw new Error(`template_capacity:${section}:${r.end - r.start + 1}`);
    for (let i = 0; i <= r.end - r.start; i++) {
      const row = rows[i],
        n = r.start + i;
      values[`B${n}`] = row?.label ?? null;
      values[`C${n}`] = row?.planned ?? null;
      values[`D${n}`] = row?.actual ?? null;
      if (section === "revenue")
        values[`G${n}`] = listValue(row?.funding_type ?? null, FUNDING, w.lists.funding);
    }
  }
  for (const section of ["cash", "receivables", "payables"] as const) {
    const rows = data[section],
      r = w.ranges[section];
    if (rows.length > r.end - r.start + 1)
      throw new Error(`template_capacity:${section}:${r.end - r.start + 1}`);
    for (let i = 0; i <= r.end - r.start; i++) {
      const row = rows[i],
        n = r.start + i;
      if (section === "cash") {
        const c = data.cash[i];
        Object.assign(values, {
          [`B${n}`]: c?.bank_name ?? null,
          [`C${n}`]: c?.account_no ?? null,
          [`D${n}`]: c?.opening ?? null,
          [`E${n}`]: c?.deposits ?? null,
          [`F${n}`]: c?.withdrawals ?? null,
        });
      } else {
        const due = row && "due_date" in row ? row.due_date : null;
        values[`B${n}`] = row
          ? "project_entity" in row
            ? row.project_entity
            : "creditor" in row
              ? row.creditor
              : null
          : null;
        values[`C${n}`] = row
          ? "donor_name" in row
            ? row.donor_name
            : "description" in row
              ? row.description
              : null
          : null;
        values[`D${n}`] = row && "amount" in row ? row.amount : null;
        values[`E${n}`] = due ? (Date.parse(due) - Date.UTC(1899, 11, 30)) / 86400000 : null;
        values[`F${n}`] = listValue(
          row && "status" in row ? row.status : null,
          section === "receivables" ? RECEIVABLE_STATUS : PAYABLE_STATUS,
          section === "receivables" ? w.lists.receivable : w.lists.payable,
        );
      }
    }
  }
  if (data.notes.length > w.notes.end - w.notes.start + 1)
    throw new Error("template_capacity:notes");
  for (let i = 0; i <= w.notes.end - w.notes.start; i++) {
    const row = data.notes[i],
      n = w.notes.start + i;
    values[`B${n}`] = row?.challenge ?? null;
    values[`D${n}`] = row?.action ?? null;
    values[`F${n}`] = row?.recommendation ?? null;
  }
  const zip = w.zip,
    book = readXml(strFromU8(zip["xl/workbook.xml"] ?? new Uint8Array())),
    rel = readXml(strFromU8(zip["xl/_rels/workbook.xml.rels"] ?? new Uint8Array())),
    content = readXml(strFromU8(zip["[Content_Types].xml"] ?? new Uint8Array()));
  const first = Array.from(book.getElementsByTagName("sheet")).find(
      (s) => s.getAttribute("name") === w.book.SheetNames[0],
    ),
    target = Array.from(rel.getElementsByTagName("Relationship"))
      .find((r) => r.getAttribute("Id") === first?.getAttribute("r:id"))
      ?.getAttribute("Target");
  const path = target?.startsWith("/") ? target.slice(1) : `xl/${target}`;
  if (!zip[path]) throw new Error("missing_finance_sheet");
  const sheet = readXml(fillSheet(strFromU8(zip[path]), values)),
    ns = sheet.documentElement?.namespaceURI ?? null;
  const cache = (ref: string, value: number | null) => {
    const c = Array.from(sheet.getElementsByTagName("c")).find((c) => c.getAttribute("r") === ref);
    if (!c?.getElementsByTagName("f").length) return;
    for (const v of Array.from(c.getElementsByTagName("v"))) c.removeChild(v);
    c.removeAttribute("t");
    const v = sheet.createElementNS(ns, "v");
    if (value === null) {
      c.setAttribute("t", "str");
      v.appendChild(sheet.createTextNode("-"));
    } else v.appendChild(sheet.createTextNode(String(value)));
    c.appendChild(v);
  };
  const result = calculate(data),
    t = [result.revenue, result.operational, result.project, result.expenditure, result.net];
  for (let i = 0; i < t.length; i++) {
    const row = t[i];
    if (!row) continue;
    const n = 8 + i;
    cache(`C${n}`, row.planned);
    cache(`D${n}`, row.actual);
    cache(`E${n}`, row.difference);
    cache(`F${n}`, row.ratio);
  }
  cache("D13", result.closing);
  cache("D14", result.receivables);
  cache("D15", result.payables);
  for (const section of ["revenue", "operational", "project"] as const) {
    const rows = data.lines.filter((l) => l.section === section),
      range = w.ranges[section];
    for (let i = 0; i <= range.end - range.start; i++) {
      const l = rows[i],
        n = range.start + i,
        a = l?.actual ?? 0,
        p = l?.planned ?? 0;
      cache(`E${n}`, section === "revenue" ? a - p : p - a);
      cache(`F${n}`, p ? a / p : null);
    }
    const total = result[section];
    cache(`C${range.end + 1}`, total.planned);
    cache(`D${range.end + 1}`, total.actual);
    cache(`E${range.end + 1}`, total.difference);
    cache(`F${range.end + 1}`, total.ratio);
  }
  for (let i = 0; i <= w.ranges.cash.end - w.ranges.cash.start; i++)
    cache(
      `G${w.ranges.cash.start + i}`,
      data.cash[i] ? closingCash(data.cash[i] as FinanceData["cash"][number]) : 0,
    );
  for (const [col, val] of Object.entries({
    D: result.opening,
    E: result.deposits,
    F: result.withdrawals,
    G: result.closing,
  }))
    cache(`${col}${w.ranges.cash.end + 1}`, val);
  cache(`D${w.ranges.receivables.end + 1}`, result.receivables);
  cache(`D${w.ranges.payables.end + 1}`, result.payables);
  for (const [n, total] of [
    [56, result.operational],
    [57, result.project],
    [58, result.expenditure],
  ] as const) {
    cache(`C${n}`, total.planned);
    cache(`D${n}`, total.actual);
    cache(`E${n}`, total.difference);
    cache(`F${n}`, total.ratio);
  }
  zip[path] = strToU8(writeXml(sheet));
  const meta = {
    version: 1,
    org_id: data.org_id,
    fiscal_year: data.fiscal_year,
    quarter: data.quarter,
    lines: data.lines.map((l) => ({
      seq: l.seq,
      section: l.section,
      label: l.label,
      partner_id: l.partner_id,
    })),
    receivables: data.receivables.map((r) => ({
      seq: r.seq,
      donor_name: r.donor_name,
      partner_id: r.partner_id,
    })),
  };
  const bn = book.documentElement?.namespaceURI ?? null;
  const s = book.createElementNS(bn, "sheet");
  s.setAttribute("name", "_OID_FIN");
  s.setAttribute("sheetId", "90");
  s.setAttribute("state", "veryHidden");
  s.setAttributeNS(
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    "r:id",
    "rIdOIDFin",
  );
  book.getElementsByTagName("sheets")[0]?.appendChild(s);
  const relationship = rel.createElementNS(
    rel.documentElement?.namespaceURI ?? null,
    "Relationship",
  );
  relationship.setAttribute("Id", "rIdOIDFin");
  relationship.setAttribute(
    "Type",
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet",
  );
  relationship.setAttribute("Target", "worksheets/oid-fin.xml");
  rel.documentElement?.appendChild(relationship);
  const override = content.createElementNS(
    content.documentElement?.namespaceURI ?? null,
    "Override",
  );
  override.setAttribute("PartName", "/xl/worksheets/oid-fin.xml");
  override.setAttribute(
    "ContentType",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml",
  );
  content.documentElement?.appendChild(override);
  zip["xl/worksheets/oid-fin.xml"] = strToU8(
    fillSheet(
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData/></worksheet>',
      { A1: JSON.stringify(meta) },
    ),
  );
  zip["xl/workbook.xml"] = strToU8(writeXml(book));
  zip["xl/_rels/workbook.xml.rels"] = strToU8(writeXml(rel));
  zip["[Content_Types].xml"] = strToU8(writeXml(content));
  return zipSync(zip);
}
