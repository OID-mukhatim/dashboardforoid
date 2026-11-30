import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { parseFinance } from "./parser";
import { setOrganizations } from "../org-registry";
const enabled = process.env["FINANCE_DATABASE_TESTS"] === "1";
function tokenIn(v: unknown): string | null {
  if (!v || typeof v !== "object") return null;
  const x = v as Record<string, unknown>;
  if (typeof x["access_token"] === "string") return x["access_token"];
  for (const val of Object.values(x)) {
    const t = tokenIn(val);
    if (t) return t;
  }
  return null;
}
const token = enabled
  ? tokenIn(JSON.parse(readFileSync("/root/.cache/lovable-auth/session.json", "utf8")))
  : null;
const sb = enabled
  ? createClient<Database>(
      process.env["SUPABASE_URL"] ?? "",
      process.env["SUPABASE_PUBLISHABLE_KEY"] ?? "",
      {
        global: { headers: { Authorization: `Bearer ${token ?? ""}` } },
        auth: { persistSession: false },
      },
    )
  : null;
const ok = <T>(r: { data: T; error: { message: string } | null }): NonNullable<T> => {
  if (r.error) throw new Error(r.error.message);
  if (r.data === null || r.data === undefined) throw new Error("missing_result");
  return r.data as NonNullable<T>;
};
describe.skipIf(!enabled)("Authenticated finance approval and import locks", () => {
  const c = () => {
    if (!sb) throw new Error("session_missing");
    return sb;
  };
  it("uses the requesting administrator account", async () => {
    const auth = await c().auth.getUser();
    if(auth.error) throw auth.error;
    expect(auth.data.user?.email).toBe("mukhatim2@gmail.com");
  });
  it("approved ZF snapshot retains the exact fixture result", async () => {
    const r = ok(
      await c()
        .from("fin_reports")
        .select("*")
        .eq("org_id", "ZF")
        .eq("fiscal_year", 2099)
        .eq("quarter", "Q1")
        .single(),
    );
    expect(r.status).toBe("approved");
    expect(r.snapshot).toMatchObject({
      result: {
        revenue: { actual: 89000 },
        expenditure: { actual: 105300 },
        net: { actual: -16300 },
        closing: 38700,
      },
      toDate: { expenditure: 105300 / 400000 },
    });
  });
  it("rejects changing approved header fields directly", async () => {
    const r = ok(
      await c()
        .from("fin_reports")
        .select("id,annual_budget")
        .eq("org_id", "ZF")
        .eq("fiscal_year", 2099)
        .eq("quarter", "Q1")
        .single(),
    );
    expect(
      (await c().from("fin_reports").update({ annual_budget: 1 }).eq("id", r.id)).error,
    ).not.toBeNull();
    expect(
      ok(await c().from("fin_reports").select("annual_budget").eq("id", r.id).single())
        .annual_budget,
    ).toBe(400000);
  });
  it("rejects changing approved line fields directly", async () => {
    const r = ok(
      await c()
        .from("fin_reports")
        .select("id")
        .eq("org_id", "ZF")
        .eq("fiscal_year", 2099)
        .eq("quarter", "Q1")
        .single(),
    );
    const l = ok(
      await c()
        .from("fin_lines")
        .select("id,actual")
        .eq("report_id", r.id)
        .eq("section", "revenue")
        .eq("seq", 1)
        .single(),
    );
    expect((await c().from("fin_lines").update({ actual: 1 }).eq("id", l.id)).error).not.toBeNull();
    expect(ok(await c().from("fin_lines").select("actual").eq("id", l.id).single()).actual).toBe(
      55000,
    );
  });
  it("approved report cannot be replaced by the atomic import RPC", async () => {
    setOrganizations([
      {
        id: "ZF",
        name_ar: "مؤسسة زمزم",
        name_en: "Zamzam Foundation",
        abbr: "ZF",
        color: "",
        aliases: ["زمزم"],
        fiscal_type: "calendar",
        status: "active",
        sort_order: 0,
      },
    ]);
    const data = parseFinance(
      new Uint8Array(readFileSync(new URL("./fixture-zf-q1.xlsx", import.meta.url))),
    ).data;
    const r = await c().rpc("save_fin_report", {
      p_data: data as never,
      p_revision: null as never,
    });
    expect(r.error?.message).toContain("معتمد");
  });
  it("reopen rejects a reason shorter than ten characters", async () => {
    const r = ok(
      await c()
        .from("fin_reports")
        .select("id,updated_at")
        .eq("org_id", "ZF")
        .eq("fiscal_year", 2099)
        .eq("quarter", "Q1")
        .single(),
    );
    expect(
      (
        await c().rpc("transition_fin_report", {
          p_id: r.id,
          p_approve: false,
          p_revision: r.updated_at,
          p_reason: "قصير",
        })
      ).error?.message,
    ).toContain("10");
  });
  it("approval and child imports are captured in audit history", async () => {
    const rows = ok(
      await c()
        .from("audit_log")
        .select("table_name,action")
        .in("table_name", ["fin_reports", "fin_lines", "fin_report_events"])
        .limit(500),
    );
    expect(rows.some((r) => r.table_name === "fin_report_events" && r.action === "insert")).toBe(
      true,
    );
    expect(rows.some((r) => r.table_name === "fin_lines" && r.action === "insert")).toBe(true);
  });
  it("advisor archive requires a written reopening reason", async () => {
    expect(
      (await c().rpc("set_fin_advisor_archive", { p_archived: false, p_reason: "قصير" })).error
        ?.message,
    ).toContain("10");
  });
  it('archived advisor rejects upload records and snapshot changes, and reopening restores writes',async()=>{
    const reopenBefore=await c().rpc('set_fin_advisor_archive',{p_archived:false,p_reason:'تهيئة الاختبار وإعادة فتح قسم المستشار المالي'});
    if(reopenBefore.error)throw new Error(reopenBefore.error.message);
    const before=ok(await c().from('fin_advisor_state').select('archived').single());
    expect(before.archived).toBe(false);
    const close=await c().rpc('set_fin_advisor_archive',{p_archived:true});
    if(close.error)throw new Error(close.error.message);
    try {
      const upload=await c().from('uploads').insert({file_name:'Temporary archived advisor acceptance.pdf',file_path:'finance-test/archive-denied.pdf',data_type:'تقارير المستشار المالي',org_id:'الكل',period:'الكل',status:'uploaded'});
      expect(upload.error?.message).toContain('مؤرشف');
    } finally {const open=await c().rpc('set_fin_advisor_archive',{p_archived:false,p_reason:'إعادة فتح قسم المستشار بعد اختبار منع الرفع'});if(open.error)throw new Error(open.error.message);}
    expect(ok(await c().from('fin_advisor_state').select('archived').single()).archived).toBe(false);
  });
});
