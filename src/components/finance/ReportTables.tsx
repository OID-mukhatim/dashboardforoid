import { useLang } from "@/lib/lang-context";
import {
  FUNDING,
  RECEIVABLE_STATUS,
  PAYABLE_STATUS,
  type FinanceData,
  type PartnerLite,
} from "@/lib/finance/types";
import { closingCash, isOverdue } from "@/lib/finance/engine";
import { RowsTable, type Field } from "./RowsTable";
export function ReportTables({
  data,
  partners,
  onChange,
  asOf,
}: {
  data: FinanceData;
  partners: PartnerLite[];
  onChange?: ((d: FinanceData) => void) | undefined;
  asOf: string;
}) {
  const { lang } = useLang(),
    ar = lang === "ar",
    options = (g: Record<string, [string, string]>) =>
      Object.entries(g).map(([value, l]) => ({ value, label: l[ar ? 0 : 1] })),
    partnerOptions = partners.map((p) => ({
      value: p.id,
      label: (ar ? (p.name_ar ?? p.name_en) : (p.name_en ?? p.name_ar)) ?? p.id,
    }));
  const lineFields: Field[] = [
    { key: "label", ar: "البند / المصدر", en: "Item / source" },
    { key: "planned", ar: "المخطط ($)", en: "Planned ($)", type: "number" },
    { key: "actual", ar: "الفعلي ($)", en: "Actual ($)", type: "number" },
    {
      key: "difference",
      ar: "الفرق ($)",
      en: "Variance ($)",
      computed: (r) =>
        r["section"] === "revenue"
          ? Number(r["actual"] ?? 0) - Number(r["planned"] ?? 0)
          : Number(r["planned"] ?? 0) - Number(r["actual"] ?? 0),
    },
    {
      key: "ratio",
      ar: "النسبة %",
      en: "Ratio %",
      computed: (r) =>
        Number(r["planned"]) ? (Number(r["actual"] ?? 0) / Number(r["planned"])) * 100 : null,
    },
  ];
  return (
    <>
      {(["revenue", "operational", "project"] as const).map((section) => (
        <RowsTable
          key={section}
          title={
            section === "revenue"
              ? ["الإيرادات", "Revenue"]
              : section === "operational"
                ? ["التكاليف التشغيلية", "Operational costs"]
                : ["مصروفات المشاريع والبرامج", "Project and programme expenditure"]
          }
          fields={[
            ...lineFields,
            ...(section === "revenue"
              ? [
                  {
                    key: "funding_type",
                    ar: "نوع التمويل",
                    en: "Funding type",
                    options: options(FUNDING),
                  },
                  { key: "partner_id", ar: "الشريك", en: "Partner", options: partnerOptions },
                ]
              : []),
          ]}
          rows={data.lines.filter((l) => l.section === section)}
          onChange={
            onChange
              ? (rows) =>
                  onChange({
                    ...data,
                    lines: [
                      ...data.lines.filter((l) => l.section !== section),
                      ...(rows.map((r, i) => ({
                        ...r,
                        seq: i + 1,
                        label: r["label"] ?? "",
                      })) as FinanceData["lines"]),
                    ],
                  })
              : undefined
          }
          create={() => ({
            seq: 1,
            section,
            label: "",
            standard_key: null,
            partner_id: null,
            funding_type: null,
            planned: null,
            actual: null,
          })}
        />
      ))}
      <RowsTable
        title={["إجمالي المصروفات", "Total expenditure"]}
        rows={["operational", "project"].map((section) => ({
          section,
          label:
            section === "operational"
              ? ar
                ? "التشغيلية"
                : "Operations"
              : ar
                ? "المشاريع"
                : "Projects",
          planned: data.lines
            .filter((l) => l.section === section)
            .reduce((a, l) => a + (l.planned ?? 0), 0),
          actual: data.lines
            .filter((l) => l.section === section)
            .reduce((a, l) => a + (l.actual ?? 0), 0),
        }))}
        fields={lineFields}
      />
      <RowsTable
        title={["الأرصدة النقدية والمصرفية", "Cash and bank balances"]}
        rows={data.cash}
        onChange={
          onChange ? (rows) => onChange({ ...data, cash: rows as FinanceData["cash"] }) : undefined
        }
        create={() => ({
          seq: data.cash.length + 1,
          bank_name: "",
          account_no: null,
          opening: null,
          deposits: null,
          withdrawals: null,
        })}
        fields={[
          { key: "bank_name", ar: "البنك / الصندوق", en: "Bank / cash fund" },
          { key: "account_no", ar: "رقم الحساب", en: "Account number" },
          ...(["opening", "deposits", "withdrawals"] as const).map((key, i) => ({
            key,
            ar: ["الافتتاحي ($)", "الإيداعات ($)", "السحوبات ($)"][i] ?? "",
            en: ["Opening ($)", "Deposits ($)", "Withdrawals ($)"][i] ?? "",
            type: "number" as const,
          })),
          {
            key: "closing",
            ar: "الختامي ($)",
            en: "Closing ($)",
            computed: (r) => closingCash(r as FinanceData["cash"][number]),
          },
        ]}
      />
      <RowsTable
        title={["المستحقات", "Receivables"]}
        rows={data.receivables}
        onChange={
          onChange
            ? (rows) => onChange({ ...data, receivables: rows as FinanceData["receivables"] })
            : undefined
        }
        create={() => ({
          seq: data.receivables.length + 1,
          project_entity: null,
          donor_name: null,
          partner_id: null,
          amount: null,
          due_date: null,
          status: "pending",
        })}
        overdue={(r) =>
          isOverdue(r["due_date"] as string | null, String(r["status"]), "collected", asOf)
        }
        fields={[
          { key: "project_entity", ar: "المشروع / الجهة", en: "Project / entity" },
          { key: "donor_name", ar: "المانح", en: "Donor" },
          { key: "partner_id", ar: "الشريك", en: "Partner", options: partnerOptions },
          { key: "amount", ar: "المبلغ ($)", en: "Amount ($)", type: "number" },
          { key: "due_date", ar: "تاريخ الاستحقاق", en: "Due date", type: "date" },
          { key: "status", ar: "الحالة", en: "Status", options: options(RECEIVABLE_STATUS) },
        ]}
      />
      <RowsTable
        title={["الالتزامات", "Payables"]}
        rows={data.payables}
        onChange={
          onChange
            ? (rows) => onChange({ ...data, payables: rows as FinanceData["payables"] })
            : undefined
        }
        create={() => ({
          seq: data.payables.length + 1,
          creditor: null,
          description: null,
          amount: null,
          due_date: null,
          status: "unpaid",
        })}
        overdue={(r) =>
          isOverdue(r["due_date"] as string | null, String(r["status"]), "paid", asOf)
        }
        fields={[
          { key: "creditor", ar: "الدائن / المورد", en: "Creditor / supplier" },
          { key: "description", ar: "الوصف", en: "Description" },
          { key: "amount", ar: "المبلغ ($)", en: "Amount ($)", type: "number" },
          { key: "due_date", ar: "تاريخ الاستحقاق", en: "Due date", type: "date" },
          { key: "status", ar: "الحالة", en: "Status", options: options(PAYABLE_STATUS) },
        ]}
      />
      <RowsTable
        title={["الملاحظات الختامية", "Closing notes"]}
        rows={data.notes}
        onChange={
          onChange
            ? (rows) => onChange({ ...data, notes: rows as FinanceData["notes"] })
            : undefined
        }
        create={() => ({
          seq: data.notes.length + 1,
          challenge: null,
          action: null,
          recommendation: null,
        })}
        fields={[
          { key: "challenge", ar: "التحديات المالية", en: "Financial challenges" },
          { key: "action", ar: "الإجراءات والقرارات", en: "Actions and decisions" },
          { key: "recommendation", ar: "الملاحظات والتوصيات", en: "Notes and recommendations" },
        ]}
      />
    </>
  );
}
