import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useLang } from "@/lib/lang-context";
import { ORGS } from "@/lib/org-registry";
import { Button } from "@/components/ui/button";
import { TranslatableText } from "@/components/oid/TranslatableText";
type Assessment = {
  label?: string;
  strengths?: string[];
  weaknesses?: string[];
  recommendations?: string[];
  nextMilestone?: string;
};
type Program = { domain?: string; status?: string; note?: string };
function Text({ value }: { value: string | null | undefined }) {
  return (
    <TranslatableText
      text={value ?? "—"}
      sourceLang={/[\u0600-\u06ff]/.test(value ?? "") ? "ar" : "en"}
    />
  );
}
export function AdvisorHistory() {
  const { lang } = useLang(),
    ar = lang === "ar";
  const [tab, setTab] = useState("assessment"),
    [picked, setPicked] = useState("");
  const { data: rows = [], isPending } = useQuery({
    queryKey: ["advisor-snapshots"],
    queryFn: async () => {
      const r = await supabase
        .from("advisor_snapshots")
        .select("*")
        .order("period_order")
        .order("created_at");
      if (r.error) throw new Error(r.error.message);
      return r.data;
    },
  });
  const withData = rows.filter((r) => r.assessment),
    current = withData.find((r) => r.id === picked) ?? withData.at(-1),
    assessment = (current?.assessment ?? {}) as Record<string, Assessment>,
    program = (current?.program ?? {}) as Record<string, Program[]>;
  const statuses: Record<string, [string, string]> = {
    done: ["مكتمل", "Complete"],
    inProgress: ["قيد التنفيذ", "In progress"],
    delayed: ["مؤجل", "Delayed"],
    notYet: ["لم يبدأ", "Not started"],
  };
  return (
    <div className="space-y-5">
      <nav role="tablist" className="flex flex-wrap gap-2 border-b border-border pb-2">
        {[
          ["assessment", "تقييم الأداء المالي", "Financial assessment"],
          ["program", "متابعة البرنامج", "Programme follow-up"],
          ["timeline", "الخط الزمني", "Timeline"],
        ].map(([k, a, e]) => (
          <Button
            key={k}
            role="tab"
            aria-selected={tab === k}
            variant={tab === k ? "secondary" : "ghost"}
            onClick={() => setTab(k ?? "assessment")}
          >
            {ar ? a : e}
          </Button>
        ))}
      </nav>
      {isPending ? (
        <p>{ar ? "جارٍ التحميل…" : "Loading…"}</p>
      ) : tab === "timeline" ? (
        <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((r) => (
            <li key={r.id} className="border-s-2 border-border ps-3">
              <strong>
                <Text value={r.period} />
              </strong>
              <p className="text-sm text-muted-foreground">
                <Text value={r.timeline_title} />
              </p>
              <span className="text-xs">
                {r.done ? (ar ? "منجز" : "Completed") : ar ? "مخطط" : "Planned"}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <>
          <label className="text-sm flex flex-wrap gap-3 items-center">
            {ar ? "السجل حسب الفترة" : "Period history"}
            <select
              aria-label={ar ? "فترة المستشار" : "Advisor period"}
              value={current?.id ?? ""}
              onChange={(e) => setPicked(e.target.value)}
              className="max-w-full h-10 rounded-md border border-input bg-background px-2"
            >
              {withData.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.period}
                </option>
              ))}
            </select>
          </label>
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
            {ORGS.filter((o) => (tab === "assessment" ? assessment[o.id] : program[o.id])).map(
              (o) => (
                <section key={o.id} className="space-y-3 border-t border-border pt-4">
                  <h3 className="font-bold">{ar ? o.nameAr : o.nameEn}</h3>
                  {tab === "assessment" ? (
                    <>
                      <p className="text-sm">
                        <Text value={assessment[o.id]?.label} />
                      </p>
                      {[
                        ["strengths", "نقاط القوة", "Strengths"],
                        ["weaknesses", "نقاط الضعف", "Weaknesses"],
                        ["recommendations", "التوصيات", "Recommendations"],
                      ].map(([key, a, e]) => (
                        <div key={key}>
                          <h4 className="text-sm font-medium">{ar ? a : e}</h4>
                          <ul className="list-disc ps-4 text-sm text-muted-foreground">
                            {((assessment[o.id]?.[key as keyof Assessment] ?? []) as string[]).map(
                              (s, i) => (
                                <li key={i}>
                                  <Text value={s} />
                                </li>
                              ),
                            )}
                          </ul>
                        </div>
                      ))}
                      <h4 className="text-sm font-medium">
                        {ar ? "المعلم القادم" : "Next milestone"}
                      </h4>
                      <p className="text-sm text-muted-foreground">
                        <Text value={assessment[o.id]?.nextMilestone} />
                      </p>
                    </>
                  ) : (
                    <ul className="space-y-3">
                      {program[o.id]?.map((r, i) => (
                        <li key={i} className="border-b border-border pb-3">
                          <h4 className="font-medium text-sm">
                            <Text value={r.domain} />
                          </h4>
                          <span className="text-xs text-primary">
                            {statuses[r.status ?? ""]?.[ar ? 0 : 1] ?? r.status}
                          </span>
                          <p className="text-sm text-muted-foreground">
                            <Text value={r.note} />
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              ),
            )}
          </div>
        </>
      )}
    </div>
  );
}
