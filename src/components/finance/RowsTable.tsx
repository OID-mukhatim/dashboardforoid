import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLang } from "@/lib/lang-context";
import { TranslatableText } from "@/components/oid/TranslatableText";
import { financeNumber } from "./FinanceSummary";
import { Input } from "@/components/ui/input";
import { formatDate } from "@/lib/date-format";
export type Field = {
  key: string;
  ar: string;
  en: string;
  type?: "number" | "date";
  options?: { value: string; label: string }[];
  computed?: (r: Record<string, unknown>) => number | null;
};
export function RowsTable({
  title,
  fields,
  rows,
  onChange,
  create,
  overdue,
}: {
  title: [string, string];
  fields: Field[];
  rows: Record<string, unknown>[];
  onChange?: ((rows: Record<string, unknown>[]) => void) | undefined;
  create?: () => Record<string, unknown>;
  overdue?: (row: Record<string, unknown>) => boolean;
}) {
  const { lang } = useLang(),
    ar = lang === "ar";
  const update = (i: number, key: string, value: unknown) =>
    onChange?.(rows.map((r, j) => (i === j ? { ...r, [key]: value } : r)));
  return (
    <section className="space-y-3 border-t border-border pt-5">
      <header className="flex justify-between gap-3 items-center">
        <h3 className="text-lg font-semibold">{title[ar ? 0 : 1]}</h3>
        {onChange && create && (
          <Button
            variant="outline"
            size="sm"
            aria-label={`${ar ? "إضافة" : "Add"} ${title[ar ? 0 : 1]}`}
            onClick={() => onChange([...rows, create()])}
          >
            <Plus size={16} />
            {ar ? "إضافة سطر" : "Add row"}
          </Button>
        )}
      </header>
      <div className="overflow-x-auto">
        <table className="oid-table min-w-[660px]">
          <thead>
            <tr>
              <th>#</th>
              {fields.map((f) => (
                <th key={f.key}>{ar ? f.ar : f.en}</th>
              ))}
              {onChange && <th />}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className={overdue?.(r) ? "text-destructive" : ""}>
                <td>{i + 1}</td>
                {fields.map((f) => (
                  <td key={f.key}>
                    {f.computed ? (
                      <span dir="ltr">{financeNumber(f.computed(r))}</span>
                    ) : onChange ? (
                      f.options ? (
                        <select
                          aria-label={`${ar ? f.ar : f.en} ${i + 1}`}
                          className="h-9 w-full min-w-32 border border-input bg-background text-foreground rounded-md px-2"
                          value={String(r[f.key] ?? "")}
                          onChange={(e) => update(i, f.key, e.target.value || null)}
                        >
                          <option value="">—</option>
                          {f.options.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <Input
                          aria-label={`${ar ? f.ar : f.en} ${i + 1}`}
                          type={f.type ?? "text"}
                          step={f.type === "number" ? "any" : undefined}
                          className="h-9 w-full min-w-28 border border-input bg-background text-foreground rounded-md px-2"
                          value={String(r[f.key] ?? "")}
                          onChange={(e) =>
                            update(
                              i,
                              f.key,
                              f.type === "number"
                                ? e.target.value === ""
                                  ? null
                                  : Number(e.target.value)
                                : e.target.value || null,
                            )
                          }
                        />
                      )
                    ) : f.type === "date" ? <bdi dir="ltr">{formatDate(String(r[f.key] ?? ""))}</bdi> : f.options ? (
                      (f.options.find((o) => o.value === r[f.key])?.label ?? "—")
                    ) : typeof r[f.key] === "number" ? (
                      <span dir="ltr">{financeNumber(r[f.key] as number)}</span>
                    ) : (
                      <TranslatableText
                        text={String(r[f.key] ?? "—")}
                        sourceLang={/[\u0600-\u06ff]/.test(String(r[f.key] ?? "")) ? "ar" : "en"}
                      />
                    )}
                  </td>
                ))}
                {onChange && (
                  <td>
                    <Button
                      size="icon"
                      variant="ghost"
                      title={ar ? "حذف السطر" : "Delete row"}
                      aria-label={`${ar ? "حذف السطر" : "Delete row"} ${i + 1}`}
                      onClick={() => onChange(rows.filter((_, j) => i !== j))}
                    >
                      <Trash2 size={16} />
                    </Button>
                  </td>
                )}
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={fields.length + 2} className="text-muted-foreground">
                  {ar ? "لا توجد سجلات" : "No records"}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
