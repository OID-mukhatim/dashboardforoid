import { col, makeDoc, section, table } from "./common";
import type { FinanceSnapshot } from "../../finance/types";
import { FUNDING, RECEIVABLE_STATUS, PAYABLE_STATUS } from "../../finance/types";
import { closingCash } from "../../finance/engine";
export function financeBlocks(s: FinanceSnapshot) {
  const r = s.result;
  return [
    table(
      [
        col("البيان", "Description"),
        col("المخطط ($)", "Planned ($)"),
        col("الفعلي ($)", "Actual ($)"),
        col("الفرق ($)", "Variance ($)"),
        col("النسبة %", "Ratio %"),
      ],
      [
        [
          "الإيرادات",
          r.revenue.planned,
          r.revenue.actual,
          r.revenue.difference,
          r.revenue.ratio === null ? null : r.revenue.ratio * 100,
        ],
        [
          "التشغيلية",
          r.operational.planned,
          r.operational.actual,
          r.operational.difference,
          r.operational.ratio === null ? null : r.operational.ratio * 100,
        ],
        [
          "المشاريع",
          r.project.planned,
          r.project.actual,
          r.project.difference,
          r.project.ratio === null ? null : r.project.ratio * 100,
        ],
        [
          "إجمالي المصروفات",
          r.expenditure.planned,
          r.expenditure.actual,
          r.expenditure.difference,
          r.expenditure.ratio === null ? null : r.expenditure.ratio * 100,
        ],
        ["صافي الفائض / العجز", r.net.planned, r.net.actual, r.net.difference, null],
        ["الرصيد الختامي", null, r.closing, null, null],
        ["المستحقات", null, r.receivables, null, null],
        ["الالتزامات", null, r.payables, null, null],
      ],
    ),
    {
      type: "kv" as const,
      items: [
        {
          ar: "تنفيذ الإيرادات حتى تاريخه %",
          en: "Revenue execution to date %",
          value: s.toDate.revenue === null ? null : s.toDate.revenue * 100,
        },
        {
          ar: "تنفيذ المصروفات حتى تاريخه %",
          en: "Expenditure execution to date %",
          value: s.toDate.expenditure === null ? null : s.toDate.expenditure * 100,
        },
        {
          ar: "المستحقات المتأخرة ($)",
          en: "Overdue receivables ($)",
          value: r.overdueReceivables,
        },
        { ar: "الالتزامات المتأخرة ($)", en: "Overdue payables ($)", value: r.overduePayables },
        {
          ar: "الأرباع الناقصة",
          en: "Missing quarters",
          value: s.missing.length ? s.missing.join(", ") : null,
        },
      ],
    },
    table(
      [
        col("أكبر مصادر الإيرادات", "Largest revenue sources"),
        col("المخطط ($)", "Planned ($)"),
        col("الفعلي ($)", "Actual ($)"),
      ],
      s.data.lines
        .filter((l) => l.section === "revenue")
        .sort((a, b) => (b.actual ?? 0) - (a.actual ?? 0))
        .slice(0, 5)
        .map((l) => [l.label, l.planned, l.actual]),
    ),
  ];
}
export function buildFinanceDoc(input: {
  snapshot: FinanceSnapshot;
  orgName: string;
  period: string;
  users?: Record<string,string>;
  approvedBy?: string | null;
  approvedAt?: string | null;
}) {
  const s = input.snapshot,
    d = s.data,
    label = (g: Record<string, [string, string]>, k: string | null) =>
      k ? (g[k]?.join(" ") ?? k) : null;
  return makeDoc({
    titleAr: "تقرير الأداء المالي",
    titleEn: "Financial Performance Report",
    slug: "Financial-Report",
    org: input.orgName,
    orgCode: d.org_id,
    year: d.fiscal_type === "academic" ? `${d.fiscal_year}/${d.fiscal_year + 1}` : d.fiscal_year,
    period: input.period,
    preparedBy: d.prepared_by ? (input.users?.[d.prepared_by] ?? d.prepared_by) : null,
    approvedBy: input.approvedBy,
    approvedAt: input.approvedAt,
    status: input.approvedAt ? "approved" : "draft",
    sections: [
      section("الملخص المالي", "Financial summary", financeBlocks(s), "landscape"),
      ...(["revenue", "operational", "project"] as const).map((key) =>
        section(
          key === "revenue"
            ? "الإيرادات"
            : key === "operational"
              ? "التكاليف التشغيلية"
              : "مصروفات المشاريع",
          key === "revenue"
            ? "Revenue"
            : key === "operational"
              ? "Operational costs"
              : "Project expenditure",
          [
            table(
              [
                col("البند / المصدر", "Item / source"),
                col("المخطط ($)", "Planned ($)"),
                col("الفعلي ($)", "Actual ($)"),
                col("الفرق ($)", "Variance ($)"),
                col("نوع التمويل", "Funding type"),
              ],
              d.lines
                .filter((l) => l.section === key)
                .map((l) => [
                  l.label,
                  l.planned,
                  l.actual,
                  key === "revenue"
                    ? (l.actual ?? 0) - (l.planned ?? 0)
                    : (l.planned ?? 0) - (l.actual ?? 0),
                  label(FUNDING, l.funding_type),
                ]),
            ),
          ],
          "landscape",
        ),
      ),
      section(
        "الأرصدة النقدية والمصرفية",
        "Cash and bank balances",
        [
          table(
            [
              col("البنك / الصندوق", "Bank / cash fund"),
              col("رقم الحساب", "Account number"),
              col("الافتتاحي ($)", "Opening ($)"),
              col("الإيداعات ($)", "Deposits ($)"),
              col("السحوبات ($)", "Withdrawals ($)"),
              col("الختامي ($)", "Closing ($)"),
            ],
            d.cash.map((c) => [
              c.bank_name,
              c.account_no,
              c.opening,
              c.deposits,
              c.withdrawals,
              closingCash(c),
            ]),
          ),
        ],
        "landscape",
      ),
      section(
        "المستحقات",
        "Receivables",
        [
          table(
            [
              col("المشروع / الجهة", "Project / entity"),
              col("المانح", "Donor"),
              col("المبلغ ($)", "Amount ($)"),
              col("الاستحقاق", "Due date"),
              col("الحالة", "Status"),
            ],
            d.receivables.map((r) => [
              r.project_entity,
              r.donor_name,
              r.amount,
              r.due_date,
              label(RECEIVABLE_STATUS, r.status),
            ]),
          ),
        ],
        "landscape",
      ),
      section(
        "الالتزامات",
        "Payables",
        [
          table(
            [
              col("الدائن", "Creditor"),
              col("الوصف", "Description"),
              col("المبلغ ($)", "Amount ($)"),
              col("الاستحقاق", "Due date"),
              col("الحالة", "Status"),
            ],
            d.payables.map((r) => [
              r.creditor,
              r.description,
              r.amount,
              r.due_date,
              label(PAYABLE_STATUS, r.status),
            ]),
          ),
        ],
        "landscape",
      ),
      section("الملاحظات الختامية", "Closing notes", [
        table(
          [
            col("التحديات", "Challenges"),
            col("الإجراءات والقرارات", "Actions and decisions"),
            col("الملاحظات والتوصيات", "Notes and recommendations"),
          ],
          d.notes.map((r) => [r.challenge, r.action, r.recommendation]),
        ),
      ]),
    ],
  });
}
