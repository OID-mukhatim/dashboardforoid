import { useState } from "react";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Plus, Save, Upload, Download, Check, LockOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useLang } from "@/lib/lang-context";
import { useAuth } from "@/hooks/use-auth";
import { ORGS, ORG_FISCAL_YEAR } from "@/lib/org-registry";
import { FISCAL_QUARTERS } from "@/lib/oid-data";
import { financeQueryOptions } from "@/lib/finance/query";
import { saveFinance, transitionFinance } from "@/lib/finance/finance.functions";
import { emptyReport, QUARTERS, type FinanceData, type Period } from "@/lib/finance/types";
import { selectFinance, snapshot, reportData } from "@/lib/finance/engine";
import { exportFinanceTemplate } from "@/lib/finance/export";
import { ExportMenu } from "@/components/export/ExportMenu";
import { buildFinanceDoc } from "@/lib/export/reports/finance";
import { downloadBytes } from "@/lib/export/deliver";
import { FinanceSummary, financeNumber, financePercent } from "./FinanceSummary";
import { ReportTables } from "./ReportTables";
import { FinanceImportPanel } from "./ImportPanel";
export function FinanceReportsPage() {
  const { data } = useSuspenseQuery(financeQueryOptions),
    { lang, dir } = useLang(),
    ar = lang === "ar";
  const { isEditor, isAdmin, user } = useAuth(),
    qc = useQueryClient(),
    save = useServerFn(saveFinance),
    transition = useServerFn(transitionFinance);
  const [orgId, setOrg] = useState(ORGS[0]?.id ?? ""),
    [year, setYear] = useState(data.activeYears[ORGS[0]?.id ?? ""] ?? new Date().getFullYear()),
    [period, setPeriod] = useState<Period>("Q1"),
    [view, setView] = useState<"report" | "network">("report"),
    [draft, setDraft] = useState<FinanceData | null>(null),
    [importing, setImporting] = useState(false),
    [busy, setBusy] = useState(false),
    [msg, setMsg] = useState(""),
    [reopening, setReopening] = useState(false),
    [reason, setReason] = useState("");
  const current = data.reports.find(
      (r) => r.org_id === orgId && r.fiscal_year === year && r.quarter === period,
    ),
    base = selectFinance(data.reports, orgId, year, period),
    selected = draft
      ? snapshot(draft, [
          ...data.reports
            .filter((r) => r.org_id === orgId && r.fiscal_year === year && r.quarter !== period)
            .map(reportData),
          draft,
        ])
      : base;
  const canEdit = isEditor && period !== "annual" && current?.status !== "approved";
  const approvedQ1 = data.reports.find((r) => r.org_id === orgId && r.fiscal_year === year && r.quarter === "Q1" && r.status === "approved");
  const budgetLocked = period !== "Q1" && period !== "annual" && !!approvedQ1;
  const org = ORGS.find((o) => o.id === orgId),
    fiscal = ORG_FISCAL_YEAR[orgId] ?? "calendar";
  const reset = () => {
    setDraft(null);
    setMsg("");
  };
  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setMsg("");
    try {
      await fn();
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["finance-data"] }),
        qc.invalidateQueries({ queryKey: ["report-extras"] }),
        qc.invalidateQueries({ queryKey: ["live-alerts"] }),
      ]);
      setDraft(null);
      setMsg(ar ? "تم الحفظ" : "Saved");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  const editData = selected?.data;
  return (
    <div className="space-y-5 min-w-0" dir={dir}>
      <header className="border-b border-border pb-4 flex flex-wrap gap-3 justify-between items-start">
        <h2 className="text-2xl font-bold">{ar ? "التقارير المالية" : "Financial reports"}</h2>
        <div className="flex flex-wrap gap-2">
          {selected && (
            <ExportMenu
              build={() =>
                buildFinanceDoc({
                  snapshot: selected,
                  orgName: org?.nameAr ?? orgId,
                  period,
                  users: data.users,
                  approvedBy: current?.approved_by ? (data.users[current.approved_by] ?? null) : null,
                  approvedAt: current?.approved_at ?? null,
                })
              }
            />
          )}
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              window.location.href = "/templates/financial-quarterly-2027.xlsx";
            }}
          >
            <Download size={16} />
            {ar ? "تحميل النموذج" : "Download template"}
          </Button>
          {isEditor && (
            <Button size="sm" variant="outline" onClick={() => setImporting(true)}>
              <Upload size={16} />
              {ar ? "استيراد" : "Import"}
            </Button>
          )}
        </div>
      </header>
      <nav role="tablist" className="flex gap-2 border-b border-border pb-2">
        <Button
          role="tab"
          aria-selected={view === "report"}
          variant={view === "report" ? "secondary" : "ghost"}
          onClick={() => setView("report")}
        >
          {ar ? "التقرير" : "Report"}
        </Button>
        <Button
          role="tab"
          aria-selected={view === "network"}
          variant={view === "network" ? "secondary" : "ghost"}
          onClick={() => setView("network")}
        >
          {ar ? "نظرة على الشبكة" : "Network overview"}
        </Button>
      </nav>
      <div className="flex flex-wrap gap-3 items-end">
        <label className="grid gap-1 text-xs text-muted-foreground">
          {ar ? "المؤسسة" : "Institution"}
          <select
            aria-label={ar ? "المؤسسة المالية" : "Financial institution"}
            className="h-10 max-w-full border border-input rounded-md bg-background px-2 text-foreground"
            value={orgId}
            onChange={(e) => {
              setOrg(e.target.value);
              setYear(data.activeYears[e.target.value] ?? new Date().getFullYear());
              reset();
            }}
          >
            {ORGS.map((o) => (
              <option key={o.id} value={o.id}>
                {ar ? o.nameAr : o.nameEn}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">
          {ar ? "السنة المالية" : "Fiscal year"}
          <input
            aria-label={ar ? "السنة المالية" : "Fiscal year"}
            type="number"
            min={2000}
            max={2100}
            className="w-28 h-10 border border-input rounded-md px-2 bg-background text-foreground"
            value={year}
            onChange={(e) => {
              setYear(Number(e.target.value));
              reset();
            }}
          />
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">
          {ar ? "الفترة" : "Period"}
          <select
            aria-label={ar ? "الفترة المالية" : "Financial period"}
            className="h-10 border border-input rounded-md px-2 bg-background text-foreground"
            value={period}
            onChange={(e) => {
              setPeriod(e.target.value as Period);
              reset();
            }}
          >
            {[...QUARTERS, "annual"].map((p) => (
              <option key={p} value={p}>
                {p === "annual" ? (ar ? "السنوي" : "Annual") : p}
              </option>
            ))}
          </select>
        </label>
        <span className="text-sm text-muted-foreground pb-2">
          {fiscal === "academic" ? `${year}/${year + 1}` : year} ·{" "}
          {period !== "annual" && FISCAL_QUARTERS[fiscal].find((q) => q.q === period)?.months}
        </span>
      </div>
      {msg && (
        <p role="status" className="text-sm">
          {msg}
        </p>
      )}
      {view === "network" ? (
        <div className="overflow-x-auto">
          <table className="oid-table min-w-[800px]">
            <thead>
              <tr>
                {(ar
                  ? [
                      "المؤسسة",
                      "الإيرادات ($)",
                      "المصروفات ($)",
                      "التنفيذ %",
                      "الفائض / العجز ($)",
                      "الرصيد ($)",
                      "المتأخرات ($)",
                    ]
                  : [
                      "Institution",
                      "Revenue ($)",
                      "Expenditure ($)",
                      "Execution %",
                      "Surplus / deficit ($)",
                      "Cash ($)",
                      "Overdue ($)",
                    ]
                ).map((v) => (
                  <th key={v}>{v}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ORGS.map((o) => {
                const s = selectFinance(data.reports, o.id, year, period);
                return (
                  <tr key={o.id}>
                    <td>{ar ? o.nameAr : o.nameEn}</td>
                    <td>{financeNumber(s?.result.revenue.actual)}</td>
                    <td>{financeNumber(s?.result.expenditure.actual)}</td>
                    <td>{financePercent(s?.toDate.expenditure)}</td>
                    <td>{financeNumber(s?.result.net.actual)}</td>
                    <td>{financeNumber(s?.result.closing)}</td>
                    <td>
                      {financeNumber(
                        s ? s.result.overduePayables + s.result.overdueReceivables : null,
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2 items-center">
            {canEdit && !editData && (
              <Button
                onClick={() =>
                  setDraft(emptyReport(orgId, year, period as (typeof QUARTERS)[number], fiscal))
                }
              >
                <Plus size={16} />
                {ar ? "تقرير مالي جديد" : "New financial report"}
              </Button>
            )}
            {canEdit && editData && (
              <Button
                disabled={busy || !draft}
                onClick={() =>
                  draft &&
                  act(() =>
                    save({
                      data: { report: draft as never, revision: current?.updated_at ?? null },
                    }),
                  )
                }
              >
                <Save size={16} />
                {ar ? "حفظ المسودة" : "Save draft"}
              </Button>
            )}
            {isAdmin &&
              current &&
              period !== "annual" &&
              (current.status === "approved" ? (
                <Button disabled={busy} variant="outline" onClick={() => setReopening(true)}>
                  <LockOpen size={16} />
                  {ar ? "إعادة فتح" : "Reopen"}
                </Button>
              ) : (
                <Button
                  disabled={busy || !!draft}
                  onClick={() =>
                    act(() =>
                      transition({
                        data: {
                          id: current.id,
                          approve: true,
                          revision: current.updated_at,
                          reason: null,
                        },
                      }),
                    )
                  }
                >
                  <Check size={16} />
                  {ar ? "اعتماد التقرير" : "Approve report"}
                </Button>
              ))}
            {selected && period !== "annual" && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() =>
                  act(async () => {
                    const r = await fetch("/templates/financial-quarterly-2027.xlsx");
                    if (!r.ok) throw new Error("template_unavailable");
                    downloadBytes(
                      exportFinanceTemplate(new Uint8Array(await r.arrayBuffer()), selected.data),
                      `OID-${orgId}-${year}-${period}-التقرير-المالي.xlsx`,
                      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    );
                  })
                }
              >
                <Download size={16} />
                {ar ? "تصدير إلى القالب" : "Export to template"}
              </Button>
            )}
            {current && (
              <span className="text-sm font-semibold">
                {current.status === "approved"
                  ? ar
                    ? "معتمد"
                    : "Approved"
                  : ar
                    ? "مسودة"
                    : "Draft"}
                {current.approved_by && <> · {data.users[current.approved_by] ?? "—"}</>}
              </span>
            )}
          </div>
          {editData && (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4 border-y border-border py-4">
              {(["prepared_by", "reviewed_by", "institution_approved_by", "annual_budget"] as const).map((key, i) => (
                <label className="grid gap-1 text-sm" key={key}>
                  {
                    (ar
                      ? ["معدّ التقرير", "مراجعه في المؤسسة", "معتمده في المؤسسة", "الموازنة السنوية ($)"]
                      : ["Prepared by", "Institution reviewer", "Institution approver", "Annual budget ($)"])[i]
                  }
                  <input
                    aria-label={
                      (ar
                        ? ["معدّ التقرير", "مراجعه في المؤسسة", "معتمده في المؤسسة", "الموازنة السنوية ($)"]
                        : ["Prepared by", "Institution reviewer", "Institution approver", "Annual budget ($)"])[i]
                    }
                    className="w-full h-10 rounded-md border border-input bg-background px-2"
                    type={key === "annual_budget" ? "number" : "text"}
                    readOnly={!canEdit || busy || (key === "annual_budget" && budgetLocked)}
                    value={key !== "annual_budget" && !canEdit ? (data.users[String(editData[key])] ?? editData[key] ?? "") : editData[key] ?? ""}
                    onChange={(e) =>
                      setDraft({
                        ...editData,
                        [key]:
                          key === "annual_budget"
                            ? e.target.value === ""
                              ? null
                              : Number(e.target.value)
                            : e.target.value || null,
                      })
                    }
                  />
                </label>
              ))}
            </div>
          )}
          <FinanceSummary data={selected} />
          {selected && (
            <ReportTables
              data={selected.data}
              partners={data.partners}
              asOf={selected.asOf}
              onChange={canEdit && !busy ? setDraft : undefined}
            />
          )}
          {current && data.events.some((e) => e.report_id === current.id) && (
            <details className="border-t border-border pt-4">
              <summary>
                {ar ? "سجل الاعتماد وإعادة الفتح" : "Approval and reopening history"}
              </summary>
              {data.events
                .filter((e) => e.report_id === current.id)
                .map((e) => (
                  <p className="text-sm mt-2" key={e.id}>
                    {e.from_status} → {e.to_status} · {e.changed_at.slice(0, 10)} · {e.reason}
                  </p>
                ))}
            </details>
          )}
        </>
      )}
      <Dialog open={importing} onOpenChange={setImporting}>
        <DialogContent dir={dir} className="max-w-5xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {ar ? "استيراد التقرير المالي الربعي" : "Import quarterly financial report"}
            </DialogTitle>
          </DialogHeader>
          <FinanceImportPanel />
        </DialogContent>
      </Dialog>
      <Dialog open={reopening} onOpenChange={setReopening}>
        <DialogContent dir={dir}>
          <DialogHeader>
            <DialogTitle>{ar ? "إعادة فتح التقرير" : "Reopen report"}</DialogTitle>
          </DialogHeader>
          <label className="grid gap-2">
            {ar
              ? "سبب إعادة الفتح (10 أحرف على الأقل)"
              : "Reason for reopening (at least 10 characters)"}
            <textarea
              aria-label={ar ? "سبب إعادة فتح التقرير" : "Report reopening reason"}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="min-h-24 border border-input rounded-md p-3 bg-background"
            />
          </label>
          <Button
            disabled={busy || reason.trim().length < 10}
            onClick={() =>
              current &&
              act(async () => {
                await transition({
                  data: { id: current.id, approve: false, revision: current.updated_at, reason },
                });
                setReopening(false);
                setReason("");
              })
            }
          >
            {ar ? "تأكيد إعادة الفتح" : "Confirm reopen"}
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
